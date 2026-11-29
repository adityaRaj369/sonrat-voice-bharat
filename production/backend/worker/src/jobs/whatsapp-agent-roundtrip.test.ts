import { afterEach, describe, expect, it, vi } from "vitest";
import { createDefaultAgentConfig } from "@sonrat/shared";
vi.mock("@sonrat/config", () => ({
  getConfig: () => ({
    AI_PROVIDER: "gemini",
    MOCK_AI: false,
    GEMINI_API_KEY: "test",
    GEMINI_TEXT_MODEL: "test",
    GEMINI_TEXT_FALLBACK_MODELS: "",
    GEMINI_TEXT_TIMEOUT_MS: 2000,
  }),
}));
import { runAgent } from "./process-whatsapp-inbound.js";
afterEach(() => vi.unstubAllGlobals());
describe("WhatsApp agent tool roundtrip", () => {
  it("corrects a delivery claim when no send tool returned a receipt", async () => {
    let requests = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        requests++;
        return Response.json({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text:
                      requests === 1
                        ? "I have sent the photos."
                        : "Which product would you like photos of?",
                  },
                ],
              },
            },
          ],
        });
      }),
    );
    const reply = await runAgent({
      organizationId: "org",
      customerPhone: "+919812345678",
      config: createDefaultAgentConfig(),
      history: [],
      userText: "Send me photos",
      callId: "call",
      apiBaseUrl: "https://api.example",
      internalToken: "test",
    });
    expect(requests).toBe(2);
    expect(reply).toBe("Which product would you like photos of?");
  });

  it("answers every tool call and preserves provider signatures", async () => {
    const requests: Array<{ url: string; body: any }> = [];
    let generations = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, options) => {
        const body = JSON.parse(options.body);
        requests.push({ url: String(url), body });
        if (String(url).includes("generateContent")) {
          generations++;
          return Response.json({
            candidates: [
              {
                content: {
                  parts:
                    generations === 1
                      ? [
                          {
                            functionCall: { name: "get_cart", args: {} },
                            thoughtSignature: "signature-one",
                          },
                          {
                            functionCall: { name: "get_customer", args: {} },
                            thoughtSignature: "signature-two",
                          },
                        ]
                      : [{ text: "How can I help?" }],
                },
              },
            ],
          });
        }
        return Response.json({ result: { found: true } });
      }),
    );
    expect(
      await runAgent({
        organizationId: "org",
        customerPhone: "+919812345678",
        config: createDefaultAgentConfig(),
        history: [],
        userText: "Hello",
        callId: "call",
        apiBaseUrl: "https://api.example",
        internalToken: "test",
      }),
    ).toBe("How can I help?");
    const last = requests.filter((request) =>
      request.url.includes("generateContent"),
    )[1]!.body;
    expect(
      last.contents.at(-2).parts.map((part: any) => part.thoughtSignature),
    ).toEqual(["signature-one", "signature-two"]);
    expect(
      last.contents.at(-1).parts.map((part: any) => part.functionResponse.name),
    ).toEqual(["get_cart", "get_customer"]);
    expect(last.systemInstruction.parts[0].text).not.toContain(
      "VOICE AGENT OPERATING MANUAL",
    );
    expect(last.systemInstruction.parts[0].text).toContain(
      "includeProductImages=true",
    );
  });
});
