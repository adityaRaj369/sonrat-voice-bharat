import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  config: {
    VOICELINK_CALLING_ENABLED: true,
    TELEPHONY_PROVIDER: "voicelink",
    MOCK_TELEPHONY: false,
  },
  phone: vi.fn(),
  contact: vi.fn(),
  upsertCall: vi.fn(),
  findUniqueCall: vi.fn(),
  findCall: vi.fn(),
  transition: vi.fn(),
  admit: vi.fn(),
  dial: vi.fn(),
  organization: vi.fn(),
  readiness: vi.fn(),
}));

vi.mock("@sonrat/config", () => ({ getConfig: () => mocks.config }));
vi.mock("@sonrat/database", () => ({
  db: {
    organization: { findUnique: mocks.organization },
    phoneNumber: { findFirst: mocks.phone },
    contact: { upsert: mocks.contact },
    call: { upsert: mocks.upsertCall, findUnique: mocks.findUniqueCall, findFirst: mocks.findCall },
  },
}));
vi.mock("../services/admission-control.service.js", () => ({
  AdmissionControlService: class {
    admitCall = mocks.admit;
    releaseCallLease = vi.fn();
  },
}));
vi.mock("../services/call-state.service.js", () => ({
  CallStateService: class { transition = mocks.transition; },
}));
vi.mock("../services/voicelink-calling.service.js", () => ({
  VoiceLinkCallingService: class { dial = mocks.dial; },
}));
vi.mock("../services/voicelink.service.js", () => ({
  VoiceLinkService: class {
    readiness = mocks.readiness;
  },
}));

import { CallService } from "../services/call.service.js";

describe("real VoiceLink setup test call", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.config.VOICELINK_CALLING_ENABLED = true;
    mocks.config.TELEPHONY_PROVIDER = "voicelink";
    mocks.config.MOCK_TELEPHONY = false;
    mocks.organization.mockResolvedValue({ telephonyProvider: "voicelink" });
    mocks.readiness.mockResolvedValue({ ready: true });
    mocks.phone.mockResolvedValue({
      id: "phone",
      inboundAgent: { id: "agent", activeVersionId: "version" },
    });
    mocks.contact.mockResolvedValue({ id: "contact", callability: "callable" });
    mocks.admit.mockResolvedValue({
      admitted: true,
      active: 0,
      remaining: 9,
      lease: { organizationToken: "test-lease" },
    });
    mocks.upsertCall.mockResolvedValue({ id: "call", status: "QUEUED" });
    mocks.findUniqueCall.mockResolvedValue(null);
    mocks.findCall.mockResolvedValue({
      id: "call",
      organizationId: "org",
      toolExecutions: [],
    });
  });

  it("creates one tracked call and submits it through VoiceLink", async () => {
    const result = await new CallService().initiateVoiceLinkTest({
      organizationId: "org",
      destination: "9876543210",
      confirmConsent: true,
      idempotencyKey: "33333333-3333-4333-8333-333333333333",
    });
    expect(result).toMatchObject({ id: "call" });
    expect(mocks.contact).toHaveBeenCalledWith(expect.objectContaining({
      where: { organizationId_normalizedPhone: { organizationId: "org", normalizedPhone: "+919876543210" } },
    }));
    expect(mocks.upsertCall).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        provider: "voicelink",
        metadata: {
          setupTest: true,
          consentConfirmed: true,
          admission: { organizationToken: "test-lease" },
        },
      }),
    }));
    expect(mocks.transition).toHaveBeenCalledWith(expect.objectContaining({ to: "INITIATING" }));
    expect(mocks.dial).toHaveBeenCalledWith("org", "call");
  });

  it("refuses to simulate a test call when mock telephony is enabled", async () => {
    mocks.config.MOCK_TELEPHONY = true;
    await expect(new CallService().initiateVoiceLinkTest({
      organizationId: "org",
      destination: "9876543210",
      confirmConsent: true,
      idempotencyKey: "33333333-3333-4333-8333-333333333333",
    })).rejects.toThrow("Real VoiceLink calling is not ready");
    expect(mocks.phone).not.toHaveBeenCalled();
  });

  it("does not create a call when provider routing is not ready", async () => {
    mocks.readiness.mockResolvedValue({ ready: false });
    await expect(new CallService().initiateVoiceLinkTest({
      organizationId: "org",
      destination: "9876543210",
      confirmConsent: true,
      idempotencyKey: "33333333-3333-4333-8333-333333333333",
    })).rejects.toThrow("Complete VoiceLink calling setup");
    expect(mocks.admit).not.toHaveBeenCalled();
    expect(mocks.upsertCall).not.toHaveBeenCalled();
  });
});
