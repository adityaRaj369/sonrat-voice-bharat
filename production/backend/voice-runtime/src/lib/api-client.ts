import { getVoiceConfig } from "./config.js";
import { childLogger } from "./logger.js";

const log = childLogger({ component: "api-client" });
// VoiceLink keeps the media socket open while the call session is resolved.
// The session route performs organization-scoped DB work and can be slower on
// a cold Neon connection. A short timeout caused the runtime to close a valid
// carrier stream before Gemini was even connected. Do one bounded request per
// provider call: retries here create duplicate bootstrap work and make the
// contention worse for concurrent callers.

export interface CallSessionBootstrap {
  callId: string;
  organizationId: string;
  agentId: string;
  agentVersionId: string;
  campaignId?: string | null;
  contactId?: string | null;
  direction: "inbound" | "outbound";
  systemPrompt: string;
  promptVersion: string;
  promptFingerprint: string;
  defaultLanguage: string;
  supportedLanguages: string[];
  languageDetection?: boolean;
  languageSwitching?: boolean;
  voiceId?: string;
  enabledTools: string[];
  agentName: string;
  companyName: string;
  agentPurpose:
    | "sales"
    | "lead_qualification"
    | "support"
    | "orders"
    | "customer_service"
    | "whatsapp"
    | "hybrid";
  openingInstruction: string;
  maxDurationSeconds?: number;
}

/**
 * Load the real published agent prompt for a call.
 * Provider metadata is intentionally small — always bootstrap the published agent from the API.
 */
export async function fetchCallSessionBootstrap(
  callId: string,
  input?: {
    callerPhone?: string;
    fromNumber?: string;
    toNumber?: string;
    provider?: "voicelink";
    organizationId?: string;
    providerCallId?: string;
  },
): Promise<CallSessionBootstrap> {
  const config = getVoiceConfig();
  const url = `${config.apiInternalBaseUrl.replace(/\/$/, "")}/voice/calls/${encodeURIComponent(callId)}/session`;

  let lastError: unknown;
  const attempt = 1;
  for (;;) {
    let retryableFailure = true;
    try {
      const res = await fetch(url, {
        method: "POST",
        signal: AbortSignal.timeout(config.VOICE_BOOTSTRAP_TIMEOUT_MS),
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${config.INTERNAL_SERVICE_TOKEN ?? config.AUTH_SECRET}`,
        },
        body: JSON.stringify({
          callerPhone: input?.callerPhone,
          fromNumber: input?.fromNumber,
          toNumber: input?.toNumber,
          provider: input?.provider,
          organizationId: input?.organizationId,
          providerCallId: input?.providerCallId,
        }),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        retryableFailure =
          res.status === 408 ||
          res.status === 409 ||
          res.status === 425 ||
          res.status === 429 ||
          res.status >= 500;
        lastError = new Error(
          `Session bootstrap failed (${res.status}): ${text.slice(0, 200)}`,
        );
        log[retryableFailure ? "error" : "error"](
          { callId, status: res.status, text: text.slice(0, 300), attempt },
          "session bootstrap failed",
        );
        throw lastError;
      } else {
        const data = (await res.json()) as CallSessionBootstrap;
        if (!data.systemPrompt || data.systemPrompt.length < 40) {
          retryableFailure = false;
          throw new Error("Session bootstrap returned an empty system prompt");
        }
        return data;
      }
    } catch (err) {
      lastError = err;
      log.error(
        {
          callId,
          attempt,
          timeoutMs: config.VOICE_BOOTSTRAP_TIMEOUT_MS,
          err: err instanceof Error ? err.message : String(err),
        },
        "session bootstrap failed; closing carrier stream",
      );
      throw lastError;
    }
  }
}

export async function transitionCall(
  callId: string,
  to: string,
  reason: string,
  payload?: Record<string, unknown>,
): Promise<void> {
  const config = getVoiceConfig();
  const url = `${config.apiInternalBaseUrl.replace(/\/$/, "")}/voice/calls/${encodeURIComponent(callId)}/transition`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.INTERNAL_SERVICE_TOKEN ?? config.AUTH_SECRET}`,
    },
    body: JSON.stringify({ to, reason, payload }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    log.warn(
      { callId, to, status: res.status, text: text.slice(0, 200) },
      "call transition failed",
    );
  }
}

export async function meterCallCredits(
  callId: string,
  elapsedSeconds: number,
): Promise<{ continueCall: boolean; reason?: string }> {
  const config = getVoiceConfig();
  const url = `${config.apiInternalBaseUrl.replace(/\/$/, "")}/voice/calls/${encodeURIComponent(callId)}/credits/heartbeat`;
  const res = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(8_000),
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.INTERNAL_SERVICE_TOKEN ?? config.AUTH_SECRET}`,
    },
    body: JSON.stringify({ elapsedSeconds }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Credit heartbeat failed (${res.status}): ${body.slice(0, 160)}`);
  }
  return (await res.json()) as { continueCall: boolean; reason?: string };
}

export async function recordConversationMessage(input: {
  callId: string;
  role: "user" | "assistant" | "tool" | "system";
  content: string;
  language?: string;
  explicitLanguagePreference?: boolean;
  persistLanguagePreference?: boolean;
  toolCallId?: string;
}): Promise<void> {
  const config = getVoiceConfig();
  const url = `${config.apiInternalBaseUrl.replace(/\/$/, "")}/voice/calls/${encodeURIComponent(input.callId)}/messages`;

  const res = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(8000),
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.INTERNAL_SERVICE_TOKEN ?? config.AUTH_SECRET}`,
    },
    body: JSON.stringify({
      role: input.role,
      content: input.content,
      language: input.language,
      explicitLanguagePreference: input.explicitLanguagePreference,
      persistLanguagePreference: input.persistLanguagePreference,
      toolCallId: input.toolCallId,
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    log.warn(
      { callId: input.callId, status: res.status, text: text.slice(0, 200) },
      "conversation message write failed",
    );
    throw new Error(`Conversation message write failed (${res.status})`);
  }
}

export async function uploadServerRecording(input: {
  callId: string;
  audio: Buffer;
  contentType: string;
  durationSeconds?: number;
}): Promise<void> {
  const config = getVoiceConfig();
  const url = `${config.apiInternalBaseUrl.replace(/\/$/, "")}/voice/calls/${encodeURIComponent(input.callId)}/recording`;

  const res = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(45000),
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.INTERNAL_SERVICE_TOKEN ?? config.AUTH_SECRET}`,
    },
    body: JSON.stringify({
      contentType: input.contentType,
      audioBase64: input.audio.toString("base64"),
      durationSeconds: input.durationSeconds,
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    log.warn(
      { callId: input.callId, status: res.status, text: text.slice(0, 200) },
      "server recording upload failed",
    );
    throw new Error(`Server recording upload failed (${res.status})`);
  }
}
