import { describe, expect, it } from "vitest";
import {
  alawToPcm16,
  pcm16ToAlaw,
  convertAudio,
  VOICELINK_DEFAULT_FORMAT,
  GEMINI_INPUT_FORMAT,
  resamplePcm16,
} from "./formats.js";

describe("G.711 A-law", () => {
  it("decodes standard silence and full-scale code points", () => {
    const samples = alawToPcm16(Buffer.from([0xd5, 0x55, 0xaa, 0x2a, 0x80, 0x00]));
    expect(Array.from({ length: 6 }, (_, i) => samples.readInt16LE(i * 2))).toEqual([
      8, -8, 32256, -32256, 5504, -5504,
    ]);
  });
  it("round-trips every representable A-law code point exactly", () => {
    const codes = Buffer.from(Array.from({ length: 256 }, (_, i) => i));
    expect(pcm16ToAlaw(alawToPcm16(codes))).toEqual(codes);
  });
  it("converts a 20ms carrier frame to Gemini input without interpreting it as PCM8", () => {
    const result = convertAudio(
      Buffer.alloc(160, 0xd5),
      VOICELINK_DEFAULT_FORMAT,
      GEMINI_INPUT_FORMAT,
    );
    expect(result.length).toBe(640);
    expect(result.readInt16LE(0)).toBe(8);
  });
  it("handles empty audio and rejects incomplete PCM samples", () => {
    expect(resamplePcm16(Buffer.alloc(0), 8000, 16000).length).toBe(0);
    expect(() => pcm16ToAlaw(Buffer.alloc(1))).toThrow("complete samples");
  });
});
