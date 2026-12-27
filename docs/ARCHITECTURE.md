# Covenant — Architecture Blueprint

## 1. System diagram

```
                         ┌─────────────────────────┐
                         │        Browser           │
                         │   Next.js (web/) :3000   │
                         └────────────┬─────────────┘
                                      │ HTTPS + WSS
                         ┌────────────▼─────────────┐
              (edge)     │  nginx reverse proxy      │  ← rate limit, CORS,
                         │  (infra/nginx/nginx.conf) │    security headers
                         └────────────┬─────────────┘
                                      │
                         ┌────────────▼─────────────┐
                         │   Fastify API  (api/) :4000│──────┐
                         │  REST /api/v1  +  /ws      │      │ gRPC :50051
                         └──┬──────────┬─────────┬───┘      │
                            │          │         │    ┌─────▼──────────┐
                     ┌──────▼───┐ ┌────▼────┐ ┌──▼───┐│ embedding-service│
                     │ Postgres │ │  Redis  │ │  S3  ││  (Python gRPC)   │
                     │ +pgvector│ │ cache/  │ │(MinIO)│└──────────────────┘
                     │   +RLS   │ │ queue/  │ └──────┘
                     └──────────┘ │ pub-sub │
                                   └────┬────┘
                         ┌──────────────▼─────────────┐
                         │  BullMQ Worker (api/ image, │
                         │  worker.js entrypoint)       │──→ Stripe, Anthropic,
                         │  ingestion + renewal scanner │    SMTP (external)
                         └───────────────────────────────┘
```

## 2. The core value loop

1. A user uploads a contract PDF → presigned S3 PUT → `contract_documents`
   row created `PENDING` → `document-ingestion` job enqueued (BullMQ).
2. The worker extracts text (`pdf-parse`), segments it into clause
   candidates, classifies each (rule-based or Anthropic), embeds each via
   the gRPC `EmbeddingService`, and bulk-inserts `contract_clauses` with a
   384-dim `vector` column indexed by HNSW for cosine similarity search.
3. `ObligationEngine` derives `obligation_events` (renewal deadline, notice
   deadline, price-escalation trigger) from contract dates + clause
   evidence — pure, unit-tested date math.
4. A daily repeatable BullMQ job (`obligation-scan`) walks upcoming
   obligations; at the 30/14/7/1-day thresholds (deduped via Redis `SETNX`)
   it emits a `Notification`, and inside the 14-day notice window it also
   asks Claude to draft the actual cancellation/non-renewal letter.
5. `NotificationDispatcher` writes the row, publishes to Redis Pub/Sub on
   channel `org:{orgId}:events`; every API replica subscribes and re-pushes
   to any locally-held WebSocket connections for that org — this is how
   real-time fan-out survives horizontal scaling of the API tier.

## 3. Three async mechanisms, three different jobs

- **In-process domain event bus** (`domain/events.ts`) — cheap decoupling
  *within* the worker process (ingestion completion → notification
  creation → obligation recompute) with no durability guarantee needed.
- **BullMQ** (Redis-backed) — durable, retryable, at-least-once background
  work that must survive a process restart (document ingestion, the daily
  scan).
- **Redis Pub/Sub** — ephemeral, fan-out-only, cross-process signaling for
  pushing live updates to WebSocket clients regardless of which API replica
  they're connected to. Not durable, and that's correct: a missed live
  push is backfilled the next time the client fetches `/notifications`.

## 4. Multi-tenancy & security model

- Every tenant-scoped table carries `org_id`. The **application layer never
  trusts a client-supplied org id** — it's derived from the verified JWT
  or API key on every request.
- **Defense in depth:** Postgres Row-Level Security policies additionally
  enforce `org_id = current_setting('app.current_org_id')` inside the
  database itself, set per-transaction in `db/unitOfWork.ts`. A bug in the
  application layer cannot leak cross-tenant rows.
- **Auth** is stateless JWT (15 min access / 7 day refresh, httpOnly
  refresh cookie) with a Redis-backed **denylist keyed by `jti`** for
  immediate revocation on logout — avoids server-side session storage
  while still supporting instant invalidation.
- **RBAC** is a static role→permission matrix (`security/rbac.ts`),
  checked per-route via a `requirePermission()` preHandler.
- **API keys** (Enterprise) are SHA-256-hashed at rest (high-entropy random
  secrets don't need a slow KDF the way passwords do — passwords use
  argon2id instead, which does need one).

## 5. Deployment topology

- **Local dev:** `docker-compose.yml` — every service in one command, MinIO
  standing in for S3.
- **Cloud infra provisioning:** `infra/terraform/` creates the AWS
  substrate — VPC, EKS cluster, RDS Postgres (pgvector-enabled parameter
  group), ElastiCache Redis (HA replication group), S3 bucket, ECR repos,
  and a WAFv2 Web ACL in front of the ALB/ingress.
- **Application orchestration on top of that cluster:** `infra/k8s/` —
  Deployments/Services/HPA for `api`, `worker` (same image as `api`,
  different container command — no duplicate image build), `web`, and
  `embedding-service`, plus a shared ConfigMap/Secret template and an
  Ingress with cert-manager annotations for TLS.
- **CI/CD:** `.github/workflows/ci-cd.yml` — lint/typecheck/test → build &
  push 3 images to GHCR → `kubectl apply` gated behind a protected
  `production` GitHub environment (manual approval).

## 6. Data model

`organizations` → `users` (role enum) → `contracts` → `contract_documents`
(versioned uploads) → `contract_clauses` (typed, embedded, page-referenced)
→ `obligation_events` (derived) → `notifications`. Billing state lives in
`subscriptions` (1:1 with org). `api_keys` and `audit_log_entries` are
cross-cutting. Full DDL: `api/migrations/0001_init.sql`.

Indexing strategy: composite `(org_id, status)` on hot filters, a partial
index on `obligation_events` (`WHERE status = 'UPCOMING'`) since that's the
only slice the daily scanner reads, a partial index on unread
notifications, and an HNSW cosine index on `contract_clauses.embedding` for
sub-linear semantic search.

## 7. Known fixes applied during packaging

Two gaps surfaced while assembling this archive from the original design
walkthrough, both corrected here so the archive is internally consistent:

1. `contractService.create/update/delete/requestUploadUrl` and
   `documentRepository.create` originally typed their actor/uploader
   parameter as `string` even though API-key-authenticated requests carry
   no human user (`authContext.userId` is `string | null`). The columns
   those values map to (`contracts.owner_user_id`, `contract_documents
   .uploaded_by_user_id`) were always nullable in the schema — only the
   TypeScript signatures were out of sync. Fixed to `string | null`
   throughout.
2. `api/src/db/migrate.ts` — referenced by `package.json`'s `migrate`
   script and by `docker-compose.yml`'s `api-migrate` service, but its
   contents were never actually written out. Added: a small idempotent
   runner that applies `api/migrations/*.sql` in order, tracked in a
   `schema_migrations` table, each file wrapped in its own transaction.
