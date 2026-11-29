import { describe, expect, it } from "vitest";
import {
  buildRuntimeInstructions,
  createInitialLanguageState,
} from "./runtime-context.js";
import { shouldAcceptDetectedLanguage } from "../sessions/call-session.js";

describe("production multilingual runtime", () => {
  it("does not reintroduce the removed opening language question", () => {
    const text = buildRuntimeInstructions({
      sessionId: "session",
      callId: "call",
      organizationId: "org",
      agentId: "agent",
      agentVersionId: "version",
      direction: "outbound",
      systemPrompt: "PLATFORM POLICY (IMMUTABLE)\nValidated production prompt",
      tools: [],
      supportedLanguages: ["en", "hi", "ta"],
      defaultLanguage: "en",
      language: createInitialLanguageState("en"),
      metadata: {},
    });
    expect(text).toContain("Do not ask an opening language-selection question");
    expect(text).not.toContain(
      "First ask the caller which language they prefer",
    );
  });

  it("asks the preferred language once for inbound customer support", () => {
    const text = buildRuntimeInstructions({
      sessionId: "session",
      callId: "call",
      organizationId: "org",
      agentId: "agent",
      agentVersionId: "version",
      direction: "inbound",
      systemPrompt: "PLATFORM POLICY (IMMUTABLE)\nValidated production prompt",
      tools: [],
      supportedLanguages: ["en", "hi", "ta"],
      defaultLanguage: "en",
      language: createInitialLanguageState("en"),
      metadata: { agentPurpose: "customer_service" },
    });
    expect(text).toContain("ask the caller's preferred language");
    expect(text).toContain("exactly once");
    expect(text).toContain("then ask what issue you can help with");
  });

  it("accepts meaningful supported speech but rejects acknowledgements and unsupported languages", () => {
    expect(
      shouldAcceptDetectedLanguage({
        text: "मुझे इस उत्पाद के बारे में जानकारी चाहिए",
        detectedLanguage: "hi-IN",
        currentLanguage: "en",
        supportedLanguages: ["en", "hi"],
        confidence: 0.9,
      }),
    ).toBe(true);
    expect(
      shouldAcceptDetectedLanguage({
        text: "haan",
        detectedLanguage: "hi",
        currentLanguage: "en",
        supportedLanguages: ["en", "hi"],
        confidence: 0.9,
      }),
    ).toBe(false);
    expect(
      shouldAcceptDetectedLanguage({
        text: "Quiero información sobre este producto",
        detectedLanguage: "es",
        currentLanguage: "en",
        supportedLanguages: ["en", "hi"],
        confidence: 0.95,
      }),
    ).toBe(false);
  });
});
