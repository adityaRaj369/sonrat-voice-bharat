# Sonrat deployment runbook

This is the execution order for the two isolated environments. Do not skip a
gate and do not create production services before QA is healthy.

## Fixed environment contract

| Environment | Project | Region | Artifact repository |
|---|---|---|---|
| QA | `sonrat-qa` | `asia-south1` | `sonrat-qa` |
| Production | `sonrat-prod` | `asia-south1` | `sonrat-prod` |

Each environment has its own buckets, secrets, Cloud Run services, logs, and
provider callbacks. The current cost-saving setup uses externally managed Neon
PostgreSQL and Upstash Redis credentials in both environments; isolate them
before production customer traffic to prevent QA data or sessions crossing
environment boundaries.

## Stage 0 — release freeze

1. Merge only reviewed code into `main`.
2. Cloud Build runs install, typecheck, tests, image builds, and vulnerability
   checks.
3. Images are tagged with the commit SHA. Never deploy `latest`.
4. The build creates a Cloud Deploy release but does not deploy production.

Frontend and backend remain separate pipelines. Each pipeline has QA and
production targets, with production promotion disabled until an operator
explicitly promotes the tested release.

## Stage 1 — QA runtime prerequisites

Create these before the first QA release:

- External Neon application database and non-superuser application account.
- Prisma migration job, run once per release before API traffic is enabled.
- External Upstash Redis instance.
- Runtime service account with only Secret Manager, Cloud SQL, Redis/network,
  and Cloud Storage permissions required by the services.
- QA secrets in Secret Manager.
- Private QA product-assets, recordings, and KYC buckets.

Required secret names:

```text
sonrat-qa-database-url
sonrat-qa-redis-url
sonrat-qa-auth-secret
sonrat-qa-internal-service-token
sonrat-qa-gemini-api-key
sonrat-qa-voicelink-username
sonrat-qa-voicelink-password
sonrat-qa-voicelink-callback-secret
sonrat-qa-whatsapp-webhook-verify-token
sonrat-qa-whatsapp-app-secret
```

The actual values must be entered in GCP Secret Manager, never committed to
Git or pasted into chat.

## Stage 2 — QA Cloud Run services

Deploy these services in `sonrat-qa`:

- `sonrat-web`
- `sonrat-api`
- `sonrat-worker`
- `sonrat-voice-runtime`

Bind the environment variables from `.env.example` to the correct service.
Disable all mocks:

```text
AI_PROVIDER=gemini
TELEPHONY_PROVIDER=voicelink
MOCK_AI=false
MOCK_TELEPHONY=false
DEMO_MODE=false
STORAGE_PROVIDER=gcs
```

The API, worker, and voice runtime use the same QA Redis and database but have
separate Cloud Run scaling settings. No service runs migrations on startup.

## Stage 3 — QA verification gate

Do not promote until all of these pass:

- registration creates one isolated organization;
- a second organization cannot read the first organization's data;
- KYC state is organization-specific;
- number provisioning and routing are organization-specific;
- inbound and outbound calls connect to the correct agent;
- two or more calls keep separate voice sessions;
- product lookup, orders, tickets, and agent tools work;
- WhatsApp inbound, outbound, templates, delivery failures, and retries work;
- product upload stores a private object and returns a signed URL;
- worker restart does not lose outbox jobs;
- database connections stay within the configured budget;
- logs and alerts identify failed calls and provider errors.

## Stage 4 — Production runtime

After QA approval, create the same isolated runtime in `sonrat-prod` with
production secrets and provider callbacks. Use a production-isolated Neon
database and Upstash Redis instance/plan, private buckets, backups, and
separate runtime service accounts.

## Stage 5 — Production traffic entry point

Create one HTTPS load balancer only after all Cloud Run services are healthy:

```text
/             -> sonrat-web
/api/*        -> sonrat-api
/webhooks/*   -> sonrat-api
/ws/*         -> sonrat-voice-runtime
```

The load balancer provides the public domain, TLS, health checks, and central
routing. Cloud Run provides service autoscaling. Voice runtime keeps one call
session on one runtime instance using Redis ownership and session affinity.

## Scaling controls

- API: horizontal scaling with bounded database connection pools.
- Worker: queue-based scaling; do not scale from HTTP traffic.
- Voice runtime: concurrency `1` per instance, Redis session ownership,
  provider-aware admission control.
- WhatsApp: outbox/worker delivery with idempotency and provider status updates.
- Per-organization concurrency limits prevent one customer from exhausting the
  entire platform.
- Cloud SQL connection budgets must be calculated before increasing max
  instances.

The requested call volume cannot be guaranteed by Cloud Run alone. VoiceLink,
Gemini, Meta, Redis, Cloud SQL, and regional GCP quotas must be increased and
validated with real load tests before launch.

## Rollback

Every release uses immutable image digests. If health checks, error rate,
latency, call setup, or message delivery regress, stop promotion and roll back
the Cloud Run revision. Database migrations must be backward-compatible so a
previous application revision can continue operating.
