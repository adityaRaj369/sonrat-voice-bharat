import { PubSub, type Message } from "@google-cloud/pubsub";
import { getConfig } from "@sonrat/config";
import { JOB_NAMES, type JobName } from "./queues.js";
import { jobHandlers } from "./jobs/index.js";
import type { WorkerContext, WorkerJob } from "./jobs/types.js";
import { MockTelephonyClient } from "./integrations/mock-telephony.js";
import { AdmissionController } from "./lib/admission.js";
import { classifyFailure, computeBackoffMs } from "./lib/retry.js";
import { createRedisConnection, closeRedis } from "./lib/redis.js";
import { logger } from "./lib/logger.js";
import { db } from "@sonrat/database";
import { createServer } from "node:http";
import { delayedDelivery } from "./lib/delayed-delivery.js";
import { randomUUID } from "node:crypto";

type Envelope = WorkerJob<Record<string, unknown>> & { availableAt?: number };

export async function startWorker(): Promise<{ close: () => Promise<void> }> {
  const config = getConfig();
  const redis = createRedisConnection(config.REDIS_URL);
  const admission = new AdmissionController(redis);
  const pubsub = new PubSub(config.GCP_PROJECT_ID ? { projectId: config.GCP_PROJECT_ID } : undefined);
  const topic = pubsub.topic(config.PUBSUB_JOBS_TOPIC);
  const subscription = pubsub.subscription(config.PUBSUB_WORKER_SUBSCRIPTION, { flowControl: { maxMessages: Math.max(config.CALL_WORKER_CONCURRENCY, config.WHATSAPP_WORKER_CONCURRENCY) } });
  const telephony = new MockTelephonyClient();
  let accepting = true;
  const timers = new Set<NodeJS.Timeout>();

  const publish = async (job: Envelope, delayMs = 0) => {
    await topic.publishMessage({ data: Buffer.from(JSON.stringify({ ...job, availableAt: Date.now() + delayMs })), attributes: { jobName: job.name } });
  };
  const ctx: WorkerContext = {
    telephony, admission, voiceRuntimeUrl: config.VOICE_RUNTIME_URL, apiBaseUrl: config.API_INTERNAL_BASE_URL || config.API_BASE_URL,
    enqueue: async (name, data, opts) => {
      const id = opts?.jobId ?? `${name}-${randomUUID()}`;
      await publish({ id, name, data: data as Record<string, unknown>, attemptsMade: 0, opts: { attempts: 5, delay: opts?.delay, priority: opts?.priority } }, opts?.delay ?? 0);
    },
  };
  const handle = async (message: Message) => {
    let job: Envelope;
    try { job = JSON.parse(message.data.toString()) as Envelope; } catch { logger.error({ messageId: message.id }, "invalid Pub/Sub job"); message.ack(); return; }
    const wait = (job.availableAt ?? 0) - Date.now();
    if (wait > 0) {
      delayedDelivery(message, job, publish, timers);
      return;
    }
    if (!accepting) { await publish(job, 5_000); message.ack(); return; }
    const name = job.name as JobName;
    const handler = jobHandlers[name];
    if (!handler) {
      // During a Cloud Run rollout, the retiring revision can continue polling
      // briefly while the new revision is already publishing a newly-added job
      // type. Never acknowledge and lose that work. Republish it with a short
      // delay so the active revision can claim it after the rollout settles.
      logger.warn({ job }, "unknown job deferred for a compatible worker");
      await publish(job, 60_000);
      message.ack();
      return;
    }
    try { logger.info({ jobId: job.id, name, attempt: job.attemptsMade + 1 }, "job start"); await handler(job, ctx); logger.info({ jobId: job.id, name }, "job complete"); message.ack(); }
    catch (error) { const failureClass = classifyFailure(error); const attempts = job.attemptsMade + 1; const maxAttempts = job.opts?.attempts ?? 5; logger.error({ jobId: job.id, name, attempts, failureClass, err: error instanceof Error ? error.message : String(error) }, "job failed"); if (failureClass !== "PERMANENT" && attempts < maxAttempts) await publish({ ...job, attemptsMade: attempts }, computeBackoffMs({ attempt: attempts })); else logger.error({ jobId: job.id, name, data: job.data }, "job moved to dead-letter log"); message.ack(); }
  };
  subscription.on("message", (message) => { void handle(message).catch((err) => { logger.error({ err, messageId: message.id }, "delivery failed; leaving work for retry"); message.nack(); }); });
  subscription.on("error", (err) => logger.error({ err }, "Pub/Sub subscription error"));

  // Recover a delivery only when a worker died after claiming it but before
  // Meta returned a provider message ID.
  await db.whatsAppMessage.updateMany({ where: { direction: "OUTBOUND", status: "SENDING", providerMessageId: null, updatedAt: { lt: new Date(Date.now() - 5 * 60_000) } }, data: { status: "QUEUED", errorCode: "STALE_SEND_RECOVERED", errorMessage: "Recovered after an interrupted delivery attempt" } });
  const queuedWhatsApp = await db.whatsAppMessage.findMany({ where: { direction: "OUTBOUND", status: "QUEUED", providerMessageId: null }, select: { id: true, organizationId: true }, take: 1000, orderBy: { createdAt: "asc" } });
  for (const message of queuedWhatsApp) await ctx.enqueue("send_whatsapp_message", { organizationId: message.organizationId, messageId: message.id }, { jobId: `whatsapp-send-${message.id}` });
  let lastVoiceLinkCapacityBucket = -1;
  const maintenanceTimer = setInterval(() => {
    void ctx.enqueue(
      JOB_NAMES.process_outbox,
      { batchSize: 50 },
      { jobId: `outbox-${Math.floor(Date.now() / config.OUTBOX_POLL_INTERVAL_MS)}` },
    );
    const voiceLinkCapacityBucket = Math.floor(Date.now() / (15 * 60_000));
    if (voiceLinkCapacityBucket !== lastVoiceLinkCapacityBucket) {
      lastVoiceLinkCapacityBucket = voiceLinkCapacityBucket;
      void ctx.enqueue(
        JOB_NAMES.cleanup_expired_sessions,
        { olderThanMinutes: 120 },
        { jobId: `cleanup-${Math.floor(Date.now() / (15 * 60_000))}` },
      );
      void ctx.enqueue(
        JOB_NAMES.reconcile_voicelink_capacity,
        { limit: 100 },
        { jobId: `voicelink-capacity-${voiceLinkCapacityBucket}` },
      );
      void ctx.enqueue(
        JOB_NAMES.reconcile_credit_reservations,
        { limit: 100 },
        { jobId: `credit-reservations-${voiceLinkCapacityBucket}` },
      );
    }
  }, config.OUTBOX_POLL_INTERVAL_MS);
  let healthServer: ReturnType<typeof createServer> | undefined;
  const close = async () => { accepting = false; clearInterval(maintenanceTimer); for (const timer of timers) clearTimeout(timer); await subscription.close(); await pubsub.close(); await closeRedis(); await new Promise<void>((resolve) => { if (!healthServer) return resolve(); healthServer.close(() => resolve()); }); };
  const port = Number(process.env.PORT ?? 8080);
  healthServer = createServer((req, res) => { if (req.url === "/healthz" || req.url === "/") { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ status: "ok", service: "worker", queue: "pubsub" })); return; } res.writeHead(404); res.end(); });
  await new Promise<void>((resolve, reject) => { healthServer!.once("error", reject); healthServer!.listen(port, "0.0.0.0", () => resolve()); });
  logger.info({ port, topic: config.PUBSUB_JOBS_TOPIC, subscription: config.PUBSUB_WORKER_SUBSCRIPTION }, "worker started with Pub/Sub");
  return { close };
}

startWorker().then(({ close }) => { const shutdown = async (signal: string) => { logger.info({ signal }, "shutdown signal"); await close(); process.exit(0); }; process.on("SIGINT", () => void shutdown("SIGINT")); process.on("SIGTERM", () => void shutdown("SIGTERM")); }).catch((err) => { logger.error({ err }, "worker failed to start"); process.exit(1); });
