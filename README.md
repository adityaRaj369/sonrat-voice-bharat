# Sonrat — Voice Support for Bharat

Sonrat is a voice-first customer-support prototype for India’s small businesses. A customer can speak in English, Hindi or Hinglish; Sonrat replies in the selected language and turns the conversation into a structured support ticket.

## Run with one command

Requirements: Docker Desktop with Compose.

```bash
docker compose up --build
```

Open http://localhost:3000. No API keys, accounts, cloud services or `.env` file are required. The demo uses browser speech recognition and deterministic local intent handling; type in the text box if speech recognition is unavailable.

## Core demo flow

1. Select English, हिन्दी or Hinglish.
2. Tap **Tap to speak** and say: “My order is late and I need help.”
3. Sonrat replies in the selected language.
4. The support ticket appears with issue type, customer statement and next action.

This repository is intentionally a self-contained hackathon prototype. It does not contain production credentials or connect to Sonrat’s disabled GCP infrastructure.

## Full Sonrat source

The complete sanitized application source is included for review under:

- `production/backend` - API, voice runtime, worker, database, shared contracts and deployment source.
- `production/client` - Next.js dashboard and frontend packages.

The root Docker Compose command intentionally starts the deterministic hackathon demo so judges can run it without external accounts or secret keys. The production source remains available for architecture review and future deployment; its provider integrations require the appropriate runtime secrets and are not enabled by the root demo.

## Submission materials

- [Demo script](docs/DEMO_SCRIPT.md)
- [Pitch deck copy](docs/PITCH_CONTENT.md)
- [Architecture and launch plan](docs/ARCHITECTURE.md)

## Wispr Flow

The hackathon permits participants to use any editor or AI tool. Wispr Flow integration is not required for this prototype. Sonrat is presented as a voice-first product; the app’s browser voice interaction works without a proprietary API key.
