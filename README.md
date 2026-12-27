# Covenant — Autonomous Contract Obligation Intelligence

Covenant ingests vendor and customer contracts, extracts renewal and notice-period obligations, semantically indexes clauses with `pgvector`, and alerts finance and procurement teams before an auto-renewal window closes—drafting cancellation notices automatically.

## Quickstart (Local)

Requirements: Docker, Docker Compose v2, and ~4 GB free RAM.

```bash
cp .env.example .env

# Generate strong 32-byte hex secrets for JWT_ACCESS_SECRET and JWT_REFRESH_SECRET
openssl rand -hex 32
openssl rand -hex 32
```

Update `.env` with the generated secrets and ensure production logging is set for the container runtime:

```env
NODE_ENV=production
JWT_ACCESS_SECRET=<generated-secret-1>
JWT_REFRESH_SECRET=<generated-secret-2>
```

Build and start the full stack:

```bash
docker compose up -d --build
```

Verify container status and API health:

```bash
docker compose ps
curl -s http://localhost:4000/healthz
curl -s http://localhost:4000/readyz
```

Expected readiness response:

```json
{"status":"ready","checks":{"database":true,"redis":true,"embeddingService":true}}
```

## Services & Endpoints

| Service | URL | Notes |
|---|---|---|
| Web App | http://localhost:3000 | Register the first org at `/register` (`OWNER` role) |
| API | http://localhost:4000/api/v1 | Fastify REST API |
| Health / Readiness | http://localhost:4000/healthz , `/readyz` | Checks Postgres, Redis, and gRPC embedding service |
| Object Storage Console | http://localhost:9001 | S3-compatible Silo/MinIO (`covenant_minio` / `covenant_minio_password`) |
| Embedding gRPC | `localhost:50051` | Python gRPC server (`384`-dim embeddings) |
| OpenTelemetry Collector | `localhost:4318` | OTLP HTTP ingestion |

## Optional Integrations

- **AI Clause Classifier (`ANTHROPIC_API_KEY`)**: Unset by default. Falls back to the offline `rule_based` classifier (regex/keyword extraction). Set `ANTHROPIC_API_KEY` and `CLASSIFIER_BACKEND=anthropic` in `.env` for LLM-grade extraction and drafted cancellation notices.
- **Billing (`STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET`)**: Unset by default. Checkout/portal routes return `501` until configured; webhook signature verification activates automatically when `STRIPE_WEBHOOK_SECRET` is provided.
- **Transformer Embeddings (`EMBEDDING_BACKEND=transformer`)**: Set under `embedding-service` in `docker-compose.yml` to switch from the dependency-free `hashing` embedder to `sentence-transformers/all-MiniLM-L6-v2` (requires installing `embedding-service/requirements-transformer.txt` and network access to download weights).

## Operations & Development

```bash
# Follow worker logs (document ingestion & obligation scans)
docker compose logs -f worker

# Stop stack while preserving volumes
docker compose stop

# Start again without rebuilding
docker compose start

# Run API tests manually
cd api && npm install && npm test
```

## Architecture & Layout

- `api/` — Fastify REST API, BullMQ worker, PostgreSQL migrations (`pgvector` + RLS), RBAC, and OpenTelemetry instrumentation
- `web/` — Next.js dashboard and contract management UI
- `embedding-service/` — Python gRPC embedding service
- `proto/` — gRPC service definitions
- `infra/` — Kubernetes manifests, Terraform configuration, Nginx, and OTel collector config
- `docs/` — Architecture notes (`docs/ARCHITECTURE.md`) and OpenAPI spec (`docs/openapi.yaml`)
