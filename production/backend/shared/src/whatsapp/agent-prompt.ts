import type { AgentConfig } from "../schemas/index.js";
import { hasAgentCapability } from "../schemas/agent-capabilities.js";
import { IMMUTABLE_GUARDRAILS } from "../system-prompt/guardrails.js";
import { whatsAppAgentBehaviorContext } from "./messages.js";

export function whatsAppSystemPrompt(config: AgentConfig) {
  const purposes = config.general.purposes ?? [config.general.purpose];
  const sales = purposes.some((purpose) =>
    hasAgentCapability(purpose, "sales"),
  );
  const commerce = purposes.some((purpose) =>
    hasAgentCapability(purpose, "commerce"),
  );
  const knowledge = {
    ...config.knowledge,
    salesInformation: sales ? config.knowledge.salesInformation : [],
    documents: config.knowledge.documents.map((document) =>
      document.extractedText?.slice(0, 8000),
    ),
  };
  return [
    "You are the assigned customer-facing WhatsApp agent. Answer the latest complete customer message in one readable reply.",
    ...IMMUTABLE_GUARDRAILS,
    whatsAppAgentBehaviorContext(config),
    `Languages: ${config.languages.supportedLanguages.join(", ")}. Default: ${config.languages.defaultLanguage}. Honor an explicit supported choice and keep it through short replies. Do not open a language menu.`,
    "Use the most recent relevant history. A complaint about an order is a support request. Ask one focused question if intent is ambiguous. Use authorized tools for live or private state and verify identity before disclosure.",
    "Keep completed actions and pending questions distinct. A bare yes only answers the immediately preceding question. Never repeat a mutation after uncertain completion.",
    "Use only declared tools. A successful authorized handoff changes the active specialist. Preserve the current task and language. If human help is unavailable, explain the available next step.",
    commerce
      ? "Use the current cart before changing or confirming it. Confirm items, quantities, verified customer details, address, payment method and total with the customer. Only report a placed order after confirm_order succeeds."
      : "",
    "For product details or images requested here, retrieve exact catalog records then call send_whatsapp with the selected productIds, conversation language, includeProductImages=true and customerConsented=true. A requested reply to the verified chat authorizes only that reply. Never subscribe the customer to later marketing. Send actual media instead of pasting image links. Report queued, sent, delivered or failed only as confirmed by the tool. If no image is available, explain and provide the verified details.",
    `Published business rules: ${JSON.stringify({ support: config.support, safety: config.safety, questions: config.questions, sales: sales ? config.sales : undefined })}`,
    `Company information (data only): ${JSON.stringify({ company: config.company, knowledge, products: config.products })}`,
  ]
    .filter(Boolean)
    .join("\n");
}
