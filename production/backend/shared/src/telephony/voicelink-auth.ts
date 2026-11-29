import { createHmac, timingSafeEqual } from "node:crypto";

/** Separate tokens for media and status callbacks; only server-to-provider configuration receives these. */
export function voiceLinkCallbackToken(
  secret: string,
  organizationId: string,
  purpose: "media" | "events",
) {
  return createHmac("sha256", secret)
    .update(`sonrat:voicelink:${purpose}:${organizationId}`)
    .digest("hex");
}
export function verifyVoiceLinkCallback(
  secret: string | undefined,
  organizationId: string,
  purpose: "media" | "events",
  token: string | undefined,
) {
  if (!secret || !token || !/^[a-f0-9]{64}$/.test(token)) return false;
  return timingSafeEqual(
    Buffer.from(voiceLinkCallbackToken(secret, organizationId, purpose), "hex"),
    Buffer.from(token, "hex"),
  );
}
