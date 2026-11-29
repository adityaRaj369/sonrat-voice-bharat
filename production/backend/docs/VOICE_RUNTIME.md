# Voice Runtime

Service: `apps/voice-runtime` (default port `4100`)

The runtime is the VoiceLink media bridge for Sonrat. It normalizes the
provider audio stream, connects it to Gemini Live, executes organization-
scoped tools through the backend, and persists call-session events.

## Endpoints

- `GET /health`
- `GET /ready`
- `WS /ws/voicelink` — VoiceLink bidirectional media
- `WS /ws/session` — internal/test sessions
- `POST /sessions` — create runtime session for a call

## Audio flow

VoiceLink media is decoded into PCM16 for the internal pipeline and encoded
back to the negotiated provider format. The pipeline keeps chunks small and
does not buffer multiple seconds of audio. Barge-in clears the outbound queue,
stops the current Gemini generation, and returns to listening.

## Prompt and security layers

The runtime builds context using the server-side prompt builder:

1. Immutable platform policy
2. Organization, agent, and published version configuration
3. Campaign and customer context
4. Organization-scoped tools
5. Live conversation state

The runtime validates the organization, DID, agent, and provider call ID before
opening a live session. Provider credentials and prompts remain server-side.

## Providers

```bash
AI_PROVIDER=gemini|mock
TELEPHONY_PROVIDER=voicelink|mock
MOCK_AI=true|false
MOCK_TELEPHONY=true|false
```

Production refuses mock modes.

## VoiceLink setup

1. Configure the VoiceLink API credentials in the backend/runtime secret store.
2. Create or select the organization's VoiceLink WebSocket bot.
3. Set its WSS URL to `wss://<public-host>/ws/voicelink` and its webhook URL
   to `https://<public-host>/webhooks/voicelink`.
4. Route the organization's inbound and outbound DID to that bot.
5. Set `TELEPHONY_PROVIDER=voicelink` and `MOCK_TELEPHONY=false`.

## Gemini setup

1. Configure the Google AI / Vertex credentials.
2. Set `GEMINI_API_KEY` and `GEMINI_LIVE_MODEL`.
3. Set `AI_PROVIDER=gemini` and `MOCK_AI=false`.
