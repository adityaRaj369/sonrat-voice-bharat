import { describe, expect, it } from "vitest";
import { createDefaultAgentConfig } from "../schemas/agent-defaults.js";
import {
  composeWhatsAppCatalogReply,
  composeWhatsAppOrderUpdate,
  whatsAppBusinessVocabulary,
} from "./messages.js";

function configFor(industry: string, companyName: string) {
  const config = createDefaultAgentConfig("Asha", companyName);
  return {
    ...config,
    general: {
      ...config.general,
      role: "Customer advisor",
      industry,
    },
  };
}

describe("WhatsApp organization message policy", () => {
  it.each([
    ["clinic", "services", "booking"],
    ["real estate", "properties", "property request"],
    ["school", "programs", "enrollment request"],
    ["retail", "products", "order"],
  ])(
    "maps %s organizations to their business vocabulary",
    (industry, catalog, transaction) => {
      const vocabulary = whatsAppBusinessVocabulary(
        configFor(industry, "Example Business"),
      );
      expect(vocabulary.catalogPlural).toBe(catalog);
      expect(vocabulary.transaction).toBe(transaction);
    },
  );

  it("renders verified catalog data using the assigned agent identity", () => {
    const config = configFor("real estate", "Northstar Realty");
    const reply = composeWhatsAppCatalogReply(config, [
      {
        name: "Lake View Apartment",
        description: "Two bedroom apartment near the city center.",
        priceMinor: 12500000,
        currency: "INR",
        stock: 1,
        imageUrl: "https://example.com/property.jpg",
      },
    ]);
    expect(reply).toContain("Northstar Realty's properties");
    expect(reply).toContain("Lake View Apartment");
    expect(reply).toContain("₹1,25,000");
    expect(reply).toContain("Asha, Customer advisor");
    expect(reply).not.toContain("https://example.com/property.jpg");
    expect(reply).not.toContain("View:");
  });

  it("uses organization terminology in confirmed transaction messages", () => {
    const config = configFor("clinic", "Care Clinic");
    const reply = composeWhatsAppOrderUpdate(config, {
      orderId: "12345678-aaaa-bbbb-cccc-123456789012",
      status: "confirmed",
      customerName: "Ravi",
      totalMinor: 50000,
      currency: "INR",
      items: [{ name: "Consultation", quantity: 1 }],
      url: "https://app.example.com/share/order",
    });
    expect(reply).toContain(
      "Your booking with Care Clinic has been confirmed.",
    );
    expect(reply).toContain("Consultation × 1");
    expect(reply).toContain("Reference: 12345678");
  });

  it("does not expose inventory wording for service organizations", () => {
    const reply = composeWhatsAppCatalogReply(
      configFor("clinic", "Care Clinic"),
      [
        {
          name: "General Consultation",
          priceMinor: 50000,
          currency: "INR",
          stock: 0,
        },
      ],
    );
    expect(reply).toContain("Care Clinic's services");
    expect(reply).not.toContain("unavailable");
    expect(reply).not.toContain("in stock");
  });
});
