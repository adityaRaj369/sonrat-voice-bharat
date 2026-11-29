import { hasAgentCapability } from "../schemas/agent-capabilities.js";
import type { AgentConfig } from "../schemas/index.js";

export type WhatsAppCatalogItem = {
  name: string;
  sku?: string | null;
  category?: string | null;
  description?: string | null;
  priceMinor: number;
  currency: string;
  stock?: number | null;
  imageUrl?: string | null;
};

export type WhatsAppOrderItem = {
  name: string;
  quantity: number;
};

type BusinessVocabulary = {
  catalogPlural: string;
  catalogSingular: string;
  transaction: string;
  showInventoryCount: boolean;
};

function normalizedIndustry(config: AgentConfig): string {
  return [
    config.general.industry,
    config.company.companyDescription,
    config.general.description,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

export function whatsAppBusinessVocabulary(
  config: AgentConfig,
): BusinessVocabulary {
  const industry = normalizedIndustry(config);
  if (
    /(clinic|medical|health|hospital|dental|doctor|wellness)/.test(industry)
  ) {
    return {
      catalogPlural: "services",
      catalogSingular: "service",
      transaction: "booking",
      showInventoryCount: false,
    };
  }
  if (
    /(real estate|realty|realtor|property|properties|housing)/.test(industry)
  ) {
    return {
      catalogPlural: "properties",
      catalogSingular: "property",
      transaction: "property request",
      showInventoryCount: true,
    };
  }
  if (
    /(school|education|academy|college|university|training|course)/.test(
      industry,
    )
  ) {
    return {
      catalogPlural: "programs",
      catalogSingular: "program",
      transaction: "enrollment request",
      showInventoryCount: false,
    };
  }
  if (/(restaurant|food|cafe|bakery|pizza|hotel|hospitality)/.test(industry)) {
    return {
      catalogPlural: "menu",
      catalogSingular: "item",
      transaction: "order",
      showInventoryCount: false,
    };
  }
  return {
    catalogPlural: "products",
    catalogSingular: "product",
    transaction: "order",
    showInventoryCount: true,
  };
}

export function isWhatsAppCatalogRequest(text: string): boolean {
  return /(product|service|property|properties|listing|course|program|price|cost|catalog|menu|available|availability|stock|item|image|details|pizza)/i.test(
    text,
  );
}

function money(minor: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency.toUpperCase(),
      maximumFractionDigits: 2,
    }).format(minor / 100);
  } catch {
    return `${currency.toUpperCase()} ${(minor / 100).toFixed(2)}`;
  }
}

function compactDescription(value?: string | null): string {
  const normalized = value?.replace(/\s+/g, " ").trim() || "";
  return normalized.length > 140
    ? `${normalized.slice(0, 137).trimEnd()}...`
    : normalized;
}

function agentSignature(config: AgentConfig): string {
  const name = config.general.name.trim();
  const role = config.general.role.trim();
  return role ? `${name}, ${role}` : name;
}

export function composeWhatsAppCatalogReply(
  config: AgentConfig,
  items: WhatsAppCatalogItem[],
): string {
  const vocabulary = whatsAppBusinessVocabulary(config);
  const company = config.company.companyName.trim();
  if (!items.length) {
    return `${company} does not have any active ${vocabulary.catalogPlural} listed right now. I can still help you contact the team.`;
  }

  const friendly =
    config.personality.friendliness >= 7 ||
    /(warm|friendly|helpful|empathetic)/i.test(config.personality.tone);
  const intro = `${friendly ? "Hi! " : ""}Here ${items.length === 1 ? "is" : "are"} ${company}'s ${vocabulary.catalogPlural}:`;
  const lines = items.slice(0, 10).map((item, index) => {
    const details = [money(item.priceMinor, item.currency)];
    if (vocabulary.showInventoryCount && typeof item.stock === "number") {
      if (item.stock <= 0) details.push("currently unavailable");
      else details.push(`${item.stock} available`);
    }
    const description = compactDescription(item.description);
    return [
      `${index + 1}. *${item.name}* — ${details.join(" · ")}`,
      description || null,
    ]
      .filter(Boolean)
      .join("\n");
  });
  const action = `Reply with the ${vocabulary.catalogSingular} name or number you want to continue with.`;
  return [intro, ...lines, action, `— ${agentSignature(config)}`].join("\n\n");
}

export function composeWhatsAppOrderUpdate(
  config: AgentConfig | null,
  input: {
    orderId: string;
    status: string;
    customerName?: string | null;
    totalMinor?: number | null;
    currency?: string | null;
    items?: WhatsAppOrderItem[];
    url: string;
  },
): string {
  const company = config?.company.companyName.trim() || "our team";
  const transaction = config
    ? whatsAppBusinessVocabulary(config).transaction
    : "order";
  const status = input.status.replace(/[_-]+/g, " ").trim().toLowerCase();
  const statusText =
    status === "confirmed" ? "has been confirmed" : `is now ${status}`;
  const greeting = input.customerName?.trim()
    ? `Hi ${input.customerName.trim()},`
    : "Hello,";
  const reference = `Reference: ${input.orderId.slice(0, 8).toUpperCase()}`;
  const total =
    typeof input.totalMinor === "number" && input.currency
      ? `Total: ${money(input.totalMinor, input.currency)}`
      : null;
  const items = input.items?.length
    ? `Items: ${input.items
        .slice(0, 8)
        .map((item) => `${item.name} × ${item.quantity}`)
        .join(", ")}`
    : null;
  const signature = config ? `— ${agentSignature(config)}` : null;
  return [
    greeting,
    `Your ${transaction} with ${company} ${statusText}.`,
    reference,
    total,
    items,
    `Details: ${input.url}`,
    signature,
  ]
    .filter(Boolean)
    .join("\n");
}

export function whatsAppAgentBehaviorContext(config: AgentConfig): string {
  const vocabulary = whatsAppBusinessVocabulary(config);
  return [
    `Business: ${config.company.companyName}`,
    `Industry: ${config.general.industry || "general"}`,
    `Agent identity: ${config.general.name}, ${config.general.role}`,
    `Purpose: ${config.general.purpose}`,
    `Primary objective: ${(config.general.purposes ?? [config.general.purpose]).some(p => hasAgentCapability(p, "sales")) ? config.sales.primaryObjective : "Resolve the customer’s request using enabled capabilities."}`,
    `Tone: ${config.personality.tone}`,
    `Personality: ${config.personality.personality}`,
    `Writing style: ${config.personality.speakingStyle}`,
    `Verbosity: ${config.personality.verbosity}`,
    `Use the business term "${vocabulary.catalogPlural}" instead of generic "products" and "${vocabulary.transaction}" instead of generic "order" when appropriate.`,
  ].join("\n");
}
