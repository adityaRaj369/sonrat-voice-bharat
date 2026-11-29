import type { PromptLayers } from "@sonrat/shared/prompt";

export interface LanguageHistoryEntry {
  language: string;
  detectedAt: string;
  confidence?: number;
  source: "initial" | "detection" | "switch" | "manual";
}

export interface LanguageState {
  conversationLanguage: string;
  detectedLanguage: string | null;
  languageHistory: LanguageHistoryEntry[];
}

export interface RuntimeSessionContext {
  sessionId: string;
  callId: string;
  organizationId: string;
  agentId: string;
  agentVersionId: string;
  campaignId?: string;
  contactId?: string;
  direction: "inbound" | "outbound";
  systemPrompt: string;
  promptLayers?: Partial<PromptLayers>;
  tools: Array<{
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  }>;
  supportedLanguages: string[];
  defaultLanguage: string;
  language: LanguageState;
  metadata: Record<string, unknown>;
}

export function createInitialLanguageState(
  defaultLanguage: string,
): LanguageState {
  return {
    conversationLanguage: defaultLanguage,
    detectedLanguage: null,
    languageHistory: [
      {
        language: defaultLanguage,
        detectedAt: new Date().toISOString(),
        source: "initial",
      },
    ],
  };
}

export function recordLanguageDetection(
  state: LanguageState,
  language: string,
  confidence?: number,
): LanguageState {
  const switched = state.conversationLanguage !== language;
  const entry: LanguageHistoryEntry = {
    language,
    detectedAt: new Date().toISOString(),
    confidence,
    source: switched ? "switch" : "detection",
  };
  return {
    conversationLanguage: language,
    detectedLanguage: language,
    languageHistory: [...state.languageHistory, entry],
  };
}

export function buildRuntimeInstructions(ctx: RuntimeSessionContext): string {
  const supportLanguageOpening = ctx.direction === "inbound";
  return [
    ctx.systemPrompt,
    "",
    "RUNTIME CONTEXT",
    `Call ID: ${ctx.callId}`,
    `Direction: ${ctx.direction}`,
    `Conversation language: ${ctx.language.conversationLanguage}`,
    `Supported languages: ${ctx.supportedLanguages.join(", ")}`,
    ctx.metadata.languageSwitching === false ? "Keep the selected language for the rest of the call." : "Honor explicit supported-language changes without restarting the current task.",
    ...(supportLanguageOpening
      ? [
          "INBOUND SUPPORT POLICY (OVERRIDES SALES INSTRUCTIONS): This call is customer support. Resolve the caller's issue, answer requested questions, and assist with existing orders or tickets. Never initiate a sales pitch, lead qualification, promotion, upsell, or sales-agent handoff.",
        ]
      : []),
    supportLanguageOpening
      ? `Start in ${ctx.defaultLanguage}. This is an inbound customer-support call: after the company introduction, ask the caller's preferred language from the supported list exactly once, wait for the answer, and then ask what issue you can help with. Continue in the selected language. Switch later only if runtime switching is enabled.`
      : `Start in ${ctx.defaultLanguage}. Do not ask an opening language-selection question. Follow runtime language settings (detection=${ctx.metadata.languageDetection !== false}, switching=${ctx.metadata.languageSwitching !== false}); a product name, short acknowledgement, background speech, or transcript artifact must not. Speak only a language in the supported list. If the caller uses an unsupported language, explain briefly and ask them to use a supported language.`,
  ].join("\n");
}
