# Sonrat GCP environment contract

Sonrat has two isolated environments. Never share a database, Redis instance,
storage bucket, or Secret Manager secret between them.

PostgreSQL connections are bounded per process with
`DATABASE_CONNECTION_LIMIT` and wait for a bounded period using
`DATABASE_POOL_TIMEOUT_SECONDS`. Set the sum of connection limits across all
API, worker, and migration replicas below the managed database connection
limit; autoscaling without this budget can exhaust the database even when CPU
is healthy.

## Required projects

| Environment | Project | Region |
|---|---|---|
| QA | `sonrat-qa` | `asia-south1` |
| Production | `sonrat-prod` | `asia-south1` |

## Required storage buckets

- `sonrat-qa-product-assets`
- `sonrat-prod-product-assets`
- `sonrat-qa-voice-recordings`
- `sonrat-prod-voice-recordings`
- `sonrat-qa-kyc`
- `sonrat-prod-kyc`

All buckets must use uniform bucket-level access and public-access prevention.
Product images are stored under:

```text
organizations/<organizationId>/products/<productId>/<uuid>.<extension>
```

The database stores only the object key. The API returns a short-lived signed
URL when a browser, AI tool, or WhatsApp delivery needs the image.

## Runtime configuration

```env
STORAGE_PROVIDER=gcs
OBJECT_STORAGE_BUCKET=<environment-product-assets-bucket>
GCS_PROJECT_ID=<environment-project-id>
```

Live voice sessions are pinned to the runtime that owns their WebSocket. Each
runtime uses Redis ownership records with a 45-second lease and 15-second
heartbeats. Configure the same managed Redis instance for every replica in an
environment; do not use localhost in production. The lease prevents duplicate
Gemini sessions when provider start/reconnect events race, and it expires after
a crashed instance so a later reconnect can recover safely.

```env
REDIS_URL=<environment-managed-redis-url>
VOICE_SESSION_REGISTRY_MODE=redis
VOICE_SESSION_TTL_SECONDS=45
VOICE_SESSION_HEARTBEAT_SECONDS=15
VOICE_RUNTIME_INSTANCE_ID=<stable-instance-or-pod-id>
```

Production must fail to boot if the GCS bucket or project is missing. This is
intentional: silently falling back to local disk would lose files after a
container restart.

## Deployment gates

1. Build and typecheck frontend and backend.
2. Run unit tests.
3. Apply Prisma migrations once through a dedicated migration job.
4. Deploy QA.
5. Test authentication, organization isolation, calls, WhatsApp, product
   upload, image retrieval, and agent tools.
6. Run load tests and inspect database/queue/provider saturation.
7. Require manual approval.
8. Deploy production canary.
9. Verify health, error rate, latency, and call setup rate.
10. Continue rollout or roll back.

No application replica should run database migrations on startup.
