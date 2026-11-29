import { db } from "@sonrat/database";
import type { CallStatus } from "@sonrat/shared";
import { AuditService } from "./audit.service.js";

type SupportCallStatus = Extract<
  CallStatus,
  "COMPLETED" | "FAILED" | "NO_ANSWER" | "BUSY" | "CANCELLED"
>;

function ticketUpdateFor(status: SupportCallStatus, current: string) {
  if (current === "closed")
    return { status: current, type: "customer_inform_call_finished" };
  if (status === "COMPLETED") {
    return { status: "resolved", type: "customer_inform_call_completed" };
  }
  return { status: "pending", type: "customer_inform_call_failed" };
}

export class SupportCallbackLifecycleService {
  constructor(private readonly audit = new AuditService()) {}

  async syncCallStatus(input: {
    organizationId: string;
    callId: string;
    status: SupportCallStatus;
    reason?: string;
  }) {
    const call = await db.call.findFirst({
      where: { id: input.callId, organizationId: input.organizationId },
    });
    if (!call || !call.metadata || typeof call.metadata !== "object") return null;

    const metadata = call.metadata as {
      supportTicketId?: unknown;
      supportCallback?: unknown;
    };
    if (
      metadata.supportCallback !== true ||
      typeof metadata.supportTicketId !== "string"
    ) {
      return null;
    }

    const ticket = await db.supportTicket.findFirst({
      where: { id: metadata.supportTicketId, organizationId: input.organizationId },
    });
    if (!ticket) return null;

    const next = ticketUpdateFor(input.status, ticket.status);
    const updated = await db.$transaction(async (tx) => {
      const result = await tx.supportTicket.update({
        where: { id: ticket.id },
        data: {
          status: next.status,
          revision: { increment: 1 },
        },
      });
      await tx.supportTicketEvent.create({
        data: {
          ticketId: ticket.id,
          actorUserId: null,
          type: next.type,
          body:
            input.status === "COMPLETED"
              ? `Customer notification call completed. Call ID: ${input.callId}`
              : `Customer notification call ${input.status.toLowerCase().replaceAll("_", " ")}. ${input.reason || "The ticket remains pending for follow-up."} Call ID: ${input.callId}`,
        },
      });
      return result;
    });

    await this.audit.log({
      organizationId: input.organizationId,
      action: `support.ticket.customer_notification.${input.status.toLowerCase()}`,
      resource: "support_ticket",
      resourceId: ticket.id,
      metadata: { callId: input.callId, reason: input.reason ?? null },
      before: ticket,
      after: updated,
    });
    return updated;
  }
}
