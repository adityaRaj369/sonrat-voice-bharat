import { describe, expect, it } from "vitest";
import {
  agentPurposeFromConfig,
  isInboundAgentPurpose,
  isOutboundCampaignAgentPurpose,
} from "./agent-capabilities.js";
import {
  defaultToolsForPurpose,
  runtimeToolsForPurpose,
} from "./agent-defaults.js";

describe("agent capability policy", () => {
  it("keeps inbound service agents out of outbound campaigns", () => {
    expect(isInboundAgentPurpose("support")).toBe(true);
    expect(isOutboundCampaignAgentPurpose("support")).toBe(false);
    expect(isInboundAgentPurpose("orders")).toBe(true);
    expect(isOutboundCampaignAgentPurpose("customer_service")).toBe(false);
  });

  it("allows only outbound agent types into campaigns", () => {
    expect(isOutboundCampaignAgentPurpose("sales")).toBe(true);
    expect(isOutboundCampaignAgentPurpose("lead_qualification")).toBe(true);
    expect(isInboundAgentPurpose("sales")).toBe(false);
  });

  it("preserves legacy hybrid compatibility and safely rejects unknown values", () => {
    expect(isInboundAgentPurpose("hybrid")).toBe(true);
    expect(isOutboundCampaignAgentPurpose("hybrid")).toBe(true);
    expect(
      agentPurposeFromConfig({ general: { purpose: "marketing" } }),
    ).toBeNull();
  });

  it("does not expose sales or order tools to a support-only agent", () => {
    const tools = defaultToolsForPurpose("support");
    expect(tools).toContain("create_ticket");
    expect(tools).not.toContain("confirm_order");
    expect(tools).not.toContain("create_lead");
    expect(tools).not.toContain("transfer_to_human");
  });

  it("never enables a fake human transfer by default", () => {
    expect(defaultToolsForPurpose("sales")).not.toContain("transfer_to_human");
    expect(defaultToolsForPurpose("hybrid")).not.toContain("transfer_to_human");
  });

  it("drops explicitly configured tools that are outside the agent purpose", () => {
    const tools = runtimeToolsForPurpose({
      general: { purpose: "orders" },
      tools: { enabledTools: ["confirm_order", "create_ticket", "end_call"] },
    } as never);
    expect(tools).toContain("confirm_order");
    expect(tools).not.toContain("create_ticket");
  });
  it("backfills business actions for legacy single-purpose agents", () => {
    const sales = runtimeToolsForPurpose({
      general: { purpose: "sales" },
      tools: { enabledTools: ["create_lead", "end_call"] },
    } as never);
    const support = runtimeToolsForPurpose({
      general: { purpose: "support" },
      tools: { enabledTools: ["end_call"] },
    } as never);
    expect(sales).toEqual(
      expect.arrayContaining([
        "search_products",
        "add_to_cart",
        "confirm_order",
      ]),
    );
    expect(support).toContain("create_ticket");
  });
  it("combines support and commerce tools without exposing disabled actions", () => {
    const tools = runtimeToolsForPurpose({
      general: { purpose: "support", purposes: ["support", "orders"] },
      tools: {
        enabledTools: ["create_ticket", "confirm_order", "create_lead"],
      },
    } as never);
    expect(tools).toEqual(
      expect.arrayContaining(["create_ticket", "confirm_order", "end_call"]),
    );
    expect(tools).not.toContain("create_lead");
    expect(tools).toContain("send_whatsapp");
  });
  it("allows mixed service and sales agents in both call directions", () => {
    const purpose = agentPurposeFromConfig({
      general: { purpose: "sales", purposes: ["sales", "support"] },
    });
    expect(purpose).toBe("hybrid");
    expect(isInboundAgentPurpose(purpose!)).toBe(true);
    expect(isOutboundCampaignAgentPurpose(purpose!)).toBe(true);
  });
  it("enables specialist routing without granting target business tools", () => {
    const tools = runtimeToolsForPurpose({
      general: { purpose: "support", routing: { enabled: true } },
      tools: { enabledTools: ["create_ticket"] },
    } as never);
    expect(tools).toContain("route_to_agent");
    expect(tools).not.toContain("confirm_order");
  });
});
