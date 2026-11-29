import { agentConfigSchema, type AgentConfig } from "./index.js";
import {
  defaultToolsForPurpose,
  runtimeToolsForPurpose,
} from "./agent-defaults.js";

/** Telephone inbound calls always serve support, regardless of saved sales defaults. */
export function inboundSupportConfig(value: unknown): AgentConfig {
  const config = agentConfigSchema.parse(value);
  const permitted = config.languages.supportedLanguages.filter(
    (language) => !/^es(?:[-_]|$)/i.test(language),
  );
  const defaultLanguage = /^es(?:[-_]|$)/i.test(
    config.languages.defaultLanguage,
  )
    ? permitted[0] ?? "en"
    : config.languages.defaultLanguage;
  const configured = runtimeToolsForPurpose(config);
  const supportTools = defaultToolsForPurpose("customer_service");
  const legacySales =
    !config.general.purposes && config.general.purpose === "sales";
  return {
    ...config,
    general: {
      ...config.general,
      flowId:
        config.general.purpose === "sales" ||
        config.general.purpose === "lead_qualification"
          ? null
          : config.general.flowId,
      purpose: "customer_service",
      purposes: ["customer_service"],
      role: "Customer support representative",
      routing: {
        description: "",
        agentIds: [],
        maxHandoffs: 1,
        ...config.general.routing,
        enabled: false,
      },
    },
    tools: {
      ...config.tools,
      enabledTools: supportTools.filter(
        (tool) =>
          configured.includes(tool) ||
          (legacySales && (tool === "get_ticket" || tool === "create_ticket")),
      ),
    },
    questions:
      config.general.purpose === "sales" ||
      config.general.purpose === "lead_qualification"
        ? []
        : config.questions,
    sales: {
      primaryObjective:
        "Resolve the customer's support issue accurately and promptly. Never initiate sales or upselling.",
      secondaryObjectives: [],
      qualificationQuestions: [],
      discoveryQuestions: [],
      offers: [],
      objectionHandling: [],
      closingBehavior:
        "Ask whether the support issue is resolved, then close politely.",
      leadQualificationRules: [],
    },
    knowledge: { ...config.knowledge, salesInformation: [] },
    languages: {
      ...config.languages,
      supportedLanguages: [...new Set([defaultLanguage, ...permitted])],
      defaultLanguage,
      fallbackLanguage: defaultLanguage,
      languageDetection: false,
    },
    voice: { ...config.voice, language: defaultLanguage },
  };
}
