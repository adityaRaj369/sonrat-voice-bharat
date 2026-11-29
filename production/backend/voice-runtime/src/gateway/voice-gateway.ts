import type { WebSocket } from "ws";
import {
  parseTelephonyEvent,
  type TelephonyStream,
  type TelephonyOutboundMedia,
} from "./telephony-stream.js";
import type { SessionManager } from "../sessions/session-manager.js";
import type { CallSession } from "../sessions/call-session.js";
import { childLogger } from "../lib/logger.js";
import type { VoiceRuntimeConfig } from "../lib/config.js";
import { base64ToBuffer, bufferToBase64 } from "../audio/formats.js";
import { fetchCallSessionBootstrap, transitionCall } from "../lib/api-client.js";

/** VoiceLink wants media chunks that are multiples of 320 bytes (20ms @ 8kHz PCM16). */
const TELEPHONY_FRAME_BYTES = 320; // 20ms @ 8kHz — lower playback latency

/**
 * Voice gateway: bridges telephony WebSocket media streams to CallSessions.
 */
export class VoiceGateway {
  private readonly log = childLogger({ component: "voice-gateway" });

  constructor(
    private readonly sessions: SessionManager,
    private readonly config: VoiceRuntimeConfig,
  ) {}

  handleTelephonySocket(socket: WebSocket, req?: { url?: string }): void {
    if (this.config.MOCK_TELEPHONY || this.config.TELEPHONY_PROVIDER === "mock") {
      this.log.debug("Telephony WS accepted");
    }

    let urlCallId: string | null = null;
    if (req?.url) {
      try {
        const u = new URL(req.url, "http://localhost");
        urlCallId = u.searchParams.get("callId");
      } catch {
        /* ignore */
      }
    }

    let streamSid: string | null = null;
    let callSid: string | null = null;
    let sessionId: string | null = null;
    let activeCallId: string | null = urlCallId;
    let outboundBuf = Buffer.alloc(0);
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    let drainingOutbound = false;
    let keepAliveTimer: ReturnType<typeof setInterval> | null = null;
    // Carrier events must be handled in arrival order for this socket. Without
    // this queue, a media frame can race the start bootstrap or a stop can race
    // the last media frame, which can silence or prematurely end one call when
    // several customers call the same organization at once.
    let inbound: Promise<void> = Promise.resolve();

    const sendFrame = (frame: Buffer) => {
      if (!streamSid || socket.readyState !== socket.OPEN) return false;
      socket.send(
        JSON.stringify({
          event: "media",
          stream_sid: streamSid,
          streamSid: streamSid,
          media: { payload: bufferToBase64(frame) },
        }),
      );
      return true;
    };

    const startKeepAlive = () => {
      if (keepAliveTimer) return;
      keepAliveTimer = setInterval(() => {
        if (!streamSid || socket.readyState !== socket.OPEN) {
          if (keepAliveTimer) {
            clearInterval(keepAliveTimer);
            keepAliveTimer = null;
          }
          return;
        }
        if (!drainingOutbound && outboundBuf.length === 0) {
        const silence = Buffer.alloc(TELEPHONY_FRAME_BYTES, 0);
          sendFrame(silence);
        }
      }, 50);
    };

    const flushOutbound = (padLast: boolean) => {
      if (!streamSid || socket.readyState !== socket.OPEN) {
        outboundBuf = Buffer.alloc(0);
        drainingOutbound = false;
        return;
      }

      if (outboundBuf.length >= TELEPHONY_FRAME_BYTES) {
        const frame = outboundBuf.subarray(0, TELEPHONY_FRAME_BYTES);
        outboundBuf = outboundBuf.subarray(TELEPHONY_FRAME_BYTES);
        sendFrame(frame);
      }

      if (padLast && outboundBuf.length > 0) {
        const padded = Buffer.alloc(TELEPHONY_FRAME_BYTES, 0);
        outboundBuf.copy(padded);
        outboundBuf = Buffer.alloc(0);
        sendFrame(padded);
      }

      if (outboundBuf.length >= TELEPHONY_FRAME_BYTES) {
        flushTimer = setTimeout(() => {
          flushTimer = null;
          flushOutbound(false);
        }, 20);
        return;
      }

      drainingOutbound = false;
    };

    const stream: TelephonyStream = {
      get streamSid() {
        return streamSid;
      },
      get callSid() {
        return callSid;
      },
      sendMedia: (payloadBase64: string) => {
        if (!streamSid || socket.readyState !== socket.OPEN) {
          this.log.warn(
            { hasStreamSid: Boolean(streamSid), readyState: socket.readyState },
            "drop outbound media (no stream)",
          );
          return;
        }
        outboundBuf = Buffer.concat([outboundBuf, base64ToBuffer(payloadBase64)]);
        if (!drainingOutbound && outboundBuf.length >= TELEPHONY_FRAME_BYTES) {
          drainingOutbound = true;
          flushOutbound(false);
        }
      },
      sendClear: () => {
        if (flushTimer) {
          clearTimeout(flushTimer);
          flushTimer = null;
        }
        outboundBuf = Buffer.alloc(0);
        drainingOutbound = false;
        if (!streamSid || socket.readyState !== socket.OPEN) return;
        socket.send(
          JSON.stringify({
            event: "clear",
            stream_sid: streamSid,
            streamSid: streamSid,
          }),
        );
      },
      close: () => {
        if (flushTimer) clearTimeout(flushTimer);
        if (keepAliveTimer) {
          clearInterval(keepAliveTimer);
          keepAliveTimer = null;
        }
        flushOutbound(true);
        drainingOutbound = false;
        try {
          socket.close();
        } catch {
          /* ignore */
        }
      },
    };

    socket.on("message", (data) => {
      const raw = String(data);
      inbound = inbound
        .then(() => this.onTelephonyMessage(
          raw,
          stream,
          {
            get sessionId() {
              return sessionId;
            },
            set sessionId(v: string | null) {
              sessionId = v;
            },
            get activeCallId() {
              return activeCallId;
            },
            set activeCallId(v: string | null) {
              activeCallId = v;
            },
            setStream(sid: string, cid: string) {
              streamSid = sid;
              callSid = cid;
              startKeepAlive();
            },
          },
          urlCallId,
        ))
        .catch((err) => {
          this.log.error({ err, callId: activeCallId }, "telephony event processing failed");
          try { socket.close(); } catch { /* socket already closed */ }
        });
    });

    socket.on("close", () => {
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      if (keepAliveTimer) {
        clearInterval(keepAliveTimer);
        keepAliveTimer = null;
      }
      flushOutbound(true);
      drainingOutbound = false;
      if (sessionId) {
        void this.sessions.shutdown(sessionId, "telephony_disconnect").finally(() => {
          if (activeCallId) {
            void transitionCall(
              activeCallId,
              "COMPLETED",
              "Telephony websocket disconnected",
              {
                streamSid,
                providerCallSid: callSid,
              },
            );
          }
        });
      }
    });

    socket.on("error", (err) => {
      this.log.error({ err }, "telephony websocket error");
    });
  }

  private async onTelephonyMessage(
    raw: string,
    stream: TelephonyStream,
    state: {
      sessionId: string | null;
      activeCallId: string | null;
      setStream: (streamSid: string, callSid: string) => void;
    },
    urlCallId: string | null = null,
  ): Promise<void> {
    const event = parseTelephonyEvent(raw);
    if (!event) return;

    switch (event.event) {
      case "connected":
        this.log.info({ protocol: event.protocol }, "telephony connected");
        break;

      case "start": {
        const start = event.start;
        state.setStream(start.streamSid, start.callSid);
        this.log.info(
          {
            streamSid: start.streamSid,
            callSid: start.callSid,
            mediaFormat: start.mediaFormat,
            customParameters: start.customParameters,
          },
          "telephony start",
        );
        const params = start.customParameters ?? {};
        // The provider call SID is the only identity that is guaranteed to be
        // unique per telephony leg. Bot-level custom parameters can be reused
        // across every call, so they must never become the session key.
        const callId = start.callSid || urlCallId;
        if (!callId) throw new Error("Telephony start did not include a call SID");
        state.activeCallId = callId;

        let bootstrap;
        try {
          bootstrap = await fetchCallSessionBootstrap(callId, {
            callerPhone: start.from,
            toNumber: start.to,
          });
        } catch (err) {
          this.log.error(
            { err, callId },
            "failed to load agent session; refusing generic prompt",
          );
          stream.close();
          return;
        }

        this.log.info(
          {
            callId,
            agentId: bootstrap.agentId,
            agentName: bootstrap.agentName,
            companyName: bootstrap.companyName,
            promptChars: bootstrap.systemPrompt.length,
            tools: bootstrap.enabledTools?.length ?? 0,
          },
          "agent session bootstrapped",
        );

        let session;
        try {
          session = await this.sessions.create(
            {
              callId: bootstrap.callId,
              organizationId: bootstrap.organizationId,
              agentId: bootstrap.agentId,
              agentVersionId: bootstrap.agentVersionId,
              campaignId: bootstrap.campaignId ?? params.campaignId,
              contactId: bootstrap.contactId ?? params.contactId,
              direction: bootstrap.direction,
              systemPrompt: bootstrap.systemPrompt,
              openingInstruction: bootstrap.openingInstruction,
              enabledTools: bootstrap.enabledTools,
              languageDetection: bootstrap.languageDetection,
              languageSwitching: bootstrap.languageSwitching,
              defaultLanguage: bootstrap.defaultLanguage,
              supportedLanguages: bootstrap.supportedLanguages,
              voiceId: bootstrap.voiceId,
              metadata: {
                streamSid: start.streamSid,
                providerCallSid: start.callSid,
                mediaFormat: start.mediaFormat,
                agentName: bootstrap.agentName,
                companyName: bootstrap.companyName,
                agentPurpose: bootstrap.agentPurpose,
                openingInstruction: bootstrap.openingInstruction,
              },
            },
            {
              onOutboundAudio: async (payload) => {
                stream.sendMedia(payload);
              },
              onClear: () => stream.sendClear(),
              onEndCall: () => stream.close(),
            },
          );
        } catch (err) {
          this.log.error(
            { err, callId: bootstrap.callId, providerCallSid: start.callSid },
            "failed to start AI session; closing telephony stream",
          );
          await transitionCall(bootstrap.callId, "FAILED", "AI session startup failed", {
            providerCallSid: start.callSid,
            message: err instanceof Error ? err.message : String(err),
          });
          stream.close();
          return;
        }

        state.sessionId = session.id;
        state.activeCallId = bootstrap.callId;
        this.log.info(
          { sessionId: session.id, callId, streamSid: start.streamSid },
          "telephony stream started",
        );
        break;
      }

      case "media": {
        if (!state.sessionId) return;
        const session = this.sessions.get(state.sessionId);
        if (!session) return;
        await session.handleInboundAudio(event.media.payload);
        break;
      }

      case "stop": {
        const completedCallId = state.activeCallId;
        if (state.sessionId) {
          await this.sessions.shutdown(state.sessionId, "telephony_stop");
          state.sessionId = null;
        }
        if (completedCallId) {
          await transitionCall(completedCallId, "COMPLETED", "Telephony stream stopped", {
            streamSid: stream.streamSid,
            providerCallSid: stream.callSid,
            stop: event.stop,
          });
        }
        break;
      }

      case "clear": {
        if (!state.sessionId) return;
        const session = this.sessions.get(state.sessionId) as CallSession | undefined;
        if (session) {
          session.pipeline.handleBargeIn();
          session.pipeline.resumeAfterBargeIn();
        }
        break;
      }

      default:
        break;
    }
  }

  handleSessionSocket(socket: WebSocket): void {
    const log = childLogger({ component: "session-ws" });

    socket.on("message", (data) => {
      void (async () => {
        try {
          const msg = JSON.parse(String(data)) as Record<string, unknown>;
          const type = msg.type as string;

          if (type === "create") {
            const callId = String(msg.callId);
            const bootstrap = await fetchCallSessionBootstrap(callId);
            const session = await this.sessions.create(
              {
                callId: bootstrap.callId,
                organizationId: bootstrap.organizationId,
                agentId: bootstrap.agentId,
                agentVersionId: bootstrap.agentVersionId,
                campaignId: bootstrap.campaignId ?? undefined,
                contactId: bootstrap.contactId ?? undefined,
                direction: bootstrap.direction,
                systemPrompt: bootstrap.systemPrompt,
                openingInstruction: bootstrap.openingInstruction,
                enabledTools: bootstrap.enabledTools,
                languageDetection: bootstrap.languageDetection,
                languageSwitching: bootstrap.languageSwitching,
                defaultLanguage: bootstrap.defaultLanguage,
                supportedLanguages: bootstrap.supportedLanguages,
                voiceId: bootstrap.voiceId,
                metadata: (msg.metadata as Record<string, unknown>) ?? {},
              },
              {
                onOutboundAudio: async (payload) => {
                  if (socket.readyState === socket.OPEN) {
                    socket.send(JSON.stringify({ type: "audio", payload }));
                  }
                },
                onEndCall: () => socket.close(),
              },
            );
            socket.send(
              JSON.stringify({
                type: "session.created",
                sessionId: session.id,
                callId: session.context.callId,
              }),
            );
            return;
          }

          if (type === "audio" && msg.sessionId && msg.payload) {
            const session = this.sessions.get(String(msg.sessionId));
            await session?.handleInboundAudio(String(msg.payload));
            return;
          }

          if (type === "reconnect" && msg.sessionId) {
            const session = await this.sessions.reconnect(String(msg.sessionId));
            socket.send(
              JSON.stringify({
                type: "session.resumed",
                sessionId: session.id,
              }),
            );
            return;
          }

          if (type === "shutdown" && msg.sessionId) {
            await this.sessions.shutdown(String(msg.sessionId), "client");
            socket.send(JSON.stringify({ type: "session.ended" }));
            return;
          }

          socket.send(
            JSON.stringify({ type: "error", message: `Unknown type: ${type}` }),
          );
        } catch (err) {
          log.error({ err }, "session ws message failed");
          socket.send(
            JSON.stringify({
              type: "error",
              message: err instanceof Error ? err.message : String(err),
            }),
          );
        }
      })();
    });
  }
}
