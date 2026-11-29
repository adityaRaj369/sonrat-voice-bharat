import { describe, expect, it } from "vitest";
import { CallStateMachine } from "./call-state/index.js";
import { normalizePhone } from "./phone/index.js";
import { hasPermission } from "./rbac/index.js";

describe("CallStateMachine", () => {
  it("allows valid transitions", () => {
    expect(CallStateMachine.canTransition("QUEUED", "INITIATING")).toBe(true);
    expect(CallStateMachine.transition("QUEUED", "INITIATING").allowed).toBe(true);
  });

  it("rejects invalid transitions", () => {
    expect(CallStateMachine.canTransition("COMPLETED", "QUEUED")).toBe(false);
    expect(() => CallStateMachine.transition("COMPLETED", "QUEUED")).toThrow();
  });
});

describe("normalizePhone", () => {
  it("normalizes valid Indian numbers", () => {
    const result = normalizePhone("9876543210", "IN");
    expect(result.valid).toBe(true);
    expect(result.e164).toBe("+919876543210");
  });

  it("rejects invalid numbers", () => {
    const result = normalizePhone("123", "IN");
    expect(result.valid).toBe(false);
  });
});

describe("RBAC", () => {
  it("grants owner all agent permissions", () => {
    expect(hasPermission("OWNER", "agents.publish")).toBe(true);
    expect(hasPermission("MEMBER", "agents.publish")).toBe(false);
  });
});

