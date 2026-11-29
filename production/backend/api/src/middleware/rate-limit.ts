import type { Context, Next } from "hono";
import { RateLimitError } from "@sonrat/shared";
import { getRedis } from "../lib/redis.js";
import type { AppVariables } from "../lib/crypto.js";

type AppEnv = { Variables: AppVariables };

interface RateLimitOptions {
  windowSeconds: number;
  max: number;
  keyPrefix: string;
  /** Derive identity: ip, user, or org */
  identity?: "ip" | "user" | "org";
}

type LocalWindow = { count: number; resetAt: number };
const localWindows = new Map<string, LocalWindow>();
const MAX_LOCAL_KEYS = 10_000;

function incrementLocalWindow(key: string, windowSeconds: number): number {
  const now = Date.now();
  const current = localWindows.get(key);
  if (!current || current.resetAt <= now) {
    if (localWindows.size >= MAX_LOCAL_KEYS) {
      const oldestKey = localWindows.keys().next().value;
      if (oldestKey) localWindows.delete(oldestKey);
    }
    localWindows.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return 1;
  }
  current.count += 1;
  return current.count;
}

async function incrementWindow(key: string, windowSeconds: number): Promise<number> {
  const redis = getRedis();
  try {
    if (redis.status !== "ready") {
      // Don't block auth/UI when Redis is down — connect with a hard timeout.
      await Promise.race([
        redis.connect().catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, 250)),
      ]);
    }
    if (redis.status !== "ready") return incrementLocalWindow(key, windowSeconds);
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, windowSeconds);
    }
    return count;
  } catch {
    // Keep a bounded per-process fallback so a Redis outage cannot disable
    // authentication and campaign-start throttling completely. Redis remains
    // the authoritative shared limiter when available.
    return incrementLocalWindow(key, windowSeconds);
  }
}

export function rateLimit(options: RateLimitOptions) {
  return async (c: Context<AppEnv>, next: Next) => {
    const identity =
      options.identity === "user"
        ? c.get("userId")
        : options.identity === "org"
          ? c.get("organizationId")
          : (c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ??
            c.req.header("x-real-ip") ??
            "unknown");

    const key = `rl:${options.keyPrefix}:${identity ?? "anon"}`;
    const count = await incrementWindow(key, options.windowSeconds);

    c.header("X-RateLimit-Limit", String(options.max));
    if (count > 0) {
      c.header("X-RateLimit-Remaining", String(Math.max(0, options.max - count)));
    }

    if (count > options.max) {
      throw new RateLimitError(`Rate limit exceeded for ${options.keyPrefix}`);
    }

    await next();
  };
}

export const authRateLimit = rateLimit({
  keyPrefix: "auth",
  windowSeconds: 60,
  max: 20,
  identity: "ip",
});

export const campaignStartRateLimit = rateLimit({
  keyPrefix: "campaign-start",
  windowSeconds: 60,
  max: 10,
  identity: "org",
});
