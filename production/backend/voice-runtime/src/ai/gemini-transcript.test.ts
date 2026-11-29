import { describe, expect, it } from "vitest";
import { GeminiLiveSession } from "./gemini-live-session.js";
import type { AiSessionEvent } from "./types.js";

function session() {
  return new GeminiLiveSession(
    {
      sessionId: "test",
      systemInstruction: "Test",
      tools: [],
      language: "en",
      supportedLanguages: ["en", "hi"],
      languageDetection: true,
      languageSwitching: true,
    },
    "unused",
    "unused",
  );
}
function receive(target: GeminiLiveSession, message: Record<string, unknown>) {
  (
    target as unknown as {
      handleMessage: (message: Record<string, unknown>) => void;
    }
  ).handleMessage(message);
}
async function finals(target: GeminiLiveSession) {
  await target.close();
  const result: AiSessionEvent[] = [];
  for await (const event of target.receiveEvents())
    if (event.type === "transcript.final") result.push(event);
  return result;
}
describe("Live audio transcript capture", () => {
  it("sends an explicit supported-language choice immediately and rejects unsupported ones", async () => {
    const target = session();
    const sendClientContent = (await import("vitest")).vi.fn();
    (target as unknown as { liveSession: unknown }).liveSession = {
      sendClientContent,
    };
    await target.setLanguage("hi");
    expect(sendClientContent).toHaveBeenCalledWith(
      expect.objectContaining({ turnComplete: true }),
    );
    expect(JSON.stringify(sendClientContent.mock.calls[0])).toContain(
      "Speak only hi",
    );
    await expect(target.setLanguage("es")).rejects.toThrow("Unsupported");
    expect(sendClientContent).toHaveBeenCalledTimes(1);
  });
  it("assembles both speakers and avoids model text duplicates", async () => {
    const target = session();
    receive(target, {
      serverContent: { inputTranscription: { text: "My budget " } },
    });
    receive(target, {
      serverContent: { inputTranscription: { text: "is 5000." } },
    });
    receive(target, {
      serverContent: {
        modelTurn: { parts: [{ text: "Understood." }] },
        outputTranscription: { text: "Understood." },
      },
    });
    receive(target, { serverContent: { turnComplete: true } });
    expect(await finals(target)).toEqual([
      { type: "transcript.final", role: "user", text: "My budget is 5000." },
      { type: "transcript.final", role: "assistant", text: "Understood." },
    ]);
  });
  it("flushes unfinished speech when the session closes", async () => {
    const target = session();
    receive(target, {
      serverContent: { inputTranscription: { text: "Call me tomorrow" } },
    });
    expect(await finals(target)).toEqual([
      { type: "transcript.final", role: "user", text: "Call me tomorrow" },
    ]);
  });
  it("finalizes evidence before an action and preserves interrupted output", async () => {
    const target = session();
    receive(target, {
      serverContent: { inputTranscription: { text: "Yes" } },
      toolCall: { functionCalls: [{ name: "record_answer", id: "1" }] },
    });
    receive(target, {
      serverContent: { outputTranscription: { text: "I can" } },
    });
    receive(target, { serverContent: { interrupted: true } });
    expect(await finals(target)).toHaveLength(2);
  });
});
