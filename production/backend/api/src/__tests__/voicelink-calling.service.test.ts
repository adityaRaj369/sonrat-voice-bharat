import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  findCall: vi.fn(),
  updateCall: vi.fn(),
  event: vi.fn(),
  account: vi.fn(),
  operation: vi.fn(),
  addLead: vi.fn(),
  enabled: true,
}));
vi.mock("@sonrat/config", () => ({
  getConfig: () => ({ VOICELINK_CALLING_ENABLED: mocks.enabled }),
}));
vi.mock("@sonrat/database", () => ({
  db: {
    call: { findFirst: mocks.findCall, update: mocks.updateCall },
    callEvent: { create: mocks.event },
  },
}));
vi.mock("../services/voicelink.service.js", () => ({
  getVoiceLinkClient: () => ({ addLead: mocks.addLead }),
  VoiceLinkService: class {
    account = mocks.account;
    operation = mocks.operation;
  },
}));
import { VoiceLinkCallingService } from "../services/voicelink-calling.service.js";
describe("VoiceLink dialing", () => {
  const admission = {
    admitCall: vi.fn(),
    releaseCallLease: vi.fn(),
  };
  const service = new VoiceLinkCallingService(admission as never);
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.enabled = true;
    mocks.account.mockResolvedValue({ kycComplete: true, state: "ACTIVE" });
    admission.admitCall.mockResolvedValue({
      admitted: true,
      lease: { organizationToken: "lease", direction: "OUTBOUND", effectiveLimit: 1 },
    });
    mocks.findCall.mockResolvedValue({
      id: "call",
      status: "INITIATING",
      phoneNumber: {
        e164: "+919876543210",
        provider: "voicelink",
        isActive: true,
        organizationId: "org",
        metadata: { voiceLinkDidId: 12, voiceLinkBotId: 34 },
      },
      contact: { normalizedPhone: "+919812345678", callability: "callable" },
    });
    mocks.operation.mockImplementation(async (_org, _kind, _key, action) => action());
  });
  it("keeps accepted leads queued until the provider reports call progress", async () => {
    mocks.addLead.mockResolvedValue({ outbound_queue_id: 7 });
    expect(await service.dial("org", "call")).toEqual({
      callId: "call",
      queued: true,
      queueId: 7,
    });
    expect(mocks.operation).toHaveBeenCalledWith(
      "org",
      "DIAL",
      "dial:call",
      expect.any(Function),
    );
    expect(mocks.event).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: "voicelink.queued" }),
      }),
    );
    expect(admission.admitCall).toHaveBeenCalledWith({
      organizationId: "org",
      direction: "OUTBOUND",
      campaignId: undefined,
      campaignConcurrencyLimit: undefined,
    });
    expect(mocks.updateCall).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          metadata: expect.objectContaining({
            admission: expect.objectContaining({ organizationToken: "lease" }),
          }),
        }),
      }),
    );
  });
  it("releases a newly acquired capacity lease when carrier submission fails", async () => {
    mocks.addLead.mockRejectedValue(new Error("carrier unavailable"));
    await expect(service.dial("org", "call")).rejects.toThrow("carrier unavailable");
    expect(admission.releaseCallLease).toHaveBeenCalledWith(
      "org",
      expect.objectContaining({
        admission: expect.objectContaining({ organizationToken: "lease" }),
      }),
    );
  });
  it("reuses a durable call lease instead of consuming a second channel", async () => {
    mocks.findCall.mockResolvedValue({
      id: "call",
      status: "INITIATING",
      metadata: {
        admission: { organizationToken: "existing", direction: "OUTBOUND", effectiveLimit: 1 },
      },
      phoneNumber: {
        e164: "+919876543210",
        provider: "voicelink",
        isActive: true,
        organizationId: "org",
        metadata: { voiceLinkDidId: 12, voiceLinkBotId: 34 },
      },
      contact: { normalizedPhone: "+919812345678", callability: "callable" },
    });
    mocks.addLead.mockResolvedValue({ outbound_queue_id: 8 });
    await service.dial("org", "call");
    expect(admission.admitCall).not.toHaveBeenCalled();
  });
  it("does not dial a paused campaign", async () => {
    const call = await mocks.findCall();
    mocks.findCall.mockResolvedValue({ ...call, campaign: { status: "PAUSED" } });
    await expect(service.dial("org", "call")).rejects.toThrow("not running");
    expect(mocks.addLead).not.toHaveBeenCalled();
  });
  it("rejects a number from another organisation", async () => {
    const call = await mocks.findCall();
    mocks.findCall.mockResolvedValue({
      ...call,
      phoneNumber: { ...call.phoneNumber, organizationId: "other" },
    });
    await expect(service.dial("org", "call")).rejects.toThrow("Complete calling setup");
    expect(mocks.addLead).not.toHaveBeenCalled();
  });
  it("does not query or dial when live calling is disabled", async () => {
    mocks.enabled = false;
    await expect(service.dial("org", "call")).rejects.toThrow("not enabled");
    expect(mocks.findCall).not.toHaveBeenCalled();
  });
});
