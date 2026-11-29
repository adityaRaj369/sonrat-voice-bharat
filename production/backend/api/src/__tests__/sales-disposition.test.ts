import { describe, expect, it, vi } from "vitest";
vi.mock("@sonrat/database", () => ({ db: {} }));
import { inferSalesDisposition } from "../services/tool.service.js";
describe("explicit sales disposition", () => {
  it.each([["not_interested", "NOT_INTERESTED"], ["interested", "INTERESTED"], ["callback_requested", "CALLBACK_REQUESTED"], ["do_not_call", "DO_NOT_CALL"]])("handles %s", (status, outcome) => {
    expect(inferSalesDisposition({ status }).outcome).toBe(outcome);
  });
  it("does not mark an unknown response interested", () => {
    expect(() => inferSalesDisposition({ notes: "Caller said yes to language selection" })).toThrow();
  });
});
