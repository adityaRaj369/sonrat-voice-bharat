# Sonrat Backend

This folder is the independent Sonrat backend workspace.

- `api` contains the control-plane HTTP API.
- `voice-runtime` contains VoiceLink/WebSocket/Gemini real-time processing.
- `worker` contains asynchronous jobs and campaign processing.
- `database` contains Prisma schema and migrations.
- `shared` contains backend-safe domain contracts.
- `config` validates server-side configuration.

The frontend is not part of this workspace. Secrets must be provided through the
deployment secret manager or local ignored environment files; they must never be
placed in frontend code or committed to source control.
