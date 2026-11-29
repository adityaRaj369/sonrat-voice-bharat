import type { VoiceRuntimeConfig } from "../lib/config.js";
import type { AIProvider } from "./types.js";
import { MockAIProvider } from "./mock-ai-session.js";
import { GeminiLiveProvider } from "./gemini-live-session.js";
import { logger } from "../lib/logger.js";

export function createAIProvider(config: VoiceRuntimeConfig): AIProvider {
  const useMock = config.MOCK_AI || config.AI_PROVIDER === "mock";

  if (useMock) {
    logger.info("Using MockAIProvider");
    return new MockAIProvider();
  }

  if (!config.GEMINI_API_KEY) {
    throw new Error(
      "Gemini is configured as the live AI provider but GEMINI_API_KEY is missing; refusing to use a mock provider",
    );
  }

  const fallbackModels = config.GEMINI_LIVE_FALLBACK_MODELS.split(",")
    .map((model) => model.trim())
    .filter(Boolean);
  logger.info(
    { model: config.GEMINI_LIVE_MODEL, fallbackModels },
    "Using GeminiLiveProvider",
  );
  return new GeminiLiveProvider(
    config.GEMINI_API_KEY!,
    config.GEMINI_LIVE_MODEL,
    fallbackModels,
  );
}

export class GeminiSessionManager {
  constructor(private readonly provider: AIProvider) {}

  createSession(
    ...args: Parameters<AIProvider["createSession"]>
  ): ReturnType<AIProvider["createSession"]> {
    return this.provider.createSession(...args);
  }

  closeSession(sessionId: string): Promise<void> {
    return this.provider.closeSession(sessionId);
  }
}
