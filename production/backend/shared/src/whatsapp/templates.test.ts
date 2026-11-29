import { describe, expect, it } from "vitest";
import {
  parseWhatsAppTemplateParameters,
  replaceCustomerNamePlaceholder,
} from "./templates.js";

describe("WhatsApp template parameters", () => {
  it("extracts named parameters once in message order", () => {
    expect(
      parseWhatsAppTemplateParameters(
        "Hello {{customer_name}}, {{status}} for {{customer_name}}",
      ),
    ).toEqual({ format: "NAMED", names: ["customer_name", "status"] });
  });

  it("keeps existing positional templates compatible", () => {
    expect(parseWhatsAppTemplateParameters("Hello {{1}}, see {{3}}"))
      .toEqual({ format: "POSITIONAL", names: ["1", "2", "3"] });
  });

  it("rejects mixed Meta parameter formats", () => {
    expect(() =>
      parseWhatsAppTemplateParameters("Hello {{customer_name}} {{2}}"),
    ).toThrow("cannot mix");
  });

  it("accepts the friendly single-brace customer token at runtime", () => {
    expect(replaceCustomerNamePlaceholder("Hello {customer_name}", "Aarav"))
      .toBe("Hello Aarav");
  });
});
