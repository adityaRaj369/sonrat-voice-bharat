import { db } from "@sonrat/database";
import { PermanentJobError, TransientJobError } from "../lib/retry.js";
import type { JobHandler } from "./types.js";

export interface ScheduleCampaignData {
  organizationId: string;
  campaignId: string;
  /** Max create_outbound_call jobs to enqueue in this tick (backpressure). */
  batchSize?: number;
}

/**
 * Controlled batch production for large campaigns — enqueues a limited number
 * of outbound call jobs per tick to avoid flooding Redis/telephony.
 */
export const scheduleCampaign: JobHandler<ScheduleCampaignData> = async (
  job,
  ctx,
) => {
  const { organizationId, campaignId, batchSize = 25 } = job.data;

  const campaign = await db.campaign.findFirst({
    where: { id: campaignId, organizationId, deletedAt: null },
  });
  if (!campaign) throw new PermanentJobError(`Campaign not found: ${campaignId}`);

  if (campaign.status === "DRAFT") {
    await db.campaign.update({
      where: { id: campaignId },
      data: { status: "RUNNING", startAt: campaign.startAt ?? new Date() },
    });
  } else if (campaign.status === "SCHEDULED") {
    await db.campaign.update({
      where: { id: campaignId },
      data: { status: "RUNNING" },
    });
  } else if (campaign.status !== "RUNNING") {
    throw new PermanentJobError(
      `Campaign ${campaignId} not schedulable in status ${campaign.status}`,
    );
  }

  const now = new Date();
  const contacts = await db.campaignContact.findMany({
    where: {
      campaignId,
      status: { in: ["QUEUED", "RETRY_SCHEDULED"] },
      OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
    },
    take: batchSize,
    orderBy: { createdAt: "asc" },
  });

  let enqueued = 0;
  for (const cc of contacts) {
    // Claim the contact before enqueueing. Without this atomic claim, the
    // scheduler can enqueue the same contact more than once while another
    // scheduler tick is still in flight.
    const claimed = await db.campaignContact.updateMany({
      where: {
        id: cc.id,
        status: { in: ["QUEUED", "RETRY_SCHEDULED"] },
        OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
      },
      data: { status: "INITIATING" },
    });
    if (claimed.count !== 1) continue;

    try {
      await ctx.enqueue(
        "create_outbound_call",
        {
          organizationId,
          campaignId,
          campaignContactId: cc.id,
          contactId: cc.contactId,
          idempotencyKey: `outbound:${campaignId}:${cc.contactId}:${cc.attemptCount}:${Date.now()}`,
        },
        {
          jobId: `create-outbound-call-${cc.id}-${cc.attemptCount}-${Date.now()}`,
          priority: campaign.priority,
        },
      );
    } catch (err) {
      await db.campaignContact.updateMany({ where: { id: cc.id, status: "INITIATING" }, data: { status: "QUEUED" } });
      throw err;
    }
    enqueued += 1;
  }

  // If more remain, re-queue schedule tick with delay (backpressure)
  const remaining = await db.campaignContact.count({
    where: {
      campaignId,
      status: { in: ["QUEUED", "RETRY_SCHEDULED"] },
      OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
    },
  });

  // Keep a running campaign alive until its next retry is due. Previously a
  // failed call could move to RETRY_SCHEDULED and this job would finish with
  // no future tick queued, leaving the contact permanently stuck.
  const nextRetry = await db.campaignContact.findFirst({
    where: {
      campaignId,
      status: "RETRY_SCHEDULED",
      nextAttemptAt: { not: null },
    },
    orderBy: { nextAttemptAt: "asc" },
    select: { nextAttemptAt: true },
  });

  if (remaining > 0) {
    await ctx.enqueue(
      "schedule_campaign",
      { organizationId, campaignId, batchSize },
      {
        jobId: `schedule-campaign-${campaignId}-${Date.now()}`,
        delay: 2_000,
      },
    );
  } else if (nextRetry?.nextAttemptAt) {
    await ctx.enqueue(
      "schedule_campaign",
      { organizationId, campaignId, batchSize },
      {
        jobId: `schedule-campaign-retry-${campaignId}-${nextRetry.nextAttemptAt.getTime()}`,
        delay: Math.max(1_000, nextRetry.nextAttemptAt.getTime() - Date.now()),
      },
    );
  } else {
    const stillActive = await db.campaignContact.count({
      where: {
        campaignId,
        status: {
          in: [
            "QUEUED",
            "INITIATING",
            "RINGING",
            "CONNECTED",
            "AI_ACTIVE",
            "RETRY_SCHEDULED",
          ],
        },
      },
    });
    if (stillActive === 0) {
      await db.campaign.update({
        where: { id: campaignId },
        data: { status: "COMPLETED", endAt: new Date() },
      });
    }
  }

  if (enqueued === 0 && remaining === 0) {
    // Nothing to do this tick — not an error
    return { enqueued: 0, remaining: 0 };
  }

  if (enqueued === 0 && remaining > 0) {
    throw new TransientJobError("No contacts ready; will retry schedule");
  }

  return { enqueued, remaining };
};
