import { describe, expect, it } from "vitest";
import {
  isInboundAgentPurpose,
  isOutboundCampaignAgentPurpose,
} from "./agent-capabilities.js";

describe("agent capability policy", () => {
  it("separates inbound service from outbound campaign agents", () => {
    expect(isInboundAgentPurpose("support")).toBe(true);
    expect(isOutboundCampaignAgentPurpose("support")).toBe(false);
    expect(isInboundAgentPurpose("orders")).toBe(true);
    expect(isOutboundCampaignAgentPurpose("sales")).toBe(true);
  });
});
