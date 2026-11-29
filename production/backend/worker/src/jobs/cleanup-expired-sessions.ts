import { db } from "@sonrat/database";
import type { JobHandler } from "./types.js";

export interface CleanupExpiredSessionsData {
  olderThanMinutes?: number;
}

export const cleanupExpiredSessions: JobHandler<
  CleanupExpiredSessionsData
> = async (job) => {
  const olderThanMinutes = job.data.olderThanMinutes ?? 120;
  const cutoff = new Date(Date.now() - olderThanMinutes * 60_000);
  const now = new Date();

  const result = await db.callSession.updateMany({
    where: {
      status: "active",
      startedAt: { lt: cutoff },
      endedAt: null,
    },
    data: {
      status: "expired",
      endedAt: now,
    },
  });

  // Provider callbacks can be lost while a process restarts or a tunnel is
  // unavailable. In that case the call row remains active forever and blocks
  // every later call for the organization. Reconcile only old, unterminated
  // calls; never touch a recent call that may still be live.
  const staleCalls = await db.call.findMany({
    where: {
      status: {
        in: [
          "QUEUED",
          "INITIATING",
          "RINGING",
          "CONNECTED",
          "AI_ACTIVE",
          "HUMAN_HANDOFF",
        ],
      },
      startedAt: { lt: cutoff },
      endedAt: null,
    },
    select: { id: true, organizationId: true },
  });

  for (const call of staleCalls) {
    await db.$transaction(async (tx) => {
      const changed = await tx.call.updateMany({
        where: { id: call.id, endedAt: null },
        data: {
          status: "FAILED",
          endedAt: now,
          failureReason: "stale_call_cleanup",
        },
      });

      if (changed.count === 1) {
        await tx.callEvent.create({
          data: {
            organizationId: call.organizationId,
            callId: call.id,
            type: "status.failed",
            payload: { reason: "stale_call_cleanup", cutoff: cutoff.toISOString() },
          },
        });
        await tx.callSession.updateMany({
          where: { callId: call.id, status: "active" },
          data: { status: "ended", endedAt: now },
        });
      }
    });
  }

  const idempotency = await db.idempotencyKey.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });

  return {
    expiredSessions: result.count,
    reconciledCalls: staleCalls.length,
    purgedIdempotencyKeys: idempotency.count,
  };
};
