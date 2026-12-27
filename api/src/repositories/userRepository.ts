import type { PoolClient } from 'pg';
import { pool } from '../db/pool';
import type { User, UserRole } from '../domain/entities';

function mapUser(row: any): User {
  return {
    id: row.id,
    orgId: row.org_id,
    email: row.email,
    passwordHash: row.password_hash,
    fullName: row.full_name,
    role: row.role,
    isActive: row.is_active,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export const userRepository = {
  async create(
    client: PoolClient,
    params: { orgId: string; email: string; passwordHash: string; fullName: string; role: UserRole },
  ): Promise<User> {
    const { rows } = await client.query(
      `INSERT INTO users (org_id, email, password_hash, full_name, role)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [params.orgId, params.email.toLowerCase(), params.passwordHash, params.fullName, params.role],
    );
    return mapUser(rows[0]);
  },

  async findByEmail(email: string): Promise<User | null> {
    const { rows } = await pool.query(`SELECT * FROM users WHERE email = $1`, [email.toLowerCase()]);
    return rows[0] ? mapUser(rows[0]) : null;
  },

  async findById(id: string): Promise<User | null> {
    const { rows } = await pool.query(`SELECT * FROM users WHERE id = $1`, [id]);
    return rows[0] ? mapUser(rows[0]) : null;
  },

  async listByOrg(orgId: string): Promise<User[]> {
    const { rows } = await pool.query(`SELECT * FROM users WHERE org_id = $1 ORDER BY created_at ASC`, [orgId]);
    return rows.map(mapUser);
  },

  async countActiveOwners(orgId: string): Promise<number> {
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM users WHERE org_id = $1 AND role = 'OWNER' AND is_active = true`,
      [orgId],
    );
    return rows[0].n;
  },

  async countByOrg(orgId: string): Promise<number> {
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM users WHERE org_id = $1`, [orgId]);
    return rows[0].n;
  },

  async update(orgId: string, id: string, patch: { role?: UserRole; isActive?: boolean }): Promise<User | null> {
    const { rows } = await pool.query(
      `UPDATE users SET
         role = COALESCE($3, role),
         is_active = COALESCE($4, is_active),
         updated_at = now()
       WHERE id = $1 AND org_id = $2
       RETURNING *`,
      [id, orgId, patch.role ?? null, patch.isActive ?? null],
    );
    return rows[0] ? mapUser(rows[0]) : null;
  },
};
