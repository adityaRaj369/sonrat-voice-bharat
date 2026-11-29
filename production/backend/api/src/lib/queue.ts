import { PubSub } from "@google-cloud/pubsub";
import { randomUUID } from "node:crypto";
import { getConfig } from "@sonrat/config";
import { logger } from "./logger.js";

/** Queue names must match apps/worker/src/queues.ts */
export const QUEUE_NAMES = {
  DEFAULT: "sonrat-default",
  OUTBOUND_CALLS: "sonrat-calls",
  CONTACT_IMPORT: "sonrat-imports",
  CAMPAIGN_DISPATCH: "sonrat-campaigns",
  WEBHOOK_PROCESS: "sonrat-default",
  RECORDINGS: "sonrat-recordings",
  OUTBOX: "sonrat-outbox",
  WHATSAPP: "sonrat-whatsapp",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

const pubsub = new Map<string, PubSub>();
function publisher() {
  const config = getConfig();
  const projectId = config.GCP_PROJECT_ID ?? process.env.GOOGLE_CLOUD_PROJECT;
  const key = projectId ?? "default";
  const existing = pubsub.get(key);
  if (existing) return existing;
  const client = new PubSub(projectId ? { projectId } : undefined);
  pubsub.set(key, client);
  return client;
}

export async function enqueueJob<T extends Record<string, unknown>>(
  queueName: QueueName,
  jobName: string,
  data: T,
  opts?: { jobId?: string; delay?: number; priority?: number },
): Promise<string> {
  const config = getConfig();
  const jobId = opts?.jobId ?? `${jobName}-${randomUUID()}`;
  const topic = publisher().topic(config.PUBSUB_JOBS_TOPIC);
  await topic.publishMessage({
    data: Buffer.from(JSON.stringify({
      id: jobId,
      name: jobName,
      data,
      attemptsMade: 0,
      opts: { attempts: 5, delay: opts?.delay, priority: opts?.priority },
      availableAt: opts?.delay ? Date.now() + opts.delay : Date.now(),
    })),
    attributes: { queue: queueName, jobName },
  });
  logger.info("job_enqueued", {
    queue: queueName,
    job_name: jobName,
    job_id: jobId,
    organization_id: typeof data.organizationId === "string" ? data.organizationId : undefined,
  });
  return jobId;
}

export async function closeQueues(): Promise<void> {
  await Promise.all([...pubsub.values()].map((client) => client.close()));
  pubsub.clear();
}
