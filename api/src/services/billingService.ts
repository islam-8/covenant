import Stripe from 'stripe';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { organizationRepository } from '../repositories/organizationRepository';
import { subscriptionRepository, PLAN_LIMITS } from '../repositories/subscriptionRepository';
import { userRepository } from '../repositories/userRepository';
import { notificationDispatcher } from './notificationDispatcher';
import { cacheDelete } from '../db/cache';
import { domainEvents } from '../domain/events';
import { NotImplementedError, NotFoundError } from '../domain/errors';
import type { SubscriptionPlan, SubscriptionStatus } from '../domain/entities';

const stripe = env.STRIPE_SECRET_KEY ? new Stripe(env.STRIPE_SECRET_KEY, { apiVersion: '2025-03-31.basil' }) : null;

const PRICE_TO_PLAN: Record<string, SubscriptionPlan> = {
  [env.STRIPE_PRICE_STARTER]: 'STARTER',
  [env.STRIPE_PRICE_GROWTH]: 'GROWTH',
  [env.STRIPE_PRICE_ENTERPRISE]: 'ENTERPRISE',
};

const PLAN_TO_PRICE: Record<SubscriptionPlan, string> = {
  STARTER: env.STRIPE_PRICE_STARTER,
  GROWTH: env.STRIPE_PRICE_GROWTH,
  ENTERPRISE: env.STRIPE_PRICE_ENTERPRISE,
};

function requireStripe(): Stripe {
  if (!stripe) throw new NotImplementedError('Billing is not configured on this deployment (STRIPE_SECRET_KEY unset)');
  return stripe;
}

async function ensureStripeCustomer(orgId: string): Promise<string> {
  const org = await organizationRepository.findById(orgId);
  if (!org) throw new NotFoundError('Organization not found');
  if (org.stripeCustomerId) return org.stripeCustomerId;

  const client = requireStripe();
  const owners = (await userRepository.listByOrg(orgId)).filter((u) => u.role === 'OWNER');
  const customer = await client.customers.create({
    name: org.name,
    email: owners[0]?.email,
    metadata: { orgId },
  });
  await organizationRepository.setStripeCustomerId(orgId, customer.id);
  return customer.id;
}

export const billingService = {
  async createCheckoutSession(orgId: string, plan: SubscriptionPlan): Promise<string> {
    const client = requireStripe();
    const customerId = await ensureStripeCustomer(orgId);
    const session = await client.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      client_reference_id: orgId,
      line_items: [{ price: PLAN_TO_PRICE[plan], quantity: 1 }],
      subscription_data: { metadata: { orgId, plan } },
      success_url: env.STRIPE_CHECKOUT_SUCCESS_URL,
      cancel_url: env.STRIPE_CHECKOUT_CANCEL_URL,
    });
    if (!session.url) throw new Error('Stripe did not return a checkout URL');
    return session.url;
  },

  async createPortalSession(orgId: string): Promise<string> {
    const client = requireStripe();
    const customerId = await ensureStripeCustomer(orgId);
    const session = await client.billingPortal.sessions.create({
      customer: customerId,
      return_url: env.STRIPE_PORTAL_RETURN_URL,
    });
    return session.url;
  },

  /** Reports metered page usage via Stripe's Meters API (the current
   * usage-based billing primitive — the older subscriptionItems
   * .createUsageRecord() call was retired). The Meter itself
   * (`contract_pages_processed`) and a metered Price attached to it are
   * one-time setup done via `stripe.billing.meters.create()` or the
   * Dashboard, not runtime code. Overage only applies on GROWTH/ENTERPRISE
   * — STARTER has no metered price attached, so this becomes a no-op
   * there once the included quota is enforced upstream in contractService.
   */
  async reportPageUsage(orgId: string, pages: number, documentId: string): Promise<void> {
    if (!stripe) return; // billing not configured — local/dev mode
    const org = await organizationRepository.findById(orgId);
    if (!org?.stripeCustomerId) return;
    const subscription = await subscriptionRepository.findByOrgId(orgId);
    if (!subscription || subscription.plan === 'STARTER') return;
    if (subscription.pagesUsedCurrentPeriod < subscription.pagesIncluded) return; // still within included quota

    try {
      await stripe.billing.meterEvents.create({
        event_name: env.STRIPE_METER_EVENT_NAME,
        payload: { value: String(pages), stripe_customer_id: org.stripeCustomerId },
        identifier: `page-usage-${documentId}`, // idempotency: dedupes retried ingestion jobs
      });
    } catch (err) {
      logger.error({ err, orgId, documentId }, 'failed to report metered usage to stripe');
    }
  },

  async handleWebhook(rawBody: Buffer, signature: string): Promise<void> {
    const client = requireStripe();
    if (!env.STRIPE_WEBHOOK_SECRET) throw new NotImplementedError('STRIPE_WEBHOOK_SECRET is not configured');
    const event = client.webhooks.constructEvent(rawBody, signature, env.STRIPE_WEBHOOK_SECRET);

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const orgId = session.client_reference_id;
        if (!orgId || !session.subscription) break;
        const stripeSub = await client.subscriptions.retrieve(session.subscription as string);
        await applySubscription(orgId, stripeSub);
        break;
      }
      case 'customer.subscription.updated':
      case 'customer.subscription.created': {
        const sub = event.data.object as Stripe.Subscription;
        const orgId = sub.metadata?.orgId ?? (await organizationRepository.findByStripeCustomerId(sub.customer as string))?.id;
        if (orgId) await applySubscription(orgId, sub);
        break;
      }
      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription;
        const orgId = sub.metadata?.orgId ?? (await organizationRepository.findByStripeCustomerId(sub.customer as string))?.id;
        if (orgId) {
          await subscriptionRepository.setStatus(orgId, 'CANCELED');
          await cacheDelete(`subscription:${orgId}`);
          domainEvents.publish({ type: 'SubscriptionChanged', orgId });
        }
        break;
      }
      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice;
        const org = await organizationRepository.findByStripeCustomerId(invoice.customer as string);
        if (org) {
          await subscriptionRepository.setStatus(org.id, 'PAST_DUE');
          await cacheDelete(`subscription:${org.id}`);
          await notificationDispatcher.dispatch({
            orgId: org.id,
            type: 'RENEWAL_APPROACHING',
            title: 'Payment failed',
            body: 'Your latest invoice could not be charged. Update your payment method to avoid service interruption.',
            alsoEmail: true,
          });
        }
        break;
      }
      default:
        logger.debug({ eventType: event.type }, 'unhandled stripe webhook event type');
    }
  },
};

async function applySubscription(orgId: string, sub: Stripe.Subscription): Promise<void> {
  const priceId = sub.items.data[0]?.price.id;
  const plan = PRICE_TO_PLAN[priceId ?? ''] ?? 'STARTER';
  const status: SubscriptionStatus =
    sub.status === 'active' ? 'ACTIVE' : sub.status === 'trialing' ? 'TRIALING' : sub.status === 'past_due' ? 'PAST_DUE' : 'CANCELED';

  await subscriptionRepository.applyPlanFromStripe(orgId, {
    stripeSubscriptionId: sub.id,
    plan,
    status,
    currentPeriodEnd: new Date(sub.items.data[0]?.current_period_end ? sub.items.data[0].current_period_end * 1000 : Date.now()).toISOString(),
  });
  await cacheDelete(`subscription:${orgId}`);
  domainEvents.publish({ type: 'SubscriptionChanged', orgId });
  logger.info({ orgId, plan, status }, 'subscription synced from stripe');
}

export { PLAN_LIMITS };
