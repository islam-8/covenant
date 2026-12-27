import type { PoolClient } from 'pg';
import { pool } from '../db/pool';
import type { NotificationRecord, NotificationType } from '../domain/entities';

function mapNotification(row: any): NotificationRecord {
  return {
    id: row.id,
    orgId: row.org_id,
    userId: row.user_id,
    type: row.type,
    title: row.title,
    body: row.body,
    metadata: row.metadata,
    readAt: row.read_at ? row.read_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  };
}

export const notificationRepository = {
  /** Always called inside a transaction from notificationDispatcher, since
   * one "event" typically fans out to several recipient rows atomically. */
  async create(
    client: PoolClient,
    params: { orgId: string; userId: string; type: NotificationType; title: string; body: string; metadata?: Record<string, unknown> },
  ): Promise<NotificationRecord> {
    const { rows } = await client.query(
      `INSERT INTO notifications (org_id, user_id, type, title, body, metadata)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [params.orgId, params.userId, params.type, params.title, params.body, JSON.stringify(params.metadata ?? {})],
    );
    return mapNotification(rows[0]);
  },

  async listForUser(orgId: string, userId: string, limit = 50): Promise<NotificationRecord[]> {
    const { rows } = await pool.query(
      `SELECT * FROM notifications WHERE org_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT $3`,
      [orgId, userId, limit],
    );
    return rows.map(mapNotification);
  },

  async markRead(orgId: string, userId: string, id: string): Promise<NotificationRecord | null> {
    const { rows } = await pool.query(
      `UPDATE notifications SET read_at = now() WHERE id = $1 AND org_id = $2 AND user_id = $3 RETURNING *`,
      [id, orgId, userId],
    );
    return rows[0] ? mapNotification(rows[0]) : null;
  },

  async unreadCount(orgId: string, userId: string): Promise<number> {
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM notifications WHERE org_id = $1 AND user_id = $2 AND read_at IS NULL`,
      [orgId, userId],
    );
    return rows[0].n;
  },
};
