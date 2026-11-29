import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  config: {
    VOICELINK_AUTO_PURCHASE_CHANNELS: false,
    VOICELINK_AUTO_PURCHASE_MAX_CHANNELS: 0,
    VOICELINK_AUTO_PURCHASE_MAX_INR: 0,
    VOICELINK_CHANNEL_PURCHASE_MONTHS: 1,
    VOICELINK_WARM_CHANNEL_BUFFER: 2,
  },
  organization: { findUnique: vi.fn(), count: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  subscription: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  account: { findUnique: vi.fn(), update: vi.fn(), count: vi.fn(), aggregate: vi.fn() },
  allocation: { findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn(), findMany: vi.fn() },
  reconciliation: { create: vi.fn(), update: vi.fn(), findMany: vi.fn() },
  walletLedger: { findMany: vi.fn() },
  operation: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  phoneNumber: { count: vi.fn() },
  transaction: vi.fn(async (items: unknown[]) => Promise.all(items)),
  audit: vi.fn(),
  profile: vi.fn(),
  clients: vi.fn(),
  updateClient: vi.fn(),
  addChannel: vi.fn(),
  purchaseSummary: vi.fn(),
  confirmPurchase: vi.fn(),
  channelPurchases: vi.fn(),
  unassignChannels: vi.fn(),
}));

vi.mock("@sonrat/config", () => ({ getConfig: () => mocks.config }));
vi.mock("@sonrat/database", () => ({
  db: {
    organization: mocks.organization,
    organizationSubscription: mocks.subscription,
    voiceLinkAccount: mocks.account,
    voiceLinkChannelAllocation: mocks.allocation,
    voiceLinkReconciliation: mocks.reconciliation,
    voiceLinkWalletLedger: mocks.walletLedger,
    voiceLinkOperation: mocks.operation,
    phoneNumber: mocks.phoneNumber,
    $transaction: mocks.transaction,
  },
  Prisma: {},
}));

import { VoiceLinkCapacityService } from "../services/voicelink-capacity.service.js";

describe("subscription-driven VoiceLink capacity", () => {
  const provider = {
    profile: mocks.profile,
    clients: mocks.clients,
    updateClient: mocks.updateClient,
    addChannel: mocks.addChannel,
    purchaseSummary: mocks.purchaseSummary,
    confirmPurchase: mocks.confirmPurchase,
    channelPurchases: mocks.channelPurchases,
    unassignChannels: mocks.unassignChannels,
  };
  const service = new VoiceLinkCapacityService(async () => provider as never, {
    log: mocks.audit,
  } as never);

  beforeEach(() => {
    vi.resetAllMocks();
    Object.assign(mocks.config, {
      VOICELINK_AUTO_PURCHASE_CHANNELS: false,
      VOICELINK_AUTO_PURCHASE_MAX_CHANNELS: 0,
      VOICELINK_AUTO_PURCHASE_MAX_INR: 0,
      VOICELINK_CHANNEL_PURCHASE_MONTHS: 1,
      VOICELINK_WARM_CHANNEL_BUFFER: 2,
    });
    mocks.organization.findUnique.mockResolvedValue({
      id: "11111111-1111-1111-1111-111111111111",
      name: "Example Business",
      callingPlan: "BUSINESS",
      maxConcurrentCalls: 10,
      members: [{ user: { name: "Asha Rao", email: "asha@example.com" } }],
    });
    mocks.subscription.findUnique.mockResolvedValue({
      id: "22222222-2222-2222-2222-222222222222",
      organizationId: "11111111-1111-1111-1111-111111111111",
      status: "ACTIVE",
      channelEntitlement: 10,
      updatedAt: new Date("2026-11-18T00:00:00Z"),
      cancelAtPeriodEnd: false,
      currentPeriodEnd: null,
    });
    mocks.account.findUnique.mockResolvedValue({
      organizationId: "11111111-1111-1111-1111-111111111111",
      providerClientId: 42,
      providerUsername: "sonrat_example_11111111",
      allocatedChannels: 1,
      suspendedAt: null,
    });
    mocks.allocation.upsert.mockResolvedValue({
      id: "33333333-3333-3333-3333-333333333333",
      status: "PENDING",
    });
    mocks.profile.mockResolvedValue({
      channels: { available: 50, total_purchased: 100, total_allocated: 50 },
      active_plan: {
        plan_type: "limited",
        pulse_seconds: 60,
        inbound_rate: 0.5,
        outbound_rate: 0.8,
      },
    });
    mocks.clients
      .mockResolvedValueOnce([
        {
          id: 42,
          first_name: "Asha",
          last_name: "Rao",
          username: "sonrat_example_11111111",
          email: "asha@example.com",
          channel_count: 1,
          negative_threshold: 0,
          plan_type: "limited",
          pulse_seconds: 60,
          inbound_rate: 0.5,
          outbound_rate: 0.8,
          wallet_bypass: 0,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 42,
          username: "sonrat_example_11111111",
          email: "asha@example.com",
          channel_count: 10,
        },
      ]);
    mocks.subscription.update.mockResolvedValue({});
    mocks.account.update.mockResolvedValue({});
    mocks.allocation.update.mockResolvedValue({});
    mocks.audit.mockResolvedValue(undefined);
    mocks.allocation.findMany.mockResolvedValue([]);
    mocks.reconciliation.findMany.mockResolvedValue([]);
    mocks.walletLedger.findMany.mockResolvedValue([]);
  });

  it("allocates the paid channel entitlement and verifies the provider result", async () => {
    await service.provision("11111111-1111-1111-1111-111111111111", {
      reason: "SUBSCRIPTION_ACTIVATED",
      actorUserId: "44444444-4444-4444-4444-444444444444",
    });

    expect(mocks.updateClient).toHaveBeenCalledWith(
      42,
      expect.objectContaining({ channel_count: 10, is_active: 1 }),
    );
    expect(mocks.addChannel).not.toHaveBeenCalled();
    expect(mocks.account.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          allocatedChannels: 10,
          desiredChannels: 10,
          provisioningStatus: "ACTIVE",
        }),
      }),
    );
  });

  it("does not create uncontrolled provider spend when the free pool is short", async () => {
    mocks.profile.mockResolvedValue({
      channels: { available: 2, total_purchased: 3, total_allocated: 1 },
      active_plan: { plan_type: "limited" },
    });

    await expect(
      service.provision("11111111-1111-1111-1111-111111111111", {
        reason: "SUBSCRIPTION_CHANGED",
      }),
    ).rejects.toThrow("requires platform approval");

    expect(mocks.addChannel).not.toHaveBeenCalled();
    expect(mocks.updateClient).not.toHaveBeenCalled();
    expect(mocks.allocation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "ACTION_REQUIRED" }),
      }),
    );
  });

  it("buys only the bounded shortfall when commercial auto-purchase is explicitly enabled", async () => {
    Object.assign(mocks.config, {
      VOICELINK_AUTO_PURCHASE_CHANNELS: true,
      VOICELINK_AUTO_PURCHASE_MAX_CHANNELS: 20,
      VOICELINK_AUTO_PURCHASE_MAX_INR: 1_000,
      VOICELINK_WARM_CHANNEL_BUFFER: 2,
    });
    mocks.profile
      .mockReset()
      .mockResolvedValueOnce({
        channels: { available: 0, total_purchased: 1, total_allocated: 1 },
        active_plan: { plan_type: "limited" },
      })
      .mockResolvedValueOnce({
        channels: { available: 11, total_purchased: 12, total_allocated: 1 },
        active_plan: { plan_type: "limited" },
      });
    mocks.addChannel.mockResolvedValue({ order_id: 99 });
    mocks.purchaseSummary.mockResolvedValue({
      order_id: 99,
      total: 330,
      channel_count: 11,
    });
    mocks.operation.findUnique.mockResolvedValue(null);
    mocks.operation.create.mockResolvedValue({ id: "purchase-operation" });
    mocks.confirmPurchase.mockResolvedValue({ purchase_order_id: 501 });

    await service.provision("11111111-1111-1111-1111-111111111111", {
      reason: "SUBSCRIPTION_CHANGED",
    });

    expect(mocks.addChannel).toHaveBeenCalledWith(11, 1);
    expect(mocks.confirmPurchase).toHaveBeenCalledWith(99);
    expect(mocks.updateClient).toHaveBeenCalledWith(
      42,
      expect.objectContaining({ channel_count: 10 }),
    );
  });

  it("reclaims the isolated client assignment when the paid subscription ends", async () => {
    mocks.subscription.findUnique.mockResolvedValue({
      id: "22222222-2222-2222-2222-222222222222",
      organizationId: "11111111-1111-1111-1111-111111111111",
      status: "CANCELLED",
      channelEntitlement: 10,
      updatedAt: new Date("2026-11-18T00:00:00Z"),
      cancelAtPeriodEnd: false,
      currentPeriodEnd: null,
    });
    mocks.channelPurchases.mockResolvedValue([
      {
        purchase_id: 77,
        assignments: [{ client_id: 42, can_unassign: true }],
      },
    ]);
    mocks.clients.mockReset().mockResolvedValue([
      {
        id: 42,
        username: "sonrat_example_11111111",
        email: "asha@example.com",
        channel_count: 0,
      },
    ]);

    await service.provision("11111111-1111-1111-1111-111111111111", {
      reason: "SUBSCRIPTION_CHANGED",
    });

    expect(mocks.unassignChannels).toHaveBeenCalledWith(42, 77);
    expect(mocks.account.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          desiredChannels: 0,
          allocatedChannels: 0,
          provisioningStatus: "SUSPENDED",
        }),
      }),
    );
  });

  it("does not claim capacity was reclaimed until VoiceLink confirms zero channels", async () => {
    mocks.subscription.findUnique.mockResolvedValue({
      id: "22222222-2222-2222-2222-222222222222",
      organizationId: "11111111-1111-1111-1111-111111111111",
      status: "SUSPENDED",
      channelEntitlement: 10,
      updatedAt: new Date("2026-11-18T00:00:00Z"),
      cancelAtPeriodEnd: false,
      currentPeriodEnd: null,
    });
    mocks.channelPurchases.mockResolvedValue([]);
    mocks.clients.mockReset().mockResolvedValue([
      {
        id: 42,
        username: "sonrat_example_11111111",
        email: "asha@example.com",
        channel_count: 1,
      },
    ]);

    await expect(
      service.provision("11111111-1111-1111-1111-111111111111", {
        reason: "SUBSCRIPTION_CHANGED",
      }),
    ).rejects.toThrow("still reports 1 allocated channel");

    expect(mocks.account.update).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ allocatedChannels: 0 }),
      }),
    );
    expect(mocks.account.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ provisioningStatus: "ACTION_REQUIRED" }),
      }),
    );
  });

  it("rejects invalid commercial entitlements before provider calls", () => {
    expect(() => VoiceLinkCapacityService.validateEntitlement(0)).toThrow();
    expect(() => VoiceLinkCapacityService.validateEntitlement(10_001)).toThrow();
    expect(VoiceLinkCapacityService.validateEntitlement(100)).toBe(100);
  });

  it("reconciles active tenants in a bounded batch without aborting the sweep", async () => {
    mocks.subscription.findMany.mockResolvedValue([
      { organizationId: "11111111-1111-1111-1111-111111111111" },
      { organizationId: "55555555-5555-5555-5555-555555555555" },
    ]);
    const reconcile = vi
      .spyOn(service, "reconcile")
      .mockResolvedValueOnce({ status: "MATCHED" } as never)
      .mockRejectedValueOnce(new Error("provider unavailable"));

    const result = await service.reconcileAll({
      limit: 2,
      repair: true,
      cycleKey: "cycle-1",
    });

    expect(reconcile).toHaveBeenNthCalledWith(
      1,
      "11111111-1111-1111-1111-111111111111",
      true,
      undefined,
      "cycle-1",
    );
    expect(result).toMatchObject({ checked: 2, matched: 1, failed: 1 });
  });
});
