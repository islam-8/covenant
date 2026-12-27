import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool } from '../db/pool';
import type { Organization, ApiKey } from '../domain/entities';

function slugify(name: string): string {
  const base = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  return `${base || 'org'}-${randomUUID().slice(0, 6)}`;
}

function mapOrg(row: any): Organization {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    stripeCustomerId: row.stripe_customer_id,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function mapApiKey(row: any): ApiKey {
  return {
    id: row.id,
    orgId: row.org_id,
    name: row.name,
    keyPrefix: row.key_prefix,
    keyHash: row.key_hash,
    scopes: row.scopes,
    lastUsedAt: row.last_used_at ? row.last_used_at.toISOString() : null,
    revokedAt: row.revoked_at ? row.revoked_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  };
}

export const organizationRepository = {
  async create(client: PoolClient, name: string): Promise<Organization> {
    const { rows } = await client.query(
      `INSERT INTO organizations (name, slug) VALUES ($1, $2) RETURNING *`,
      [name, slugify(name)],
    );
    return mapOrg(rows[0]);
  },

  async findById(orgId: string): Promise<Organization | null> {
    const { rows } = await pool.query(`SELECT * FROM organizations WHERE id = $1`, [orgId]);
    return rows[0] ? mapOrg(rows[0]) : null;
  },

  async findByStripeCustomerId(customerId: string): Promise<Organization | null> {
    const { rows } = await pool.query(`SELECT * FROM organizations WHERE stripe_customer_id = $1`, [customerId]);
    return rows[0] ? mapOrg(rows[0]) : null;
  },

  async setStripeCustomerId(orgId: string, stripeCustomerId: string): Promise<void> {
    await pool.query(`UPDATE organizations SET stripe_customer_id = $2, updated_at = now() WHERE id = $1`, [
      orgId,
      stripeCustomerId,
    ]);
  },

  // ── API keys (org-scoped enterprise access) ──────────────────────────
  async createApiKey(orgId: string, name: string, keyPrefix: string, keyHash: string, scopes: string[]): Promise<ApiKey> {
    const { rows } = await pool.query(
      `INSERT INTO api_keys (org_id, name, key_prefix, key_hash, scopes)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [orgId, name, keyPrefix, keyHash, scopes],
    );
    return mapApiKey(rows[0]);
  },

  async listApiKeys(orgId: string): Promise<ApiKey[]> {
    const { rows } = await pool.query(
      `SELECT * FROM api_keys WHERE org_id = $1 ORDER BY created_at DESC`,
      [orgId],
    );
    return rows.map(mapApiKey);
  },

  async findApiKeyByHash(keyHash: string): Promise<ApiKey | null> {
    const { rows } = await pool.query(
      `SELECT * FROM api_keys WHERE key_hash = $1 AND revoked_at IS NULL`,
      [keyHash],
    );
    return rows[0] ? mapApiKey(rows[0]) : null;
  },

  async touchApiKeyLastUsed(id: string): Promise<void> {
    await pool.query(`UPDATE api_keys SET last_used_at = now() WHERE id = $1`, [id]);
  },

  async revokeApiKey(orgId: string, id: string): Promise<void> {
    await pool.query(`UPDATE api_keys SET revoked_at = now() WHERE id = $1 AND org_id = $2`, [id, orgId]);
  },
};
