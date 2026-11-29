import { describe, expect, it } from "vitest";
import {
  createDefaultAgentConfig,
  runtimeToolsForPurpose,
} from "./agent-defaults.js";
import { inboundSupportConfig } from "./inbound-support.js";

describe("telephone inbound support policy", () => {
  it("preserves the published support tool restrictions", () => {
    const saved = createDefaultAgentConfig();
    saved.general.purpose = "support";
    saved.general.purposes = ["support"];
    saved.tools.enabledTools = ["get_ticket"];
    expect(runtimeToolsForPurpose(inboundSupportConfig(saved)).sort()).toEqual([
      "end_call",
      "get_ticket",
      "send_whatsapp",
    ]);
  });
  it("overrides sales objectives and tools without changing the published config", () => {
    const saved = createDefaultAgentConfig("Agent", "Company");
    saved.sales.offers = ["Upsell premium"];
    saved.languages.supportedLanguages.push("es-MX");
    const support = inboundSupportConfig(saved);
    expect(support.general.purpose).toBe("customer_service");
    expect(support.general.routing?.enabled).toBe(false);
    expect(support.sales.offers).toEqual([]);
    expect(support.languages.supportedLanguages).not.toContain("es-MX");
    expect(runtimeToolsForPurpose(support)).toContain("create_ticket");
    expect(runtimeToolsForPurpose(support)).not.toContain("create_lead");
    expect(runtimeToolsForPurpose(support)).not.toContain("route_to_agent");
    expect(saved.general.purpose).toBe("sales");
    expect(saved.sales.offers).toEqual(["Upsell premium"]);
  });
});
