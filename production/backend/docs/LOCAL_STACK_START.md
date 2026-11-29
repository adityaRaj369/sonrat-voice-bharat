# Start the local Sonrat voice stack

From the backend repository:

```bash
pnpm start:local
```

This command starts the separated frontend, API, worker, voice runtime, and (when `ngrok` is installed) the configured VoiceLink media tunnel. It only clears listeners on ports 3000, 4000, 4100, and 4040, waits for the three local health endpoints, and prints the URLs. Press `Ctrl-C` to stop the stack.

Logs are written to `.local-logs/`:

- `backend.log` — API, worker, and voice runtime
- `frontend.log` — Next.js client
- `ngrok.log` — public media tunnel

To run without a public tunnel:

```bash
START_SONRAT_TUNNEL=0 pnpm start:local
```

The local environment must have `AI_PROVIDER=gemini`, `MOCK_AI=false`, `TELEPHONY_PROVIDER=voicelink`, `MOCK_TELEPHONY=false`, and a valid HTTPS VoiceLink callback URL when testing real calls.
