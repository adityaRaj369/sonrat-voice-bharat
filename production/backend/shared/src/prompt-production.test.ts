import { describe, expect, it } from "vitest";
import { conversationControl } from "./prompt/modules/conversation-control.js";
import { languagePolicy } from "./prompt/modules/language-policy.js";
import { AGENT_TOOLS } from "./tools/index.js";

describe("production agent guardrails", () => {
  it("preserves all existing action capabilities while strengthening preconditions", () => {
    const names = AGENT_TOOLS.map((tool) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "route_to_agent",
        "get_customer",
        "update_customer",
        "get_product",
        "search_products",
        "add_to_cart",
        "remove_from_cart",
        "get_cart",
        "confirm_order",
        "cancel_order",
        "create_lead",
        "schedule_callback",
        "transfer_to_human",
        "end_call",
        "mark_do_not_call",
        "record_answer",
        "create_ticket",
        "get_ticket",
        "get_order_status",
        "send_whatsapp",
      ]),
    );
    expect(
      AGENT_TOOLS.find((tool) => tool.name === "add_to_cart")?.description,
    ).toContain("exact item");
  });

  it("requires clarification and keeps support-only language selection", () => {
    const control = conversationControl({
      layers: { primaryObjective: "Help the customer" },
    } as never);
    expect(control).toContain("ask exactly one short");
    expect(control).toContain("partial transcript");
    const language = languagePolicy({
      supportedLanguages: ["en", "hi"],
      defaultLanguage: "en",
    });
    expect(language).toContain("inbound customer-support call");
    expect(language).toContain("For other calls, do not open with a language menu");
  });
});
