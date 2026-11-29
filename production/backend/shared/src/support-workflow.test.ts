import { describe, expect, it } from "vitest";
import { supportWorkflow } from "./prompt/modules/support-workflow.js";
import { createCampaignSchema } from "./schemas/index.js";
import { createTicketSchema } from "./schemas/support.js";

describe("support and sales business contracts", () => {
  it("prohibits AI-created human follow-up commitments", () => {
    const prompt = supportWorkflow({ layers: {}, purpose: "support" } as never);
    expect(prompt).toContain(
      "Never promise, schedule, imply, or claim a human callback",
    );
    expect(prompt).toContain("does not authorize contact");
  });

  it("creates structured complaints without authorizing follow-up", () => {
    const ticket = createTicketSchema.parse({
      subject: "Payment complaint",
      description: "Payment was deducted twice",
      severity: "high",
      expectedResolution: "Refund the duplicate charge",
    });
    expect(ticket.followUpRequired).toBe(false);
    expect(ticket.transcriptSnapshot).toEqual([]);
  });

  it("persists an explicit campaign language with a backward-compatible default", () => {
    const base = {
      name: "Renewals",
      agentId: "00000000-0000-4000-8000-000000000001",
      objective: "Qualify renewal interest",
    };
    expect(createCampaignSchema.parse(base).language).toBe("en");
    expect(
      createCampaignSchema.parse({ ...base, language: "ta" }).language,
    ).toBe("ta");
    const whatsappCampaign = createCampaignSchema.parse({
      ...base,
      whatsappFollowUpEnabled: true,
      whatsappFollowUpMessage: "Share the discussed product and next step",
      whatsappProductIds: ["00000000-0000-4000-8000-000000000002"],
      whatsappIncludeProductImages: true,
    });
    expect(whatsappCampaign.whatsappFollowUpEnabled).toBe(true);
    expect(whatsappCampaign.whatsappProductIds).toHaveLength(1);
  });
});
