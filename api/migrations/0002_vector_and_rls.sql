-- HNSW index for cosine-similarity clause search (pgvector >= 0.5.0).
-- Built after 0001 so it always applies to a table whose columns already exist.
CREATE INDEX idx_clauses_embedding_hnsw
  ON contract_clauses
  USING hnsw (embedding vector_cosine_ops);

-- Defense-in-depth: even if an application bug forgot a WHERE org_id = $1,
-- Postgres itself refuses to return another tenant's rows. The app sets
-- `app.current_org_id` per-transaction in db/unitOfWork.ts via SET LOCAL.
ALTER TABLE contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE contract_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE contract_clauses ENABLE ROW LEVEL SECURITY;
ALTER TABLE obligation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_contracts ON contracts
  USING (org_id = current_setting('app.current_org_id', true)::uuid);
CREATE POLICY tenant_isolation_documents ON contract_documents
  USING (org_id = current_setting('app.current_org_id', true)::uuid);
CREATE POLICY tenant_isolation_clauses ON contract_clauses
  USING (org_id = current_setting('app.current_org_id', true)::uuid);
CREATE POLICY tenant_isolation_obligations ON obligation_events
  USING (org_id = current_setting('app.current_org_id', true)::uuid);
CREATE POLICY tenant_isolation_notifications ON notifications
  USING (org_id = current_setting('app.current_org_id', true)::uuid);
CREATE POLICY tenant_isolation_api_keys ON api_keys
  USING (org_id = current_setting('app.current_org_id', true)::uuid);
CREATE POLICY tenant_isolation_audit ON audit_log_entries
  USING (org_id = current_setting('app.current_org_id', true)::uuid);
