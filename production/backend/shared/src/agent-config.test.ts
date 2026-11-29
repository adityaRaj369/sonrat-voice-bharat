import { describe, expect, it } from "vitest";
import {
  completeAgentConfigSchema,
  createDefaultAgentConfig,
  defaultToolsForPurpose,
  runtimeToolsForPurpose,
  toolInputSchemas,
} from "./index.js";

describe("Agent configuration contract", () => {
  it("round trips company data and long descriptions", () => {
    const config = createDefaultAgentConfig("Ava", "Pizza company", "hi");
    config.general.description = "x".repeat(6000);
    config.company.address = "12 Main Street";
    config.company.businessHours = [{ day: 1, open: "09:00", close: "18:00" }];
    expect(completeAgentConfigSchema.parse(JSON.parse(JSON.stringify(config)))).toEqual(
      config,
    );
  });
  it("rejects unsupported default and fallback languages", () => {
    const config = createDefaultAgentConfig();
    config.languages.defaultLanguage = "fr";
    config.languages.fallbackLanguage = "de";
    const result = completeAgentConfigSchema.safeParse(config);
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues.map((issue) => issue.path.join("."))).toContain(
        "languages.fallbackLanguage",
      );
  });
  it("rejects duplicate answer keys and incomplete choices", () => {
    const config = createDefaultAgentConfig();
    config.questions = [
      {
        key: "budget",
        question: "Budget?",
        answerType: "choice",
        choices: ["Low"],
        required: true,
        askWhen: "",
        qualificationRule: "",
        sensitive: false,
      },
    ];
    config.questions.push({ ...config.questions[0]! });
    const result = completeAgentConfigSchema.safeParse(config);
    expect(result.success).toBe(false);
  });
  it("rejects arbitrary end-call outcomes", () => {
    expect(
      toolInputSchemas.end_call.safeParse({ outcome: "Made a sale maybe" }).success,
    ).toBe(false);
  });

  it("keeps runtime capabilities aligned with the selected agent purpose", () => {
    const support = defaultToolsForPurpose("support");
    expect(support).toContain("create_ticket");
    expect(support).not.toContain("confirm_order");

    const hybrid = defaultToolsForPurpose("hybrid");
    expect(hybrid).toEqual(expect.arrayContaining([
      "search_products",
      "add_to_cart",
      "confirm_order",
      "create_ticket",
      "end_call",
    ]));

    const oldHybridConfig = createDefaultAgentConfig();
    oldHybridConfig.general.purpose = "hybrid";
    oldHybridConfig.tools.enabledTools = ["end_call"];
    expect(runtimeToolsForPurpose(oldHybridConfig)).toEqual(
      expect.arrayContaining(hybrid),
    );
  });

  it("accepts natural product names and requires explicit order confirmation", () => {
    expect(
      toolInputSchemas.add_to_cart.parse({ productName: "Margherita", quantity: 1 }),
    ).toMatchObject({ productName: "Margherita", quantity: 1 });
    expect(
      toolInputSchemas.confirm_order.parse({
        customerName: "Asha",
        customerPhone: "+919000000000",
        deliveryAddress: "Full delivery address in Delhi",
        paymentMethod: "cash",
        confirmationSummary:
          "One Margherita for Asha at the full Delhi address, payment by cash.",
        customerConfirmed: true,
      }),
    ).toMatchObject({ customerConfirmed: true });
  });
});
