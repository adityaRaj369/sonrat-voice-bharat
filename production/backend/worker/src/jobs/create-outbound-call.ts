import { db } from "@sonrat/database";
import { getConfig } from "@sonrat/config";
import { CallStateMachine } from "@sonrat/shared";
import { PermanentJobError } from "../lib/retry.js";
import { assertCallingWindow } from "../lib/admission.js";
import type { JobHandler } from "./types.js";

export interface CreateOutboundCallData {
  organizationId: string;
  campaignId: string;
  campaignContactId: string;
  contactId: string;
  idempotencyKey: string;
}

export const createOutboundCall: JobHandler<CreateOutboundCallData> = async (
  job,
  ctx,
) => {
  const {
    organizationId,
    campaignId,
    campaignContactId,
    contactId,
    idempotencyKey,
  } = job.data;
  const config = getConfig();

  // Idempotency: existing call with same key (skip only if not failed)
  const existing = await db.call.findFirst({
    where: {
      organizationId,
      idempotencyKey,
      status: { notIn: ["FAILED", "CANCELLED"] },
    },
  });
  if (existing) {
    return { callId: existing.id, deduped: true };
  }

  const [org, campaign, contact, campaignContact] = await Promise.all([
    db.organization.findUniqueOrThrow({
      where: { id: organizationId },
      include: { voiceLinkAccount: true },
    }),
    db.campaign.findFirstOrThrow({
      where: { id: campaignId, organizationId },
      include: { phoneNumber: true, agent: true },
    }),
    db.contact.findFirstOrThrow({
      where: { id: contactId, organizationId },
    }),
    db.campaignContact.findFirstOrThrow({
      where: { id: campaignContactId, campaignId },
    }),
  ]);
  // The selected number is the source of truth for carrier routing. An
  // organization can retain a legacy provider setting while its active
  // number has already been migrated to VoiceLink; choosing the org setting
  // first silently sends the call through the wrong carrier.
  const numberProvider = campaign.phoneNumber?.provider;
  const organizationProvider = config.MOCK_TELEPHONY
    ? "mock"
    : numberProvider === "voicelink"
      ? "voicelink"
      : org.telephonyProvider === "voicelink" ||
          org.telephonyProvider === "mock"
        ? org.telephonyProvider
        : config.DEFAULT_ORG_TELEPHONY_PROVIDER;

  if (config.NODE_ENV === "production" && organizationProvider === "mock") {
    throw new PermanentJobError(
      "Mock telephony is disabled in production; configure VoiceLink calling",
    );
  }

  if (campaign.status !== "RUNNING") {
    await db.campaignContact.updateMany({
      where: { id: campaignContactId, status: "INITIATING" },
      data: { status: "QUEUED" },
    });
    throw new PermanentJobError(`Campaign not running: ${campaign.status}`);
  }

  if (
    contact.callability === "do_not_call" ||
    contact.callability === "blocked"
  ) {
    await db.campaignContact.update({
      where: { id: campaignContactId },
      data: { status: "CANCELLED" },
    });
    throw new PermanentJobError(
      `Contact suppressed (${contact.callability}): ${contactId}`,
    );
  }

  if (contact.callability !== "callable") {
    await db.campaignContact.updateMany({
      where: { id: campaignContactId, status: "INITIATING" },
      data: { status: "CANCELLED" },
    });
    throw new PermanentJobError(
      `Contact not callable (${contact.callability}): ${contactId}`,
    );
  }

  assertCallingWindow({
    start: campaign.callingHoursStart,
    end: campaign.callingHoursEnd,
    timeZone: campaign.timezone || org.timezone || "UTC",
  });

  const agentVersionId =
    campaign.agentVersionId ?? campaign.agent.activeVersionId;
  if (!agentVersionId) {
    throw new PermanentJobError("Campaign agent has no published version");
  }

  const fromNumber = campaign.phoneNumber?.e164;
  if (
    organizationProvider === "voicelink" &&
    (campaign.phoneNumber?.provider !== "voicelink" ||
      !campaign.phoneNumber.isActive)
  )
    throw new PermanentJobError(
      "Complete calling setup and select an activated VoiceLink number",
    );
  const toNumber = contact.normalizedPhone ?? contact.rawPhone;
  if (!fromNumber || !toNumber) {
    await db.campaignContact.updateMany({
      where: { id: campaignContactId, status: "INITIATING" },
      data: { status: "FAILED" },
    });
    throw new PermanentJobError(
      "Missing from/to phone numbers — configure an active VoiceLink phone number on the campaign",
    );
  }

  const providerConcurrency =
    organizationProvider === "voicelink"
      ? (org.voiceLinkAccount?.allocatedChannels ?? 0)
      : org.maxConcurrentCalls;
  const effectiveConcurrency = Math.min(
    org.maxConcurrentCalls,
    providerConcurrency,
  );
  const effectiveCps = Math.min(
    org.maxOutboundCps,
    org.voiceLinkAccount?.allocatedCps ?? org.maxOutboundCps,
  );
  if (effectiveConcurrency < 1)
    throw new PermanentJobError(
      "No provider calling channels are allocated to this organization",
    );
  await ctx.admission.enforceRate(`org:${organizationId}`, effectiveCps);

  return ctx.admission.withAdmission(
    `org:${organizationId}`,
    effectiveConcurrency,
    async () =>
      ctx.admission.withAdmission(
        `campaign:${campaignId}`,
        campaign.concurrencyLimit,
        async () => {
          CallStateMachine.transition("QUEUED", "INITIATING");

          const call = await db.call.create({
            data: {
              organizationId,
              campaignId,
              contactId,
              agentId: campaign.agentId,
              agentVersionId,
              phoneNumberId: campaign.phoneNumberId,
              provider: organizationProvider,
              direction: "OUTBOUND",
              status: "INITIATING",
              startedAt: new Date(),
              idempotencyKey,
              metadata: {
                campaignContactId,
                attempt: campaignContact.attemptCount + 1,
              },
            },
          });

          await db.callEvent.create({
            data: {
              organizationId,
              callId: call.id,
              type: "status.INITIATING",
              payload: { from: fromNumber, to: toNumber },
            },
          });

          if (organizationProvider === "voicelink") {
            try {
              const internalToken =
                config.INTERNAL_SERVICE_TOKEN ??
                (config.NODE_ENV === "production"
                  ? undefined
                  : config.AUTH_SECRET);
              if (!internalToken) {
                throw new PermanentJobError(
                  "Internal service authentication is not configured",
                );
              }
              const response = await fetch(
                `${ctx.apiBaseUrl.replace(/\/$/, "")}/internal/voice/voicelink/dial`,
                {
                  method: "POST",
                  signal: AbortSignal.timeout(30000),
                  headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${internalToken}`,
                  },
                  body: JSON.stringify({ organizationId, callId: call.id }),
                },
              );
              if (!response.ok) {
                const providerMessage = (await response.text()).slice(0, 500);
                throw new Error(
                  `VoiceLink dial failed (${response.status})${providerMessage ? `: ${providerMessage}` : ""}`,
                );
              }
            } catch (err) {
              const reason = err instanceof Error ? err.message : String(err);
              await db.call.update({
                where: { id: call.id },
                data: {
                  status: "FAILED",
                  failureReason: reason,
                  endedAt: new Date(),
                },
              });
              const nextAttempt = campaignContact.attemptCount + 1;
              const canRetry = nextAttempt < campaign.maxAttempts;
              await db.campaignContact.update({
                where: { id: campaignContactId },
                data: {
                  status: canRetry ? "RETRY_SCHEDULED" : "FAILED",
                  attemptCount: { increment: 1 },
                  nextAttemptAt: canRetry
                    ? new Date(
                        Date.now() +
                          Math.max(1, campaign.retryDelayMinutes) * 60 * 1000,
                      )
                    : null,
                  lastCallId: call.id,
                },
              });
              throw err;
            }
            await db.campaignContact.update({
              where: { id: campaignContactId },
              data: {
                status: "INITIATING",
                attemptCount: { increment: 1 },
                lastCallId: call.id,
              },
            });
            await db.contact.update({
              where: { id: contactId },
              data: { lastCalledAt: new Date() },
            });
            return { callId: call.id, status: "INITIATING", queued: true };
          }
          if (organizationProvider !== "mock") {
            throw new PermanentJobError("VoiceLink dialing did not complete");
          }
          let placed;
          try {
            placed = await ctx.telephony.placeOutboundCall({
              from: fromNumber,
              to: toNumber,
              timeoutSeconds: campaign.callTimeoutSeconds,
            });
          } catch (err) {
            const reason = err instanceof Error ? err.message : String(err);
            await db.call.update({
              where: { id: call.id },
              data: {
                status: "FAILED",
                failureReason: reason,
                endedAt: new Date(),
              },
            });
            const nextAttempt = campaignContact.attemptCount + 1;
            const canRetry = nextAttempt < campaign.maxAttempts;
            await db.campaignContact.update({
              where: { id: campaignContactId },
              data: {
                status: canRetry ? "RETRY_SCHEDULED" : "FAILED",
                attemptCount: { increment: 1 },
                nextAttemptAt: canRetry
                  ? new Date(
                      Date.now() +
                        Math.max(1, campaign.retryDelayMinutes) * 60 * 1000,
                    )
                  : null,
                lastCallId: call.id,
              },
            });
            throw err;
          }

          CallStateMachine.transition("INITIATING", "RINGING");

          await db.call.update({
            where: { id: call.id },
            data: {
              providerCallId: placed.providerCallId,
              status: "RINGING",
            },
          });

          await db.campaignContact.update({
            where: { id: campaignContactId },
            data: {
              status: "RINGING",
              attemptCount: { increment: 1 },
              lastCallId: call.id,
            },
          });

          await db.contact.update({
            where: { id: contactId },
            data: { lastCalledAt: new Date() },
          });

          // Mock path: simulate connect → AI_ACTIVE quickly via completion job delay
          if (placed.providerCallId.startsWith("mock-telephony-")) {
            await db.call.update({
              where: { id: call.id },
              data: {
                status: "AI_ACTIVE",
                connectedAt: new Date(),
              },
            });
            await db.campaignContact.update({
              where: { id: campaignContactId },
              data: { status: "AI_ACTIVE" },
            });
            await db.callSession.create({
              data: {
                organizationId,
                callId: call.id,
                providerSessionId: placed.providerCallId,
                status: "active",
                conversationLanguage: "en",
              },
            });
          }

          return {
            callId: call.id,
            providerCallId: placed.providerCallId,
            status: "RINGING",
          };
        },
      ),
  );
};
