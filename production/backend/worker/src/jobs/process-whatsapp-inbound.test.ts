import { describe, expect, it } from "vitest";
import { stableToolIdempotencyKey } from "./process-whatsapp-inbound.js";

describe("WhatsApp agent mutation idempotency", () => {
  it("uses the same key for semantically identical arguments regardless of key order", () => {
    const first = stableToolIdempotencyKey("call-1", "confirm_order", {
      customerName: "Asha",
      customerConfirmed: true,
      items: [{ quantity: 1, sku: "SKU-1" }],
    });
    const second = stableToolIdempotencyKey("call-1", "confirm_order", {
      items: [{ sku: "SKU-1", quantity: 1 }],
      customerConfirmed: true,
      customerName: "Asha",
    });
    expect(second).toBe(first);
  });

  it("uses a different key when the requested mutation is different", () => {
    expect(
      stableToolIdempotencyKey("call-1", "add_to_cart", {
        sku: "SKU-1",
        quantity: 1,
      }),
    ).not.toBe(
      stableToolIdempotencyKey("call-1", "add_to_cart", {
        sku: "SKU-1",
        quantity: 2,
      }),
    );
  });
});
