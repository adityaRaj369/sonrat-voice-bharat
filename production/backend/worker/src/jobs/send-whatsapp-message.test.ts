import { describe, expect, it } from "vitest";
import { isTransientMetaFailure } from "./send-whatsapp-message.js";

describe("WhatsApp Meta delivery retry classification", () => {
  it("retries provider outages and throttling", () => {
    expect(isTransientMetaFailure(429)).toBe(true);
    expect(isTransientMetaFailure(503)).toBe(true);
    expect(isTransientMetaFailure(400, "613")).toBe(true);
  });

  it("does not retry invalid credentials or invalid requests", () => {
    expect(isTransientMetaFailure(401, "190")).toBe(false);
    expect(isTransientMetaFailure(400, "100")).toBe(false);
  });
});
