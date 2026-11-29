import { describe, expect, it, vi } from "vitest";
import {
  loadPreparedGreetings,
  preparedGreeting,
  refreshGreetingDefaults,
  trimPcmSilence,
} from "./prepared-greetings.js";
describe("prepared opening", () => {
  it("removes startup silence", () => {
    const audio = Buffer.alloc(48000);
    audio.writeInt16LE(1000, 24000);
    expect(trimPcmSilence(audio).length).toBeLessThan(3000);
  });
  it("rejects silent assets", () =>
    expect(() => trimPcmSilence(Buffer.alloc(48000))).toThrow());
  it("ships all prepared language assets", () => {
    loadPreparedGreetings();
    // Loading validates every configured language asset and rejects missing,
    // silent or undersized recordings.
    expect(() => loadPreparedGreetings()).not.toThrow();
  });

  it("plays the language menu for every configured inbound number", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          {
            organizationId: "support-org",
            phone: "+911111111111",
            language: "en",
          },
          {
            organizationId: "sales-org",
            phone: "+922222222222",
            language: "en",
          },
        ],
      }),
    );
    await refreshGreetingDefaults("https://api.example.com", "token");
    const format = { encoding: "alaw", sampleRate: 8000, channels: 1 } as const;
    expect(
      preparedGreeting("support-org", ["+911111111111"], undefined, format)
        ?.text,
    ).toContain("language");
    expect(
      preparedGreeting("sales-org", ["+922222222222"], undefined, format)?.text,
    ).toContain("language");
    vi.unstubAllGlobals();
  });
});
