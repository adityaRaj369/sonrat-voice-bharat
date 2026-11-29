import { describe, expect, it } from "vitest";
import {
  resolveProductTemplateValues,
  selectWhatsAppProviderTemplate,
} from "./provider-templates.js";

describe("WhatsApp provider template selection", () => {
  it("rejects mandatory header fields the sender cannot resolve", () => {
    for (const header of [
      { type: "HEADER", format: "VIDEO" },
      { type: "HEADER", format: "TEXT", text: "Hello {{name}}" },
    ]) {
      expect(
        selectWhatsAppProviderTemplate(
          [
            {
              name: "product_details",
              language: "en_US",
              status: "APPROVED",
              components: [header, { type: "BODY", text: "{{1}}" }],
            },
          ],
          { kind: "product" },
        ),
      ).toBeNull();
    }
  });
  it("does not use an order confirmation image for a product request", () => {
    expect(
      selectWhatsAppProviderTemplate(
        [
          {
            name: "order_confirmation",
            language: "en_US",
            status: "APPROVED",
            components: [
              { type: "HEADER", format: "IMAGE" },
              { type: "BODY", text: "Order {{1}} has status {{2}}" },
            ],
          },
        ],
        { kind: "product", requireImageHeader: true },
      ),
    ).toBeNull();
  });
  const templates = [
    {
      name: "generic_update",
      language: "en_US",
      status: "APPROVED",
      category: "UTILITY",
      components: [{ type: "BODY", text: "Update: {{1}}" }],
    },
    {
      name: "product_details",
      language: "en_US",
      status: "APPROVED",
      category: "MARKETING",
      components: [
        { type: "HEADER", format: "IMAGE" },
        {
          type: "BODY",
          text: "{{product_name}} costs {{price}}. {{description}}",
        },
        {
          type: "BUTTONS",
          buttons: [{ type: "QUICK_REPLY", text: "Tell me more" }],
        },
      ],
    },
  ];

  it("chooses an approved image-header product template by capability", () => {
    const selected = selectWhatsAppProviderTemplate(templates, {
      kind: "product",
      requireImageHeader: true,
    });
    expect(selected?.name).toBe("product_details");
    expect(selected?.hasImageHeader).toBe(true);
    expect(selected?.parameterNames).toEqual([
      "product_name",
      "price",
      "description",
    ]);
  });

  it("maps positional values using body labels in the template’s own order", () => {
    const template = {
      ...templates[1]!,
      components: [
        { type: "HEADER", format: "IMAGE" },
        { type: "BODY", text: "Hello {{1}}, price: {{2}}. Product: {{3}}." },
      ],
    };
    const match = selectWhatsAppProviderTemplate([template], {
      kind: "product",
      requireImageHeader: true,
    });
    expect(match).toBeTruthy();
    expect(
      resolveProductTemplateValues(match!, {
        customerName: "Mira",
        productName: "Chair",
        price: "INR 500",
        description: "Wood",
        summary: "Chair details",
      }),
    ).toEqual(["Mira", "INR 500", "Chair"]);
    template.components[1]!.text = "Pickup time: {{1}}";
    expect(
      selectWhatsAppProviderTemplate([template], { kind: "product" }),
    ).toBeNull();
  });

  it("maps named product parameters from verified catalog data", () => {
    const selected = selectWhatsAppProviderTemplate(templates, {
      kind: "product",
      requireImageHeader: true,
    });
    expect(
      resolveProductTemplateValues(selected!, {
        customerName: "Ravi",
        productName: "Lake View Apartment",
        price: "INR 125000",
        description: "Two bedrooms near the city center",
        summary: "Verified product summary",
      }),
    ).toEqual([
      "Lake View Apartment",
      "INR 125000",
      "Two bedrooms near the city center",
    ]);
  });

  it("does not infer an image header from a rich-looking name", () => {
    const selected = selectWhatsAppProviderTemplate(
      [
        {
          name: "product_rich_update",
          language: "en_US",
          status: "APPROVED",
          components: [{ type: "BODY", text: "{{1}}" }],
        },
      ],
      { kind: "product", requireImageHeader: true },
    );
    expect(selected).toBeNull();
  });
});
