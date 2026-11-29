import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultAgentConfig } from "@sonrat/shared";
const mocks = vi.hoisted(() => ({ call: { findFirst: vi.fn(), updateMany: vi.fn() }, agent: { findFirst: vi.fn(), findMany: vi.fn() }, agentVersion: { findFirst: vi.fn() } }));
vi.mock("@sonrat/database", () => ({ db: mocks }));
vi.mock("../integrations/ai/gemini/prompt-builder.js", () => ({ buildPromptFromDraft: () => ({ enabledTools: ["create_ticket"], systemPrompt: "Target published instructions" }), resolveFlowInstructions: vi.fn() }));
import { AgentRoutingService } from "../services/agent-routing.service.js";
const service = new AgentRoutingService();
const targetId = "11111111-1111-4111-8111-111111111111";
function call(metadata = {}) {
  const config = createDefaultAgentConfig();
  config.general.routing = { enabled: true, agentIds: [targetId], description: "", maxHandoffs: 2 };
  return { id: "call", agentId: "root", agentVersionId: "root-version", endedAt: null, metadata, agentVersion: { id: "root-version", agentId: "root", config } };
}
describe("specialist routing isolation", () => {
  beforeEach(() => vi.resetAllMocks());
  it("rejects an unlisted target before looking up or modifying another agent", async () => {
    mocks.call.findFirst.mockResolvedValue(call());
    await expect(service.route("org-a", "call", "foreign-agent", "support")).rejects.toThrow("eligible routing target");
    expect(mocks.call.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "call", organizationId: "org-a" } }));
    expect(mocks.agent.findFirst).not.toHaveBeenCalled();
    expect(mocks.call.updateMany).not.toHaveBeenCalled();
  });
  it("rejects deleted, unpublished or foreign-organisation targets", async () => {
    mocks.call.findFirst.mockResolvedValue(call()); mocks.agent.findFirst.mockResolvedValue(null);
    await expect(service.route("org-a", "call", targetId, "support")).rejects.toThrow("Published target agent");
    expect(mocks.agent.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizationId: "org-a", deletedAt: null }) }));
  });
  it("bounds handoffs to prevent routing loops", async () => {
    mocks.call.findFirst.mockResolvedValue(call({ agentRoutingHistory: [{}, {}] }));
    await expect(service.route("org-a", "call", targetId, "support")).rejects.toThrow("Maximum agent handoffs");
    expect(mocks.call.updateMany).not.toHaveBeenCalled();
  });
  it("switches the active version atomically and preserves conversation metadata", async () => {
    mocks.call.findFirst.mockResolvedValue(call({ callerPhone: "verified", conversationLanguage: "ta" }));
    mocks.agent.findFirst.mockResolvedValue({ id: targetId, name: "Support", activeVersionId: "v2", versions: [{ id: "v2", config: createDefaultAgentConfig() }] });
    mocks.call.updateMany.mockResolvedValue({ count: 1 });
    const result = await service.route("org-a", "call", targetId, "billing complaint");
    expect(result.routed).toBe(true);
    expect(result.instructions).toContain("Do not greet or ask for language again");
    expect(mocks.call.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "call", organizationId: "org-a", agentVersionId: "root-version", endedAt: null }, data: expect.objectContaining({ agentVersionId: "v2", metadata: expect.objectContaining({ conversationLanguage: "ta", callerPhone: "verified", routingRootVersionId: "root-version" }) }) }));
  });
  it("fails safely when a concurrent handoff wins", async () => {
    mocks.call.findFirst.mockResolvedValue(call());
    mocks.agent.findFirst.mockResolvedValue({ id: targetId, name: "Support", activeVersionId: "v2", versions: [{ id: "v2", config: createDefaultAgentConfig() }] });
    mocks.call.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.route("org-a", "call", targetId, "billing")).rejects.toThrow("active agent changed");
  });
});
