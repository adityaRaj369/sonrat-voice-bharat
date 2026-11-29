import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  contactFindFirst: vi.fn(),
  callFindFirst: vi.fn(),
  ticketFindMany: vi.fn(),
  ticketFindFirst: vi.fn(),
  ticketUpsert: vi.fn(),
  ticketUpdateMany: vi.fn(),
  ticketFindFirstOrThrow: vi.fn(),
  eventCreate: vi.fn(),
  memberFindUnique: vi.fn(),
  auditLogCreate: vi.fn(),
}));

vi.mock("@sonrat/database", () => ({
  db: {
    contact: { findFirst: mocks.contactFindFirst },
    call: { findFirst: mocks.callFindFirst },
    auditLog: { create: mocks.auditLogCreate },
    organizationMember: { findUnique: mocks.memberFindUnique },
    supportTicket: {
      findMany: mocks.ticketFindMany,
      findFirst: mocks.ticketFindFirst,
      upsert: mocks.ticketUpsert,
    },
    $transaction: async (fn: (tx: unknown) => unknown) =>
      fn({
        supportTicket: {
          findFirst: mocks.ticketFindFirst,
          updateMany: mocks.ticketUpdateMany,
          findFirstOrThrow: mocks.ticketFindFirstOrThrow,
        },
        supportTicketEvent: { create: mocks.eventCreate },
      }),
  },
}));

import { SupportService } from "../services/support.service.js";

const orgId = "00000000-0000-4000-8000-000000000001";
const userId = "00000000-0000-4000-8000-000000000002";
const contactId = "00000000-0000-4000-8000-000000000003";
const otherContactId = "00000000-0000-4000-8000-000000000004";
const callId = "00000000-0000-4000-8000-000000000005";
const ticketId = "00000000-0000-4000-8000-000000000006";

describe("SupportService", () => {
  const service = new SupportService();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates tickets idempotently after validating customer and call scope", async () => {
    mocks.contactFindFirst.mockResolvedValue({ id: contactId });
    mocks.callFindFirst.mockResolvedValue({ id: callId, contactId });
    mocks.ticketUpsert.mockResolvedValue({ id: ticketId, subject: "Refund" });

    await service.create(
      orgId,
      userId,
      {
        subject: "Refund",
        description: "Customer says refund did not arrive.",
        contactId,
        callId,
      },
      "idem-1",
    );

    expect(mocks.ticketUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId_idempotencyKey: {
            organizationId: orgId,
            idempotencyKey: "idem-1",
          },
        },
        create: expect.objectContaining({
          organizationId: orgId,
          contactId,
          callId,
          idempotencyKey: "idem-1",
        }),
      }),
    );
  });

  it("rejects a call that belongs to a different contact", async () => {
    mocks.contactFindFirst.mockResolvedValue({ id: contactId });
    mocks.callFindFirst.mockResolvedValue({ id: callId, contactId: otherContactId });

    await expect(
      service.create(
        orgId,
        userId,
        {
          subject: "Wrong contact",
          description: "Should not attach.",
          contactId,
          callId,
        },
        "idem-2",
      ),
    ).rejects.toThrow("Call");

    expect(mocks.ticketUpsert).not.toHaveBeenCalled();
  });

  it("requires a resolution before resolving or closing", async () => {
    mocks.ticketFindFirst.mockResolvedValue({
      id: ticketId,
      status: "open",
      revision: 2,
      resolution: null,
    });

    await expect(
      service.update(orgId, userId, ticketId, {
        expectedRevision: 2,
        status: "resolved",
      }),
    ).rejects.toThrow("resolution");

    expect(mocks.ticketUpdateMany).not.toHaveBeenCalled();
  });

  it("rejects stale ticket revisions", async () => {
    mocks.ticketFindFirst.mockResolvedValue({
      id: ticketId,
      status: "open",
      revision: 3,
      resolution: null,
    });
    mocks.ticketUpdateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.update(orgId, userId, ticketId, {
        expectedRevision: 2,
        subject: "Updated",
      }),
    ).rejects.toThrow("changed by another user");
  });

  it("rejects invalid status transitions", async () => {
    mocks.ticketFindFirst.mockResolvedValue({
      id: ticketId,
      status: "open",
      revision: 2,
      resolution: null,
    });

    await expect(
      service.update(orgId, userId, ticketId, {
        expectedRevision: 2,
        status: "closed",
        resolution: "Closed by support",
      }),
    ).rejects.toThrow("Invalid ticket status transition");

    expect(mocks.ticketUpdateMany).not.toHaveBeenCalled();
  });
});
