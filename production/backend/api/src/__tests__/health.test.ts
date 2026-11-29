import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ database: vi.fn(), redis: vi.fn() }));
vi.mock("@sonrat/database", () => ({ db: { $queryRaw: mocks.database } }));
vi.mock("../lib/redis.js", () => ({ redisPing: mocks.redis }));
import health from "../routes/v1/health.js";
describe("API readiness", () => {
  beforeEach(() => {
    mocks.database.mockResolvedValue([]);
    mocks.redis.mockResolvedValue(true);
  });
  it("requires database and Redis", async () => {
    const response = await health.request("/ready");
    expect(response.status).toBe(200);
  });
  it("does not report ready when Redis is unavailable", async () => {
    mocks.redis.mockResolvedValue(false);
    const response = await health.request("/ready");
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      checks: { database: true, redis: false },
    });
  });
  it("does not report ready when the database is unavailable", async () => {
    mocks.database.mockRejectedValue(new Error("offline"));
    expect((await health.request("/ready")).status).toBe(503);
  });
});
