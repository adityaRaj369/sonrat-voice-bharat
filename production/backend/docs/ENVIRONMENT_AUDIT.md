# Sonrat environment and deployment audit

Audited against the current backend and frontend source on 2026-11-10.
Secret values are intentionally omitted.

## Runtime provider conclusion

The active telephony path is VoiceLink. The active AI path is Gemini. The
active storage implementations are local storage for development and GCS for
production. No executable backend adapter imports or calls Exotel.

The remaining Exotel occurrences are historical migration defaults, migration
backfill logic, and old research/specification documents. Those files must be
kept because migration history is immutable; deleting them would make fresh
database setup unsafe. Two stale frontend labels were changed to VoiceLink.

## Variables by responsibility

### Required in production

`NODE_ENV`, `DATABASE_URL`, `REDIS_URL`, `AUTH_SECRET`,
`INTERNAL_SERVICE_TOKEN`, `AI_PROVIDER`, `GEMINI_API_KEY`,
`TELEPHONY_PROVIDER`, `DEFAULT_ORG_TELEPHONY_PROVIDER`, `MOCK_AI`,
`MOCK_TELEPHONY`, `DEMO_MODE`, `CORS_ORIGINS`, `PUBLIC_APP_URL`,
`API_BASE_URL`, `API_INTERNAL_BASE_URL`, `VOICE_RUNTIME_URL`,
`VOICELINK_ENABLED`, `VOICELINK_CALLING_ENABLED`, `VOICELINK_USERNAME`,
`VOICELINK_PASSWORD`, `VOICELINK_CALLBACK_SECRET`,
`VOICELINK_PUBLIC_VOICE_URL`, `VOICELINK_PUBLIC_API_URL`,
`VOICELINK_API_BASE_URL`, `STORAGE_PROVIDER=gcs`,
`OBJECT_STORAGE_BUCKET`, `GCS_PROJECT_ID`, and the database/voice/worker
settings from `.env.example`.

### Required only when the feature is enabled

- Email verification: `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM`.
- WhatsApp webhooks: `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`.
- WhatsApp default templates: `WHATSAPP_ORDER_UPDATE_TEMPLATE`,
  `WHATSAPP_TICKET_UPDATE_TEMPLATE`, `WHATSAPP_GENERIC_TEMPLATE`.
- OAuth: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
  `GOOGLE_OAUTH_REDIRECT_URL`.

WhatsApp organization tokens are entered per organization and encrypted in the
application database; they must not be placed in frontend `NEXT_PUBLIC_*`
variables.

### Local-only or environment-specific

`API_PORT`, `VOICE_RUNTIME_PORT`, `API_PROXY_ORIGIN`,
`LOCAL_STORAGE_PATH`, localhost `DATABASE_URL`/`REDIS_URL`, and local
`CORS_ORIGINS` are development values. QA may use temporary public callback
URLs for testing, but production VoiceLink callbacks must use stable HTTPS/WSS
URLs behind the production entry point.

The frontend only exposes `NEXT_PUBLIC_API_BASE_URL` to the browser. The
browser must use relative `/api` routes when the production web proxy or load
balancer is serving the API; secrets must never be prefixed with
`NEXT_PUBLIC_`.

## Deployment requirements still needed

1. Create each production secret in GCP Secret Manager and grant only the
   relevant Cloud Run service account access.
2. Set production values, not the local `.env.local`, on API, worker, and
   voice-runtime Cloud Run services.
3. Configure Cloud SQL application user/database, migrations, backups/PITR,
   HA/private networking, and a connection budget compatible with the maximum
   Cloud Run instance counts.
4. Configure managed Redis and verify that API, worker, and voice-runtime use
   the same production instance.
5. Configure the private GCS assets bucket and service-account IAM; do not make
   product, recording, or KYC objects public.
6. Configure stable VoiceLink callback endpoints and verify inbound, outbound,
   webhook, and WSS routes from outside the cluster.
7. Keep QA and production Cloud Deploy targets approval-gated. Promote the
   exact tested image digest; never rebuild different source for production.
8. Add the HTTPS load balancer only after all Cloud Run services are healthy,
   with `/`, `/api/*`, `/webhooks/*`, and `/ws/*` routed to the correct
   service.

## Deployment configuration warning

The current Cloud Build and Skaffold files use the QA Artifact Registry image
name as the immutable image identity for both targets. This is valid only if
the production Cloud Run service account is explicitly granted Artifact
Registry read access in the QA project. If production artifacts must live in
the production project instead, the pipeline needs an explicit copy/promote
step and matching image substitutions before the first release. Do not change
this implicitly during deployment.

## What is not proven by this audit

This audit proves configuration wiring and provider selection; it does not
prove VoiceLink capacity, Gemini quota, Meta account status, Cloud SQL limits,
or production call quality. Those require QA smoke tests and controlled load
tests with real provider accounts before launch.
