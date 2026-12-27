import type { PoolClient } from 'pg';
import { pool } from '../db/pool';
import type { ObligationEvent, ObligationStatus } from '../domain/entities';

function mapObligation(row: any): ObligationEvent {
  return {
    id: row.id,
    orgId: row.org_id,
    contractId: row.contract_id,
    obligationType: row.obligation_type,
    dueDate: row.due_date.toISOString().slice(0, 10),
    status: row.status,
    detail: row.detail,
    sourceClauseId: row.source_clause_id,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export interface NewObligation {
  contractId: string;
  obligationType: ObligationEvent['obligationType'];
  dueDate: string;
  detail: string | null;
  sourceClauseId: string | null;
}

export const obligationRepository = {
  async bulkInsert(client: PoolClient, orgId: string, obligations: NewObligation[]): Promise<ObligationEvent[]> {
    if (obligations.length === 0) return [];
    const inserted: ObligationEvent[] = [];
    for (const o of obligations) {
      const { rows } = await client.query(
        `INSERT INTO obligation_events (org_id, contract_id, obligation_type, due_date, detail, source_clause_id)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [orgId, o.contractId, o.obligationType, o.dueDate, o.detail, o.sourceClauseId],
      );
      inserted.push(mapObligation(rows[0]));
    }
    return inserted;
  },

  async listByContract(orgId: string, contractId: string): Promise<ObligationEvent[]> {
    const { rows } = await pool.query(
      `SELECT * FROM obligation_events WHERE org_id = $1 AND contract_id = $2 ORDER BY due_date ASC`,
      [orgId, contractId],
    );
    return rows.map(mapObligation);
  },

  async listUpcoming(orgId: string): Promise<ObligationEvent[]> {
    const { rows } = await pool.query(
      `SELECT * FROM obligation_events WHERE org_id = $1 AND status = 'UPCOMING' ORDER BY due_date ASC`,
      [orgId],
    );
    return rows.map(mapObligation);
  },

  /** Cross-tenant scan used only by the background worker (not exposed via
   * any HTTP route), so it deliberately bypasses the per-request RLS
   * context and scans every org's upcoming obligations in one query. */
  async listAllUpcomingWithinDays(maxDays: number): Promise<ObligationEvent[]> {
    const { rows } = await pool.query(
      `SELECT * FROM obligation_events
       WHERE status = 'UPCOMING' AND due_date <= (CURRENT_DATE + $1::int)
       ORDER BY due_date ASC`,
      [maxDays],
    );
    return rows.map(mapObligation);
  },

  async updateStatus(orgId: string, id: string, status: ObligationStatus): Promise<ObligationEvent | null> {
    const { rows } = await pool.query(
      `UPDATE obligation_events SET status = $3, updated_at = now() WHERE id = $1 AND org_id = $2 RETURNING *`,
      [id, orgId, status],
    );
    return rows[0] ? mapObligation(rows[0]) : null;
  },

  async findById(orgId: string, id: string): Promise<ObligationEvent | null> {
    const { rows } = await pool.query(`SELECT * FROM obligation_events WHERE id = $1 AND org_id = $2`, [id, orgId]);
    return rows[0] ? mapObligation(rows[0]) : null;
  },
};
