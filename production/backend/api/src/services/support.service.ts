import { db } from "@sonrat/database";
import type { Prisma } from "@sonrat/database";
import {
  ConflictError,
  NotFoundError,
  normalizePhone,
  ValidationError,
  createTicketSchema,
  updateTicketSchema,
} from "@sonrat/shared";
import { cursorWhere, paginateByCreatedAt } from "../lib/pagination.js";
import { CallService } from "./call.service.js";
import { AuditService } from "./audit.service.js";
import { whatsappService } from "./whatsapp.service.js";

const supportTicketInclude = {
  contact: true,
  call: true,
  events: { orderBy: { createdAt: "asc" as const } },
  followUps: { orderBy: { createdAt: "desc" as const } },
};

function phoneFromCallMetadata(
  metadata: Prisma.JsonValue | null | undefined,
): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata))
    return null;
  const record = metadata as Record<string, unknown>;
  for (const key of [
    "callerPhone",
    "customerPhone",
    "fromPhone",
    "recipientPhone",
    "toPhone",
  ]) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function firstValidPhone(
  candidates: Array<string | null | undefined>,
): string | null {
  for (const candidate of candidates) {
    if (!candidate?.trim()) continue;
    const normalized = normalizePhone(candidate.trim());
    if (normalized.valid && normalized.e164) return normalized.e164;
  }
  return null;
}

function resolveTicketPhone(ticket: {
  contact?: {
    normalizedPhone?: string | null;
    rawPhone?: string | null;
  } | null;
  call?: { metadata?: Prisma.JsonValue | null } | null;
}): string | null {
  return firstValidPhone([
    phoneFromCallMetadata(ticket.call?.metadata),
    ticket.contact?.normalizedPhone,
    ticket.contact?.rawPhone,
  ]);
}

function withResolvedTicketPhone<
  T extends Parameters<typeof resolveTicketPhone>[0],
>(ticket: T) {
  return { ...ticket, customerPhone: resolveTicketPhone(ticket) };
}

export class SupportService {
  constructor(
    private readonly calls = new CallService(),
    private readonly audit = new AuditService(),
  ) {}

  async list(
    organizationId: string,
    query: {
      limit: number;
      cursor?: string;
      search?: string;
      status?: string;
      category?: string;
    },
  ) {
    const rows = await db.supportTicket.findMany({
      where: {
        organizationId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.category ? { category: query.category } : {}),
        ...(query.search
          ? {
              OR: [
                {
                  subject: {
                    contains: query.search,
                    mode: "insensitive" as const,
                  },
                },
                {
                  description: {
                    contains: query.search,
                    mode: "insensitive" as const,
                  },
                },
                {
                  contact: {
                    is: {
                      OR: [
                        {
                          name: {
                            contains: query.search,
                            mode: "insensitive" as const,
                          },
                        },
                        {
                          rawPhone: {
                            contains: query.search,
                            mode: "insensitive" as const,
                          },
                        },
                        {
                          normalizedPhone: {
                            contains: query.search,
                            mode: "insensitive" as const,
                          },
                        },
                      ],
                    },
                  },
                },
              ],
            }
          : {}),
        ...(cursorWhere(query.cursor) || {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
      include: supportTicketInclude,
    });
    const page = paginateByCreatedAt(rows, query.limit);
    return { ...page, items: page.items.map(withResolvedTicketPhone) };
  }
  async get(organizationId: string, id: string) {
    const ticket = await db.supportTicket.findFirst({
      where: { id, organizationId },
      include: supportTicketInclude,
    });
    if (!ticket) throw new NotFoundError("Ticket");
    return withResolvedTicketPhone(ticket);
  }
  async create(
    organizationId: string,
    actorUserId: string | null,
    input: unknown,
    idempotencyKey: string,
  ) {
    const data = createTicketSchema.parse(input);
    const { complaintAt, ...ticketData } = data;
    if (
      data.contactId &&
      !(await db.contact.findFirst({
        where: { id: data.contactId, organizationId, deletedAt: null },
      }))
    )
      throw new NotFoundError("Customer");
    if (data.callId) {
      const call = await db.call.findFirst({
        where: { id: data.callId, organizationId },
      });
      if (!call || (data.contactId && data.contactId !== call.contactId))
        throw new NotFoundError("Call");
    }
    const ticket = await db.supportTicket.upsert({
      where: {
        organizationId_idempotencyKey: { organizationId, idempotencyKey },
      },
      update: {},
      create: {
        organizationId,
        ...ticketData,
        status: "new",
        complaintAt: complaintAt ? new Date(complaintAt) : new Date(),
        followUpStatus: data.followUpRequired ? "requested" : "not_required",
        idempotencyKey,
        events: {
          create: { actorUserId, type: "created", body: data.description },
        },
      },
      include: supportTicketInclude,
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "support.ticket.create",
      resource: "support_ticket",
      resourceId: ticket.id,
      metadata: { idempotencyKey },
      after: ticket,
    });
    const whatsappNotification = await whatsappService.notifyTicket(
      organizationId,
      {
        phone: resolveTicketPhone(ticket),
        ticketId: ticket.id,
        status: ticket.status,
        subject: ticket.subject,
      },
    );
    return { ...withResolvedTicketPhone(ticket), whatsappNotification };
  }
  async update(
    organizationId: string,
    actorUserId: string,
    id: string,
    input: unknown,
  ) {
    const { expectedRevision, comment, ...data } =
      updateTicketSchema.parse(input);
    if (
      data.assigneeUserId &&
      !(await db.organizationMember.findUnique({
        where: {
          organizationId_userId: {
            organizationId,
            userId: data.assigneeUserId,
          },
        },
      }))
    )
      throw new ValidationError("Assignee must belong to this company");
    const before = await db.supportTicket.findFirst({
      where: { id, organizationId },
      include: supportTicketInclude,
    });
    if (!before) throw new NotFoundError("Ticket");
    const updated = await db.$transaction(async (tx) => {
      const ticket = await tx.supportTicket.findFirst({
        where: { id, organizationId },
      });
      if (!ticket) throw new NotFoundError("Ticket");
      if (data.status && data.status !== ticket.status) {
        const allowedTransitions: Record<string, string[]> = {
          new: ["open", "in_progress", "awaiting_human", "resolved"],
          open: ["in_progress", "awaiting_human", "pending", "resolved"],
          in_progress: ["open", "awaiting_human", "pending", "resolved"],
          awaiting_human: ["open", "in_progress", "pending", "resolved"],
          pending: ["open", "in_progress", "awaiting_human", "resolved"],
          resolved: ["open", "in_progress", "closed"],
          closed: ["open"],
        };
        if (!allowedTransitions[ticket.status]?.includes(data.status)) {
          throw new ValidationError(
            `Invalid ticket status transition: ${ticket.status} -> ${data.status}`,
          );
        }
      }
      if (
        (data.status === "resolved" || data.status === "closed") &&
        !(data.resolution ?? ticket.resolution)?.trim()
      )
        throw new ValidationError(
          "A resolution is required before resolving or closing a ticket",
        );
      const changed = await tx.supportTicket.updateMany({
        where: { id, organizationId, revision: expectedRevision },
        data: {
          ...data,
          dueAt:
            data.dueAt === undefined
              ? undefined
              : data.dueAt
                ? new Date(data.dueAt)
                : null,
          revision: { increment: 1 },
        },
      });
      if (changed.count !== 1)
        throw new ConflictError(
          "Ticket was changed by another user. Reload before saving.",
        );
      await tx.supportTicketEvent.create({
        data: {
          ticketId: id,
          actorUserId,
          type: comment?.startsWith("customer_informed:")
            ? "customer_informed"
            : data.status && data.status !== ticket.status
              ? "status_changed"
              : data.assigneeUserId !== undefined
                ? "assigned"
                : "updated",
          body: comment?.startsWith("customer_informed:")
            ? comment.replace(/^customer_informed:\s*/, "")
            : comment ||
              (data.status
                ? `${ticket.status} -> ${data.status}`
                : `Updated: ${Object.keys(data).join(", ")}`),
        },
      });
      return tx.supportTicket.findFirstOrThrow({
        where: { id, organizationId },
        include: supportTicketInclude,
      });
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "support.ticket.update",
      resource: "support_ticket",
      resourceId: id,
      metadata: { comment: comment ?? null, fields: Object.keys(data) },
      before,
      after: updated,
    });
    let whatsappNotification: Awaited<
      ReturnType<typeof whatsappService.notifyTicket>
    > | null = null;
    if (
      updated.status !== before.status ||
      updated.resolution !== before.resolution
    ) {
      whatsappNotification = await whatsappService.notifyTicket(
        organizationId,
        {
          phone: resolveTicketPhone(updated),
          ticketId: updated.id,
          status: updated.status,
          subject: updated.subject,
        },
      );
    }
    return { ...withResolvedTicketPhone(updated), whatsappNotification };
  }

  async remove(organizationId: string, actorUserId: string, id: string) {
    const ticket = await db.supportTicket.findFirst({
      where: { id, organizationId },
    });
    if (!ticket) throw new NotFoundError("Ticket");
    await db.supportTicket.delete({ where: { id: ticket.id } });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "support.ticket.delete",
      resource: "support_ticket",
      resourceId: id,
      before: ticket,
    });
    return { ok: true as const };
  }

  async informCustomer(
    organizationId: string,
    actorUserId: string,
    id: string,
    input: { resolution?: string; comment?: string },
  ) {
    const ticket = await db.supportTicket.findFirst({
      where: { id, organizationId },
      include: {
        contact: true,
        call: true,
      },
    });
    if (!ticket) throw new NotFoundError("Ticket");
    if (!ticket.contactId || !ticket.contact?.normalizedPhone) {
      throw new ValidationError("Ticket has no callable customer phone number");
    }
    const resolution = (input.resolution ?? ticket.resolution ?? "").trim();
    if (!resolution) {
      throw new ValidationError(
        "Add a resolution before informing the customer",
      );
    }
    let agentId = ticket.call?.agentId ?? null;
    let agentVersionId = ticket.call?.agentVersionId ?? null;
    if (!agentId || !agentVersionId) {
      const candidates = await db.agent.findMany({
        where: {
          organizationId,
          status: "PUBLISHED",
          deletedAt: null,
          activeVersionId: { not: null },
        },
        include: {
          versions: {
            where: { status: "ACTIVE" },
            orderBy: { versionNumber: "desc" },
            take: 1,
          },
        },
        orderBy: { updatedAt: "desc" },
        take: 20,
      });
      const supportAgent = candidates.find((candidate) => {
        const general = (
          candidate.draftConfig as { general?: { purpose?: string } }
        )?.general;
        return (
          general?.purpose === "support" ||
          general?.purpose === "customer_service" ||
          general?.purpose === "whatsapp" ||
          general?.purpose === "hybrid"
        );
      });
      agentId = supportAgent?.id ?? null;
      agentVersionId = supportAgent?.versions[0]?.id ?? null;
    }
    if (!agentId || !agentVersionId) {
      throw new ValidationError(
        "Publish a support agent before informing the customer",
      );
    }

    const authorization = await db.humanFollowUp.create({
      data: {
        organizationId,
        ticketId: ticket.id,
        authorizedByUserId: actorUserId,
        action: "AI resolution call",
        notes: input.comment,
        status: "authorized",
      },
    });

    let callback;
    try {
      callback = await this.calls.initiateSupportCallback({
        organizationId,
        contactId: ticket.contactId,
        agentId,
        agentVersionId,
        phoneNumberId: ticket.call?.phoneNumberId,
        supportTicketId: ticket.id,
        idempotencyKey: `support-inform:${ticket.id}:${ticket.revision}`,
      });
    } catch (error) {
      await db.humanFollowUp.update({
        where: { id: authorization.id },
        data: {
          status: "cancelled",
          notes: `Callback could not start: ${error instanceof Error ? error.message : String(error)}`,
        },
      });
      throw error;
    }

    const updated = await db.$transaction(async (tx) => {
      await tx.supportTicket.update({
        where: { id: ticket.id },
        data: {
          resolution,
          status: ticket.status === "closed" ? "closed" : "pending",
          followUpRequired: true,
          followUpStatus: "pending",
          revision: { increment: 1 },
        },
      });
      await tx.supportTicketEvent.create({
        data: {
          ticketId: ticket.id,
          actorUserId,
          type: "customer_inform_call_started",
          body:
            input.comment ||
            `Resolution call started for ${ticket.contact?.normalizedPhone}. Ticket remains pending until the customer notification call completes. Call ID: ${callback.id}`,
        },
      });
      await tx.humanFollowUp.update({
        where: { id: authorization.id },
        data: {
          status: "pending",
          notes: input.comment || `AI resolution call ${callback.id}`,
        },
      });
      return tx.supportTicket.findFirstOrThrow({
        where: { id: ticket.id, organizationId },
        include: supportTicketInclude,
      });
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "support.ticket.inform_customer",
      resource: "support_ticket",
      resourceId: id,
      metadata: { callbackId: callback.id },
      before: ticket,
      after: updated,
    });
    return updated;
  }

  async authorizeFollowUp(
    organizationId: string,
    actorUserId: string,
    id: string,
    input: {
      action: string;
      notes?: string | null;
      scheduledAt?: string | null;
    },
  ) {
    const ticket = await db.supportTicket.findFirst({
      where: { id, organizationId },
    });
    if (!ticket) throw new NotFoundError("Ticket");
    const result = await db.$transaction(async (tx) => {
      const followUp = await tx.humanFollowUp.create({
        data: {
          organizationId,
          ticketId: id,
          authorizedByUserId: actorUserId,
          action: input.action,
          notes: input.notes,
          scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
          status: input.scheduledAt ? "pending" : "authorized",
        },
      });
      await tx.supportTicket.update({
        where: { id },
        data: {
          followUpRequired: true,
          followUpStatus: followUp.status,
          revision: { increment: 1 },
        },
      });
      await tx.supportTicketEvent.create({
        data: {
          ticketId: id,
          actorUserId,
          type: "follow_up_authorized",
          body: input.action,
        },
      });
      return followUp;
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "support.follow_up.authorize",
      resource: "support_ticket",
      resourceId: id,
      after: result,
    });
    return this.get(organizationId, id);
  }

  async updateFollowUp(
    organizationId: string,
    actorUserId: string,
    ticketId: string,
    followUpId: string,
    input: {
      status: "pending" | "completed" | "cancelled";
      notes?: string | null;
    },
  ) {
    const followUp = await db.humanFollowUp.findFirst({
      where: { id: followUpId, ticketId, organizationId },
    });
    if (!followUp) throw new NotFoundError("Follow-up");
    await db.$transaction(async (tx) => {
      await tx.humanFollowUp.update({
        where: { id: followUpId },
        data: {
          status: input.status,
          notes: input.notes ?? undefined,
          completedAt: input.status === "completed" ? new Date() : null,
        },
      });
      await tx.supportTicket.update({
        where: { id: ticketId },
        data: { followUpStatus: input.status, revision: { increment: 1 } },
      });
      await tx.supportTicketEvent.create({
        data: {
          ticketId,
          actorUserId,
          type: `follow_up_${input.status}`,
          body: input.notes || `Follow-up marked ${input.status}`,
        },
      });
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: `support.follow_up.${input.status}`,
      resource: "support_ticket",
      resourceId: ticketId,
      metadata: { followUpId },
    });
    return this.get(organizationId, ticketId);
  }
}
