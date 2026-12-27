import type { PoolClient } from 'pg';
import { pool } from './pool';

/**
 * Unit of Work: checks out a single connection, sets the tenant context
 * that Row-Level Security policies key off (`app.current_org_id`), and
 * runs the callback inside a transaction. Every write that touches more
 * than one repository call goes through this so it's all-or-nothing.
 *
 * `orgId` is required for tenant-scoped work; pass `null` only for
 * genuinely cross-tenant operations (org creation during registration).
 */
export async function withTransaction<T>(
  orgId: string | null,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (orgId) {
      await client.query('SELECT set_config($1, $2, true)', ['app.current_org_id', orgId]);
    }
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** Read-only convenience wrapper — still sets the RLS context so SELECTs
 * outside an explicit transaction are equally tenant-isolated. */
export async function withReadContext<T>(orgId: string, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('SELECT set_config($1, $2, false)', ['app.current_org_id', orgId]);
    return await fn(client);
  } finally {
    client.release();
  }
}
