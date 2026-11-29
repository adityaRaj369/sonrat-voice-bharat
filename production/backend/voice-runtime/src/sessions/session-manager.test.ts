import { describe, expect, it, beforeEach, vi } from "vitest";
vi.mock("../lib/api-client.js", () => ({
  recordConversationMessage: vi.fn().mockResolvedValue(undefined),
}));
import { DomainEventBus } from "../events/domain-events.js";
import { ToolRegistry } from "../tools/registry.js";
import { ToolExecutor } from "../tools/tool-executor.js";
import { MockAIProvider } from "../ai/mock-ai-session.js";
import { GeminiSessionManager } from "../ai/gemini-session-manager.js";
import { SessionManager } from "./session-manager.js";
import type { SessionOwnership, SessionRegistry } from "./session-registry.js";

class FakeRegistry implements SessionRegistry {
  claimed = new Map<string, SessionOwnership>();
  releases: string[] = [];
  async ready(): Promise<void> {}
  async claim(ownership: SessionOwnership): Promise<boolean> {
    if (this.claimed.has(ownership.callId)) return false;
    this.claimed.set(ownership.callId, ownership);
    return true;
  }
  async heartbeat(callId: string, sessionId: string): Promise<boolean> {
    return this.claimed.get(callId)?.sessionId === sessionId;
  }
  async release(callId: string, sessionId: string): Promise<void> {
    if (this.claimed.get(callId)?.sessionId === sessionId) {
      this.claimed.delete(callId);
      this.releases.push(callId);
    }
  }
  async close(): Promise<void> {}
}

describe("SessionManager state", () => {
  let sessions: SessionManager;

  beforeEach(() => {
    const events = new DomainEventBus();
    const tools = new ToolRegistry();
    const toolExecutor = new ToolExecutor(tools, {
      apiInternalBaseUrl: "http://localhost:4000/internal",
      fetchImpl: (async () =>
        new Response(JSON.stringify({ ok: true }), { status: 200 })) as typeof fetch,
    });
    const ai = new GeminiSessionManager(new MockAIProvider());
    sessions = new SessionManager(ai, tools, toolExecutor, events);
  });

  it("isolates 100 simultaneous callers across organisations using the same agent", async () => {
    const calls = await Promise.all(Array.from({ length: 100 }, (_, index) => sessions.create({
      callId: `concurrent-${index}`, organizationId: `org-${index % 2}`, agentId: "same-agent", agentVersionId: "v1", direction: "inbound",
      systemPrompt: "Test", defaultLanguage: "en", supportedLanguages: ["en", "hi", "bho", "kn", "ta", "bn"],
    })));
    expect(new Set(calls.map(call => call.id)).size).toBe(100);
    expect(sessions.activeCount).toBe(100);
    await sessions.shutdown(calls[0]!.id, "test");
    expect(sessions.getByCallId("concurrent-1")?.status).toBe("active");
    await Promise.all(calls.slice(1).map(call => sessions.shutdown(call.id, "test")));
    expect(sessions.activeCount).toBe(0);
  });

  it("creates an active session and tracks by callId", async () => {
    const session = await sessions.create({
      callId: "call-1",
      organizationId: "org-1",
      agentId: "agent-1",
      agentVersionId: "ver-1",
      direction: "outbound",
      systemPrompt: "Test agent",
      defaultLanguage: "en",
      supportedLanguages: ["en", "hi"],
    });

    expect(session.status).toBe("active");
    expect(sessions.get(session.id)?.id).toBe(session.id);
    expect(sessions.getByCallId("call-1")?.id).toBe(session.id);
    expect(sessions.activeCount).toBe(1);
    expect(session.getLanguageState().conversationLanguage).toBe("en");
  });

  it("reuses existing non-ended session for same callId", async () => {
    const a = await sessions.create({
      callId: "call-2",
      organizationId: "org-1",
      agentId: "agent-1",
      agentVersionId: "ver-1",
      direction: "inbound",
      systemPrompt: "Test",
      defaultLanguage: "en",
      supportedLanguages: ["en"],
    });
    const b = await sessions.create({
      callId: "call-2",
      organizationId: "org-1",
      agentId: "agent-1",
      agentVersionId: "ver-1",
      direction: "inbound",
      systemPrompt: "Test",
      defaultLanguage: "en",
      supportedLanguages: ["en"],
    });
    expect(a.id).toBe(b.id);
  });

  it("shuts down and clears session maps", async () => {
    const session = await sessions.create({
      callId: "call-3",
      organizationId: "org-1",
      agentId: "agent-1",
      agentVersionId: "ver-1",
      direction: "outbound",
      systemPrompt: "Test",
      defaultLanguage: "en",
      supportedLanguages: ["en"],
    });
    await sessions.shutdown(session.id, "test");
    expect(sessions.get(session.id)).toBeUndefined();
    expect(sessions.getByCallId("call-3")).toBeUndefined();
    expect(sessions.activeCount).toBe(0);
  });

  it("claims a call globally and releases ownership on shutdown", async () => {
    const registry = new FakeRegistry();
    const events = new DomainEventBus();
    const tools = new ToolRegistry();
    const toolExecutor = new ToolExecutor(tools, {
      apiInternalBaseUrl: "http://localhost:4000/internal",
      fetchImpl: (async () => new Response(JSON.stringify({ ok: true }), { status: 200 })) as typeof fetch,
    });
    sessions = new SessionManager(
      new GeminiSessionManager(new MockAIProvider()),
      tools,
      toolExecutor,
      events,
      registry,
      { instanceId: "instance-a", heartbeatSeconds: 3600 },
    );

    const session = await sessions.create({
      callId: "global-call-1",
      organizationId: "org-1",
      agentId: "agent-1",
      agentVersionId: "ver-1",
      direction: "inbound",
      systemPrompt: "Test",
      defaultLanguage: "en",
      supportedLanguages: ["en"],
    });

    expect(registry.claimed.get("global-call-1")?.instanceId).toBe("instance-a");
    await sessions.shutdown(session.id, "test");
    expect(registry.releases).toEqual(["global-call-1"]);
  });
});
