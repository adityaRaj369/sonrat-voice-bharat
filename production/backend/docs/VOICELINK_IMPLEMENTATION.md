# VoiceLink reseller implementation

The integration is additive and must be migrated and deployed before live calling is enabled.

## Approved operating model

Sonrat owns one VoiceLink reseller account whose credentials stay server-side in AWS Secrets Manager. Each Sonrat organisation receives a distinct VoiceLink client record, completes its own KYC, receives its own DID, and can access only its own numbers, calls, balance and usage.

Before Sonrat creates the client, an authorised organisation user accepts the calling terms and confirms responsibility for consent, DLT compliance, recipients, call lists and content. Sonrat retains the acceptance version, actor and timestamp. The super-admin can suspend an organisation immediately; suspension pauses its scheduled/running campaigns and disables its VoiceLink numbers. Resume does not silently reactivate numbers.

## Implemented

- Server-only reseller authentication with sanitized provider errors and no mutation retries.
- Idempotent organisation-client creation with a durable operation record.
- Organisation-scoped KYC details, PAN, GST, DigiLocker initiation, document forwarding and status sync.
- No local persistence of raw PAN/Aadhaar values, KYC documents or provider tokens.
- Organisation-scoped DID inventory, reservation, reviewed price confirmation, purchase, mapping, bot creation and AI-agent routing.
- Dedicated VoiceLink WebSocket media gateway, G.711 A-law conversion, inbound bootstrap and outbound queue integration.
- Authenticated lifecycle callbacks, terminal-state protection, cost reconciliation and administrator replay.
- Per-organisation balance, calling usage, number cost and finalized call-cost reporting; admin pagination and CSV export.
- Deployment prechecks, additive migration, immutable rollback metadata and application-container rollback script.

## Provider limitations that remain explicit

- VoiceLink has not supplied a supported reseller-client payment checkout API. The dashboard therefore does not show a fake checkout. It can show the client wallet/balance and usage; reseller funding or customer billing must follow a separately approved payment process.
- The discovered API does not include the final live-photo/signature/agreement submission contract. The implemented KYC steps are real, but production KYC completion must be tested against a new client and any missing provider step must be confirmed by VoiceLink.
- Provider cancellation, transfer and active hangup contracts still require live confirmation. Unsupported actions fail explicitly.
- Number purchases and live calls are protected by feature flags and must remain disabled until a capped test account and public HTTPS/WSS callbacks are ready.
- Organisation provider selection is persisted separately from the global feature flags. Existing organisations remain on their stored provider while new organisations use `DEFAULT_ORG_TELEPHONY_PROVIDER`.

## Required production configuration

Store these in AWS Secrets Manager, never in public frontend variables:

- `VOICELINK_ENABLED=true`
- `VOICELINK_USERNAME` and `VOICELINK_PASSWORD` for Sonrat's reseller account
- `VOICELINK_CALLBACK_SECRET` (32+ random characters)
- `VOICELINK_PUBLIC_VOICE_URL` and `VOICELINK_PUBLIC_API_URL`

For the later live cutover also set `VOICELINK_CALLING_ENABLED=true`, `TELEPHONY_PROVIDER=voicelink`, and `MOCK_TELEPHONY=false`. Configuration validation rejects incomplete live settings.

The public edge proxy is part of the calling setup. `VOICELINK_PUBLIC_VOICE_URL`
must route `/ws/voicelink` to `voice-runtime:4100` with websocket upgrade
headers, and `VOICELINK_PUBLIC_API_URL` must route `/webhooks/voicelink` to
`api:4000`. A normal `/` proxy to the web application is not sufficient. A
reference Nginx configuration is provided at
`deploy/nginx/sonrat.conf.example`.

## Verification and release gate

Automated tests use provider doubles and do not prove live telephony. Before any push:

1. Apply the additive migration to an isolated PostgreSQL database.
2. Create two test organisations and prove client/KYC/number/call isolation.
3. Complete one capped real KYC and DID purchase after VoiceLink confirms all missing contracts.
4. Test one consenting inbound and outbound call, callback authentication, recording behavior, usage cost and emergency suspension.
5. Record the currently deployed commit/image digests and secret version.
6. Push only after explicit approval, monitor auto-deployment, and run the agreed smoke tests.

Rollback restores the previous application images and secret file. It does not reverse provider purchases, completed calls, KYC, or the additive database migration. Provider records must be preserved for audit and reconciliation.
