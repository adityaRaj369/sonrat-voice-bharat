# Sonrat system prompt

This folder is the single control point for the rules that protect every AI call.

The browser does not create, edit, or send this prompt. The API builds it from the
published agent configuration, validates it, and sends it to the authenticated
voice runtime during call bootstrap. The runtime refuses to start Gemini when the
prompt is missing, too short, or missing its immutable policy marker.

## What the files do

- `guardrails.ts`: versioned non-negotiable rules and the runtime integrity contract.
- `validation.ts`: fail-closed validation and a deterministic fingerprint for logs.
- `index.ts`: the only validated prompt builder used by backend code.

The older `prompt/` folder contains the composable policy sections. It is a backend
subpath now; it is no longer exported from the shared package root, so client code
cannot accidentally import the system prompt through its normal shared import.

## Runtime path

1. A published agent is loaded with the current organization and agent version.
2. The API composes the policy sections, business configuration, tools, and flow.
3. `buildValidatedSystemPrompt()` checks all required sections and guardrails.
4. The API returns the prompt plus version and fingerprint over the authenticated
   internal bootstrap endpoint.
5. The voice runtime validates those fields before creating a Gemini session.
6. Gemini receives the result as `systemInstruction`; there is no generic fallback.

Call-session metadata records the version and fingerprint so a production incident
can prove which prompt was used. The fingerprint is for change detection, not a
secret or an authentication mechanism.

Do not put credentials, private keys, customer data, or provider secrets in this
folder. Customer and organization authorization remains enforced by backend tool
handlers and database organization scoping; prompt text is not a security boundary
by itself.
