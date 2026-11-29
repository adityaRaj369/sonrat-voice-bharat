import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { voiceLinkCallbackToken } from "@sonrat/shared/telephony/voicelink-auth";
const mocks = vi.hoisted(() => ({ bootstrap: vi.fn(), transition: vi.fn(), greeting: vi.fn() }));
vi.mock("../lib/api-client.js", () => ({
  fetchCallSessionBootstrap: mocks.bootstrap,
  transitionCall: mocks.transition,
}));
vi.mock("./prepared-greetings.js", () => ({ preparedGreeting: mocks.greeting }));
import { handleVoiceLinkSocket } from "./voicelink-gateway.js";
const org = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const secret = "s".repeat(32);
class Socket extends EventEmitter {
  OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  send = vi.fn();
  close = vi.fn(() => {
    this.readyState = 3;
    this.emit("close");
  });
}
const config = { VOICELINK_CALLING_ENABLED: true, VOICELINK_CALLBACK_SECRET: secret };
const uri = `/ws/voicelink?organizationId=${org}&key=${voiceLinkCallbackToken(secret, org, "media")}`;
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("VoiceLink media gateway", () => {
  it("discards long startup silence while preserving the language answer", async () => {
    const socket = new Socket();
    let resolveBootstrap!: (value: unknown) => void;
    mocks.bootstrap.mockReturnValue(new Promise(resolve => { resolveBootstrap = resolve; }));
    mocks.transition.mockResolvedValue(undefined);
    const handleInboundAudio = vi.fn();
    const sessions = { create: vi.fn().mockResolvedValue({ id: "session", handleInboundAudio }), shutdown: vi.fn(), get: vi.fn() };
    handleVoiceLinkSocket(socket as never, uri, sessions as never, config as never);
    socket.emit("message", JSON.stringify({ event: "start", start: { stream_sid: "stream", call_sid: "call", media_format: { encoding: "pcm16", sample_rate: 8000 } } }));
    await vi.waitFor(() => expect(mocks.bootstrap).toHaveBeenCalled());
    for (let i = 0; i < 200; i++) socket.emit("message", JSON.stringify({ event: "media", media: { payload: Buffer.alloc(320).toString("base64") } }));
    const speech = Buffer.alloc(320); speech.writeInt16LE(2000, 0);
    socket.emit("message", JSON.stringify({ event: "media", media: { payload: speech.toString("base64") } }));
    resolveBootstrap({ callId: "call", organizationId: org, agentId: "agent", agentVersionId: "version", direction: "inbound" });
    await vi.waitFor(() => expect(handleInboundAudio).toHaveBeenCalledWith(speech.toString("base64")));
    expect(handleInboundAudio).toHaveBeenCalledTimes(21);
    socket.close();
  });
  it("rejects unauthorized streams before creating a session", () => {
    const socket = new Socket();
    const sessions = { create: vi.fn() };
    handleVoiceLinkSocket(
      socket as never,
      `/ws/voicelink?organizationId=${org}&key=bad`,
      sessions as never,
      config as never,
    );
    expect(socket.close).toHaveBeenCalledWith(1008, "Unauthorized carrier stream");
    expect(sessions.create).not.toHaveBeenCalled();
  });
  it("sends the prepared language question before a slow bootstrap resolves", async () => {
    const socket = new Socket();
    mocks.bootstrap.mockImplementation(() => new Promise(() => {}));
    mocks.greeting.mockReturnValue({ text: "Which language would you prefer?", language: "en", audio: Buffer.alloc(1600, 42) });
    handleVoiceLinkSocket(socket as never, uri, {} as never, config as never);
    socket.emit("message", JSON.stringify({ event: "start", start: {
      stream_sid: "instant-stream", call_sid: "instant-call",
      media_format: { encoding: "alaw", sample_rate: 8000 },
    } }));
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(mocks.bootstrap).toHaveBeenCalled();
    expect(socket.send).toHaveBeenCalled();
    expect(JSON.parse(socket.send.mock.calls[0]![0]).event).toBe("media");
    socket.close();
  });
  it("keeps calling disabled even with a valid carrier credential", () => {
    const socket = new Socket();
    handleVoiceLinkSocket(
      socket as never,
      uri,
      {} as never,
      { ...config, VOICELINK_CALLING_ENABLED: false } as never,
    );
    expect(socket.close).toHaveBeenCalled();
  });
  it("normalizes PCM streams instead of misinterpreting the codec", async () => {
    const socket = new Socket();
    mocks.bootstrap.mockResolvedValue({
      callId: "call",
      organizationId: org,
      agentId: "agent",
      agentVersionId: "version",
      direction: "inbound",
      systemPrompt: "Test prompt with enough characters to pass validation.",
      supportedLanguages: ["en"],
      enabledTools: [],
    });
    const sessions = {
      create: vi.fn().mockResolvedValue({ id: "session" }),
      get: vi.fn(),
      shutdown: vi.fn().mockResolvedValue(undefined),
    };
    handleVoiceLinkSocket(socket as never, uri, sessions as never, config as never);
    socket.emit(
      "message",
      JSON.stringify({
        event: "start",
        start: {
          stream_sid: "stream",
          call_sid: "provider-call",
          media_format: { encoding: "audio/x-l16", sample_rate: 8000 },
        },
      }),
    );
    await vi.waitFor(() => expect(mocks.bootstrap).toHaveBeenCalled());
    expect(sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        telephonyFormat: { encoding: "pcm16", sampleRate: 8000, channels: 1 },
      }),
      expect.anything(),
    );
  });
  it("treats VoiceLink base64 as transport encoding and keeps the configured PCMA codec", async () => {
    const socket = new Socket();
    mocks.bootstrap.mockResolvedValue({
      callId: "call",
      organizationId: org,
      agentId: "agent",
      agentVersionId: "version",
      direction: "inbound",
      systemPrompt: "Test prompt with enough characters to pass validation.",
      supportedLanguages: ["en"],
      enabledTools: [],
    });
    const sessions = {
      create: vi.fn().mockResolvedValue({ id: "session" }),
      get: vi.fn(),
      shutdown: vi.fn().mockResolvedValue(undefined),
    };
    handleVoiceLinkSocket(socket as never, uri, sessions as never, config as never);
    socket.emit(
      "message",
      JSON.stringify({
        event: "start",
        start: {
          stream_sid: "stream",
          call_sid: "provider-call",
          media_format: { encoding: "base64", sample_rate: 8000, channels: 1 },
        },
      }),
    );
    await vi.waitFor(() => expect(sessions.create).toHaveBeenCalled());
    expect(sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        telephonyFormat: { encoding: "alaw", sampleRate: 8000, channels: 1 },
      }),
      expect.anything(),
    );
  });
  it("sends outbound PCM16 in complete 20 ms VoiceLink frames", async () => {
    const socket = new Socket();
    mocks.bootstrap.mockResolvedValue({
      callId: "call",
      organizationId: org,
      agentId: "agent",
      agentVersionId: "version",
      direction: "inbound",
      systemPrompt: "Test prompt with enough characters to pass validation.",
      supportedLanguages: ["en"],
      enabledTools: [],
    });
    let onOutboundAudio!: (payload: string) => void;
    const sessions = {
      create: vi.fn().mockImplementation((_input, handlers) => {
        onOutboundAudio = handlers.onOutboundAudio;
        return Promise.resolve({ id: "session" });
      }),
      get: vi.fn(),
      shutdown: vi.fn().mockResolvedValue(undefined),
    };
    handleVoiceLinkSocket(socket as never, uri, sessions as never, config as never);
    socket.emit(
      "message",
      JSON.stringify({
        event: "start",
        start: {
          stream_sid: "stream",
          call_sid: "provider-call",
          media_format: { encoding: "audio/x-l16", sample_rate: 8000 },
        },
      }),
    );
    await vi.waitFor(() => expect(onOutboundAudio).toBeTypeOf("function"));
    onOutboundAudio(Buffer.alloc(320).toString("base64"));
    await vi.waitFor(() => expect(socket.send).toHaveBeenCalled());
    const firstSend = socket.send.mock.calls[0];
    expect(firstSend).toBeDefined();
    const media = JSON.parse(firstSend![0] as string);
    expect(Buffer.from(media.media.payload, "base64")).toHaveLength(320);
  });
  it("starts the scoped A-law session and waits for bootstrap before passing audio", async () => {
    const socket = new Socket();
    const audio = vi.fn();
    let resolveBootstrap!: (data: unknown) => void;
    mocks.bootstrap.mockReturnValue(
      new Promise((resolve) => {
        resolveBootstrap = resolve;
      }),
    );
    mocks.transition.mockResolvedValue(undefined);
    const sessions = {
      create: vi.fn().mockResolvedValue({ id: "session" }),
      get: vi.fn().mockReturnValue({ handleInboundAudio: audio }),
      shutdown: vi.fn().mockResolvedValue(undefined),
    };
    handleVoiceLinkSocket(socket as never, uri, sessions as never, config as never);
    socket.emit(
      "message",
      JSON.stringify({
        event: "start",
        start: {
          stream_sid: "stream",
          call_sid: "provider-call",
          from: "+919812345678",
          to: "+919876543210",
          custom_parameters: { callId: "local-outbound-call" },
          media_format: { encoding: "audio/alaw", sample_rate: 8000 },
        },
      }),
    );
    socket.emit(
      "message",
      JSON.stringify({ event: "media", media: { payload: "1Q==" } }),
    );
    await vi.waitFor(() => expect(mocks.bootstrap).toHaveBeenCalled());
    expect(mocks.bootstrap).toHaveBeenCalledWith("local-outbound-call", {
      provider: "voicelink",
      organizationId: org,
      providerCallId: "provider-call",
      callerPhone: "+919812345678",
      fromNumber: "+919812345678",
      toNumber: "+919876543210",
    });
    expect(audio).not.toHaveBeenCalled();
    resolveBootstrap({
      callId: "call",
      organizationId: org,
      agentId: "agent",
      agentVersionId: "version",
      direction: "inbound",
      systemPrompt: "Test",
      supportedLanguages: ["en"],
      enabledTools: [],
    });
    await vi.waitFor(() => expect(audio).toHaveBeenCalledWith("1Q=="));
    expect(sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        telephonyFormat: { encoding: "alaw", sampleRate: 8000, channels: 1 },
        organizationId: org,
      }),
      expect.anything(),
    );
    socket.close();
    await vi.waitFor(() =>
      expect(mocks.transition).toHaveBeenCalledWith(
        "call",
        "FAILED",
        "voicelink_disconnect",
      ),
    );
  });
});
