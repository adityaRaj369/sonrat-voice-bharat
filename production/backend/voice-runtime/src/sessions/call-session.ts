import { explicitLanguageChoice } from "../prompt/language-choice.js";
import { randomUUID } from "node:crypto";
import type { AiSession, AiToolCallEvent } from "../ai/types.js";
import type { GeminiSessionManager } from "../ai/gemini-session-manager.js";
import { AudioPipeline } from "../audio/pipeline.js";
import {
  createDomainEvent,
  type DomainEventBus,
} from "../events/domain-events.js";
import {
  buildRuntimeInstructions,
  createInitialLanguageState,
  recordLanguageDetection,
  type RuntimeSessionContext,
} from "../prompt/runtime-context.js";
import type { ToolExecutor } from "../tools/tool-executor.js";
import type { ToolRegistry } from "../tools/registry.js";
import { childLogger } from "../lib/logger.js";
import {
  base64ToBuffer,
  bufferToBase64,
  convertAudio,
  TELEPHONY_DEFAULT_FORMAT,
  type AudioFormat,
} from "../audio/formats.js";
import {
  meterCallCredits,
  recordConversationMessage,
  uploadServerRecording,
} from "../lib/api-client.js";

function canonicalLanguage(language: string | undefined): string | null {
  return language?.trim().toLowerCase().split(/[-_]/)[0] || null;
}

export function shouldAcceptDetectedLanguage(input: {
  text: string;
  detectedLanguage?: string;
  currentLanguage: string;
  supportedLanguages: string[];
  confidence?: number;
}) {
  const detected = canonicalLanguage(input.detectedLanguage);
  const current = canonicalLanguage(input.currentLanguage);
  if (!detected || detected === current) return false;
  if (
    !input.supportedLanguages.some(
      (language) => canonicalLanguage(language) === detected,
    )
  )
    return false;
  if (input.confidence != null && input.confidence < 0.72) return false;
  const text = input.text.trim();
  if (!text) return false;
  const words = text.split(/\s+/).filter(Boolean);
  const shortAcknowledgement =
    /^(yes|no|ok(?:ay)?|sure|thanks?|thank you|haan|han|ha|nahi|nahin|जी|हाँ|हां|नहीं|ठीक|சரி|ஆம்|இல்லை|ಹೌದು|ಇಲ್ಲ|ঠিক|হ্যাঁ|না)[.!? ]*$/i;
  if (shortAcknowledgement.test(text)) return false;
  return words.length >= 3 || text.replace(/\s/g, "").length >= 12;
}

export type CallSessionStatus =
  | "created"
  | "connecting"
  | "active"
  | "interrupted"
  | "reconnecting"
  | "ended"
  | "failed";

export interface CreateCallSessionInput {
  telephonyFormat?: AudioFormat;
  callId: string;
  organizationId: string;
  agentId: string;
  agentVersionId: string;
  campaignId?: string;
  contactId?: string;
  direction: "inbound" | "outbound";
  systemPrompt: string;
  defaultLanguage: string;
  supportedLanguages: string[];
  voiceId?: string;
  /** First spoken turn instruction for the AI (company-aware). */
  openingInstruction?: string;
  /** Hard conversation limit supplied by the campaign. */
  maxDurationSeconds?: number;
  enabledTools?: string[];
  languageDetection?: boolean;
  languageSwitching?: boolean;
  metadata?: Record<string, unknown>;
  preparedGreeting?: { text: string; audio: Buffer };
  /** Resume an existing session id */
  sessionId?: string;
}

export type OutboundAudioHandler = (
  payloadBase64: string,
) => void | Promise<void>;
export type EndCallHandler = () => void | Promise<void>;

export class CallSession {
  readonly id: string;
  readonly context: RuntimeSessionContext;
  status: CallSessionStatus = "created";
  readonly pipeline: AudioPipeline;
  private ai: AiSession | null = null;
  private aiReady: Promise<void> | null = null;
  private pendingAudio: Buffer[] = [];
  private eventLoop: Promise<void> | null = null;
  private messageWrites: Promise<void> = Promise.resolve();
  private toolQueue: Promise<void> = Promise.resolve();
  private shutdownStarted = false;
  private outboundHandler: OutboundAudioHandler | null = null;
  private endCallHandler: EndCallHandler | null = null;
  private startedAtMs = 0;
  private durationTimer: ReturnType<typeof setTimeout> | null = null;
  private creditTimer: ReturnType<typeof setInterval> | null = null;
  private readonly log;
  private readonly transcripts: Array<{
    role: "user" | "assistant";
    text: string;
    language?: string;
    at: string;
  }> = [];
  private readonly recordingChunks: Buffer[] = [];
  private recordingBytes = 0;
  private languageChoiceText = "";
  private pendingExplicitPreference = false;
  private lastTurnSelectedLanguage = false;
  private languageChoiceAt: number | undefined;
  private readonly preparedGreeting?: { text: string; audio: Buffer };
  private readonly maxDurationSeconds?: number;

  constructor(
    input: CreateCallSessionInput,
    private readonly aiManager: GeminiSessionManager,
    private readonly tools: ToolRegistry,
    private readonly toolExecutor: ToolExecutor,
    private readonly events: DomainEventBus,
  ) {
    this.preparedGreeting = input.preparedGreeting;
    this.maxDurationSeconds = input.maxDurationSeconds;
    this.pipeline = new AudioPipeline({
      telephonyFormat: input.telephonyFormat,
    });
    this.id = input.sessionId ?? randomUUID();
    this.context = {
      sessionId: this.id,
      callId: input.callId,
      organizationId: input.organizationId,
      agentId: input.agentId,
      agentVersionId: input.agentVersionId,
      campaignId: input.campaignId,
      contactId: input.contactId,
      direction: input.direction,
      systemPrompt: input.systemPrompt,
      tools: tools.toAiTools(input.enabledTools),
      supportedLanguages: input.supportedLanguages,
      defaultLanguage: input.defaultLanguage,
      language: createInitialLanguageState(input.defaultLanguage),
      metadata: {
        agentPurpose:
          input.direction === "inbound" ? "customer_service" : undefined,
        languageDetection: input.languageDetection ?? true,
        languageSwitching: input.languageSwitching ?? true,
        ...(input.metadata ?? {}),
        ...(input.openingInstruction
          ? { openingInstruction: input.openingInstruction }
          : {}),
        ...(input.voiceId ? { voiceId: input.voiceId } : {}),
        ...(input.enabledTools ? { enabledTools: input.enabledTools } : {}),
      },
    };
    this.log = childLogger({
      component: "call-session",
      sessionId: this.id,
      callId: input.callId,
    });

    this.pipeline.interruption.setClearHandler(() => {
      void this.events.emit(
        createDomainEvent(
          "session.interrupted",
          this.id,
          {},
          {
            callId: this.context.callId,
            organizationId: this.context.organizationId,
          },
        ),
      );
    });
  }

  onOutboundAudio(handler: OutboundAudioHandler): void {
    this.outboundHandler = handler;
  }

  onEndCall(handler: EndCallHandler): void {
    this.endCallHandler = handler;
  }

  async start(): Promise<void> {
    if (this.status === "active") return;
    this.status = "connecting";
    await this.events.emit(
      createDomainEvent(
        "session.created",
        this.id,
        {
          callId: this.context.callId,
        },
        {
          callId: this.context.callId,
          organizationId: this.context.organizationId,
        },
      ),
    );

    // Do not report an active call to the carrier until Gemini is connected.
    // Previously the websocket handshake completed first and Gemini was
    // started in the background. A slow/failed Live connection therefore
    // looked like a picked-up call with no audio, and the first caller frames
    // could race the greeting on the same socket.
    this.aiReady = this.initializeAi();
    await this.aiReady;
    if (this.shutdownStarted) {
      throw new Error("Call session ended while AI was starting");
    }
    this.status = "active";
    this.startedAtMs = Date.now();
    this.creditTimer = setInterval(() => {
      const elapsedSeconds = Math.max(
        0,
        Math.ceil((Date.now() - this.startedAtMs) / 1000),
      );
      void meterCallCredits(this.context.callId, elapsedSeconds)
        .then((result) => {
          if (!result.continueCall) {
            this.log.warn(
              { elapsedSeconds, reason: result.reason },
              "credit limit reached",
            );
            void this.endCallHandler?.();
          }
        })
        .catch((err) => {
          // Fail open for transient metering outages. The final idempotent
          // settlement still captures usage, while calls are not dropped due
          // to an internal networking blip.
          this.log.warn({ err, elapsedSeconds }, "credit heartbeat failed");
        });
    }, 15_000);
    if (this.maxDurationSeconds && this.maxDurationSeconds >= 30) {
      this.durationTimer = setTimeout(() => {
        this.log.info(
          { maxDurationSeconds: this.maxDurationSeconds },
          "campaign call duration reached",
        );
        void this.endCallHandler?.();
      }, this.maxDurationSeconds * 1000);
    }
    await this.events.emit(
      createDomainEvent(
        "session.started",
        this.id,
        {},
        {
          callId: this.context.callId,
          organizationId: this.context.organizationId,
        },
      ),
    );
    this.log.info("session started with AI ready");
  }

  private async initializeAi(): Promise<void> {
    const aiSession = await this.aiManager.createSession({
      sessionId: this.id,
      systemInstruction: buildRuntimeInstructions(this.context),
      tools: this.context.tools,
      language: this.context.language.conversationLanguage,
      supportedLanguages: this.context.supportedLanguages,
      languageDetection:
        this.context.direction !== "inbound" &&
        this.context.metadata.languageDetection !== false,
      languageSwitching: this.context.metadata.languageSwitching !== false,
      voiceId: this.context.metadata.voiceId as string | undefined,
    });
    if (this.shutdownStarted || this.status === "ended") {
      await aiSession.close();
      return;
    }
    this.ai = aiSession;
    this.eventLoop = this.pumpAiEvents();
    // Send the greeting before replaying caller audio. Both operations are
    // serialized by the provider, so an early caller utterance cannot land in
    // the middle of the opening turn and suppress the model response.
    const opening =
      typeof this.context.metadata.openingInstruction === "string" &&
      this.context.metadata.openingInstruction.trim()
        ? this.context.metadata.openingInstruction
        : "__session_start__";
    const ai = this.ai;
    if (this.preparedGreeting && ai.seedAssistantTurn) {
      this.captureRecordingChunk(this.preparedGreeting.audio);
      this.transcripts.push({
        role: "assistant",
        text: this.preparedGreeting.text,
        language: this.context.defaultLanguage,
        at: new Date().toISOString(),
      });
      this.messageWrites = this.messageWrites
        .then(() =>
          recordConversationMessage({
            callId: this.context.callId,
            role: "assistant",
            content: this.preparedGreeting!.text,
            language: this.context.defaultLanguage,
          }),
        )
        .catch((err) =>
          this.log.warn({ err }, "prepared greeting transcript write failed"),
        );
      await ai.seedAssistantTurn(this.preparedGreeting.text);
    } else {
      await ai.sendText(opening);
    }
    const buffered = this.pendingAudio.splice(0, this.pendingAudio.length);
    for (const chunk of buffered) await ai.sendAudio(chunk);
  }

  async resume(): Promise<void> {
    if (this.status === "active") return;
    this.status = "reconnecting";
    await this.start();
    await this.events.emit(
      createDomainEvent(
        "session.resumed",
        this.id,
        {},
        {
          callId: this.context.callId,
          organizationId: this.context.organizationId,
        },
      ),
    );
  }

  async handleInboundAudio(payloadBase64: string): Promise<void> {
    if (this.status !== "active" && this.status !== "interrupted") {
      return;
    }
    const raw = base64ToBuffer(payloadBase64);
    this.captureRecordingChunk(raw);
    const forAi = this.pipeline.telephonyToAi(raw);
    if (!this.ai) {
      // Keep only a short startup window so a slow provider cannot create an
      // unbounded per-call buffer. The latest audio is the useful portion.
      this.pendingAudio.push(forAi);
      if (this.pendingAudio.length > 80) this.pendingAudio.shift();
      return;
    }
    // Keep the carrier receive loop responsive. A slow provider write must not
    // serialize every subsequent 20 ms VoiceLink frame behind one network
    // await; GeminiLiveSession maintains its own ordered write queue.
    void this.ai.sendAudio(forAi).catch((err) => {
      this.log.error({ err }, "caller audio forward failed");
      this.status = "failed";
    });

    await this.events.emit(
      createDomainEvent(
        "audio.inbound",
        this.id,
        { bytes: raw.length },
        {
          callId: this.context.callId,
          organizationId: this.context.organizationId,
        },
      ),
    );
  }

  async handleBargeIn(notifyAi = true): Promise<void> {
    const gen = this.pipeline.handleBargeIn();
    this.status = "interrupted";
    if (notifyAi) {
      await this.ai?.interrupt();
    }
    this.log.info({ generation: gen }, "barge-in completed, audio cleared");
    // Allow new AI audio shortly after
    this.pipeline.resumeAfterBargeIn();
    this.status = "active";
  }

  async sendText(text: string): Promise<void> {
    await this.ai?.sendText(text);
  }

  getTranscripts() {
    return [...this.transcripts];
  }

  getLanguageState() {
    return { ...this.context.language };
  }

  private async pumpAiEvents(): Promise<void> {
    if (!this.ai) return;
    try {
      for await (const event of this.ai.receiveEvents()) {
        switch (event.type) {
          case "audio": {
            const converted = this.pipeline.aiToTelephony(
              event.data,
              event.generation,
            );
            if (converted && this.outboundHandler) {
              this.captureRecordingChunk(converted);
              await this.outboundHandler(bufferToBase64(converted));
              if (this.languageChoiceAt !== undefined) {
                this.log.info(
                  {
                    callId: this.context.callId,
                    responseMs: Date.now() - this.languageChoiceAt,
                  },
                  "first audio after language recognition",
                );
                this.languageChoiceAt = undefined;
              }
              await this.events.emit(
                createDomainEvent(
                  "audio.outbound",
                  this.id,
                  { bytes: converted.length },
                  {
                    callId: this.context.callId,
                    organizationId: this.context.organizationId,
                  },
                ),
              );
            }
            break;
          }
          case "transcript.partial":
          case "transcript.final": {
            let explicitLanguagePreference = false;
            let persistLanguagePreference = false;
            if (event.role === "user") {
              this.languageChoiceText =
                event.type === "transcript.final"
                  ? event.text
                  : (this.languageChoiceText + event.text).slice(-1000);
              const detected = explicitLanguageChoice(
                this.languageChoiceText,
                this.context.supportedLanguages,
              );
              this.lastTurnSelectedLanguage = detected !== null;
              if (
                detected &&
                (event.type === "transcript.final" ||
                  (this.context.direction === "inbound" &&
                    this.context.metadata.languageSelected !== true)) &&
                (this.context.metadata.languageSwitching !== false ||
                  (this.context.direction === "inbound" &&
                    this.context.metadata.languageSelected !== true)) &&
                this.context.supportedLanguages.some(
                  (language) => canonicalLanguage(language) === detected,
                ) &&
                (detected !==
                  canonicalLanguage(
                    this.context.language.conversationLanguage,
                  ) ||
                  this.context.metadata.languageSelected !== true)
              ) {
                this.languageChoiceAt = Date.now();
                this.pendingExplicitPreference = true;
                explicitLanguagePreference = true;
                persistLanguagePreference = true;
                this.context.metadata.languageSelected = true;
                this.context.language = recordLanguageDetection(
                  this.context.language,
                  detected,
                  0.9,
                );
                // Update the provider immediately; recording the preference in
                // the database alone cannot steer this live model session.
                await this.ai?.setLanguage?.(detected);
                await this.events.emit(
                  createDomainEvent(
                    "language.switched",
                    this.id,
                    { language: detected, confidence: 0.9 },
                    {
                      callId: this.context.callId,
                      organizationId: this.context.organizationId,
                    },
                  ),
                );
              }
              if (event.type === "transcript.final") {
                explicitLanguagePreference ||= this.pendingExplicitPreference;
                persistLanguagePreference ||= this.pendingExplicitPreference;
                this.pendingExplicitPreference = false;
                this.languageChoiceText = "";
              }
            }
            if (event.type === "transcript.final") {
              if (
                event.role === "user" &&
                this.context.direction !== "inbound" &&
                !explicitLanguagePreference &&
                this.context.metadata.languageDetection !== false &&
                this.context.metadata.languageSwitching !== false &&
                shouldAcceptDetectedLanguage({
                  text: event.text,
                  detectedLanguage: event.language,
                  currentLanguage: this.context.language.conversationLanguage,
                  supportedLanguages: this.context.supportedLanguages,
                })
              ) {
                const detected = canonicalLanguage(event.language)!;
                this.context.language = recordLanguageDetection(
                  this.context.language,
                  detected,
                );
                persistLanguagePreference = true;
                await this.events.emit(
                  createDomainEvent(
                    "language.switched",
                    this.id,
                    { language: detected, source: "transcript" },
                    {
                      callId: this.context.callId,
                      organizationId: this.context.organizationId,
                    },
                  ),
                );
              }
              const conversationLanguage =
                this.context.language.conversationLanguage;
              this.transcripts.push({
                role: event.role,
                text: event.text,
                language:
                  (this.context.supportedLanguages.some(
                    (language) =>
                      canonicalLanguage(language) ===
                      canonicalLanguage(event.language),
                  )
                    ? canonicalLanguage(event.language)
                    : null) ??
                  (event.role === "user"
                    ? this.context.language.conversationLanguage
                    : this.context.language.conversationLanguage),
                at: new Date().toISOString(),
              });
              this.messageWrites = this.messageWrites
                .then(() =>
                  recordConversationMessage({
                    callId: this.context.callId,
                    role: event.role,
                    content: event.text,
                    language: conversationLanguage,
                    explicitLanguagePreference,
                    persistLanguagePreference,
                  }),
                )
                .catch((err) => {
                  this.log.warn(
                    { err },
                    "failed to persist conversation message",
                  );
                });
            }
            await this.events.emit(
              createDomainEvent(
                event.type,
                this.id,
                {
                  role: event.role,
                  text: event.text,
                  language: event.language,
                },
                {
                  callId: this.context.callId,
                  organizationId: this.context.organizationId,
                },
              ),
            );
            break;
          }
          case "language": {
            // A provider-level language event has no accompanying customer text,
            // so it cannot prove that the signal came from a complete utterance
            // rather than background audio or a short acknowledgement. Keep it
            // as telemetry; transcript.final is the only automatic switch path.
            await this.events.emit(
              createDomainEvent(
                "language.detected",
                this.id,
                {
                  language: event.language,
                  confidence: event.confidence,
                },
                {
                  callId: this.context.callId,
                  organizationId: this.context.organizationId,
                },
              ),
            );
            break;
          }
          case "tool_call": {
            // Keep tool writes ordered while audio and interruption events continue.
            this.toolQueue = this.toolQueue
              .then(() => this.executeTool(event))
              .catch((err) => {
                this.log.error({ err }, "tool response failed");
              });
            break;
          }
          case "interrupted": {
            this.log.info("Gemini Live interrupted event received from model");
            await this.handleBargeIn(false);
            break;
          }
          case "error": {
            await this.events.emit(
              createDomainEvent(
                "session.error",
                this.id,
                {
                  message: event.message,
                },
                {
                  callId: this.context.callId,
                  organizationId: this.context.organizationId,
                },
              ),
            );
            if (event.fatal) {
              this.status = "failed";
            }
            break;
          }
          case "closed": {
            // Gemini can close a Live socket before producing its first audio
            // frame (for example RESOURCE_EXHAUSTED). Treat that as a failed
            // session so the gateway can terminate/record the call instead
            // of leaving a connected but silent conversation.
            this.status = "failed";
            this.log.error(
              { reason: event.reason },
              "AI provider closed the session",
            );
            return;
          }
        }
      }
    } catch (err) {
      this.log.error({ err }, "AI event loop failed");
      this.status = "failed";
    }
  }

  async shutdown(reason = "shutdown"): Promise<void> {
    if (this.shutdownStarted) return;
    this.shutdownStarted = true;
    if (this.durationTimer) clearTimeout(this.durationTimer);
    this.durationTimer = null;
    if (this.creditTimer) clearInterval(this.creditTimer);
    this.creditTimer = null;
    this.status = "ended";
    await this.ai?.close();
    await this.eventLoop;
    await this.messageWrites;
    await this.uploadRecording().catch((err) => {
      this.log.warn({ err }, "failed to upload server-side recording");
    });
    await this.aiManager.closeSession(this.id);
    this.pipeline.interruption.reset();
    await this.events.emit(
      createDomainEvent(
        "session.ended",
        this.id,
        { reason },
        {
          callId: this.context.callId,
          organizationId: this.context.organizationId,
        },
      ),
    );
    this.log.info({ reason }, "session shutdown");
  }

  private captureRecordingChunk(chunk: Buffer): void {
    if (!chunk.length) return;
    const pcm = convertAudio(
      chunk,
      this.pipeline.telephonyFormat,
      TELEPHONY_DEFAULT_FORMAT,
    );
    this.recordingChunks.push(pcm);
    this.recordingBytes += pcm.length;
  }

  private encodeWavPcm16Mono(chunks: Buffer[], sampleRate = 8000): Buffer {
    const pcm = Buffer.concat(chunks);
    const header = Buffer.alloc(44);
    const byteRate = sampleRate * 2;
    header.write("RIFF", 0);
    header.writeUInt32LE(36 + pcm.length, 4);
    header.write("WAVE", 8);
    header.write("fmt ", 12);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(byteRate, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write("data", 36);
    header.writeUInt32LE(pcm.length, 40);
    return Buffer.concat([header, pcm]);
  }

  private async uploadRecording(): Promise<void> {
    if (!this.recordingChunks.length || this.recordingBytes < 320) return;
    const audio = this.encodeWavPcm16Mono(this.recordingChunks);
    const durationSeconds =
      this.startedAtMs > 0
        ? Math.max(1, Math.round((Date.now() - this.startedAtMs) / 1000))
        : undefined;
    await uploadServerRecording({
      callId: this.context.callId,
      audio,
      contentType: "audio/wav",
      durationSeconds,
    });
    this.log.info(
      { bytes: audio.length, durationSeconds },
      "server-side recording uploaded",
    );
  }

  private async executeTool(event: AiToolCallEvent): Promise<void> {
    if (
      this.shutdownStarted ||
      this.status === "ended" ||
      this.status === "failed"
    )
      return;
    try {
      if (
        event.name === "end_call" &&
        this.context.direction === "inbound" &&
        this.lastTurnSelectedLanguage
      ) {
        await this.ai?.executeToolResponse(event.id, event.name, {
          confirmed: false,
          error:
            "The caller selected a language. Continue support in that language.",
        });
        return;
      }
      if (!this.context.tools.some((tool) => tool.name === event.name))
        throw new Error("Action is not enabled for this agent");
      if (event.name === "record_answer") await this.messageWrites;
      const result = await this.toolExecutor.execute(
        event.name,
        event.arguments,
        {
          organizationId: this.context.organizationId,
          callId: this.context.callId,
          sessionId: this.id,
          contactId: this.context.contactId,
          campaignId: this.context.campaignId,
          idempotencyKey: `${this.id}:${event.id}`,
        },
      );
      if (event.name === "route_to_agent") {
        const route = ((result as { result?: unknown })?.result ?? result) as {
          routed?: boolean;
          agentId?: string;
          agentVersionId?: string;
        };
        if (route.routed && route.agentId && route.agentVersionId) {
          this.context.agentId = route.agentId;
          this.context.agentVersionId = route.agentVersionId;
        }
      }
      await this.ai?.executeToolResponse(event.id, event.name, result);
      await this.events.emit(
        createDomainEvent(
          "tool.completed",
          this.id,
          { id: event.id, name: event.name, result },
          {
            callId: this.context.callId,
            organizationId: this.context.organizationId,
          },
        ),
      );
      // Acknowledge the tool and persist its event before closing the carrier
      // stream. Closing first can discard the final model audio and makes the
      // caller hear silence instead of the closing sentence.
      if (event.name === "end_call") {
        await this.endCallHandler?.();
      }
    } catch (err) {
      this.log.error({ err, tool: event.name }, "tool execution failed");
      await this.ai?.executeToolResponse(event.id, event.name, {
        error: err instanceof Error ? err.message : "Action failed",
        confirmed: false,
      });
      if (event.name === "end_call") {
        try {
          await this.endCallHandler?.();
        } catch (hangupError) {
          this.log.error(
            { err: hangupError },
            "failed to hang up after end_call error",
          );
        }
      }
    }
  }
}
