import { assembleSystemPrompt } from "../prompt/assembly/assemble-system-prompt.js";
import {
  IMMUTABLE_GUARDRAILS,
  PROMPT_INTEGRITY_RULES,
  SYSTEM_PROMPT_VERSION,
} from "./guardrails.js";
import { validateSystemPrompt, type ValidatedSystemPrompt } from "./validation.js";
import { operatingManual } from "./operating-manual.js";
import type { PromptLayers } from "../prompt/types.js";

export type { ValidatedSystemPrompt } from "./validation.js";
export { validateSystemPrompt, IMMUTABLE_GUARDRAILS, PROMPT_INTEGRITY_RULES, SYSTEM_PROMPT_VERSION };

export function buildValidatedSystemPrompt(input: {
  layers: PromptLayers;
  supportedLanguages?: string[];
  defaultLanguage?: string;
}): ValidatedSystemPrompt {
  const base = assembleSystemPrompt(input);
  const text = `${base}\n\n${operatingManual(input.layers.workflows).trim()}\n\n${PROMPT_INTEGRITY_RULES.trim()}`;
  return validateSystemPrompt(text);
}
