CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TYPE user_role AS ENUM ('OWNER','ADMIN','FINANCE','PROCUREMENT','VIEWER');
CREATE TYPE contract_type AS ENUM ('VENDOR','CUSTOMER');
CREATE TYPE contract_status AS ENUM ('DRAFT','ACTIVE','EXPIRED','TERMINATED');
CREATE TYPE ingestion_status AS ENUM ('PENDING','PROCESSING','PROCESSED','FAILED');
CREATE TYPE clause_type AS ENUM ('AUTO_RENEWAL','NOTICE_PERIOD','PRICE_ESCALATION','TERMINATION','LIABILITY','CONFIDENTIALITY','OTHER');
CREATE TYPE obligation_type AS ENUM ('RENEWAL_DEADLINE','NOTICE_DEADLINE','PRICE_ESCALATION_TRIGGER');
CREATE TYPE obligation_status AS ENUM ('UPCOMING','ACTION_TAKEN','MISSED','DISMISSED');
CREATE TYPE subscription_plan AS ENUM ('STARTER','GROWTH','ENTERPRISE');
CREATE TYPE subscription_status AS ENUM ('TRIALING','ACTIVE','PAST_DUE','CANCELED');
CREATE TYPE notification_type AS ENUM ('RENEWAL_APPROACHING','NOTICE_DEADLINE_APPROACHING','INGESTION_COMPLETE','INGESTION_FAILED','DRAFT_NOTICE_READY');

CREATE TABLE organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  stripe_customer_id TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'VIEWER',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_users_org_id ON users(org_id);

CREATE TABLE contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  counterparty_name TEXT NOT NULL,
  contract_type contract_type NOT NULL,
  status contract_status NOT NULL DEFAULT 'DRAFT',
  effective_date DATE,
  term_end_date DATE,
  notice_period_days INTEGER,
  auto_renews BOOLEAN NOT NULL DEFAULT false,
  currency TEXT NOT NULL DEFAULT 'USD',
  total_value NUMERIC(14,2),
  owner_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_contracts_org_id ON contracts(org_id);
CREATE INDEX idx_contracts_term_end_date ON contracts(term_end_date);
CREATE INDEX idx_contracts_org_status ON contracts(org_id, status);

CREATE TABLE contract_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  contract_id UUID NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  storage_key TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  ingestion_status ingestion_status NOT NULL DEFAULT 'PENDING',
  ingestion_error TEXT,
  uploaded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_documents_contract_id ON contract_documents(contract_id);
CREATE INDEX idx_documents_org_id ON contract_documents(org_id);

CREATE TABLE contract_clauses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  contract_id UUID NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES contract_documents(id) ON DELETE CASCADE,
  clause_type clause_type NOT NULL,
  clause_text TEXT NOT NULL,
  page_number INTEGER,
  confidence_score REAL NOT NULL DEFAULT 0,
  embedding vector(384),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_clauses_contract_id ON contract_clauses(contract_id);
CREATE INDEX idx_clauses_org_type ON contract_clauses(org_id, clause_type);

CREATE TABLE obligation_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  contract_id UUID NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  obligation_type obligation_type NOT NULL,
  due_date DATE NOT NULL,
  status obligation_status NOT NULL DEFAULT 'UPCOMING',
  detail TEXT,
  source_clause_id UUID REFERENCES contract_clauses(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_obligations_org_id ON obligation_events(org_id);
CREATE INDEX idx_obligations_upcoming ON obligation_events(due_date) WHERE status = 'UPCOMING';

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  type notification_type NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_unread ON notifications(user_id) WHERE read_at IS NULL;
CREATE INDEX idx_notifications_org_id ON notifications(org_id);

CREATE TABLE subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  stripe_subscription_id TEXT UNIQUE,
  plan subscription_plan NOT NULL DEFAULT 'STARTER',
  status subscription_status NOT NULL DEFAULT 'TRIALING',
  seat_limit INTEGER NOT NULL DEFAULT 3,
  contract_quota INTEGER NOT NULL DEFAULT 25,
  pages_included INTEGER NOT NULL DEFAULT 500,
  pages_used_current_period INTEGER NOT NULL DEFAULT 0,
  current_period_end TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  scopes TEXT[] NOT NULL DEFAULT '{}',
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_api_keys_org_id ON api_keys(org_id);
CREATE UNIQUE INDEX idx_api_keys_hash ON api_keys(key_hash);

CREATE TABLE audit_log_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_org_created ON audit_log_entries(org_id, created_at DESC);
