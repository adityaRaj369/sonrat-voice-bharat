import {
  agentConfigSchema,
  defaultSupportedLanguages,
  type AgentConfig,
} from "./index.js";
import type { ToolName } from "../tools/index.js";
import { hasAgentCapability } from "./agent-capabilities.js";

export function defaultToolsForPurpose(
  purpose: AgentConfig["general"]["purpose"],
): ToolName[] {
  const common: ToolName[] = [
    "get_customer",
    "update_customer",
    "send_whatsapp",
    "end_call",
  ];
  const tools = new Set<ToolName>(common);
  if (hasAgentCapability(purpose, "support")) {
    tools.add("create_ticket");
    tools.add("get_ticket");
  }
  if (hasAgentCapability(purpose, "commerce")) {
    tools.add("get_product");
    tools.add("search_products");
    tools.add("add_to_cart");
    tools.add("remove_from_cart");
    tools.add("get_cart");
    tools.add("confirm_order");
    tools.add("cancel_order");
    tools.add("get_order_status");
  }
  if (
    hasAgentCapability(purpose, "sales") ||
    hasAgentCapability(purpose, "lead_qualification")
  ) {
    tools.add("create_lead");
    tools.add("schedule_callback");
    tools.add("mark_do_not_call");
    tools.add("record_answer");
  }
  return Array.from(tools);
}

/**
 * Keep older published versions operational when their tools array predates
 * the current purpose defaults. Explicit tools are preserved and defaults are
 * added so the runtime and API enforce the same capability set.
 */
export function runtimeToolsForPurpose(
  config: Pick<AgentConfig, "general" | "tools">,
): ToolName[] {
  const purposes = config.general.purposes ?? [config.general.purpose];
  const allowed = new Set(purposes.flatMap(defaultToolsForPurpose));
  if (config.general.routing?.enabled) allowed.add("route_to_agent");
  // Modern multi-purpose configurations have explicit capability toggles.
  if (config.general.purposes) {
    return Array.from(
      new Set<ToolName>([
        // Messaging is a channel-level capability, not a sales/support
        // capability. Keep it available for every published multi-purpose
        // agent so a voice call can send a consented order, ticket, or
        // follow-up message even when the saved config predates this tool.
        "send_whatsapp",
        "end_call",
        ...config.tools.enabledTools.filter((tool) => allowed.has(tool)),
        ...(config.general.routing?.enabled ? ["route_to_agent" as const] : []),
      ]),
    );
  }
  // Published agents created before purpose defaults were expanded often have
  // a non-empty but incomplete tools array. The runtime must backfill the
  // purpose contract; otherwise a sales agent can converse but cannot place an
  // order, and a support agent cannot create a ticket.
  return Array.from(
    new Set<ToolName>([
      ...allowed,
      ...config.tools.enabledTools.filter((tool) => allowed.has(tool)),
    ]),
  );
}

export function createDefaultAgentConfig(
  name = "New agent",
  companyName = "Your company",
  language = "en",
): AgentConfig {
  const supportedLanguages = defaultSupportedLanguages(language);
  return agentConfigSchema.parse({
    general: {
      name,
      role: "Company representative",
      purpose: "sales",
      description: "",
      industry: "",
    },
    company: {
      companyName,
      companyDescription: "",
      website: "",
      contactEmail: "",
      timezone: "UTC",
    },
    personality: {
      personality: "Helpful and respectful",
      tone: "Warm and professional",
      speakingStyle:
        "Use short natural sentences and ask one question at a time.",
    },
    voice: { voiceProvider: "gemini", voiceId: "Kore", language },
    languages: {
      supportedLanguages,
      defaultLanguage: language,
      fallbackLanguage: language,
      languageDetection: true,
      languageSwitching: true,
    },
    sales: {
      primaryObjective:
        "Understand the customer's needs and agree on the next step.",
    },
    support: {},
    safety: {
      privacyBehavior:
        "Verify identity before accessing private account information. Never request passwords or payment credentials.",
    },
    callBehavior: {
      greeting: "Hello, how can I help you today?",
      closing: "Thank you. Have a good day.",
    },
    tools: { enabledTools: defaultToolsForPurpose("sales") },
  });
}
