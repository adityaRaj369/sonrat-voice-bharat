import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
}));

vi.mock("@sonrat/database", () => ({
  db: { auditLog: { create: mocks.create } },
}));

vi.mock("../lib/logger.js", () => ({
  logger: { warn: mocks.warn, error: mocks.error },
}));

import { AuditService } from "../services/audit.service.js";

describe("AuditService", () => {
  const service = new AuditService();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("retries transient audit write failures", async () => {
    mocks.create
      .mockRejectedValueOnce(new Error("connection reset"))
      .mockResolvedValueOnce({ id: "audit-1" });

    await service.log({
      organizationId: "org-1",
      action: "support.ticket.update",
      resource: "support_ticket",
      resourceId: "ticket-1",
    });

    expect(mocks.create).toHaveBeenCalledTimes(2);
    expect(mocks.warn).toHaveBeenCalledWith(
      "audit_log_retrying",
      expect.objectContaining({ action: "support.ticket.update", attempt: 1 }),
    );
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it("does not break the primary operation after bounded retries", async () => {
    mocks.create.mockRejectedValue(new Error("database unavailable"));

    await expect(
      service.log({
        organizationId: "org-1",
        action: "support.ticket.delete",
        resource: "support_ticket",
        resourceId: "ticket-1",
      }),
    ).resolves.toBeUndefined();

    expect(mocks.create).toHaveBeenCalledTimes(3);
    expect(mocks.error).toHaveBeenCalledWith(
      "audit_log_failed",
      expect.objectContaining({
        action: "support.ticket.delete",
        attempts: 3,
      }),
    );
  });
});
