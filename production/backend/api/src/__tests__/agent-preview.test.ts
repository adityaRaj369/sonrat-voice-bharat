import { afterEach, describe, expect, it, vi } from "vitest";
import { createDefaultAgentConfig } from "@sonrat/shared";
vi.mock("@sonrat/database", () => ({ db: {} }));
vi.mock("@sonrat/config", () => ({ getConfig: () => ({ GEMINI_API_KEY: "test-placeholder", GEMINI_TEXT_MODEL: "test-model" }) }));
vi.mock("../integrations/ai/gemini/prompt-builder.js", () => ({ configToPromptLayers: vi.fn(), resolveFlowInstructions: vi.fn(), buildPromptFromDraft: () => ({ systemPrompt: "Agent instructions", defaultLanguage: "en", supportedLanguages: ["en", "hi", "bho", "kn", "ta", "bn"], enabledTools: ["create_ticket"], voiceId: "Kore" }) }));
import { AgentService } from "../services/agent.service.js";
function service() {
  const instance = new AgentService();
  const config = createDefaultAgentConfig();
  vi.spyOn(instance, "get").mockResolvedValue({ draftConfig: config } as never);
  vi.spyOn(instance, "validateConfig").mockReturnValue({ valid: true, config });
  return instance;
}
afterEach(() => vi.unstubAllGlobals());
describe("real agent text preview", () => {
  it("returns model output with a clear no-actions contract", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "How can I help?" }] } }] })));
    vi.stubGlobal("fetch", fetch);
    const result = await service().test("org", "agent", { message: "Create a ticket", language: "ta" });
    expect(result.reply).toBe("How can I help?");
    const body = JSON.parse(fetch.mock.calls[0]![1].body);
    expect(body.systemInstruction.parts[0].text).toContain("No actions can be executed here");
    expect(body.systemInstruction.parts[0].text).toContain("Respond in ta");
    expect(body).not.toHaveProperty("tools");
  });
  it("reports a provider error instead of pretending the test succeeded", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 429 })));
    await expect(service().test("org", "agent", { message: "Hello" })).rejects.toThrow("429");
  });
  it("validates configuration without billing a model request when there is no message", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    expect((await service().test("org", "agent")).ok).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });
});
