import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultAgentConfig } from "@sonrat/shared";
const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  updateMany: vi.fn(),
  findFirstOrThrow: vi.fn(),
  findFirst: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("@sonrat/database", () => ({
  db: {
    agent: mocks,
    $transaction: async (fn: (tx: unknown) => unknown) => fn({ agent: mocks }),
  },
}));
import { AgentService } from "../services/agent.service.js";

describe("Atomic draft saves", () => {
  const service = new AgentService({ log: mocks.audit } as never);
  beforeEach(() => vi.clearAllMocks());
  it("validates all sections before creating a record", async () => {
    const config = createDefaultAgentConfig();
    config.company.contactEmail = "not-an-email";
    await expect(service.saveDraft("org", "user", null, { config })).rejects.toThrow();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("creates all configuration in one database write", async () => {
    const config = createDefaultAgentConfig();
    mocks.create.mockResolvedValue({ id: "new", draftConfig: config });
    await service.saveDraft("org", "user", null, { config });
    expect(mocks.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        organizationId: "org",
        draftConfig: config,
        status: "DRAFT",
      }),
    });
  });
  it("rejects stale revisions and scopes the update to its company", async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.saveDraft("org-a", "user", "agent", {
        config: createDefaultAgentConfig(),
        expectedUpdatedAt: "2026-10-01T00:00:00.000Z",
      }),
    ).rejects.toThrow("changed in another session");
    expect(mocks.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          organizationId: "org-a",
          id: "agent",
          deletedAt: null,
        }),
      }),
    );
    expect(mocks.findFirstOrThrow).not.toHaveBeenCalled();
  });
  it("requires a revision for edits", async () => {
    await expect(
      service.saveDraft("org", "user", "agent", { config: createDefaultAgentConfig() }),
    ).rejects.toThrow("revision");
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
  it("keeps the published runtime active while editing its draft", async () => {
    mocks.updateMany.mockResolvedValue({ count: 1 });
    mocks.findFirstOrThrow.mockResolvedValue({ id: "agent", status: "PUBLISHED" });
    await service.saveDraft("org", "user", "agent", { config: createDefaultAgentConfig(), expectedUpdatedAt: "2026-10-01T00:00:00.000Z" });
    const update = mocks.updateMany.mock.calls[0]![0];
    expect(update.data).not.toHaveProperty("status");
    expect(update.data).not.toHaveProperty("activeVersionId");
  });

});
