# GCP shutdown, recovery, and INR 20,000 production ceiling

## Emergency shutdown state — 22 November 2026

Billing was disabled in the Google Cloud Billing console for every project that
was linked to the `sonrat` billing account:

- `sonrat-prod`
- `sonrat-qa`
- `sonrat-512419`
- `gen-lang-client-0147414419`
- `project-2a654fac-ce50-46e4-977`

The console was verified to show **There are no projects linked to this billing
account**. This blocks new billable GCP activity and stops billable services.
Charges already incurred but not yet reported can still appear later. Google
also warns that billable resources may eventually be deleted while billing is
disabled.

This does not stop vendors outside GCP. Neon, Upstash, VoiceLink, Meta,
Cashfree, Resend, domain registrars, and other providers must be checked in
their own dashboards.

## Why the unlaunched environment cost too much

Gross usage from 1–21 November was INR 27,195.41 and Google forecast INR
47,800.71 for the month. The largest measured services were:

| Service | 21-day usage |
| --- | ---: |
| Cloud Run | INR 11,415.15 |
| Cloud SQL | INR 6,996.60 |
| Memorystore Redis | INR 3,701.05 |
| Cloud Deploy | INR 1,904.60 |
| Networking | INR 1,129.80 |
| Compute Engine | INR 1,000.92 |
| Secret Manager | INR 724.74 |

The deployment contract already uses external Neon and Upstash. Cloud SQL and
Memorystore were therefore duplicate/legacy fixed-cost resources unless a live
secret audit proves otherwise. Cloud Run also kept production and QA instances
warm without customer traffic. Credits made the net bill look like zero and the
INR 22,000 alert-only budget did not act as a cap.

## Mandatory monthly production budget

The hard planning ceiling is INR 20,000, split as follows:

| Category | Maximum |
| --- | ---: |
| Idle/base GCP platform | INR 12,000 |
| Traffic and model usage headroom | INR 8,000 |
| Total | **INR 20,000** |

This is a platform ceiling, not an unlimited-usage promise. Customer voice
minutes must remain credit-metered and stopped at zero balance. If connected
minutes grow, customer top-ups must fund the additional model and carrier cost.

Cost-safe production scaling is stored in
`config/gcp-production-cost-policy.json`:

- voice runtime: keep `min=1`, instance-based CPU, and the proven voice
  configuration; this is the only latency-critical warm service;
- worker: `min=1` until Pub/Sub pull processing is converted to push/HTTP;
- API: request-based billing with `min=0`;
- web: request-based billing with `min=0`;
- QA: billing disabled except during a time-boxed test;
- never keep tagged/retired revisions warm.

## Blockers that must exist before billing is restored

Do not relink a project merely to inspect it. Relinking can restart every
billable resource in that project.

1. Approve a real monthly cash budget.
2. Create project-and-service spend caps before enabling normal traffic:
   - production Cloud Run: INR 8,000;
   - production Vertex AI/Gemini: INR 5,000;
   - use lower QA caps and keep QA disabled when not testing.
3. Keep the existing alert budget, but do not treat it as a cap.
4. Confirm production `DATABASE_URL` points to isolated Neon and `REDIS_URL`
   points to isolated Upstash.
5. Immediately stop/delete legacy Cloud SQL and Memorystore after a verified
   export or snapshot. Do not run both external and GCP databases/caches.
6. Remove unused Serverless VPC Access connectors after the legacy private
   resources are gone.
7. Remove old tagged Cloud Run revisions with revision-level minimum instances.
8. Keep only required Secret Manager versions and rollback versions.
9. Replace four always-active Cloud Deploy pipelines with direct, approval-gated
   Cloud Build/Cloud Run releases, or activate pipelines only in release months.
10. Verify Cashfree credit enforcement is `ENFORCE` for every paying customer.
11. Do not offer unmetered WhatsApp AI usage until a WhatsApp credit rate and
    organization-level hard quota exist.
12. Review gross cost daily for the first seven days and stop the environment
    if projected monthly gross cost exceeds INR 20,000.

## Recovery sequence

1. Confirm this repository and `sonrat-client` are the intended release SHAs.
2. Confirm Neon and Upstash data, credentials, and environment isolation.
3. Prefer a clean, lean production project. If reusing `sonrat-prod`, plan a
   short maintenance window because relinking billing can restart legacy
   resources before they are removed.
4. Relink **production only**. Leave QA and all unrelated projects unlinked.
5. Remove legacy Cloud SQL, Memorystore, VPC connectors, and retired warm
   revisions before opening customer traffic.
6. Create and verify spend caps.
7. Deploy API, worker, web, and voice using immutable image digests.
8. Run migrations once.
9. Start with:

   ```bash
   ALLOW_GCP_RESTART=YES ./scripts/gcp-env.sh up prod
   ```

   The explicit environment variable prevents an accidental restart and the
   script restores both minimum and maximum scaling. The earlier script only
   restored minimum scaling after shutdown and could leave `max=0` behind.
10. Verify voice greeting, language selection, inbound support routing,
    WebSocket stability, credit heartbeat, WhatsApp webhook, and delivery.
11. Watch gross billing, not net-after-credit billing.
12. Enable QA only for a scheduled test, then run:

    ```bash
    ./scripts/gcp-env.sh down qa
    ```

## Emergency stop

Cloud Run-only stop:

```bash
./scripts/gcp-env.sh down both
```

For the strongest GCP block, disable billing for every linked project in
Billing > Account management and verify the linked-project table is empty. A
Cloud Run scale-to-zero action alone does not stop Cloud SQL, Memorystore,
storage, secrets, networking, or other fixed charges.
