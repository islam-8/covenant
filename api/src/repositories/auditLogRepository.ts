import type { PoolClient } from 'pg';
import { pool } from '../db/pool';
import type { AuditLogEntry } from '../domain/entities';

function mapEntry(row: any): AuditLogEntry {
  return {
    id: row.id,
    orgId: row.org_id,
    actorUserId: row.actor_user_id,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    metadata: row.metadata,
    ipAddress: row.ip_address,
    createdAt: row.created_at.toISOString(),
  };
}

export const auditLogRepository = {
  async record(
    client: PoolClient,
    params: { orgId: string; actorUserId: string | null; action: string; entityType: string; entityId?: string | null; metadata?: Record<string, unknown>; ipAddress?: string | null },
  ): Promise<void> {
    await client.query(
      `INSERT INTO audit_log_entries (org_id, actor_user_id, action, entity_type, entity_id, metadata, ip_address)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        params.orgId,
        params.actorUserId,
        params.action,
        params.entityType,
        params.entityId ?? null,
        JSON.stringify(params.metadata ?? {}),
        params.ipAddress ?? null,
      ],
    );
  },

  async listByOrg(orgId: string, page: number, pageSize: number): Promise<{ items: AuditLogEntry[]; total: number }> {
    const offset = (page - 1) * pageSize;
    const [itemsResult, countResult] = await Promise.all([
      pool.query(`SELECT * FROM audit_log_entries WHERE org_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`, [orgId, pageSize, offset]),
      pool.query(`SELECT count(*)::int AS n FROM audit_log_entries WHERE org_id = $1`, [orgId]),
    ]);
    return { items: itemsResult.rows.map(mapEntry), total: countResult.rows[0].n };
  },
};
