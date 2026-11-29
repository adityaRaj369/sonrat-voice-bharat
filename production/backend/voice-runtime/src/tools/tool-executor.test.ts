import { describe, expect, it } from "vitest";
import { ToolExecutor } from "./tool-executor.js";
import { ToolRegistry } from "./registry.js";
describe("Agent actions", () => {
  it("enables no actions for an empty or missing allowlist", () => {
    const registry = new ToolRegistry();
    expect(registry.toAiTools([])).toEqual([]);
    expect(registry.toAiTools()).toEqual([]);
    expect(registry.toAiTools(["create_lead"]).map((tool) => tool.name)).toEqual([
      "create_lead",
    ]);
  });
  it("aborts a stalled action request", async () => {
    const executor = new ToolExecutor(new ToolRegistry(), {
      apiInternalBaseUrl: "http://unused",
      timeoutMs: 10,
      fetchImpl: ((_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("timeout")));
        })) as typeof fetch,
    });
    await expect(
      executor.execute(
        "create_lead",
        {},
        {
          organizationId: "org",
          callId: "call",
          sessionId: "session",
          idempotencyKey: "action",
        },
      ),
    ).rejects.toThrow("timeout");
  });
});
