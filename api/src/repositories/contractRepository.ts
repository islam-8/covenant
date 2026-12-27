import type { PoolClient } from 'pg';
import { pool } from '../db/pool';
import type { Contract, CreateContractInput, UpdateContractInput } from '../domain/entities';

function mapContract(row: any): Contract {
  return {
    id: row.id,
    orgId: row.org_id,
    title: row.title,
    counterpartyName: row.counterparty_name,
    contractType: row.contract_type,
    status: row.status,
    effectiveDate: row.effective_date ? row.effective_date.toISOString().slice(0, 10) : null,
    termEndDate: row.term_end_date ? row.term_end_date.toISOString().slice(0, 10) : null,
    noticePeriodDays: row.notice_period_days,
    autoRenews: row.auto_renews,
    currency: row.currency,
    totalValue: row.total_value !== null ? String(row.total_value) : null,
    ownerUserId: row.owner_user_id,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export interface ListContractsFilters {
  status?: string;
  contractType?: string;
  q?: string;
  page: number;
  pageSize: number;
}

export const contractRepository = {
  // ownerUserId is nullable — API-key-authenticated requests have no
  // human actor (see docs/ARCHITECTURE.md section 7), and the column
  // itself (contracts.owner_user_id) has always allowed NULL.
  async create(client: PoolClient, orgId: string, ownerUserId: string | null, input: CreateContractInput): Promise<Contract> {
    const { rows } = await client.query(
      `INSERT INTO contracts
        (org_id, title, counterparty_name, contract_type, effective_date, term_end_date,
         notice_period_days, auto_renews, currency, total_value, owner_user_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [
        orgId,
        input.title,
        input.counterpartyName,
        input.contractType,
        input.effectiveDate ?? null,
        input.termEndDate ?? null,
        input.noticePeriodDays ?? null,
        input.autoRenews ?? false,
        input.currency ?? 'USD',
        input.totalValue ?? null,
        ownerUserId,
      ],
    );
    return mapContract(rows[0]);
  },

  async findById(orgId: string, id: string): Promise<Contract | null> {
    const { rows } = await pool.query(`SELECT * FROM contracts WHERE id = $1 AND org_id = $2`, [id, orgId]);
    return rows[0] ? mapContract(rows[0]) : null;
  },

  async list(orgId: string, filters: ListContractsFilters): Promise<{ items: Contract[]; total: number }> {
    const conditions: string[] = ['org_id = $1'];
    const params: unknown[] = [orgId];

    if (filters.status) {
      params.push(filters.status);
      conditions.push(`status = $${params.length}`);
    }
    if (filters.contractType) {
      params.push(filters.contractType);
      conditions.push(`contract_type = $${params.length}`);
    }
    if (filters.q) {
      params.push(`%${filters.q.replace(/[%_]/g, (m) => `\\${m}`)}%`);
      conditions.push(`(title ILIKE $${params.length} OR counterparty_name ILIKE $${params.length})`);
    }

    const where = conditions.join(' AND ');
    const offset = (filters.page - 1) * filters.pageSize;

    const [itemsResult, countResult] = await Promise.all([
      pool.query(
        `SELECT * FROM contracts WHERE ${where} ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, filters.pageSize, offset],
      ),
      pool.query(`SELECT count(*)::int AS n FROM contracts WHERE ${where}`, params),
    ]);

    return { items: itemsResult.rows.map(mapContract), total: countResult.rows[0].n };
  },

  async countByOrg(orgId: string): Promise<number> {
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM contracts WHERE org_id = $1`, [orgId]);
    return rows[0].n;
  },

  async update(orgId: string, id: string, input: UpdateContractInput): Promise<Contract | null> {
    const { rows } = await pool.query(
      `UPDATE contracts SET
         title = COALESCE($3, title),
         counterparty_name = COALESCE($4, counterparty_name),
         contract_type = COALESCE($5, contract_type),
         status = COALESCE($6, status),
         effective_date = COALESCE($7, effective_date),
         term_end_date = COALESCE($8, term_end_date),
         notice_period_days = COALESCE($9, notice_period_days),
         auto_renews = COALESCE($10, auto_renews),
         currency = COALESCE($11, currency),
         total_value = COALESCE($12, total_value),
         updated_at = now()
       WHERE id = $1 AND org_id = $2
       RETURNING *`,
      [
        id,
        orgId,
        input.title ?? null,
        input.counterpartyName ?? null,
        input.contractType ?? null,
        input.status ?? null,
        input.effectiveDate ?? null,
        input.termEndDate ?? null,
        input.noticePeriodDays ?? null,
        input.autoRenews ?? null,
        input.currency ?? null,
        input.totalValue ?? null,
      ],
    );
    return rows[0] ? mapContract(rows[0]) : null;
  },

  async setAutoRenews(orgId: string, id: string, autoRenews: boolean): Promise<void> {
    await pool.query(`UPDATE contracts SET auto_renews = $3, updated_at = now() WHERE id = $1 AND org_id = $2`, [
      id,
      orgId,
      autoRenews,
    ]);
  },

  async delete(orgId: string, id: string): Promise<boolean> {
    const result = await pool.query(`DELETE FROM contracts WHERE id = $1 AND org_id = $2`, [id, orgId]);
    return (result.rowCount ?? 0) > 0;
  },
};
