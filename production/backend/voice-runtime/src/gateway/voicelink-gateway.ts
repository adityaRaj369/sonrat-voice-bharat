import { preparedGreeting } from "./prepared-greetings.js";
import type { WebSocket } from "ws";
import { parseTelephonyEvent } from "./telephony-stream.js";
import type { SessionManager } from "../sessions/session-manager.js";
import type { VoiceRuntimeConfig } from "../lib/config.js";
import { fetchCallSessionBootstrap, transitionCall } from "../lib/api-client.js";
import { VOICELINK_DEFAULT_FORMAT, convertAudio, type AudioFormat } from "../audio/formats.js";
import { verifyVoiceLinkCallback } from "@sonrat/shared/telephony/voicelink-auth";
import { normalizePhone } from "@sonrat/shared";
import { childLogger } from "../lib/logger.js";

function normalizeVoiceLinkAudioFormat(
  format: { encoding: string; sampleRate: number; channels: number } | undefined,
): AudioFormat {
  // VoiceLink deployments have used both MIME names and codec names. Normalize
  // them at the carrier boundary; Gemini and the rest of the runtime should
  // never need to know which spelling the provider used.
  // `base64` is the wire transport, not the audio codec. VoiceLink has sent
  // this value in the start event in some deployments while the bot itself is
  // configured as G.711 A-law (PCMA). Treating it as PCM16 corrupts speech.
  const advertisedEncoding = format?.encoding?.trim().toLowerCase() ?? "";
  const encoding =
    advertisedEncoding === "base64" ||
    advertisedEncoding === "audio/base64" ||
    advertisedEncoding === "application/base64"
      ? VOICELINK_DEFAULT_FORMAT.encoding
      : advertisedEncoding || VOICELINK_DEFAULT_FORMAT.encoding;
  const canonical =
    encoding.includes("alaw") || encoding === "pcma" || encoding === "g711a"
      ? "alaw"
      : encoding.includes("mulaw") ||
          encoding.includes("ulaw") ||
          encoding === "pcmu" ||
          encoding === "g711u"
        ? "mulaw"
        : encoding.includes("l16") ||
            encoding.includes("pcm16") ||
            encoding === "slin" ||
            encoding === "linear16"
          ? "pcm16"
          : null;
  if (!canonical) throw new Error(`Unsupported VoiceLink audio encoding: ${encoding}`);
  const sampleRate = format?.sampleRate ?? 8000;
  const channels = format?.channels ?? 1;
  if (sampleRate !== 8000 || channels !== 1)
    throw new Error("VoiceLink must provide 8 kHz mono audio");
  return { encoding: canonical, sampleRate, channels: 1 };
}

/** VoiceLink carrier adapter with provider-specific media normalization at the edge. */
export function handleVoiceLinkSocket(
  socket: WebSocket,
  requestUrl: string,
  sessions: SessionManager,
  config: VoiceRuntimeConfig,
) {
  const log = childLogger({ component: "voicelink-gateway" });
  const url = new URL(requestUrl, "https://localhost");
  const organizationId = url.searchParams.get("organizationId") ?? "";
  if (
    !config.VOICELINK_CALLING_ENABLED ||
    !/^[a-f0-9-]{36}$/i.test(organizationId) ||
    !verifyVoiceLinkCallback(
      config.VOICELINK_CALLBACK_SECRET,
      organizationId,
      "media",
      url.searchParams.get("key") ?? undefined,
    )
  ) {
    socket.close(1008, "Unauthorized carrier stream");
    return;
  }
  let sessionId: string | null = null;
  let callId: string | null = null;
  let streamSid: string | null = null;
  let telephonyFormat: AudioFormat = VOICELINK_DEFAULT_FORMAT;
  let starting = false;
  let mediaStartedAt = 0;
  let bootstrapMs = 0;
  let firstAudioSent = false;
  let closed = false;
  let output = Buffer.alloc(0);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inbound: Promise<void> = Promise.resolve();
  let queuedBytes = 0;
  // VoiceLink can deliver a few media frames before the start event. Keep
  // those frames until the tenant/session is known instead of terminating a
  // valid call during the provider's stream bootstrap race.
  const pendingMedia: string[] = [];
  let pendingMediaBytes = 0;
  let startupSilenceFrames = 0;
  let agentRequestedEnd = false;
  let endRequested = false;
  const bootstrapTimeoutMs = Number.isFinite(config.VOICE_BOOTSTRAP_TIMEOUT_MS)
    ? config.VOICE_BOOTSTRAP_TIMEOUT_MS
    : 30000;
  const handshakeTimeout = setTimeout(
    () => socket.close(1008, "Media start timeout"),
    // Allow one cold API/DB bootstrap to complete without letting a valid
    // carrier stream get cut while it is still being bound to its tenant.
    Math.max(45000, bootstrapTimeoutMs + 10000),
  );

  const clear = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    output = Buffer.alloc(0);
  };
  const drain = () => {
    if (closed || socket.readyState !== socket.OPEN || !streamSid) {
      clear();
      return;
    }
    if (!output.length) {
      timer = undefined;
      if (endRequested && socket.readyState === socket.OPEN) {
        socket.close(1000, "Conversation ended");
      }
      return;
    }
    // VoiceLink's start event tells us whether the bot is configured for
    // G.711 A-law/µ-law or raw PCM16. Keep the carrier codec unchanged at
    // this boundary. Sending A-law unconditionally makes PCM16 calls silent.
    const bytesPerSample = telephonyFormat.encoding === "pcm16" ? 2 : 1;
    const frameBytes = Math.round(
      (telephonyFormat.sampleRate * bytesPerSample * 20) / 1000,
    );
    const silenceByte =
      telephonyFormat.encoding === "alaw"
        ? 0xd5
        : telephonyFormat.encoding === "mulaw"
          ? 0xff
          : 0;
    const frame = Buffer.alloc(frameBytes, silenceByte);
    const copied = Math.min(frameBytes, output.length);
    output.copy(frame, 0, 0, copied);
    output = output.subarray(copied);
    if (!firstAudioSent) {
      firstAudioSent = true;
      log.info({ callId, streamSid, organizationId, firstAudioMs: Date.now() - mediaStartedAt, bootstrapMs }, "VoiceLink first audio sent");
    }
    socket.send(
      JSON.stringify({
        event: "media",
        stream_sid: streamSid,
        streamSid: streamSid,
        media: { payload: frame.toString("base64") },
      }),
    );
    timer = setTimeout(drain, 20);
  };
  const finish = async (reason: string, status: "COMPLETED" | "FAILED") => {
    if (closed) return;
    closed = true;
    clear();
    clearTimeout(handshakeTimeout);
    if (sessionId) await sessions.shutdown(sessionId, reason);
    if (callId)
      await transitionCall(callId, status, reason).catch(() => {
        log.warn({ callId, status }, "call terminal state requires reconciliation");
      });
  };

  socket.on("message", (raw) => {
    const text = String(raw);
    // Keep startup media outside the serialized bootstrap handler. Bound the
    // backlog so historical silence cannot indefinitely delay caller speech.
    if (starting && !sessionId && !closed && text.length <= 128000) {
      const early = parseTelephonyEvent(text);
      if (early?.event === "media") {
        const payload = early.media.payload;
        const pcm = convertAudio(Buffer.from(payload, "base64"), telephonyFormat, { ...telephonyFormat, encoding: "pcm16" });
        let speech = false;
        for (let offset = 0; offset + 1 < pcm.length; offset += 2) {
          if (Math.abs(pcm.readInt16LE(offset)) > 128) { speech = true; break; }
        }
        startupSilenceFrames = speech ? 0 : startupSilenceFrames + 1;
        // Keep enough trailing silence for VAD, discard the seconds of dead
        // air otherwise replayed before the caller's language answer.
        if (startupSilenceFrames > 20) return;
        pendingMedia.push(payload);
        pendingMediaBytes += Buffer.byteLength(payload, "utf8");
        while (pendingMediaBytes > 128000 && pendingMedia.length > 1) {
          pendingMediaBytes -= Buffer.byteLength(pendingMedia.shift()!, "utf8");
        }
        return;
      }
    }
    queuedBytes += Buffer.byteLength(text);
    if (text.length > 128000 || queuedBytes > 512000) {
      socket.close(1009, "Media backlog exceeded");
      return;
    }
    // Preserve event order while session bootstrap is pending, with a bounded backlog.
    inbound = inbound
      .then(async () => {
        if (closed) return;
        const event = parseTelephonyEvent(text);
        if (!event) throw new Error("Invalid media event");
        if (event.event === "connected") return;
        if (event.event === "start") {
          if (starting || sessionId) throw new Error("Duplicate stream start");
          starting = true;
          mediaStartedAt = Date.now();
          const start = event.start;
          const fromNumber = start.from ?? "";
          const toNumber = start.to ?? "";
          const customCallId = start.customParameters?.callId;
          const candidate = customCallId ?? start.callSid;
          telephonyFormat = normalizeVoiceLinkAudioFormat(start.mediaFormat);
          streamSid = start.streamSid;
          log.info(
            {
              streamSid,
              providerCallSid: start.callSid,
              customCallId,
              candidate,
              advertisedEncoding: start.mediaFormat?.encoding,
              sampleRate: start.mediaFormat?.sampleRate,
              channels: start.mediaFormat?.channels,
              normalizedEncoding: telephonyFormat.encoding,
              normalizedSampleRate: telephonyFormat.sampleRate,
              normalizedChannels: telephonyFormat.channels,
              fromSuffix: String(fromNumber).replace(/\D/g, "").slice(-4),
              toSuffix: String(toNumber).replace(/\D/g, "").slice(-4),
            },
            "VoiceLink media start received",
          );
          const outbound = start.customParameters?.direction?.toLowerCase() === "outbound" || Boolean(customCallId && start.customParameters?.direction?.toLowerCase() !== "inbound");
          const greeting = outbound ? null : preparedGreeting(organizationId,
            [fromNumber, toNumber].map(number => normalizePhone(number).e164 || number),
            start.customParameters?.language, telephonyFormat);
          if (greeting) {
            output = Buffer.from(greeting.audio);
            drain(); // No database, Redis, or model request precedes the opening.
          }
          const bootstrap = await fetchCallSessionBootstrap(candidate, {
            provider: "voicelink",
            organizationId,
            providerCallId: start.callSid,
            callerPhone: fromNumber,
            fromNumber,
            toNumber,
          });
          bootstrapMs = Date.now() - mediaStartedAt;
          log.info({ callId: bootstrap.callId, bootstrapMs }, "VoiceLink bootstrap ready");
          if (bootstrap.organizationId !== organizationId)
            throw new Error("Call ownership mismatch");
          if (closed || socket.readyState !== socket.OPEN) return;
          callId = bootstrap.callId;
          const session = await sessions.create(
            {
              ...bootstrap,
              preparedGreeting: greeting || undefined,
              telephonyFormat,
              campaignId: bootstrap.campaignId ?? undefined,
              contactId: bootstrap.contactId ?? undefined,
              metadata: {
                provider: "voicelink",
                streamSid,
                providerCallSid: start.callSid,
              },
            },
            {
              onOutboundAudio: (payload) => {
                if (closed) return;
                output = Buffer.concat([output, Buffer.from(payload, "base64")]);
                if (output.length > 8000 * 15 || socket.bufferedAmount > 512000) {
                  socket.close(1011, "Audio output backlog");
                  return;
                }
                if (!timer) drain();
              },
              onClear: () => {
                clear();
                if (socket.readyState === socket.OPEN)
                  socket.send(JSON.stringify({ event: "clear", stream_sid: streamSid }));
              },
              onEndCall: () => {
                agentRequestedEnd = true;
                endRequested = true;
                // Let already-generated closing audio leave the process before
                // closing the carrier stream. A bounded fallback prevents a
                // stuck socket if the provider stops accepting media.
                if (!output.length && !timer) socket.close(1000, "Conversation ended");
                else setTimeout(() => {
                  if (!closed && socket.readyState === socket.OPEN)
                    socket.close(1000, "Conversation ended");
                }, 3000);
              },
            },
          );
          sessionId = session.id;
          clearTimeout(handshakeTimeout);
          if (pendingMedia.length) {
            const buffered = pendingMedia.splice(0, pendingMedia.length);
            pendingMediaBytes = 0;
            for (const payload of buffered) {
              if (closed) break;
              await session.handleInboundAudio(payload);
            }
          }
          if (closed) await sessions.shutdown(session.id, "stream_closed_during_start");
        } else if (event.event === "media") {
          if (!sessionId) {
            const payloadBytes = Buffer.byteLength(event.media.payload, "utf8");
            if (pendingMediaBytes + payloadBytes > 256000)
              throw new Error("Media bootstrap backlog exceeded");
            pendingMedia.push(event.media.payload);
            pendingMediaBytes += payloadBytes;
          } else {
            await sessions.get(sessionId)?.handleInboundAudio(event.media.payload);
          }
        } else if (event.event === "stop") {
          await finish("voicelink_stop", "COMPLETED");
          socket.close(1000);
        }
      })
      .catch((error) => {
        log.warn(
          { callId, message: error instanceof Error ? error.message : "stream error" },
          "VoiceLink stream rejected",
        );
        socket.close(1011, "Unable to start conversation");
      })
      .finally(() => {
        queuedBytes -= Buffer.byteLength(text);
      });
  });
  socket.on("close", () => {
    void finish("voicelink_disconnect", agentRequestedEnd ? "COMPLETED" : "FAILED").catch(
      () => log.warn({ callId }, "stream shutdown failed"),
    );
  });
  socket.on("error", () => {
    void finish("voicelink_socket_error", "FAILED").catch(() =>
      log.warn({ callId }, "stream shutdown failed"),
    );
  });
}
