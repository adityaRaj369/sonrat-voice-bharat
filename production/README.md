# Complete Sonrat source

This directory contains a sanitized snapshot of the Sonrat application source used to build the hackathon prototype:

- `backend/` contains the API, voice runtime, worker, database, shared contracts, configuration and deployment manifests.
- `client/` contains the Next.js dashboard and frontend packages.

The root `docker compose up --build` command starts the self-contained hackathon demo. Production integrations such as Gemini, VoiceLink, WhatsApp, Neon, Upstash and GCP are intentionally not started by that command and require secrets managed outside source control.

Files matching local environment and credential patterns were excluded from this public snapshot. Do not add real credentials to this repository.
