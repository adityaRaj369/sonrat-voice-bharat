import {
  IMMUTABLE_GUARDRAILS,
  PROMPT_INTEGRITY_RULES,
  REQUIRED_PROMPT_MARKERS,
  SYSTEM_PROMPT_VERSION,
} from "./guardrails.js";

export interface ValidatedSystemPrompt {
  text: string;
  version: string;
  fingerprint: string;
}

function fingerprint(value: string): string {
  // Deterministic change detection, not a secret or authentication primitive.
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function validateSystemPrompt(text: string): ValidatedSystemPrompt {
  const normalized = text.trim();
  if (normalized.length < 1000) {
    throw new Error("System prompt is unexpectedly short; refusing runtime startup");
  }
  for (const marker of REQUIRED_PROMPT_MARKERS) {
    if (!normalized.includes(marker)) {
      throw new Error(`System prompt is missing required section: ${marker}`);
    }
  }
  for (const rule of IMMUTABLE_GUARDRAILS) {
    if (!normalized.includes(rule)) {
      throw new Error("System prompt is missing an immutable guardrail");
    }
  }
  if (!normalized.includes(PROMPT_INTEGRITY_RULES.trim())) {
    throw new Error("System prompt is missing the runtime integrity contract");
  }
  if (/-----BEGIN (?:PRIVATE KEY|RSA PRIVATE KEY)-----/.test(normalized)) {
    throw new Error("System prompt contains private-key material");
  }
  return {
    text: normalized,
    version: SYSTEM_PROMPT_VERSION,
    fingerprint: fingerprint(normalized),
  };
}
