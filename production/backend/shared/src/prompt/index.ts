import { buildValidatedSystemPrompt } from "../system-prompt/index.js";
import type { PromptLayers, RuntimePromptContext } from "./types.js";

export type { PromptLayers, RuntimePromptContext } from "./types.js";

export function buildAgentSystemPrompt(
  layers: PromptLayers,
  options?: { supportedLanguages?: string[]; defaultLanguage?: string },
): string {
  return buildValidatedSystemPrompt({
    layers,
    supportedLanguages: options?.supportedLanguages,
    defaultLanguage: options?.defaultLanguage,
  }).text;
}

export function buildAgentRuntimeContext(input: RuntimePromptContext) {
  const validated = buildValidatedSystemPrompt({
    layers: input.layers,
    supportedLanguages: input.supportedLanguages,
    defaultLanguage: input.defaultLanguage,
  });
  const systemPrompt = validated.text;
  if (!systemPrompt.includes(input.layers.agentName)) {
    throw new Error("Prompt generation failed validation");
  }
  if (!systemPrompt.includes("PLATFORM POLICY (IMMUTABLE)")) {
    throw new Error("Prompt generation missed immutable platform policy");
  }

  return {
    systemPrompt,
    promptVersion: validated.version,
    promptFingerprint: validated.fingerprint,
    supportedLanguages: input.supportedLanguages,
    defaultLanguage: input.defaultLanguage,
    voiceId: input.voiceId,
    enabledTools: input.enabledTools,
    organizationId: input.organizationId,
    agentId: input.agentId,
    agentVersionId: input.agentVersionId,
    callId: input.callId,
    campaignId: input.campaignId,
  };
}
