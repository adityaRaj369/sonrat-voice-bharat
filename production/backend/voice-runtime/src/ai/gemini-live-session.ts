/**
 * Gemini Live session using @google/genai patterns.
 * Typed loosely against the SDK so minor API drift does not break the build;
 * mock provider remains the default for local/dev.
 */
import type {
  AiSession,
  AiSessionEvent,
  CreateAiSessionParams,
  AIProvider,
} from "./types.js";
import { childLogger } from "../lib/logger.js";

type LiveSessionHandle = {
  sendRealtimeInput?: (payload: unknown) => Promise<void> | void;
  sendClientContent?: (payload: unknown) => Promise<void> | void;
  sendToolResponse?: (payload: unknown) => Promise<void> | void;
  close?: () => void;
};

const LIVE_CONNECT_TIMEOUT_MS = 12_000;
const LIVE_STABILITY_WINDOW_MS = 1_000;

export class GeminiLiveSession implements AiSession {
  readonly id: string;
  private readonly log;
  private closed = false;
  private generation = 0;
  private readonly queue: AiSessionEvent[] = [];
  private waiters: Array<() => void> = [];
  private liveSession: LiveSessionHandle | null = null;
  private closeReason: string | undefined;
  private pendingTranscript = { user: "", assistant: "" };
  private pendingModelText = "";
  private writeQueue: Promise<void> = Promise.resolve();

  private finalizeTranscript(role: "user" | "assistant"): void {
    const text = (
      this.pendingTranscript[role] ||
      (role === "assistant" ? this.pendingModelText : "")
    ).trim();
    this.pendingTranscript[role] = "";
    if (role === "assistant") this.pendingModelText = "";
    if (text) this.push({ type: "transcript.final", role, text });
  }

  private finalizeTurn(): void {
    this.finalizeTranscript("user");
    this.finalizeTranscript("assistant");
  }
  private audioBuffer = Buffer.alloc(0);
  // VoiceLink delivers short frames. Forward each frame immediately;
  // a 100 ms batch made the agent feel noticeably slow to respond.
  private readonly audioBatchBytes = 1280; // ~40ms @ 16kHz PCM16

  constructor(
    private readonly params: CreateAiSessionParams,
    private readonly apiKey: string,
    private readonly model: string,
  ) {
    this.id = params.sessionId;
    this.log = childLogger({ component: "gemini-live", sessionId: this.id });
  }

  private push(event: AiSessionEvent): void {
    if (this.closed && event.type !== "closed") return;
    this.queue.push(event);
    const waiters = this.waiters;
    this.waiters = [];
    for (const w of waiters) w();
  }

  async connect(): Promise<void> {
    const systemInstruction = this.params.systemInstruction?.trim();
    if (
      !systemInstruction ||
      systemInstruction.length < 1000 ||
      !systemInstruction.includes("PLATFORM POLICY (IMMUTABLE)")
    ) {
      throw new Error(
        "Refusing Gemini session without the validated Sonrat system prompt",
      );
    }

    // The voice runtime is a Node process.  The package root is deliberately
    // runtime-neutral and can select the browser implementation when the
    // bundler does not apply Node export conditions.  That implementation has
    // no Node WebSocket transport and can produce a connected-but-silent call.
    // Explicitly use the Node entrypoint for the Live API.
    const { GoogleGenAI } = await import("@google/genai/node");
    const ai = new GoogleGenAI({ apiKey: this.apiKey });

    // live.connect shape follows current @google/genai Live API docs
    const live = (
      ai as {
        live?: { connect: (opts: unknown) => Promise<LiveSessionHandle> };
      }
    ).live;
    if (!live?.connect) {
      throw new Error(
        "@google/genai live.connect is unavailable in this SDK version",
      );
    }

    const connect = live.connect({
      model: this.model,
      config: {
        responseModalities: ["AUDIO"],
        systemInstruction: `${systemInstruction}\n\nVOICE DELIVERY: Speak like a warm, natural human professional on a phone call. Use natural pauses, contractions, varied intonation, and short turns. Never sound like a narration, announcement, or text-to-speech demo. Never speak stage directions, internal labels, tool names, or hidden reasoning.\nLANGUAGE CONTROL: Start in ${this.params.language}. The ONLY languages you may speak are ${this.params.supportedLanguages.join(", ") || this.params.language}. Follow the explicit runtime opening language policy: inbound customer-support calls ask the preferred supported language once; other calls do not open with a language-selection question. ${this.params.languageDetection && this.params.languageSwitching ? "Detect the caller's language from a meaningful utterance and naturally continue in it when supported. Change language only after clear sustained speech in another supported language or an explicit request; do not switch for a product name, short acknowledgement, background speech, punctuation, or transcript artifact." : "Do not detect or announce language changes."} Never answer in an unsupported language; briefly ask the caller to use a supported language instead.`,
        // Tools re-enabled when the agent config provides them.
        tools:
          this.params.tools.length > 0
            ? [
                {
                  functionDeclarations: this.params.tools.map((t) => ({
                    name: t.name,
                    description: t.description,
                    parameters: t.parameters,
                  })),
                },
              ]
            : undefined,
        // Low-latency turn detection. Keep this short for sales calls; larger
        // silence windows directly increase response latency after the user talks.
        realtimeInputConfig: {
          automaticActivityDetection: {
            startOfSpeechSensitivity: "START_SENSITIVITY_HIGH",
            endOfSpeechSensitivity: "END_SENSITIVITY_HIGH",
            prefixPaddingMs: 20,
            silenceDurationMs: 200,
          },
          activityHandling: "START_OF_ACTIVITY_INTERRUPTS",
        },
        // Gemini 3.8 Live does not accept a thinkingConfig. Older 2.5/3.1
        // preview models may use this setting, but sending it to 3.8 Live
        // makes the Live session fail during setup.
        ...(this.model.includes("2.5") || this.model.includes("3.1")
          ? { thinkingConfig: { thinkingBudget: 0 } }
          : {}),
        speechConfig: this.params.voiceId
          ? {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: this.params.voiceId },
              },
            }
          : {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: "Kore" },
              },
            },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      },
      callbacks: {
        onopen: () =>
          this.log.info({ model: this.model }, "gemini live session opened"),
        onmessage: (message: Record<string, unknown>) =>
          this.handleMessage(message),
        onerror: (e: unknown) => {
          this.log.error({ err: e }, "gemini live error");
          this.push({
            type: "error",
            message: e instanceof Error ? e.message : "Gemini error",
          });
        },
        onclose: (
          e: { reason?: string; code?: number; error?: unknown } | undefined,
        ) => {
          this.log.warn(
            { reason: e?.reason, code: e?.code, error: e?.error },
            "gemini live closed",
          );
          this.finalizeTurn();
          this.closeReason =
            e?.reason || `Gemini Live closed with code ${e?.code ?? "unknown"}`;
          this.closed = true;
          this.push({ type: "closed", reason: e?.reason });
        },
      },
    });
    this.liveSession = await Promise.race([
      connect,
      new Promise<never>((_, reject) =>
        setTimeout(
          () =>
            reject(
              new Error(
                `Gemini Live connection timed out after ${LIVE_CONNECT_TIMEOUT_MS}ms`,
              ),
            ),
          LIVE_CONNECT_TIMEOUT_MS,
        ).unref?.(),
      ),
    ]);
    // The Live API can accept the WebSocket and then immediately close it
    // with RESOURCE_EXHAUSTED. Do not report the AI as ready during that
    // short window; let the provider retry a model with independent quota.
    await new Promise((resolve) =>
      setTimeout(resolve, LIVE_STABILITY_WINDOW_MS).unref?.(),
    );
    if (this.closed) {
      throw new Error(this.closeReason || "Gemini Live closed during startup");
    }
    this.log.info("gemini live connected");
  }

  private handleMessage(message: Record<string, unknown>): void {
    this.log.debug(
      {
        messageKeys: Object.keys(message),
        serverContentKeys:
          message.serverContent && typeof message.serverContent === "object"
            ? Object.keys(message.serverContent as Record<string, unknown>)
            : [],
      },
      "gemini live message received",
    );
    const serverContent = message.serverContent as
      Record<string, unknown> | undefined;
    if (serverContent?.interrupted) {
      this.finalizeTurn();
      this.generation += 1;
      this.push({ type: "interrupted" });
    }

    const modelTurn = serverContent?.modelTurn as
      { parts?: Array<Record<string, unknown>> } | undefined;
    for (const part of modelTurn?.parts ?? []) {
      const inline = part.inlineData as
        { data?: string; mimeType?: string } | undefined;
      if (inline?.data) {
        this.log.debug(
          {
            bytes: Buffer.byteLength(inline.data, "base64"),
            mimeType: inline.mimeType,
          },
          "gemini audio received",
        );
        this.push({
          type: "audio",
          data: Buffer.from(inline.data, "base64"),
          generation: this.generation,
        });
      }
      if (typeof part.text === "string" && part.text) {
        this.pendingModelText += part.text;
      }
      const fn = part.functionCall as
        | { name?: string; args?: Record<string, unknown>; id?: string }
        | undefined;
      if (fn?.name) {
        this.push({
          type: "tool_call",
          id: fn.id ?? `gemini-tool-${Date.now()}`,
          name: fn.name,
          arguments: fn.args ?? {},
        });
      }
    }

    const inputTranscription = serverContent?.inputTranscription as
      | {
          text?: string;
          finished?: boolean;
          language?: string;
          languageCode?: string;
        }
      | undefined;
    if (inputTranscription?.text) {
      this.pendingTranscript.user += inputTranscription.text;
      this.push({
        type: "transcript.partial",
        role: "user",
        text: inputTranscription.text,
        language:
          inputTranscription.language ?? inputTranscription.languageCode,
      });
    }
    if (inputTranscription?.finished) this.finalizeTranscript("user");

    const outputTranscription = serverContent?.outputTranscription as
      | {
          text?: string;
          finished?: boolean;
          language?: string;
          languageCode?: string;
        }
      | undefined;
    if (outputTranscription?.text) {
      this.finalizeTranscript("user");
      this.pendingTranscript.assistant += outputTranscription.text;
      this.push({
        type: "transcript.partial",
        role: "assistant",
        text: outputTranscription.text,
        language:
          outputTranscription.language ?? outputTranscription.languageCode,
      });
    }
    if (outputTranscription?.finished) this.finalizeTranscript("assistant");
    if (serverContent?.turnComplete) this.finalizeTurn();

    const toolCall = message.toolCall as
      | {
          functionCalls?: Array<{
            id?: string;
            name?: string;
            args?: Record<string, unknown>;
          }>;
        }
      | undefined;
    for (const fc of toolCall?.functionCalls ?? []) {
      if (!fc.name) continue;
      this.finalizeTranscript("user");
      this.push({
        type: "tool_call",
        id: fc.id ?? `gemini-tool-${Date.now()}`,
        name: fc.name,
        arguments: fc.args ?? {},
      });
    }
  }

  async sendAudio(chunk: Buffer): Promise<void> {
    if (!this.liveSession || this.closed || chunk.length === 0) return;
    this.log.debug({ bytes: chunk.length }, "caller audio forwarded to Gemini");
    await this.enqueueWrite(async () => {
      await this.liveSession?.sendRealtimeInput?.({
        audio: {
          data: chunk.toString("base64"),
          mimeType: "audio/pcm;rate=16000",
        },
      });
    });
  }

  async seedAssistantTurn(text: string): Promise<void> {
    await this.enqueueWrite(async () => {
      if (!this.liveSession?.sendClientContent)
        throw new Error("Assistant history is unavailable");
      await this.liveSession.sendClientContent({
        turns: [{ role: "model", parts: [{ text }] }],
        turnComplete: false,
      });
    });
  }

  async setLanguage(language: string): Promise<void> {
    const canonical = (value: string) => value.toLowerCase().split(/[-_]/)[0];
    if (
      !this.params.supportedLanguages.some(
        (item) => canonical(item) === canonical(language),
      )
    )
      throw new Error("Unsupported conversation language");
    this.params.language = language;
    await this.enqueueWrite(async () => {
      await this.liveSession?.sendClientContent?.({
        turns: [
          {
            role: "user",
            parts: [
              {
                text: `Runtime language selection: the caller explicitly chose ${language}. Speak only ${language} until another explicit supported-language request. Continue the current request immediately in that language. If this answers the opening menu, ask what issue you can help with. Do not repeat the language menu or perform any tool action for this selection.`,
              },
            ],
          },
        ],
        turnComplete: true,
      });
    });
  }

  async sendText(text: string): Promise<void> {
    if (!this.liveSession || this.closed) return;
    const prompt =
      text === "__session_start__"
        ? "The phone call just connected. Follow your system identity, the explicit runtime opening language policy, configured opening behavior, and company knowledge. Briefly identify the company and begin the correct workflow. Never say Gemini, Google, or that you are a language model. Speak now."
        : text.startsWith("You are ")
          ? `${text} Speak now.`
          : text;
    // Text turns must use client content. Realtime input is reserved for
    // streaming media; sending the opening instruction through that channel
    // can leave native-audio sessions connected but silent.
    await this.enqueueWrite(async () => {
      if (!this.liveSession) return;
      if (this.liveSession.sendClientContent) {
        await this.liveSession.sendClientContent({
          turns: [{ role: "user", parts: [{ text: prompt }] }],
          turnComplete: true,
        });
        return;
      }
      await this.liveSession.sendRealtimeInput?.({
        text: prompt,
        turnComplete: true,
      });
    });
    this.log.info("text turn sent to Gemini Live");
  }

  private enqueueWrite(write: () => Promise<void>): Promise<void> {
    const next = this.writeQueue.then(write);
    this.writeQueue = next.catch((err) => {
      this.log.error({ err }, "Gemini Live write failed");
    });
    return next;
  }

  async *receiveEvents(): AsyncIterable<AiSessionEvent> {
    while (!this.closed || this.queue.length > 0) {
      if (this.queue.length === 0) {
        await new Promise<void>((resolve) => this.waiters.push(resolve));
        continue;
      }
      const event = this.queue.shift()!;
      yield event;
      if (event.type === "closed") return;
    }
  }

  async executeToolResponse(
    toolCallId: string,
    name: string,
    result: unknown,
  ): Promise<void> {
    if (!this.liveSession || this.closed) return;
    await this.liveSession.sendToolResponse?.({
      functionResponses: [
        {
          id: toolCallId,
          name,
          response: { result },
        },
      ],
    });
  }

  async interrupt(): Promise<void> {
    this.generation += 1;
    this.push({ type: "interrupted" });
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.finalizeTurn();
    this.closed = true;
    try {
      this.liveSession?.close?.();
    } catch (err) {
      this.log.warn({ err }, "error closing gemini session");
    }
    this.push({ type: "closed", reason: "client_close" });
  }
}

export class GeminiLiveProvider implements AIProvider {
  private sessions = new Map<string, GeminiLiveSession>();

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly fallbackModels: string[] = [],
  ) {}

  async createSession(params: CreateAiSessionParams): Promise<AiSession> {
    const models = [...new Set([this.model, ...this.fallbackModels])];
    let lastError: unknown;
    for (const [index, model] of models.entries()) {
      const session = new GeminiLiveSession(params, this.apiKey, model);
      try {
        await session.connect();
        this.sessions.set(params.sessionId, session);
        if (index > 0) {
          childLogger({
            component: "gemini-live",
            sessionId: params.sessionId,
          }).warn(
            { model, preferredModel: this.model },
            "Gemini Live fallback model connected",
          );
        }
        return session;
      } catch (error) {
        lastError = error;
        await session.close().catch(() => undefined);
        childLogger({
          component: "gemini-live",
          sessionId: params.sessionId,
        }).warn(
          {
            model,
            nextModel: models[index + 1],
            error: error instanceof Error ? error.message : String(error),
          },
          "Gemini Live model unavailable",
        );
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error("No Gemini Live model could start a session");
  }

  async closeSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (session) {
      await session.close();
      this.sessions.delete(sessionId);
    }
  }
}
