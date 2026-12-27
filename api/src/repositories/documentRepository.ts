import type { PoolClient } from 'pg';
import { pool } from '../db/pool';
import type { ContractDocument, IngestionStatus } from '../domain/entities';

function mapDocument(row: any): ContractDocument {
  return {
    id: row.id,
    orgId: row.org_id,
    contractId: row.contract_id,
    storageKey: row.storage_key,
    originalFilename: row.original_filename,
    contentType: row.content_type,
    sizeBytes: Number(row.size_bytes),
    version: row.version,
    ingestionStatus: row.ingestion_status,
    ingestionError: row.ingestion_error,
    uploadedByUserId: row.uploaded_by_user_id,
    createdAt: row.created_at.toISOString(),
  };
}

export const documentRepository = {
  async create(
    client: PoolClient,
    params: {
      orgId: string;
      contractId: string;
      storageKey: string;
      originalFilename: string;
      contentType: string;
      sizeBytes: number;
      // Nullable — API-key-authenticated uploads have no human uploader;
      // contract_documents.uploaded_by_user_id has always allowed NULL.
      uploadedByUserId: string | null;
      version: number;
    },
  ): Promise<ContractDocument> {
    const { rows } = await client.query(
      `INSERT INTO contract_documents
        (org_id, contract_id, storage_key, original_filename, content_type, size_bytes, uploaded_by_user_id, version)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING *`,
      [
        params.orgId,
        params.contractId,
        params.storageKey,
        params.originalFilename,
        params.contentType,
        params.sizeBytes,
        params.uploadedByUserId,
        params.version,
      ],
    );
    return mapDocument(rows[0]);
  },

  async findById(id: string): Promise<ContractDocument | null> {
    const { rows } = await pool.query(`SELECT * FROM contract_documents WHERE id = $1`, [id]);
    return rows[0] ? mapDocument(rows[0]) : null;
  },

  async nextVersionForContract(contractId: string): Promise<number> {
    const { rows } = await pool.query(
      `SELECT COALESCE(MAX(version), 0) + 1 AS next FROM contract_documents WHERE contract_id = $1`,
      [contractId],
    );
    return rows[0].next;
  },

  async setIngestionStatus(id: string, status: IngestionStatus, error?: string | null): Promise<void> {
    await pool.query(`UPDATE contract_documents SET ingestion_status = $2, ingestion_error = $3 WHERE id = $1`, [
      id,
      status,
      error ?? null,
    ]);
  },

  async listByContract(orgId: string, contractId: string): Promise<ContractDocument[]> {
    const { rows } = await pool.query(
      `SELECT * FROM contract_documents WHERE org_id = $1 AND contract_id = $2 ORDER BY version DESC`,
      [orgId, contractId],
    );
    return rows.map(mapDocument);
  },
};
