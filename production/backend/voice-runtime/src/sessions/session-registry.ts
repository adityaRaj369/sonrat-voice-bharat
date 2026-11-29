import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import { childLogger } from "../lib/logger.js";

export interface SessionOwnership {
  callId: string;
  sessionId: string;
  organizationId: string;
  instanceId: string;
  claimedAt: string;
}

export interface SessionRegistry {
  ready(): Promise<void>;
  claim(ownership: SessionOwnership, ttlSeconds: number): Promise<boolean>;
  heartbeat(callId: string, sessionId: string, ttlSeconds: number): Promise<boolean>;
  release(callId: string, sessionId: string): Promise<void>;
  close(): Promise<void>;
}

/** Used by unit tests and explicitly local/mock runs without Redis. */
export class NoopSessionRegistry implements SessionRegistry {
  async ready(): Promise<void> { /* no-op */ }
  async claim(): Promise<boolean> { return true; }
  async heartbeat(): Promise<boolean> { return true; }
  async release(): Promise<void> { /* no-op */ }
  async close(): Promise<void> { /* no-op */ }
}

const compareAndExpire = `
local current = redis.call("GET", KEYS[1])
if current == ARGV[1] then
  redis.call("EXPIRE", KEYS[1], ARGV[2])
  return 1
end
return 0
`;

const compareAndDelete = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

/**
 * Redis-backed ownership for live calls.
 *
 * The WebSocket and Gemini objects remain process-local (they cannot be moved
 * between nodes), while Redis makes the ownership decision global. This is
 * what prevents two horizontally scaled runtimes from starting two AI legs
 * for the same carrier call.
 */
export class RedisSessionRegistry implements SessionRegistry {
  private readonly log = childLogger({ component: "session-registry" });
  private readonly prefix: string;
  private readonly redis: Redis;

  constructor(redisUrl: string, namespace = "sonrat:voice-session") {
    this.prefix = namespace;
    this.redis = new Redis(redisUrl, {
      lazyConnect: true,
      enableReadyCheck: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      retryStrategy: (times) => Math.min(times * 250, 2000),
    });
    this.redis.on("error", (err: Error) => {
      this.log.error({ err }, "session registry redis error");
    });
  }

  private key(callId: string): string {
    return `${this.prefix}:${callId}`;
  }

  private async ensureConnected(): Promise<void> {
    if (this.redis.status === "wait" || this.redis.status === "end") {
      await this.redis.connect();
    }
  }

  async ready(): Promise<void> {
    await this.ensureConnected();
    await this.redis.ping();
  }

  async claim(ownership: SessionOwnership, ttlSeconds: number): Promise<boolean> {
    await this.ensureConnected();
    const value = JSON.stringify(ownership);
    const result = await this.redis.set(this.key(ownership.callId), value, "EX", ttlSeconds, "NX");
    return result === "OK";
  }

  async heartbeat(callId: string, sessionId: string, ttlSeconds: number): Promise<boolean> {
    await this.ensureConnected();
    const key = this.key(callId);
    const current = await this.redis.get(key);
    if (!current) return false;
    let ownership: SessionOwnership;
    try {
      ownership = JSON.parse(current) as SessionOwnership;
    } catch {
      return false;
    }
    if (ownership.sessionId !== sessionId) return false;
    const result = await this.redis.eval(compareAndExpire, 1, key, current, String(ttlSeconds));
    return Number(result) === 1;
  }

  async release(callId: string, sessionId: string): Promise<void> {
    try {
      await this.ensureConnected();
      const key = this.key(callId);
      const current = await this.redis.get(key);
      if (!current) return;
      let ownership: SessionOwnership;
      try {
        ownership = JSON.parse(current) as SessionOwnership;
      } catch {
        return;
      }
      if (ownership.sessionId !== sessionId) return;
      await this.redis.eval(compareAndDelete, 1, key, current);
    } catch (err) {
      this.log.warn({ err, callId, sessionId }, "session registry release failed");
    }
  }

  async close(): Promise<void> {
    if (this.redis.status === "end") return;
    await this.redis.quit();
  }
}

export function createRuntimeInstanceId(env: NodeJS.ProcessEnv = process.env): string {
  return env.VOICE_RUNTIME_INSTANCE_ID?.trim() || `${env.HOSTNAME || "voice-runtime"}:${randomUUID()}`;
}
