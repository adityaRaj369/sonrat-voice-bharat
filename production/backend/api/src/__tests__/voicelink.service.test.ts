import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  account: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn(), upsert: vi.fn() },
  organization: { findUnique: vi.fn() },
  subscription: { findUnique: vi.fn() },
  user: { findUnique: vi.fn() },
  operation: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  charge: { findMany: vi.fn() },
  phoneNumber: { findFirst: vi.fn() },
  clients: vi.fn(),
  kycStatus: vi.fn(),
  registerKyc: vi.fn(),
  createClient: vi.fn(),
  profile: vi.fn(),
  lockDid: vi.fn(),
  purchaseSummary: vi.fn(),
  didTypes: vi.fn(),
  availableDids: vi.fn(),
  purchasedDids: vi.fn(),
  routingList: vi.fn(),
  audit: vi.fn(),
  config: {
    VOICELINK_ENABLED: true,
    VOICELINK_CALLING_ENABLED: false,
    TELEPHONY_PROVIDER: "mock",
    MOCK_TELEPHONY: true,
    VOICELINK_CALLBACK_SECRET: undefined as string | undefined,
    VOICELINK_PUBLIC_API_URL: undefined as string | undefined,
    VOICELINK_PUBLIC_VOICE_URL: undefined as string | undefined,
    PUBLIC_APP_URL: "https://sonrat.example",
  },
}));
vi.mock("@sonrat/config", () => ({ getConfig: () => mocks.config }));
vi.mock("@sonrat/database", () => ({
  db: {
    voiceLinkAccount: mocks.account,
    voiceLinkOperation: mocks.operation,
    voiceLinkCharge: mocks.charge,
    organization: mocks.organization,
    organizationSubscription: mocks.subscription,
    user: mocks.user,
    phoneNumber: mocks.phoneNumber,
  },
  Prisma: { PrismaClientKnownRequestError: class extends Error {} },
}));
import { VoiceLinkService } from "../services/voicelink.service.js";

describe("VoiceLink organisation ownership and operation recovery", () => {
  const provider = {
    clients: mocks.clients,
    kycStatus: mocks.kycStatus,
    registerKyc: mocks.registerKyc,
    createClient: mocks.createClient,
    profile: mocks.profile,
    lockDid: mocks.lockDid,
    purchaseSummary: mocks.purchaseSummary,
    didTypes: mocks.didTypes,
    availableDids: mocks.availableDids,
    purchasedDids: mocks.purchasedDids,
    routingList: mocks.routingList,
  };
  const service = new VoiceLinkService(() => provider as never, {
    log: mocks.audit,
  } as never);
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.clients.mockResolvedValue([]);
    mocks.subscription.findUnique.mockResolvedValue({ status: "ACTIVE", channelEntitlement: 1 });
    mocks.profile.mockResolvedValue({
      id: 4587,
      currency: "INR",
      is_verified: true,
      active_plan: {
        plan_type: "free",
        pulse_seconds: 60,
        inbound_rate: 0.5,
        outbound_rate: 0.5,
      },
    });
    mocks.config.VOICELINK_ENABLED = true;
    mocks.config.VOICELINK_CALLING_ENABLED = false;
    mocks.config.TELEPHONY_PROVIDER = "mock";
    mocks.config.MOCK_TELEPHONY = true;
    mocks.config.VOICELINK_CALLBACK_SECRET = undefined;
    mocks.config.VOICELINK_PUBLIC_API_URL = undefined;
    mocks.config.VOICELINK_PUBLIC_VOICE_URL = undefined;
  });

  it("resolves provider identity from the authenticated organisation and excludes raw KYC data", async () => {
    mocks.account.findUnique.mockResolvedValue({
      organizationId: "org-a",
      providerClientId: 12,
    });
    mocks.kycStatus.mockResolvedValue({
      is_complete: false,
      current_step: "pan",
      pan_number: "SENSITIVE",
      documents: { pan: { uploaded: true, url: "private-document" } },
    });
    await service.syncKyc("org-a");
    expect(mocks.account.findUnique).toHaveBeenCalledWith({
      where: { organizationId: "org-a" },
    });
    expect(mocks.kycStatus).toHaveBeenCalledWith(12);
    const persisted = mocks.account.update.mock.calls[0]![0].data.kycProgress;
    expect(persisted).toEqual({
      is_complete: false,
      current_step: "pan",
      documents: { pan: { uploaded: true } },
    });
  });

  it("creates one isolated reseller client only after all compliance confirmations", async () => {
    mocks.account.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({
      organizationId: "11111111-1111-1111-1111-111111111111",
      providerClientId: 44,
    });
    mocks.organization.findUnique.mockResolvedValue({
      name: "Example Ltd",
      slug: "example",
    });
    mocks.user.findUnique.mockResolvedValue({
      name: "Asha Rao",
      email: "asha@example.com",
    });
    mocks.operation.findUnique.mockResolvedValue(null);
    mocks.operation.create.mockResolvedValue({ id: "operation-1" });
    mocks.createClient.mockResolvedValue(44);
    mocks.account.upsert.mockResolvedValue({});
    await service.createAccount(
      "11111111-1111-1111-1111-111111111111",
      "22222222-2222-2222-2222-222222222222",
      {
        acceptTerms: true,
        confirmLawfulUse: true,
        confirmConsentResponsibility: true,
      },
    );
    expect(mocks.createClient).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "asha@example.com",
        username: "sonrat_example_11111111",
        channel_count: 1,
        wallet_bypass: 0,
      }),
    );
    expect(mocks.account.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          state: "CLIENT_CREATING",
          complianceVersion: "2026-10-26",
        }),
      }),
    );
    expect(mocks.account.update).toHaveBeenCalledWith({
      where: { organizationId: "11111111-1111-1111-1111-111111111111" },
      data: expect.objectContaining({
        providerClientId: 44,
        state: "KYC_REQUIRED",
      }),
    });
  });

  it("does not reuse another organisation's client just because the owner email matches", async () => {
    mocks.account.findUnique.mockResolvedValue(null);
    mocks.organization.findUnique.mockResolvedValue({ name: "Second Org", slug: "second" });
    mocks.user.findUnique.mockResolvedValue({ name: "Asha Rao", email: "asha@example.com" });
    mocks.clients.mockResolvedValue([
      { id: 99, username: "sonrat_first_aaaaaaaa", email: "asha@example.com" },
    ]);
    mocks.operation.findUnique.mockResolvedValue(null);
    mocks.operation.create.mockResolvedValue({ id: "operation-1" });
    mocks.createClient.mockResolvedValue(100);
    mocks.account.upsert.mockResolvedValue({});
    mocks.account.update.mockResolvedValue({});

    await service.createAccount(
      "33333333-3333-3333-3333-333333333333",
      "22222222-2222-2222-2222-222222222222",
      { acceptTerms: true, confirmLawfulUse: true, confirmConsentResponsibility: true },
    );

    expect(mocks.createClient).toHaveBeenCalledWith(
      expect.objectContaining({
        username: "sonrat_second_33333333",
        email: "asha@example.com",
      }),
    );
    expect(mocks.account.upsert).toHaveBeenCalled();
  });

  it("persists a review-required state when provider client creation is uncertain", async () => {
    mocks.account.findUnique.mockResolvedValue(null);
    mocks.organization.findUnique.mockResolvedValue({
      name: "Example Ltd",
      slug: "example",
    });
    mocks.user.findUnique.mockResolvedValue({
      name: "Asha Rao",
      email: "asha@example.com",
    });
    mocks.operation.findUnique.mockResolvedValue(null);
    mocks.operation.create.mockResolvedValue({ id: "operation-1" });
    mocks.createClient.mockRejectedValue(new Error("provider timeout"));

    await expect(
      service.createAccount(
        "11111111-1111-1111-1111-111111111111",
        "22222222-2222-2222-2222-222222222222",
        { acceptTerms: true, confirmLawfulUse: true, confirmConsentResponsibility: true },
      ),
    ).rejects.toThrow("provider timeout");

    expect(mocks.account.update).toHaveBeenCalledWith({
      where: { organizationId: "11111111-1111-1111-1111-111111111111" },
      data: { state: "CLIENT_REVIEW_REQUIRED" },
    });
  });

  it("reports live calling only when the real VoiceLink runtime is enabled", async () => {
    mocks.account.findUnique.mockResolvedValue(null);
    await expect(service.status("org-a")).resolves.toMatchObject({
      capabilities: { calling: false },
    });
    mocks.config.VOICELINK_CALLING_ENABLED = true;
    mocks.config.TELEPHONY_PROVIDER = "voicelink";
    mocks.config.MOCK_TELEPHONY = false;
    await expect(service.status("org-a")).resolves.toMatchObject({
      capabilities: { calling: true },
    });
  });

  it("links a provider client after an uncertain create response instead of creating another", async () => {
    mocks.account.findUnique
      .mockResolvedValueOnce({ providerClientId: null, providerUsername: "sonrat_example_abc12345" })
      .mockResolvedValueOnce({ providerClientId: 77 })
      .mockResolvedValue({ providerClientId: 77 });
    mocks.clients.mockResolvedValue([{ id: 77, username: "sonrat_example_abc12345" }]);
    mocks.account.findFirst.mockResolvedValue(null);
    mocks.profile.mockResolvedValue({ id: 1, currency: "INR", is_verified: true });
    mocks.kycStatus.mockResolvedValue({ is_complete: true });
    mocks.account.update.mockResolvedValue({});
    mocks.operation.findMany.mockResolvedValue([]);
    mocks.phoneNumber.findFirst.mockResolvedValue(null);

    await service.reconcileOnboarding("org-a");

    expect(mocks.account.update).toHaveBeenCalledWith({
      where: { organizationId: "org-a" },
      data: { providerClientId: 77, state: "KYC_REQUIRED" },
    });
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("reports ready only when the active number still belongs to the organisation and live config is real", async () => {
    mocks.config.VOICELINK_CALLING_ENABLED = true;
    mocks.config.TELEPHONY_PROVIDER = "voicelink";
    mocks.config.MOCK_TELEPHONY = false;
    mocks.config.VOICELINK_CALLBACK_SECRET = "s".repeat(32);
    mocks.config.VOICELINK_PUBLIC_API_URL = "https://api.sonrat.example";
    mocks.config.VOICELINK_PUBLIC_VOICE_URL = "https://voice.sonrat.example";
    mocks.account.findUnique.mockResolvedValue({
      providerClientId: 12,
      kycComplete: true,
    });
    mocks.phoneNumber.findFirst.mockResolvedValue({
      e164: "+919876543210",
      inboundAgent: { id: "agent", name: "Support", activeVersionId: "version" },
    });
    mocks.purchasedDids.mockResolvedValue({
      data: [{ did_number: 919876543210, is_expired: false }],
    });
    mocks.routingList.mockResolvedValue({
      data: [{
        did_id: 12,
        status: 1,
        inbound_websocket_bot_id: 34,
        outbound_websocket_bot_id: 34,
      }],
    });
    mocks.phoneNumber.findFirst.mockResolvedValue({
      e164: "+919876543210",
      metadata: { voiceLinkDidId: 12, voiceLinkBotId: 34 },
      inboundAgent: { id: "agent", name: "Support", activeVersionId: "version" },
    });

    await expect(service.readiness("org-a")).resolves.toMatchObject({
      ready: true,
      number: "+919876543210",
      assistant: { name: "Support" },
    });
  });

  it("rejects client creation without every lawful-use confirmation", async () => {
    await expect(
      service.createAccount("org-a", "user-a", {
        acceptTerms: true,
        confirmLawfulUse: false,
        confirmConsentResponsibility: true,
      }),
    ).rejects.toThrow();
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("rejects KYC access for an organisation without its own provider account", async () => {
    mocks.account.findUnique.mockResolvedValue(null);
    await expect(service.syncKyc("org-b")).rejects.toThrow(
      "Create your calling account first",
    );
    expect(mocks.kycStatus).not.toHaveBeenCalled();
  });

  it("does not forward client_id injected into legal details", async () => {
    mocks.account.findUnique.mockResolvedValue({ providerClientId: 12 });
    mocks.kycStatus.mockResolvedValue({ is_complete: false });
    mocks.operation.findUnique.mockResolvedValue(null);
    mocks.operation.create.mockResolvedValue({ id: "operation-kyc" });
    await service.saveKyc("org-a", {
      client_id: 999,
      account_type: "individual",
      full_name: "Test User",
      phone: "9812345678",
      billing_address: "Test address",
      term_and_condition: true,
    });
    expect(mocks.registerKyc).toHaveBeenCalledWith(
      12,
      expect.not.objectContaining({ client_id: 999 }),
    );
  });

  it("replays successful operation results without calling the provider twice", async () => {
    mocks.operation.findUnique.mockResolvedValue({
      kind: "PURCHASE",
      state: "SUCCEEDED",
      result: { orderId: 5 },
    });
    const action = vi.fn();
    await expect(service.operation("org-a", "PURCHASE", "key", action)).resolves.toEqual({
      orderId: 5,
    });
    expect(action).not.toHaveBeenCalled();
  });

  it("blocks reuse of operation keys for a changed request", async () => {
    mocks.operation.findUnique.mockResolvedValue({
      kind: "AMOUNT_HASH_A",
      state: "SUCCEEDED",
      result: {},
    });
    await expect(
      service.operation("org-a", "AMOUNT_HASH_B", "key", vi.fn()),
    ).rejects.toThrow("another action");
  });

  it("leaves ambiguous upstream failures for review and blocks automatic replay", async () => {
    mocks.operation.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({
      kind: "PURCHASE",
      state: "REVIEW_REQUIRED",
      id: "operation-1",
    });
    mocks.operation.create.mockResolvedValue({ id: "operation-1" });
    const action = vi.fn().mockRejectedValue(new Error("timeout"));
    await expect(service.operation("org-a", "PURCHASE", "key", action)).rejects.toThrow(
      "timeout",
    );
    expect(mocks.operation.update).toHaveBeenCalledWith({
      where: { id: "operation-1" },
      data: { state: "REVIEW_REQUIRED" },
    });
    await expect(service.operation("org-a", "PURCHASE", "key", action)).rejects.toThrow(
      "reconciliation",
    );
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("allows disabled status to load without querying unapplied integration tables", async () => {
    mocks.config.VOICELINK_ENABLED = false;
    expect(await service.status("org-a")).toMatchObject({
      enabled: false,
      account: null,
    });
    expect(mocks.account.findUnique).not.toHaveBeenCalled();
  });

  it("checks current provider KYC before reserving numbers even if local KYC was verified", async () => {
    mocks.account.findUnique.mockResolvedValue({
      providerClientId: 12,
      kycComplete: true,
    });
    mocks.kycStatus.mockResolvedValue({ is_complete: false });
    await expect(
      service.reserveNumber("org-a", { didId: 5, months: 1, operationKey: "key" }),
    ).rejects.toThrow("Complete provider verification");
    expect(mocks.lockDid).not.toHaveBeenCalled();
  });

  it("recommends a real available mobile number without reserving or charging it", async () => {
    mocks.account.findUnique.mockResolvedValue({
      providerClientId: 12,
      kycComplete: true,
    });
    mocks.kycStatus.mockResolvedValue({ is_complete: true });
    mocks.didTypes.mockResolvedValue([
      { id: 1, name: "Special request", requires_request: 1 },
      { id: 2, name: "Mobile", requires_request: 0 },
    ]);
    mocks.availableDids.mockResolvedValue({
      data: [{ id: 77, did_number: "+919876543210", total_price: "199.00" }],
    });

    await expect(service.recommendNumber("org-a", 3)).resolves.toEqual({
      type: { id: 2, name: "Mobile", requires_request: 0 },
      number: { id: 77, did_number: "+919876543210", total_price: "199.00" },
      months: 3,
    });
    expect(mocks.availableDids).toHaveBeenCalledWith(2, 3);
    expect(mocks.lockDid).not.toHaveBeenCalled();
  });

  it("returns the exact provider quote immediately after a successful reservation", async () => {
    mocks.account.findUnique.mockResolvedValue({
      providerClientId: 12,
      kycComplete: true,
    });
    mocks.kycStatus.mockResolvedValue({ is_complete: true });
    mocks.operation.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "reservation-1" });
    mocks.operation.create.mockResolvedValue({ id: "reservation-1" });
    mocks.lockDid.mockResolvedValue({
      order_id: 91,
      locked_dids: [
        { did_id: 77, did_number: "+919876543210", locked_until: "2026-10-27T01:00:00Z" },
      ],
    });
    mocks.operation.findFirst.mockResolvedValue({
      id: "reservation-1",
      result: { orderId: 91, didId: 77, number: "+919876543210", providerClientId: 12 },
    });
    mocks.purchaseSummary.mockResolvedValue({
      order_id: 91,
      total: "199.00",
      wallet_balance: "392.48",
    });

    await expect(
      service.reserveNumber("org-a", {
        didId: 77,
        months: 1,
        operationKey: "33333333-3333-4333-8333-333333333333",
      }),
    ).resolves.toMatchObject({
      reservation: { id: "reservation-1", number: "+919876543210" },
      summary: { total: "199.00", wallet_balance: "392.48" },
    });
    expect(mocks.purchaseSummary).toHaveBeenCalledWith(91);
  });

  it("cannot read another organisation's order summary", async () => {
    mocks.operation.findFirst.mockResolvedValue(null);
    await expect(service.numberSummary("org-b", "reservation-a")).rejects.toThrow(
      "Number reservation not found",
    );
    expect(mocks.operation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ organizationId: "org-b", id: "reservation-a" }),
      }),
    );
    expect(mocks.purchaseSummary).not.toHaveBeenCalled();
  });

  it("returns only the organisation's real tracked calling charges and purchases", async () => {
    mocks.charge.findMany.mockResolvedValue([
      {
        id: "charge-1",
        callId: "call-1",
        amount: { toString: () => "1.250000" },
        currency: "INR",
        talkSeconds: 61,
        finalizedAt: new Date("2026-10-27T01:00:00Z"),
      },
    ]);
    mocks.operation.findMany.mockResolvedValue([
      {
        id: "purchase-1",
        result: { total: "199.00", didId: 77, purchaseOrderId: 91 },
        updatedAt: new Date("2026-10-27T02:00:00Z"),
      },
    ]);

    await expect(service.billingHistory("org-a", 25)).resolves.toEqual({
      entries: [
        expect.objectContaining({
          type: "NUMBER",
          amount: "199.00",
          reference: "91",
        }),
        expect.objectContaining({
          type: "CALL",
          amount: "1.250000",
          description: "Connected call · 2 minutes",
        }),
      ],
    });
    expect(mocks.charge.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: "org-a" } }),
    );
    expect(mocks.operation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ organizationId: "org-a" }),
      }),
    );
  });
  it("reports only the tenant's own carrier capacity and never buys channels", async () => {
    mocks.account.findUnique.mockResolvedValue({ providerClientId: 4588 });
    mocks.organization.findUnique.mockResolvedValue({ maxConcurrentCalls: 100 });
    mocks.clients.mockResolvedValue([{ id: 4588, channels: { allocated: 3 } }, { id: 9999, channels: { allocated: 1000 }, username: "other-tenant" }]);
    const service = new VoiceLinkService(async () => provider as never, { log: mocks.audit } as never);
    const result = await service.capacity("org-a");
    expect(result.providerChannels).toBe(3);
    expect(result.verifiedLimit).toBe(3);
    expect(result.status).toBe("PROVIDER_CHANNEL_LIMIT");
    expect(JSON.stringify(result)).not.toContain("other-tenant");
  });

});
