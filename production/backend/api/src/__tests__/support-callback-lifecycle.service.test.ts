import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  callFindFirst: vi.fn(),
  ticketFindFirst: vi.fn(),
  ticketUpdate: vi.fn(),
  eventCreate: vi.fn(),
  auditLog: vi.fn(),
}));

vi.mock("@sonrat/database", () => ({
  db: {
    call: { findFirst: mocks.callFindFirst },
    supportTicket: { findFirst: mocks.ticketFindFirst },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) =>
      fn({
        supportTicket: { update: mocks.ticketUpdate },
        supportTicketEvent: { create: mocks.eventCreate },
      }),
    ),
  },
}));

import { SupportCallbackLifecycleService } from "../services/support-callback-lifecycle.service.js";

describe("SupportCallbackLifecycleService", () => {
  const service = new SupportCallbackLifecycleService({ log: mocks.auditLog });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resolves the ticket and records evidence after a completed callback", async () => {
    const ticket = {
      id: "ticket-1",
      organizationId: "org-1",
      status: "pending",
      revision: 3,
      subject: "Delivery issue",
    };
    const updated = { ...ticket, status: "resolved", revision: 4 };
    mocks.callFindFirst.mockResolvedValue({
      id: "call-1",
      metadata: { supportCallback: true, supportTicketId: ticket.id },
    });
    mocks.ticketFindFirst.mockResolvedValue(ticket);
    mocks.ticketUpdate.mockResolvedValue(updated);

    await expect(
      service.syncCallStatus({
        organizationId: "org-1",
        callId: "call-1",
        status: "COMPLETED",
      }),
    ).resolves.toEqual(updated);

    expect(mocks.ticketUpdate).toHaveBeenCalledWith({
      where: { id: "ticket-1" },
      data: { status: "resolved", revision: { increment: 1 } },
    });
    expect(mocks.eventCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        ticketId: "ticket-1",
        type: "customer_inform_call_completed",
      }),
    });
    expect(mocks.auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "support.ticket.customer_notification.completed",
        resourceId: "ticket-1",
      }),
    );
  });

  it("keeps the ticket pending when the callback fails", async () => {
    mocks.callFindFirst.mockResolvedValue({
      id: "call-1",
      metadata: { supportCallback: true, supportTicketId: "ticket-1" },
    });
    mocks.ticketFindFirst.mockResolvedValue({
      id: "ticket-1",
      organizationId: "org-1",
      status: "pending",
      revision: 1,
    });
    mocks.ticketUpdate.mockResolvedValue({ id: "ticket-1", status: "pending" });

    await service.syncCallStatus({
      organizationId: "org-1",
      callId: "call-1",
      status: "NO_ANSWER",
      reason: "Customer did not answer",
    });

    expect(mocks.ticketUpdate).toHaveBeenCalledWith({
      where: { id: "ticket-1" },
      data: { status: "pending", revision: { increment: 1 } },
    });
    expect(mocks.eventCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ type: "customer_inform_call_failed" }),
    });
  });

  it("ignores ordinary calls without callback metadata", async () => {
    mocks.callFindFirst.mockResolvedValue({ id: "call-1", metadata: {} });

    await expect(
      service.syncCallStatus({
        organizationId: "org-1",
        callId: "call-1",
        status: "COMPLETED",
      }),
    ).resolves.toBeNull();

    expect(mocks.ticketFindFirst).not.toHaveBeenCalled();
  });
});
