# Architecture and launch plan

The hackathon build is a static browser client served by a tiny Node HTTP server. Speech recognition and speech playback are browser capabilities; local JavaScript classifies the request and renders a ticket. This keeps the demo deterministic, free to run and safe to publish.

For production, the same UI can call Sonrat’s existing authenticated API. Provider credentials, persistent tickets, WhatsApp and telephony belong behind server-side services and must never be embedded in the public client. The production GCP environment is currently intentionally unlinked from billing and is not used by this demo.

## Future rollout

1. Pilot the local flow with small businesses.
2. Add server-side speech/LLM providers behind feature flags.
3. Add human handoff and audit logs.
4. Add WhatsApp templates and telephony only after response latency and routing are verified.
