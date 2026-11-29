import { describe, expect, it, vi } from "vitest";
vi.mock("@sonrat/database", () => ({ db: {} }));
import { inferSalesOutcome } from "./generate-call-summary.js";
describe("sales fallback evidence", () => {
  it.each(["yes", "English please", "Can you book a demo?", "I have a meeting now"])("does not invent a conversion from %s", text => {
    expect(inferSalesOutcome(text)).toBeNull();
  });
  it("keeps a decline above interest", () => expect(inferSalesOutcome("Not interested, no thanks")?.outcome).toBe("NOT_INTERESTED"));
  it("honors do not call", () => expect(inferSalesOutcome("Don't call again")?.outcome).toBe("DO_NOT_CALL"));
  it("recognizes concrete interest", () => expect(inferSalesOutcome("Please send details")?.outcome).toBe("INTERESTED"));
});
