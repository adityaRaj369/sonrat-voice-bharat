import { Hono } from "hono";
import { getConfig } from "@sonrat/config";
import { AuthenticationError } from "@sonrat/shared";
import { verifyVoiceLinkCallback } from "@sonrat/shared/telephony/voicelink-auth";
import { z } from "zod";
import { bodyLimit } from "hono/body-limit";
import {
  VoiceLinkEventsService,
  voiceLinkEventSchema,
} from "../../services/voicelink-events.service.js";
import { logger } from "../../lib/logger.js";

const routes = new Hono();
routes.use("*", bodyLimit({ maxSize: 64000 }));

function isTransientDatabaseError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /can't reach database server|timed out|timeout|connection.*closed|connection.*reset|ECONNRESET|ECONNREFUSED|P1001|P1002/i.test(message);
}

async function processWithRetry(
  service: VoiceLinkEventsService,
  organizationId: string,
  body: z.infer<typeof voiceLinkEventSchema>,
) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await service.process(organizationId, body);
    } catch (error) {
      lastError = error;
      if (!isTransientDatabaseError(error) || attempt === 3) throw error;
      logger.warn("voicelink_webhook_database_retry", {
        organization_id: organizationId,
        attempt,
      });
      await new Promise((resolve) => setTimeout(resolve, attempt * 250));
    }
  }
  throw lastError;
}

routes.post("/", async (c) => {
  const config = getConfig();
  const organizationId = z.string().uuid().parse(c.req.query("organizationId"));
  if (
    !config.VOICELINK_CALLING_ENABLED ||
    !verifyVoiceLinkCallback(
      config.VOICELINK_CALLBACK_SECRET,
      organizationId,
      "events",
      c.req.query("key"),
    )
  )
    throw new AuthenticationError("Invalid provider callback");
  const body = voiceLinkEventSchema.parse(await c.req.json());
  if (body.event === "ping") {
    return c.json({ status: true, message: "pong" });
  }

  // VoiceLink uses the result of this callback to decide whether to bridge
  // the call to the media WebSocket. Return the processed provider response;
  // acknowledging a call as merely "pending" causes VoiceLink to reject the
  // call with SIP 603 before opening the media stream.
  // A carrier webhook must be acknowledged before doing database work. The
  // provider uses this response while establishing the call/media leg; a
  // slow database round-trip here can turn an otherwise valid call into a
  // SIP 603 rejection. The event is durable and reconciled asynchronously.
  void processWithRetry(new VoiceLinkEventsService(), organizationId, body).catch(
    (error) =>
      logger.error("voicelink_webhook_processing_failed", {
        organization_id: organizationId,
        call_id: body.callId,
        event: body.event,
        error: error instanceof Error ? error.message : String(error),
      }),
  );

  // VoiceLink expects its standard provider envelope. Keep the response
  // deliberately small and immediate so the call leg is not rejected while
  // the database reconciliation continues in the background.
  return c.json({ status: true, accepted: true });
});
export default routes;
