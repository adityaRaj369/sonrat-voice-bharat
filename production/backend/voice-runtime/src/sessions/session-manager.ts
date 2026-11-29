import {
  CallSession,
  type CreateCallSessionInput,
  type EndCallHandler,
  type OutboundAudioHandler,
} from "./call-session.js";
import type { GeminiSessionManager } from "../ai/gemini-session-manager.js";
import type { ToolExecutor } from "../tools/tool-executor.js";
import type { ToolRegistry } from "../tools/registry.js";
import type { DomainEventBus } from "../events/domain-events.js";
import { childLogger } from "../lib/logger.js";
import { NoopSessionRegistry, type SessionRegistry } from "./session-registry.js";
import { randomUUID } from "node:crypto";

export interface CreateSessionHooks {
  onOutboundAudio?: OutboundAudioHandler;
  onClear?: () => void;
  onEndCall?: EndCallHandler;
}

export class SessionManager {
  private sessions = new Map<string, CallSession>();
  private byCallId = new Map<string, string>();
  /** Prevent duplicate Gemini sessions when carrier start/reconnect events race. */
  private creating = new Map<string, Promise<CallSession>>();
  private readonly log = childLogger({ component: "session-manager" });
  private readonly registry: SessionRegistry;
  private readonly instanceId: string;
  private readonly sessionTtlSeconds: number;
  private readonly heartbeatSeconds: number;
  private heartbeats = new Map<string, ReturnType<typeof setInterval>>();

  constructor(
    private readonly aiManager: GeminiSessionManager,
    private readonly tools: ToolRegistry,
    private readonly toolExecutor: ToolExecutor,
    private readonly events: DomainEventBus,
    registry: SessionRegistry = new NoopSessionRegistry(),
    options: {
      instanceId?: string;
      sessionTtlSeconds?: number;
      heartbeatSeconds?: number;
    } = {},
  ) {
    this.registry = registry;
    this.instanceId = options.instanceId ?? `voice-runtime:${randomUUID()}`;
    this.sessionTtlSeconds = options.sessionTtlSeconds ?? 45;
    this.heartbeatSeconds = options.heartbeatSeconds ?? 15;
  }

  async create(
    input: CreateCallSessionInput,
    hooks: CreateSessionHooks = {},
  ): Promise<CallSession> {
    const existingId = this.byCallId.get(input.callId);
    if (existingId) {
      const existing = this.sessions.get(existingId);
      if (existing && existing.status !== "ended" && existing.status !== "failed") {
        if (hooks.onOutboundAudio) {
          existing.onOutboundAudio(hooks.onOutboundAudio);
        }
        if (hooks.onClear) {
          existing.pipeline.interruption.setClearHandler(hooks.onClear);
        }
        if (hooks.onEndCall) {
          existing.onEndCall(hooks.onEndCall);
        }
        return existing;
      }
    }

    const pending = this.creating.get(input.callId);
    if (pending) {
      const existing = await pending;
      this.bindHooks(existing, hooks);
      return existing;
    }

    const creation = this.createFresh(input, hooks);
    this.creating.set(input.callId, creation);
    try {
      return await creation;
    } finally {
      if (this.creating.get(input.callId) === creation) {
        this.creating.delete(input.callId);
      }
    }
  }

  private bindHooks(session: CallSession, hooks: CreateSessionHooks): void {
    if (hooks.onOutboundAudio) session.onOutboundAudio(hooks.onOutboundAudio);
    if (hooks.onClear) session.pipeline.interruption.setClearHandler(hooks.onClear);
    if (hooks.onEndCall) session.onEndCall(hooks.onEndCall);
  }

  private async createFresh(
    input: CreateCallSessionInput,
    hooks: CreateSessionHooks,
  ): Promise<CallSession> {
    // Check once more after acquiring the per-call creation slot. A second
    // provider start event may have populated the maps while it was waiting.
    const existingId = this.byCallId.get(input.callId);
    if (existingId) {
      const existing = this.sessions.get(existingId);
      if (existing && existing.status !== "ended" && existing.status !== "failed") {
        this.bindHooks(existing, hooks);
        return existing;
      }
    }

    const session = new CallSession(
      input,
      this.aiManager,
      this.tools,
      this.toolExecutor,
      this.events,
    );
    const claimed = await this.registry.claim(
      {
        callId: input.callId,
        sessionId: session.id,
        organizationId: input.organizationId,
        instanceId: this.instanceId,
        claimedAt: new Date().toISOString(),
      },
      this.sessionTtlSeconds,
    );
    if (!claimed) {
      throw new Error(`Call is already owned by another voice runtime: ${input.callId}`);
    }
    this.bindHooks(session, hooks);
    this.sessions.set(session.id, session);
    this.byCallId.set(input.callId, session.id);
    try {
      await session.start();
    } catch (error) {
      this.sessions.delete(session.id);
      if (this.byCallId.get(input.callId) === session.id) {
        this.byCallId.delete(input.callId);
      }
      try {
        await session.shutdown("startup_failed");
      } catch {
        // Preserve the original startup error; cleanup is best effort.
      }
      await this.registry.release(input.callId, session.id);
      throw error;
    }
    this.startHeartbeat(session);
    this.log.info(
      { sessionId: session.id, callId: input.callId },
      "session created",
    );
    return session;
  }

  get(sessionId: string): CallSession | undefined {
    return this.sessions.get(sessionId);
  }

  getByCallId(callId: string): CallSession | undefined {
    const id = this.byCallId.get(callId);
    return id ? this.sessions.get(id) : undefined;
  }

  async reconnect(sessionId: string): Promise<CallSession> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session not found: ${sessionId}`);
    }
    await session.resume();
    return session;
  }

  async resume(callId: string): Promise<CallSession> {
    const session = this.getByCallId(callId);
    if (!session) {
      throw new Error(`No session for call: ${callId}`);
    }
    await session.resume();
    return session;
  }

  async shutdown(sessionId: string, reason?: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    this.stopHeartbeat(sessionId);
    await session.shutdown(reason);
    this.sessions.delete(sessionId);
    this.byCallId.delete(session.context.callId);
    await this.registry.release(session.context.callId, session.id);
  }

  async shutdownAll(reason = "server_shutdown"): Promise<void> {
    const ids = [...this.sessions.keys()];
    await Promise.all(ids.map((id) => this.shutdown(id, reason)));
    await this.registry.close();
  }

  private startHeartbeat(session: CallSession): void {
    const timer = setInterval(() => {
      void this.registry.heartbeat(session.context.callId, session.id, this.sessionTtlSeconds)
        .then((owned) => {
          if (!owned) {
            this.log.error({ sessionId: session.id, callId: session.context.callId }, "lost distributed session ownership");
            void this.shutdown(session.id, "session_ownership_lost");
          }
        })
        .catch((err) => this.log.error({ err, sessionId: session.id }, "session heartbeat failed"));
    }, this.heartbeatSeconds * 1000);
    timer.unref?.();
    this.heartbeats.set(session.id, timer);
  }

  private stopHeartbeat(sessionId: string): void {
    const timer = this.heartbeats.get(sessionId);
    if (!timer) return;
    clearInterval(timer);
    this.heartbeats.delete(sessionId);
  }

  list(): Array<{
    sessionId: string;
    callId: string;
    status: string;
    language: string;
  }> {
    return [...this.sessions.values()].map((s) => ({
      sessionId: s.id,
      callId: s.context.callId,
      status: s.status,
      language: s.context.language.conversationLanguage,
    }));
  }

  get activeCount(): number {
    return [...this.sessions.values()].filter(
      (s) => s.status === "active" || s.status === "connecting",
    ).length;
  }
}
