import type { PoolClient } from 'pg';
import { pool } from '../db/pool';
import type { ContractClause, ClauseType } from '../domain/entities';

function mapClause(row: any, includeEmbedding = false): ContractClause {
  return {
    id: row.id,
    orgId: row.org_id,
    contractId: row.contract_id,
    documentId: row.document_id,
    clauseType: row.clause_type,
    clauseText: row.clause_text,
    pageNumber: row.page_number,
    confidenceScore: row.confidence_score,
    embedding: includeEmbedding && row.embedding ? parsePgVector(row.embedding) : null,
    createdAt: row.created_at.toISOString(),
  };
}

function parsePgVector(raw: string): number[] {
  // pgvector returns "[0.1,0.2,...]" as text over the wire.
  return raw
    .slice(1, -1)
    .split(',')
    .map(Number);
}

function toPgVectorLiteral(vector: number[]): string {
  return `[${vector.join(',')}]`;
}

export interface NewClause {
  documentId: string;
  clauseType: ClauseType;
  clauseText: string;
  pageNumber: number | null;
  confidenceScore: number;
  embedding: number[];
}

export const clauseRepository = {
  async bulkInsert(client: PoolClient, orgId: string, contractId: string, clauses: NewClause[]): Promise<ContractClause[]> {
    if (clauses.length === 0) return [];
    const inserted: ContractClause[] = [];
    // Individual parameterized inserts inside the caller's transaction —
    // simplest correct approach for pgvector's array literal type; a
    // higher-volume production system would batch via `unnest()`.
    for (const clause of clauses) {
      const { rows } = await client.query(
        `INSERT INTO contract_clauses
          (org_id, contract_id, document_id, clause_type, clause_text, page_number, confidence_score, embedding)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::vector)
         RETURNING *`,
        [
          orgId,
          contractId,
          clause.documentId,
          clause.clauseType,
          clause.clauseText,
          clause.pageNumber,
          clause.confidenceScore,
          toPgVectorLiteral(clause.embedding),
        ],
      );
      inserted.push(mapClause(rows[0]));
    }
    return inserted;
  },

  async listByContract(orgId: string, contractId: string): Promise<ContractClause[]> {
    const { rows } = await pool.query(
      `SELECT * FROM contract_clauses WHERE org_id = $1 AND contract_id = $2 ORDER BY page_number ASC NULLS LAST, created_at ASC`,
      [orgId, contractId],
    );
    return rows.map((r) => mapClause(r, true));
  },

  async semanticSearch(orgId: string, queryEmbedding: number[], limit: number): Promise<(ContractClause & { distance: number })[]> {
    const { rows } = await pool.query(
      `SELECT *, embedding <=> $2::vector AS distance
       FROM contract_clauses
       WHERE org_id = $1
       ORDER BY embedding <=> $2::vector ASC
       LIMIT $3`,
      [orgId, toPgVectorLiteral(queryEmbedding), limit],
    );
    return rows.map((r) => ({ ...mapClause(r), distance: Number(r.distance) }));
  },
};
