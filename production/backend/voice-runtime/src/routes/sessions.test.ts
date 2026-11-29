import Fastify from "fastify";
import { describe, expect, it, vi } from "vitest";
import { registerSessionRoutes } from "./sessions.js";
describe("internal session controls", () => {
  it("requires authentication on every control route before accessing sessions", async () => {
    const app = Fastify(), sessions = { list: vi.fn(() => []), get: vi.fn(), create: vi.fn(), shutdown: vi.fn(), reconnect: vi.fn() };
    await registerSessionRoutes(app, sessions as never, "service-secret");
    for (const [method, url] of [["GET", "/sessions"], ["GET", "/sessions/x"], ["POST", "/sessions"], ["POST", "/sessions/x/reconnect"], ["POST", "/sessions/x/shutdown"]] as const) {
      expect((await app.inject({method,url})).statusCode).toBe(401);
    }
    expect(sessions.list).not.toHaveBeenCalled(); expect(sessions.create).not.toHaveBeenCalled(); expect(sessions.shutdown).not.toHaveBeenCalled();
    expect((await app.inject({method:"GET",url:"/sessions",headers:{authorization:"Bearer wrong-secret"}})).statusCode).toBe(401);
    expect((await app.inject({method:"GET",url:"/sessions",headers:{authorization:"Bearer service-secret"}})).statusCode).toBe(200);
    await app.close();
  });
});
