import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  account: vi.fn(),
  details: vi.fn(),
  findCall: vi.fn(),
  updateCall: vi.fn(),
  charge: vi.fn(),
  event: vi.fn(),
  updateEvent: vi.fn(),
  transition: vi.fn(),
  enqueue: vi.fn(),
}));
vi.mock("@sonrat/database", async () => {
  const actual =
    await vi.importActual<typeof import("@sonrat/database")>("@sonrat/database");
  return {
    Prisma: actual.Prisma,
    db: {
      call: { findFirst: mocks.findCall, update: mocks.updateCall },
      voiceLinkCharge: { upsert: mocks.charge },
      webhookEvent: { upsert: mocks.event, update: mocks.updateEvent },
    },
  };
});
vi.mock("../services/voicelink.service.js", () => ({
  getVoiceLinkClient: () => ({ callDetails: mocks.details }),
  VoiceLinkService: class {
    account = mocks.account;
  },
}));
vi.mock("../services/call-state.service.js", () => ({
  CallStateService: class {
    transition = mocks.transition;
  },
}));
vi.mock("../lib/queue.js", () => ({
  QUEUE_NAMES: { OUTBOUND_CALLS: "calls" },
  enqueueJob: mocks.enqueue,
}));
import { VoiceLinkEventsService, voiceLinkEventSchema } from "../services/voicelink-events.service.js";

describe("VoiceLink final costs and callback handling", () => {
  const service = new VoiceLinkEventsService();
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.account.mockResolvedValue({ providerClientId: 12 });
  });
  it("acknowledges provider pings without requiring a call or touching the database", async () => {
    const ping = voiceLinkEventSchema.parse({ event: "ping" });
    await expect(service.process("org", ping)).resolves.toEqual({ accepted: true, ping: true });
    expect(mocks.event).not.toHaveBeenCalled();
    expect(mocks.findCall).not.toHaveBeenCalled();
  });
  it("normalizes VoiceLink's documented callback names and snake-case fields", () => {
    expect(voiceLinkEventSchema.parse({
      event: "connected",
      call_id: "provider-call",
      call_status: "ANSWER",
      call_type: "outbound",
      duration: "12",
    })).toEqual({
      event: "call.answered",
      callId: "provider-call",
      callStatus: "ANSWER",
      direction: "outbound",
      duration: 12,
      recordingUrl: undefined,
      customParameters: undefined,
    });
  });
  it("accepts the documented recording URL and preserves arbitrary custom metadata", () => {
    expect(voiceLinkEventSchema.parse({
      event: "call.completed",
      callId: "provider-call",
      recordingUrl: "https://provider.example/recording.wav",
      customParameters: { callId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", campaign: "demo" },
    })).toMatchObject({
      event: "call.completed",
      callId: "provider-call",
      recordingUrl: "https://provider.example/recording.wav",
      customParameters: {
        callId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        campaign: "demo",
      },
    });
  });
  it("accepts VoiceLink's nested call callback envelope", () => {
    expect(voiceLinkEventSchema.parse({
      event: "call.initiated",
      timestamp: "2026-10-30T16:05:36+05:30",
      call: {
        id: "provider-call",
        direction: "inbound",
        from: "9661048610",
        to: "919429391603",
        status: "initiated",
        customParameters: null,
      },
    })).toMatchObject({
      event: "call.initiated",
      callId: "provider-call",
      direction: "inbound",
    });
  });
  it("refuses a call cost belonging to another provider client", async () => {
    mocks.details.mockResolvedValue({
      client_id: 99,
      call_id: "provider-call",
      total_cost: "1.50",
      talk_duration: 30,
      call_duration: 40,
    });
    await expect(
      service.reconcileCharge("org-a", "call", "provider-call"),
    ).rejects.toThrow("ownership mismatch");
    expect(mocks.charge).not.toHaveBeenCalled();
  });
  it("upserts finalized cost by call without multiplying charges on repeated reconciliation", async () => {
    mocks.details.mockResolvedValue({
      client_id: 12,
      call_id: "provider-call",
      total_cost: "1.500001",
      talk_duration: 30,
      call_duration: 40,
    });
    mocks.findCall.mockResolvedValue({ id: "call" });
    await service.reconcileCharge("org-a", "call", "provider-call");
    await service.reconcileCharge("org-a", "call", "provider-call");
    expect(mocks.charge).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { callId: "call" },
        create: expect.objectContaining({ organizationId: "org-a", talkSeconds: 30 }),
      }),
    );
    expect(mocks.charge.mock.calls[0]![0].create.amount.toString()).toBe("1.500001");
    expect(mocks.findCall).toHaveBeenCalledWith({
      where: {
        id: "call",
        organizationId: "org-a",
        provider: "voicelink",
        providerCallId: "provider-call",
      },
    });
  });
  it("does not regress a completed call when a late answered callback arrives", async () => {
    mocks.event.mockResolvedValue({ id: "event", processedAt: null });
    mocks.findCall.mockResolvedValue({
      id: "call",
      status: "COMPLETED",
      providerCallId: "provider-call",
    });
    await service.process("org-a", { event: "call.answered", callId: "provider-call" });
    expect(mocks.transition).not.toHaveBeenCalled();
    expect(mocks.updateEvent).toHaveBeenCalled();
  });
  it("skips already processed callbacks", async () => {
    mocks.event.mockResolvedValue({ processedAt: new Date() });
    expect(
      await service.process("org-a", {
        event: "call.completed",
        callId: "provider-call",
      }),
    ).toEqual({ duplicate: true });
    expect(mocks.details).not.toHaveBeenCalled();
  });
});
