import { describe, expect, it } from "vitest";
import { voiceLinkCallbackToken, verifyVoiceLinkCallback } from "./voicelink-auth.js";
describe("VoiceLink callback scope", () => {
  it("binds callback credentials to organisation and purpose", () => {
    const key = voiceLinkCallbackToken("secret", "org-a", "media");
    expect(verifyVoiceLinkCallback("secret", "org-a", "media", key)).toBe(true);
    expect(verifyVoiceLinkCallback("secret", "org-b", "media", key)).toBe(false);
    expect(verifyVoiceLinkCallback("secret", "org-a", "events", key)).toBe(false);
    expect(verifyVoiceLinkCallback("rotated", "org-a", "media", key)).toBe(false);
  });
  it("rejects missing and malformed credentials without throwing", () => {
    for (const value of [undefined, "", "x", "a".repeat(63), "z".repeat(64)])
      expect(verifyVoiceLinkCallback("secret", "org", "media", value)).toBe(false);
    expect(verifyVoiceLinkCallback(undefined, "org", "media", "a".repeat(64))).toBe(
      false,
    );
  });
});
