import { z } from "zod";
import { db, Prisma } from "@sonrat/database";
import {
  CallStateMachine,
  ConflictError,
  NotFoundError,
  type CallStatus,
} from "@sonrat/shared";
import { CallStateService } from "./call-state.service.js";
import { getVoiceLinkClient, VoiceLinkService } from "./voicelink.service.js";
import { enqueueJob, QUEUE_NAMES } from "../lib/queue.js";

const providerEventNames = z.enum([
  "initiated",
  "ringing",
  "connected",
  "answered",
  "hangup",
  "ended",
  "completed",
  "failed",
  "call.initiated",
  "call.ringing",
  "call.answered",
  "call.ended",
  "call.completed",
  "call.failed",
  "ping",
]);
const providerCustomParameters = z.preprocess(
  (value) => {
    if (typeof value !== "string") return value;
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  },
  z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
);

export const voiceLinkEventSchema = z
  .preprocess((raw) => {
    if (!raw || typeof raw !== "object") return raw;
    const value = raw as Record<string, unknown>;
    const call = value.call;
    if (!call || typeof call !== "object") return raw;
    const nested = call as Record<string, unknown>;
    const customParameters = value.customParameters ?? nested.customParameters;
    return {
      ...value,
      callId: value.callId ?? value.call_id ?? nested.id ?? nested.callId ?? nested.call_id,
      callStatus:
        value.callStatus ?? value.call_status ?? nested.callStatus ?? nested.call_status ?? nested.status,
      fromNumber: value.fromNumber ?? value.from_number ?? nested.fromNumber ?? nested.from,
      toNumber: value.toNumber ?? value.to_number ?? nested.toNumber ?? nested.to,
      direction: value.direction ?? value.call_type ?? nested.direction,
      customParameters: customParameters == null ? undefined : customParameters,
    };
  }, z.object({
    event: providerEventNames,
    callId: z.string().min(1).max(150).optional(),
    call_id: z.string().min(1).max(150).optional(),
    unique_id: z.string().min(1).max(150).optional(),
    callStatus: z.string().max(100).optional(),
    call_status: z.string().max(100).optional(),
    status: z.string().max(100).optional(),
    fromNumber: z.string().max(40).optional(),
    from_number: z.string().max(40).optional(),
    toNumber: z.string().max(40).optional(),
    to_number: z.string().max(40).optional(),
    recordingUrl: z.string().url().max(2000).optional(),
    recording_url: z.string().url().max(2000).optional(),
    duration: z.coerce.number().int().min(0).max(86400).optional(),
    direction: z.enum(["inbound", "outbound"]).optional(),
    call_type: z.enum(["inbound", "outbound"]).optional(),
    customParameters: providerCustomParameters.optional(),
    custom_parameters: providerCustomParameters.optional(),
  }))
  .superRefine((value, ctx) => {
    if (value.event === "ping") return;
    if (!value.callId && !value.call_id && !value.unique_id)
      ctx.addIssue({
        code: "custom",
        path: ["callId"],
        message: "Provider call ID is required",
      });
  })
  .transform((value) => {
    const event =
      (
        {
          initiated: "call.initiated",
          ringing: "call.ringing",
          connected: "call.answered",
          answered: "call.answered",
          hangup: "call.ended",
          ended: "call.ended",
          completed: "call.completed",
          failed: "call.failed",
        } as Record<string, string>
      )[value.event] ?? value.event;
    return {
      event: event as
        | "call.initiated"
        | "call.ringing"
        | "call.answered"
        | "call.ended"
        | "call.completed"
        | "call.failed"
        | "ping",
      callId: value.callId ?? value.call_id ?? value.unique_id ?? "ping",
      callStatus: value.callStatus ?? value.call_status ?? value.status,
      fromNumber: value.fromNumber ?? value.from_number,
      toNumber: value.toNumber ?? value.to_number,
      recordingUrl: value.recordingUrl ?? value.recording_url,
      duration: value.duration,
      direction: value.direction ?? value.call_type,
      customParameters: (() => {
        const parameters = value.customParameters ?? value.custom_parameters;
        if (!parameters) return undefined;
        const callId = parameters.callId ?? parameters.call_id;
        return callId == null ? parameters : { ...parameters, callId: String(callId) };
      })(),
    };
  });

export class VoiceLinkEventsService {
  /** Replay callbacks that arrived before media bootstrap created the call. */
  async processPendingForCall(organizationId: string, callId: string) {
    const call = await db.call.findFirst({
      where: { id: callId, organizationId, provider: "voicelink" },
      select: { providerCallId: true },
    });
    if (!call?.providerCallId) return { processed: 0 };
    const pending = await db.webhookEvent.findMany({
      where: {
        organizationId,
        provider: "voicelink",
        processedAt: null,
        eventKey: { startsWith: `${organizationId}:${call.providerCallId}:` },
      },
      orderBy: { createdAt: "asc" },
      take: 20,
    });
    let processed = 0;
    for (const event of pending) {
      await this.process(organizationId, voiceLinkEventSchema.parse(event.payload));
      processed += 1;
    }
    return { processed };
  }

  async process(organizationId: string, body: z.infer<typeof voiceLinkEventSchema>) {
    if (body.event === "ping") return { accepted: true, ping: true };
    const eventKey = `${organizationId}:${body.callId}:${body.event}`;
    const event = await db.webhookEvent.upsert({
      where: { provider_eventKey: { provider: "voicelink", eventKey } },
      create: { organizationId, provider: "voicelink", eventKey, payload: body },
      update: {},
    });
    if (event.processedAt) return { duplicate: true };
    const call = await db.call.findFirst({
      where: {
        organizationId,
        provider: "voicelink",
        OR: [
          { providerCallId: body.callId },
          ...(typeof body.customParameters?.callId === "string"
            ? [{ id: body.customParameters.callId }]
            : []),
        ],
      },
    });
    if (!call) {
      // VoiceLink can deliver the status event before the media WebSocket has
      // created the local Call row. Acknowledge it so the provider does not
      // retry/fail the callback; processPendingForCall will reconcile it once
      // the media bootstrap arrives.
      return { accepted: true, pending: true };
    }
    if (call.providerCallId && call.providerCallId !== body.callId)
      throw new ConflictError("Provider call ID mismatch");
    if (!call.providerCallId)
      await db.call.update({
        where: { id: call.id },
        data: { providerCallId: body.callId },
      });
    if (body.duration !== undefined) {
      await db.call.update({
        where: { id: call.id },
        data: { durationSeconds: body.duration },
      });
    }
    if (body.recordingUrl && !call.recordingReference) {
      await db.call.updateMany({
        where: { id: call.id, organizationId, recordingReference: null },
        data: { recordingReference: body.recordingUrl },
      });
    }
    const state = new CallStateService();
    let current = call.status as CallStatus;
    const advance = async (to: CallStatus) => {
      if (!CallStateMachine.canTransition(current, to)) return;
      await state.transition({
        organizationId,
        callId: call.id,
        to,
        actor: "voicelink.webhook",
      });
      current = to;
    };
    if (body.event === "call.initiated" || body.event === "call.ringing") {
      await advance("INITIATING");
      await advance("RINGING");
    }
    if (body.event === "call.answered") {
      await advance("INITIATING");
      await advance("RINGING");
      await advance("CONNECTED");
    }
    if (
      body.event === "call.ended" ||
      body.event === "call.completed" ||
      body.event === "call.failed"
    ) {
      const answered =
        body.callStatus?.toUpperCase() === "ANSWER" ||
        ["CONNECTED", "AI_ACTIVE", "HUMAN_HANDOFF"].includes(current);
      if (answered && !CallStateMachine.isTerminal(current)) {
        await advance("INITIATING");
        await advance("RINGING");
        await advance("CONNECTED");
        await advance("COMPLETED");
      } else if (!CallStateMachine.isTerminal(current)) await advance("FAILED");
      if (call.campaignId && call.contactId)
        await db.campaignContact.updateMany({
          where: { campaignId: call.campaignId, contactId: call.contactId },
          data: { status: current },
        });
      if (body.event === "call.completed" || body.event === "call.ended")
        await this.reconcileCharge(organizationId, call.id, body.callId);
      await enqueueJob(
        QUEUE_NAMES.OUTBOUND_CALLS,
        "generate_call_summary",
        { organizationId, callId: call.id },
        { jobId: `voicelink-summary-${call.id}` },
      );
    }
    await db.webhookEvent.update({
      where: { id: event.id },
      data: { processedAt: new Date() },
    });
    return { accepted: true };
  }

  async reconcileCharge(organizationId: string, callId: string, providerCallId: string) {
    const account = await new VoiceLinkService().account(organizationId);
    const detail = z
      .object({
        client_id: z.number(),
        call_id: z.string(),
        unique_id: z.string().optional(),
        total_cost: z.union([z.string(), z.number()]),
        talk_duration: z.number().int().min(0),
        call_duration: z.number().int().min(0),
      })
      .parse(
        await (await getVoiceLinkClient(organizationId)).callDetails(providerCallId),
      );
    if (
      detail.client_id !== account.providerClientId ||
      (detail.call_id !== providerCallId && detail.unique_id !== providerCallId)
    )
      throw new ConflictError("Provider billing ownership mismatch");
    const cost = new Prisma.Decimal(detail.total_cost);
    if (cost.isNegative() || !cost.isFinite())
      throw new ConflictError("Invalid provider call cost");
    const call = await db.call.findFirst({
      where: { id: callId, organizationId, provider: "voicelink", providerCallId },
    });
    if (!call) throw new NotFoundError("Call");
    await db.voiceLinkCharge.upsert({
      where: { callId },
      create: {
        organizationId,
        callId,
        providerCallId,
        amount: cost,
        talkSeconds: detail.talk_duration,
      },
      update: {
        amount: cost,
        talkSeconds: detail.talk_duration,
        finalizedAt: new Date(),
      },
    });
    await db.call.update({
      where: { id: callId },
      data: { durationSeconds: detail.talk_duration },
    });
    return { reconciled: true };
  }
}
