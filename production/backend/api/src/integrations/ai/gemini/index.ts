export { GeminiClient } from "./client.js";
export {
  buildPromptFromDraft,
  configToPromptLayers,
  resolveFlowInstructions,
} from "./prompt-builder.js";

import { getConfig } from "@sonrat/config";
import type { AiProvider, AiSessionConfig } from "../types.js";
import { createMockAi } from "../mock.js";
import { GeminiClient } from "./client.js";

export function createAiProvider(): AiProvider {
  const config = getConfig();
  if (config.MOCK_AI || config.AI_PROVIDER === "mock") {
    return createMockAi();
  }

  if (!config.GEMINI_API_KEY) {
    throw new Error(
      "Gemini is configured as the live AI provider but GEMINI_API_KEY is missing; refusing to use a mock provider",
    );
  }

  const client = GeminiClient.fromConfig(config);
  return {
    name: "gemini",
    async buildSessionConfig(input: AiSessionConfig) {
      return {
        provider: "gemini",
        model: input.model ?? client.modelName,
        systemPrompt: input.systemPrompt,
        voiceId: input.voiceId,
        language: input.language,
        supportedLanguages: input.supportedLanguages,
        languageDetection: input.languageDetection,
        languageSwitching: input.languageSwitching,
      };
    },
    async validateCredentials() {
      return client.validateApiKey();
    },
  };
}
