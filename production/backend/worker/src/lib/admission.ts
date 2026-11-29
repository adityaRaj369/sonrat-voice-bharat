import type { Redis } from "ioredis";
import { randomUUID } from "node:crypto";
import { TransientJobError } from "./retry.js";

import { ACQUIRE_CALL_LEASE, RELEASE_CALL_LEASE } from "@sonrat/shared";

/**
 * Redis-based semaphore for org/campaign concurrency limits.
 */
export class AdmissionController {
  constructor(
    private readonly redis: Redis,
    private readonly keyPrefix = "sonrat:call-start:v3",
  ) {}

  private key(scope: string): string {
    return `${this.keyPrefix}:${scope}`;
  }

  async tryAcquire(
    scope: string,
    limit: number,
    ttlSeconds = 120,
  ): Promise<string | null> {
    if (limit <= 0) return null;
    const token = randomUUID();
    const key = this.key(scope);
    const acquired = await this.redis.eval(
      ACQUIRE_CALL_LEASE,
      1,
      key,
      String(limit),
      String(ttlSeconds),
      token,
    );
    return Number(acquired) === 1 ? token : null;
  }

  async release(scope: string, token: string): Promise<void> {
    const key = this.key(scope);
    await this.redis.eval(RELEASE_CALL_LEASE, 1, key, token);
  }

  async withAdmission<T>(
    scope: string,
    limit: number,
    fn: () => Promise<T>,
  ): Promise<T> {
    const token = await this.tryAcquire(scope, limit);
    if (!token) {
      throw new TransientJobError(
        `Admission denied for ${scope} (limit=${limit})`,
      );
    }
    try {
      return await fn();
    } finally {
      await this.release(scope, token);
    }
  }

  /** Fixed-window CPS gate. It limits carrier submissions, not call duration. */
  async enforceRate(scope: string, limitPerSecond: number): Promise<void> {
    const key = `${this.keyPrefix}:rate:${scope}:${Math.floor(Date.now() / 1000)}`;
    const count = Number(await this.redis.incr(key));
    if (count === 1) await this.redis.expire(key, 2);
    if (count > limitPerSecond)
      throw new TransientJobError(
        `Carrier start rate reached for ${scope} (cps=${limitPerSecond})`,
      );
  }
}

/**
 * Calling-window check in campaign timezone.
 * start/end are "HH:mm" 24h strings.
 */
export function isWithinCallingHours(
  now: Date,
  startHhmm: string,
  endHhmm: string,
  timeZone: string,
): boolean {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  const nowMins = hour * 60 + minute;

  const [sh, sm] = startHhmm.split(":").map(Number);
  const [eh, em] = endHhmm.split(":").map(Number);
  const startMins = (sh ?? 0) * 60 + (sm ?? 0);
  const endMins = (eh ?? 0) * 60 + (em ?? 0);

  if (startMins === endMins) return true; // 24h window
  if (startMins < endMins) {
    return nowMins >= startMins && nowMins < endMins;
  }
  // Overnight window e.g. 22:00-06:00
  return nowMins >= startMins || nowMins < endMins;
}

export function assertCallingWindow(params: {
  now?: Date;
  start: string;
  end: string;
  timeZone: string;
}): void {
  if (
    process.env.DEMO_MODE === "true" ||
    process.env.NODE_ENV === "development"
  ) {
    // In demo or development mode, allow instant dialing for testing
    return;
  }
  const now = params.now ?? new Date();
  if (!isWithinCallingHours(now, params.start, params.end, params.timeZone)) {
    throw new TransientJobError(
      `Outside calling hours ${params.start}-${params.end} (${params.timeZone})`,
    );
  }
}
