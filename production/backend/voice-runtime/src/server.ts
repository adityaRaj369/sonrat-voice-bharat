import { loadPreparedGreetings, refreshGreetingDefaults } from "./gateway/prepared-greetings.js";
import Fastify from "fastify";
import websocket from "@fastify/websocket";
import type { VoiceRuntimeConfig } from "./lib/config.js";
import { logger } from "./lib/logger.js";
import { DomainEventBus } from "./events/domain-events.js";
import { ToolRegistry } from "./tools/registry.js";
import { ToolExecutor } from "./tools/tool-executor.js";
import { createAIProvider, GeminiSessionManager } from "./ai/gemini-session-manager.js";
import { SessionManager } from "./sessions/session-manager.js";
import { VoiceGateway } from "./gateway/voice-gateway.js";
import { handleVoiceLinkSocket } from "./gateway/voicelink-gateway.js";
import { verifyVoiceLinkCallback } from "@sonrat/shared/telephony/voicelink-auth";
import { registerHealthRoutes } from "./routes/health.js";
import { registerSessionRoutes } from "./routes/sessions.js";
import { NoopSessionRegistry, RedisSessionRegistry, createRuntimeInstanceId } from "./sessions/session-registry.js";

export interface VoiceRuntimeApp {
  app: ReturnType<typeof Fastify>;
  sessions: SessionManager;
  events: DomainEventBus;
  close: () => Promise<void>;
}

export async function buildServer(
  config: VoiceRuntimeConfig,
): Promise<VoiceRuntimeApp> {
  loadPreparedGreetings();
  const refreshGreetings = () => refreshGreetingDefaults(config.apiInternalBaseUrl, config.INTERNAL_SERVICE_TOKEN ?? config.AUTH_SECRET)
    .catch(err => logger.warn({ err }, "greeting defaults refresh failed; retaining cached defaults"));
  await refreshGreetings();
  const greetingTimer = setInterval(() => { void refreshGreetings(); }, 30_000);
  greetingTimer.unref();
  const app = Fastify({
    logger: false,
  });

  await app.register(websocket);

  app.addHook("onClose", async () => { clearInterval(greetingTimer); });
  const events = new DomainEventBus();
  events.on("*", (event) => {
    logger.debug(
      {
        type: event.type,
        sessionId: event.sessionId,
        callId: event.callId,
      },
      "domain event",
    );
  });

  const tools = new ToolRegistry();
  const toolExecutor = new ToolExecutor(tools, {
    apiInternalBaseUrl: config.apiInternalBaseUrl,
    internalToken: config.INTERNAL_SERVICE_TOKEN ?? config.AUTH_SECRET,
    timeoutMs: config.VOICE_TOOL_TIMEOUT_MS,
  });
  const aiProvider = createAIProvider(config);
  const aiManager = new GeminiSessionManager(aiProvider);
  const sessionRegistry = config.VOICE_SESSION_REGISTRY_MODE === "noop"
    ? new NoopSessionRegistry()
    : new RedisSessionRegistry(config.REDIS_URL);
  if (config.VOICELINK_CALLING_ENABLED) {
    // Do not advertise a live telephony runtime that cannot coordinate calls
    // across replicas. A failed readiness check should stop deployment rather
    // than turn the first customer call into a silent carrier timeout.
    await sessionRegistry.ready();
  }
  const sessions = new SessionManager(aiManager, tools, toolExecutor, events, sessionRegistry, {
    instanceId: createRuntimeInstanceId(),
    sessionTtlSeconds: config.VOICE_SESSION_TTL_SECONDS,
    heartbeatSeconds: config.VOICE_SESSION_HEARTBEAT_SECONDS,
  });
  const gateway = new VoiceGateway(sessions, config);

  await registerHealthRoutes(app, sessions);
  await registerSessionRoutes(app, sessions, config.INTERNAL_SERVICE_TOKEN ?? config.AUTH_SECRET);

  app.addContentTypeParser(
    "*",
    { parseAs: "buffer" },
    (_req, body, done) => {
      done(null, body);
    },
  );

  app.all("/webhooks/*", async (req, reply) => {
    const targetUrl = `${config.API_INTERNAL_BASE_URL.replace(/\/$/, "")}${req.raw.url}`;
    const headers: Record<string, string> = {};
    for (const [key, val] of Object.entries(req.headers)) {
      if (val && key.toLowerCase() !== "host") {
        headers[key] = Array.isArray(val) ? val.join(", ") : String(val);
      }
    }
    const body =
      ["GET", "HEAD"].includes(req.method)
        ? undefined
        : Buffer.isBuffer(req.body)
          ? req.body
          : typeof req.body === "object"
            ? JSON.stringify(req.body)
            : (req.body as any);

    try {
      const res = await fetch(targetUrl, {
        method: req.method,
        headers,
        body,
      });
      reply.status(res.status);
      res.headers.forEach((val, key) => reply.header(key, val));
      const data = await res.arrayBuffer();
      return reply.send(Buffer.from(data));
    } catch (err) {
      logger.error({ err, targetUrl }, "failed to proxy webhook to api");
      return reply.status(502).send({ error: "Failed to forward webhook to API" });
    }
  });

  // Keep the provider's HTTP reachability probe separate from Fastify's
  // implicit HEAD route. The implicit route can collide during hot reloads
  // and leave the media gateway down while the API still appears healthy.
  app.route({
    method: "GET",
    url: "/",
    exposeHeadRoute: false,
    handler: async () => ({ status: "ok", service: "voice-runtime" }),
  });

  app.get("/ws/voicelink", { websocket: true }, (socket, req) => {
    handleVoiceLinkSocket(socket, req.raw.url ?? "", sessions, config);
  });

  // VoiceLink performs an authenticated HTTP call-start handshake before it
  // upgrades the same endpoint to the media WebSocket. The old combined
  // deployment accepted this provider callback at the edge; without it the
  // carrier receives 404 and the customer only hears ringing.
  app.post("/ws/voicelink", async (req, reply) => {
    const url = new URL(req.raw.url ?? "/ws/voicelink", "https://localhost");
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const valid =
      config.VOICELINK_CALLING_ENABLED &&
      /^[a-f0-9-]{36}$/i.test(organizationId) &&
      verifyVoiceLinkCallback(
        config.VOICELINK_CALLBACK_SECRET,
        organizationId,
        "media",
        url.searchParams.get("key") ?? undefined,
      );
    if (!valid) return reply.status(401).send({ status: false, error: "Unauthorized" });
    // VoiceLink's current WebSocket API performs an HTTP pre-connect POST
    // before it upgrades the media stream.  A pending acknowledgement keeps
    // the call leg alive while the provider establishes the WebSocket.
    return reply.status(200).send({
      status: true,
      success: true,
      accepted: true,
      pending: true,
    });
  });

  app.get("/ws/session", { websocket: true }, (socket) => {
    gateway.handleSessionSocket(socket);
  });

  const close = async () => {
    await sessions.shutdownAll("server_close");
    await app.close();
  };

  return { app, sessions, events, close };
}
