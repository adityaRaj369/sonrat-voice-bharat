import { db, type CallStatus, type Prisma } from "@sonrat/database";
import {
  CallStateMachine,
  ConflictError,
  NotFoundError,
  type CallStatus as SharedCallStatus,
} from "@sonrat/shared";
import { logger } from "../lib/logger.js";
import { SupportCallbackLifecycleService } from "./support-callback-lifecycle.service.js";
import { AdmissionControlService } from "./admission-control.service.js";
import { CreditService } from "./credit.service.js";

export interface TransitionInput {
  organizationId: string;
  callId: string;
  to: SharedCallStatus;
  reason?: string;
  payload?: Record<string, unknown>;
  actor?: string;
}

/**
 * Sole authority for Call.status mutations.
 * All other services must call this — never update status directly.
 */
export class CallStateService {
  constructor(
    private readonly supportCallbacks = new SupportCallbackLifecycleService(),
    private readonly admission = new AdmissionControlService(),
    private readonly credits = new CreditService(),
  ) {}

  async transition(input: TransitionInput) {
    const call = await db.call.findFirst({
      where: { id: input.callId, organizationId: input.organizationId },
    });
    if (!call) throw new NotFoundError("Call");

    const from = call.status as SharedCallStatus;
    const to = input.to;

    if (from === to) {
      return call;
    }

    if (!CallStateMachine.canTransition(from, to)) {
      throw new ConflictError(`Invalid call state transition: ${from} -> ${to}`, {
        from,
        to,
        callId: input.callId,
      });
    }

    CallStateMachine.transition(from, to);

    const now = new Date();
    const data: Prisma.CallUpdateInput = {
      status: to as CallStatus,
    };

    if (to === "INITIATING" || to === "RINGING") {
      data.startedAt = call.startedAt ?? now;
    }
    if (to === "CONNECTED" || to === "AI_ACTIVE") {
      data.connectedAt = call.connectedAt ?? now;
      data.startedAt = call.startedAt ?? now;
    }
    if (
      to === "COMPLETED" ||
      to === "FAILED" ||
      to === "CANCELLED" ||
      to === "NO_ANSWER" ||
      to === "BUSY"
    ) {
      data.endedAt = now;
      if (call.connectedAt) {
        data.durationSeconds = Math.max(
          0,
          Math.floor((now.getTime() - call.connectedAt.getTime()) / 1000),
        );
      }
      if (input.reason) {
        data.failureReason = input.reason;
      }
    }

    const updated = await db.$transaction(async (tx) => {
      // Compare-and-swap the status so concurrent provider callbacks cannot
      // silently overwrite one another or emit a false audit event.
      const changed = await tx.call.updateMany({
        where: {
          id: call.id,
          organizationId: input.organizationId,
          status: call.status,
        },
        data,
      });
      if (changed.count !== 1) {
        throw new ConflictError("Call changed while this transition was being applied", {
          callId: input.callId,
          expectedStatus: from,
          requestedStatus: to,
        });
      }

      const next = await tx.call.findUniqueOrThrow({ where: { id: call.id } });

      await tx.callEvent.create({
        data: {
          organizationId: input.organizationId,
          callId: call.id,
          type: `status.${to.toLowerCase()}`,
          payload: {
            from,
            to,
            reason: input.reason,
            actor: input.actor ?? "system",
            ...(input.payload ?? {}),
          },
        },
      });

      return next;
    });

    logger.info("call_state_transition", {
      organization_id: input.organizationId,
      call_id: input.callId,
      from,
      to,
    });

    if (
      to === "COMPLETED" ||
      to === "FAILED" ||
      to === "NO_ANSWER" ||
      to === "BUSY" ||
      to === "CANCELLED"
    ) {
      await this.supportCallbacks.syncCallStatus({
        organizationId: input.organizationId,
        callId: input.callId,
        status: to,
        reason: input.reason,
      });
      await this.admission.releaseCallLease(input.organizationId, call.metadata);
      // Settlement is idempotent and may also be triggered by provider cost
      // reconciliation. A billing outage must never undo the call transition.
      await this.credits.settleCall(input.callId).catch((error) => {
        logger.error("call_credit_settlement_failed", {
          organization_id: input.organizationId,
          call_id: input.callId,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }

    return updated;
  }

  async assertCanTransition(
    from: SharedCallStatus,
    to: SharedCallStatus,
  ): Promise<boolean> {
    return CallStateMachine.canTransition(from, to);
  }
}
