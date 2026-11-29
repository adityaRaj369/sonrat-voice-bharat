import type { AdmissionController } from "../lib/admission.js";
import type { TelephonyClient } from "../integrations/mock-telephony.js";
import type { JobName } from "../queues.js";

export interface WorkerContext {
  telephony: TelephonyClient;
  admission: AdmissionController;
  /** Produce follow-up jobs with backpressure awareness */
  enqueue: <T>(
    name: JobName,
    data: T,
    opts?: { jobId?: string; delay?: number; priority?: number },
  ) => Promise<void>;
  voiceRuntimeUrl: string;
  apiBaseUrl: string;
}

/** Transport-neutral job shape. Jobs are delivered by Pub/Sub in production
 * and deliberately do not expose BullMQ/Redis types to business handlers. */
export interface WorkerJob<T = unknown> {
  id: string;
  name: string;
  data: T;
  attemptsMade: number;
  opts: { attempts?: number; delay?: number; priority?: number };
}

export type JobHandler<T = unknown> = (
  job: WorkerJob<T>,
  ctx: WorkerContext,
) => Promise<unknown>;

export interface IdempotentJobData {
  organizationId: string;
  idempotencyKey?: string;
}
