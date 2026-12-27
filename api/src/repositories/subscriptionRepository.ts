import type { PoolClient } from 'pg';
import { pool } from '../db/pool';
import type { Subscription, SubscriptionPlan, SubscriptionStatus } from '../domain/entities';

function mapSubscription(row: any): Subscription {
  return {
    id: row.id,
    orgId: row.org_id,
    stripeSubscriptionId: row.stripe_subscription_id,
    plan: row.plan,
    status: row.status,
    seatLimit: row.seat_limit,
    contractQuota: row.contract_quota,
    pagesIncluded: row.pages_included,
    pagesUsedCurrentPeriod: row.pages_used_current_period,
    currentPeriodEnd: row.current_period_end ? row.current_period_end.toISOString() : null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export const PLAN_LIMITS: Record<SubscriptionPlan, { seatLimit: number; contractQuota: number; pagesIncluded: number; overageAllowed: boolean }> = {
  STARTER: { seatLimit: 3, contractQuota: 25, pagesIncluded: 500, overageAllowed: false },
  GROWTH: { seatLimit: 15, contractQuota: 150, pagesIncluded: 3000, overageAllowed: true },
  ENTERPRISE: { seatLimit: 500, contractQuota: 5000, pagesIncluded: 20000, overageAllowed: true },
};

export const subscriptionRepository = {
  async create(client: PoolClient, orgId: string): Promise<Subscription> {
    const limits = PLAN_LIMITS.STARTER;
    const { rows } = await client.query(
      `INSERT INTO subscriptions (org_id, plan, status, seat_limit, contract_quota, pages_included)
       VALUES ($1, 'STARTER', 'TRIALING', $2, $3, $4) RETURNING *`,
      [orgId, limits.seatLimit, limits.contractQuota, limits.pagesIncluded],
    );
    return mapSubscription(rows[0]);
  },

  async findByOrgId(orgId: string): Promise<Subscription | null> {
    const { rows } = await pool.query(`SELECT * FROM subscriptions WHERE org_id = $1`, [orgId]);
    return rows[0] ? mapSubscription(rows[0]) : null;
  },

  async findByStripeSubscriptionId(stripeSubscriptionId: string): Promise<Subscription | null> {
    const { rows } = await pool.query(`SELECT * FROM subscriptions WHERE stripe_subscription_id = $1`, [stripeSubscriptionId]);
    return rows[0] ? mapSubscription(rows[0]) : null;
  },

  async applyPlanFromStripe(
    orgId: string,
    params: { stripeSubscriptionId: string; plan: SubscriptionPlan; status: SubscriptionStatus; currentPeriodEnd: string },
  ): Promise<Subscription> {
    const limits = PLAN_LIMITS[params.plan];
    const existing = await this.findByOrgId(orgId);
    // Reset the monthly usage counter only when we've genuinely rolled into
    // a new billing period (not on every unrelated webhook for this sub).
    const rolledOver = !existing?.currentPeriodEnd || new Date(params.currentPeriodEnd) > new Date(existing.currentPeriodEnd);
    const { rows } = await pool.query(
      `UPDATE subscriptions SET
         stripe_subscription_id = $2, plan = $3, status = $4,
         seat_limit = $5, contract_quota = $6, pages_included = $7,
         current_period_end = $8,
         pages_used_current_period = CASE WHEN $9 THEN 0 ELSE pages_used_current_period END,
         updated_at = now()
       WHERE org_id = $1 RETURNING *`,
      [orgId, params.stripeSubscriptionId, params.plan, params.status, limits.seatLimit, limits.contractQuota, limits.pagesIncluded, params.currentPeriodEnd, rolledOver],
    );
    return mapSubscription(rows[0]);
  },

  async setStatus(orgId: string, status: SubscriptionStatus): Promise<void> {
    await pool.query(`UPDATE subscriptions SET status = $2, updated_at = now() WHERE org_id = $1`, [orgId, status]);
  },

  async incrementPagesUsed(orgId: string, pages: number): Promise<Subscription> {
    const { rows } = await pool.query(
      `UPDATE subscriptions SET pages_used_current_period = pages_used_current_period + $2, updated_at = now()
       WHERE org_id = $1 RETURNING *`,
      [orgId, pages],
    );
    return mapSubscription(rows[0]);
  },
};
