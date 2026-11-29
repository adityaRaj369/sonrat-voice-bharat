export const AGENT_PURPOSES = [
  "sales",
  "lead_qualification",
  "support",
  "orders",
  "customer_service",
  "whatsapp",
  "hybrid",
] as const;

export type AgentPurpose = (typeof AGENT_PURPOSES)[number];

export type AgentCapability =
  | "support"
  | "commerce"
  | "sales"
  | "lead_qualification";

type CapabilityPolicy = {
  inbound: boolean;
  outboundCampaign: boolean;
  capabilities: readonly AgentCapability[];
};

/**
 * Single source of truth for agent routing and tool eligibility.
 * Legacy purposes remain supported so existing published versions continue to run.
 */
export const AGENT_CAPABILITY_POLICY: Record<AgentPurpose, CapabilityPolicy> = {
  support: {
    inbound: true,
    outboundCampaign: false,
    capabilities: ["support"],
  },
  orders: {
    inbound: true,
    outboundCampaign: false,
    capabilities: ["commerce"],
  },
  customer_service: {
    inbound: true,
    outboundCampaign: false,
    capabilities: ["support", "commerce"],
  },
  sales: {
    inbound: false,
    outboundCampaign: true,
    capabilities: ["sales", "commerce"],
  },
  lead_qualification: {
    inbound: false,
    outboundCampaign: true,
    capabilities: ["sales", "lead_qualification"],
  },
  // Legacy compatibility: WhatsApp agents historically combined commerce and support.
  whatsapp: {
    inbound: true,
    outboundCampaign: false,
    capabilities: ["support", "commerce"],
  },
  // Legacy compatibility: hybrid agents historically handled both inbound service and sales.
  hybrid: {
    inbound: true,
    outboundCampaign: true,
    capabilities: ["support", "commerce", "sales", "lead_qualification"],
  },
};

export function isAgentPurpose(value: unknown): value is AgentPurpose {
  return typeof value === "string" && AGENT_PURPOSES.includes(value as AgentPurpose);
}

export function agentPurposeFromConfig(config: unknown): AgentPurpose | null {
  if (!config || typeof config !== "object") return null;
  const general = (config as { general?: unknown }).general;
  if (!general || typeof general !== "object") return null;
  const purposes = (general as { purposes?: unknown }).purposes;
  if (Array.isArray(purposes)) {
    const valid = purposes.filter(isAgentPurpose);
    if (valid.some(p => AGENT_CAPABILITY_POLICY[p].inbound) && valid.some(p => AGENT_CAPABILITY_POLICY[p].outboundCampaign)) return "hybrid";
    if (valid.length) return valid[0]!;
  }
  const purpose = (general as { purpose?: unknown }).purpose;
  return isAgentPurpose(purpose) ? purpose : null;
}

export function isInboundAgentPurpose(purpose: AgentPurpose): boolean {
  return AGENT_CAPABILITY_POLICY[purpose].inbound;
}

export function isOutboundCampaignAgentPurpose(purpose: AgentPurpose): boolean {
  return AGENT_CAPABILITY_POLICY[purpose].outboundCampaign;
}

export function hasAgentCapability(
  purpose: AgentPurpose,
  capability: AgentCapability,
): boolean {
  return AGENT_CAPABILITY_POLICY[purpose].capabilities.includes(capability);
}
