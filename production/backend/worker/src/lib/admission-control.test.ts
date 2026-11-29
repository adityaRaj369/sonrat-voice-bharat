import { describe, expect, it, beforeEach } from "vitest";
import { AdmissionController } from "./admission.js";

function createMemoryRedis() {
  const store = new Map<string, Map<string, number>>();
  let now = 0;
  return {
    advance(ms: number) { now += ms; },
    async eval(_script: string, _keys: number, key: string, first: string, ttl?: string, token?: string) {
      const leases = store.get(key) ?? new Map<string, number>();
      for (const [id, expires] of leases) if (expires <= now) leases.delete(id);
      if (token !== undefined) {
        if (leases.size >= Number(first) || leases.has(token)) return 0;
        leases.set(token, now + Number(ttl) * 1000); store.set(key, leases); return 1;
      }
      return leases.delete(first) ? 1 : 0;
    },
  };
}

describe("AdmissionController", () => {
  let admission: AdmissionController;

  beforeEach(() => {
    admission = new AdmissionController(createMemoryRedis() as never);
  });

  it("allows up to limit then denies", async () => {
    const t1 = await admission.tryAcquire("org:1", 2);
    const t2 = await admission.tryAcquire("org:1", 2);
    const t3 = await admission.tryAcquire("org:1", 2);
    expect(t1).toBeTruthy();
    expect(t2).toBeTruthy();
    expect(t3).toBeNull();
    await admission.release("org:1", t1!);
    const t4 = await admission.tryAcquire("org:1", 2);
    expect(t4).toBeTruthy();
  });

  it("never admits more than the limit under concurrent acquisition", async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () => admission.tryAcquire("org:concurrent", 3)),
    );
    expect(results.filter(Boolean)).toHaveLength(3);
  });

  it("withAdmission releases after success and failure", async () => {
    const result = await admission.withAdmission("c:1", 1, async () => 42);
    expect(result).toBe(42);
    await expect(
      admission.withAdmission("c:1", 1, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    const token = await admission.tryAcquire("c:1", 1);
    expect(token).toBeTruthy();
  });
  it("reclaims an expired individual lease while other reservations remain live", async () => {
    const redis = createMemoryRedis();
    const controller = new AdmissionController(redis as never);
    const expired = await controller.tryAcquire("org", 2, 1);
    const live = await controller.tryAcquire("org", 2, 30);
    redis.advance(1001);
    expect(await controller.tryAcquire("org", 2, 30)).toBeTruthy();
    expect(await controller.tryAcquire("org", 2, 30)).toBeNull();
    await controller.release("org", expired!);
    expect(await controller.tryAcquire("org", 2, 30)).toBeNull();
    await controller.release("org", live!);
    expect(await controller.tryAcquire("org", 2, 30)).toBeTruthy();
  });

});
