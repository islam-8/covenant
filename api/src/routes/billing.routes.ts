import type { FastifyInstance } from 'fastify';
import { authenticate } from '../security/authenticate';
import { requirePermission } from '../security/rbac';
import { validateBody } from '../validation/validate';
import { billingService } from '../services/billingService';
import { subscriptionRepository } from '../repositories/subscriptionRepository';
import { cacheGetJson, cacheSetJson } from '../db/cache';
import { checkoutSessionSchema } from '../domain/entities';
import { ValidationError, NotFoundError } from '../domain/errors';

export async function billingRoutes(fastify: FastifyInstance): Promise<void> {
  // The webhook needs the RAW body to verify Stripe's HMAC signature —
  // Fastify's default JSON parser would already have consumed and
  // re-serialized it, silently breaking verification. This override is
  // scoped to billingRoutes' own encapsulated plugin context only, so
  // every other route in the app keeps normal JSON parsing.
  fastify.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));

  fastify.post('/billing/webhook', async (request, reply) => {
    const signature = request.headers['stripe-signature'];
    if (typeof signature !== 'string') throw new ValidationError('Missing stripe-signature header');
    await billingService.handleWebhook(request.body as Buffer, signature);
    reply.code(200).send({ received: true });
  });

  await fastify.register(async (authed) => {
    authed.addHook('preHandler', authenticate);

    // Requests in this sub-scope still arrive as a Buffer per the parser
    // override above (child scopes inherit it) — parse it back to JSON
    // here, before validateBody runs.
    authed.addHook('preValidation', async (request) => {
      if (Buffer.isBuffer(request.body)) {
        request.body = request.body.length > 0 ? JSON.parse(request.body.toString('utf-8')) : {};
      }
    });

    authed.post(
      '/billing/checkout-session',
      { preHandler: [requirePermission('billing:manage'), validateBody(checkoutSessionSchema)] },
      async (request, reply) => {
        const { plan } = request.body as any;
        reply.send({ url: await billingService.createCheckoutSession(request.authContext!.orgId, plan) });
      },
    );

    authed.post('/billing/portal-session', { preHandler: requirePermission('billing:manage') }, async (request, reply) => {
      reply.send({ url: await billingService.createPortalSession(request.authContext!.orgId) });
    });

    authed.get('/billing/subscription', { preHandler: requirePermission('billing:read') }, async (request, reply) => {
      const orgId = request.authContext!.orgId;
      const cacheKey = `subscription:${orgId}`;
      const cached = await cacheGetJson(cacheKey);
      if (cached) return reply.send(cached);

      const subscription = await subscriptionRepository.findByOrgId(orgId);
      if (!subscription) throw new NotFoundError('No subscription found for this organization');
      await cacheSetJson(cacheKey, subscription, 30);
      reply.send(subscription);
    });
  });
}
