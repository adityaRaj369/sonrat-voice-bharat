import { describe, expect, it } from "vitest";
import {
  IMMUTABLE_GUARDRAILS,
  PROMPT_INTEGRITY_RULES,
  REQUIRED_PROMPT_MARKERS,
} from "./guardrails.js";
import { validateSystemPrompt } from "./validation.js";

function validPrompt(): string {
  return [
    ...REQUIRED_PROMPT_MARKERS,
    ...IMMUTABLE_GUARDRAILS,
    PROMPT_INTEGRITY_RULES,
    "A published Sonrat agent configuration with company context and tools.",
    "x".repeat(1200),
  ].join("\n");
}

describe("system prompt validation", () => {
  it("accepts a complete prompt and produces trace metadata", () => {
    const result = validateSystemPrompt(validPrompt());
    expect(result.text.length).toBeGreaterThan(1000);
    expect(result.version).toMatch(/^2026-/);
    expect(result.fingerprint).toMatch(/^[0-9a-f]{8}$/);
  });

  it("fails closed for incomplete prompts", () => {
    expect(() => validateSystemPrompt("You are a helpful assistant."))
      .toThrow("System prompt is unexpectedly short");
  });

  it("rejects private key material", () => {
    expect(() => validateSystemPrompt(`${validPrompt()}\n-----BEGIN PRIVATE KEY-----`))
      .toThrow("private-key material");
  });
});
