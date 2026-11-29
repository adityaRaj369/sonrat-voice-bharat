import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import whatsapp from "../routes/webhooks/whatsapp.js";

const fixture = vi.hoisted(() => ({
  inbound: vi.fn(),
  findMany: vi.fn(async () => [
    {
      organizationId: "org",
      phoneNumberId: "number",
      encryptedAppSecret: "fixture",
    },
  ]),
}));
vi.mock("@sonrat/database", () => ({
  db: { whatsAppConnection: { findMany: fixture.findMany } },
}));
vi.mock("../services/whatsapp.service.js", () => ({
  decryptWhatsAppSecret: () => "fixture-secret",
  whatsappService: { inbound: fixture.inbound },
}));
describe("signed WhatsApp webhook", () => {
  it.each([
    [{ text: { body: "Show details" } }, "Show details"],
    [{ button: { text: "Tell me more" } }, "Tell me more"],
    [{ interactive: { list_reply: { title: "Apartment A" } } }, "Apartment A"],
  ] as const)(
    "passes the customer's selected text to the assigned inbox",
    async (message, expected) => {
      const body = JSON.stringify({
        entry: [
          {
            changes: [
              {
                value: {
                  metadata: { phone_number_id: "number" },
                  messages: [{ id: "message", from: "customer", ...message }],
                },
              },
            ],
          },
        ],
      });
      const response = await whatsapp.request("/", {
        method: "POST",
        body,
        headers: {
          "x-hub-signature-256":
            "sha256=" +
            createHmac("sha256", "fixture-secret").update(body).digest("hex"),
        },
      });
      expect(response.status).toBe(200);
      expect(fixture.inbound).toHaveBeenLastCalledWith(
        "org",
        "customer",
        expected,
        "message",
        undefined,
      );
    },
  );
});
