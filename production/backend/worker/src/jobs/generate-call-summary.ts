import { db } from "@sonrat/database";
import { agentConfigSchema } from "@sonrat/shared";
import { PermanentJobError } from "../lib/retry.js";
import type { JobHandler } from "./types.js";

export interface GenerateCallSummaryData {
  organizationId: string;
  callId: string;
}

function customerText(messages: Array<{ role: string; content: string }>) {
  return messages
    .filter((message) => message.role === "user")
    .map((message) => message.content)
    .join("\n")
    .trim();
}

function looksLikeSupportIssue(text: string) {
  const value = text.toLowerCase();
  return [
    "complaint",
    "problem",
    "issue",
    "not working",
    "refund",
    "cancel",
    "wrong",
    "failed",
    "payment",
    "charged",
    "ticket",
    "delivery",
    "broken",
    "error",
    "support",
  ].some((term) => value.includes(term));
}

export function inferSalesOutcome(text: string) {
  const value = text.toLowerCase();
  if (/\b(do not call|don't call|stop calling|remove my number|dnc)\b/.test(value)) {
    return {
      outcome: "DO_NOT_CALL" as const,
      leadStatus: "do_not_call",
      interestLevel: "NONE",
      nextAction: "Do not call again",
      confidence: 0.82,
    };
  }
  if (/\b(wrong number|not my number)\b/.test(value)) {
    return {
      outcome: "WRONG_NUMBER" as const,
      leadStatus: "wrong_number",
      interestLevel: "NONE",
      nextAction: "Remove or verify number",
      confidence: 0.82,
    };
  }
  if (/\b(not interested|no interest|don't want|do not want|no thanks)\b/.test(value)) {
    return {
      outcome: "NOT_INTERESTED" as const,
      leadStatus: "not_interested",
      interestLevel: "LOW",
      nextAction: "No immediate follow-up",
      confidence: 0.72,
    };
  }
  if (/\b(call back|callback|later|tomorrow|next week|busy now)\b/.test(value)) {
    return {
      outcome: "CALLBACK_REQUESTED" as const,
      leadStatus: "callback_requested",
      interestLevel: "MEDIUM",
      nextAction: "Schedule callback",
      confidence: 0.68,
    };
  }
  if (/\b((?:booked|confirmed|scheduled) (?:an? )?(?:appointment|meeting|demo|visit)|(?:appointment|meeting|demo|visit) (?:is )?(?:booked|confirmed|scheduled))\b/.test(value)) {
    return {
      outcome: "APPOINTMENT_BOOKED" as const,
      leadStatus: "appointment_booked",
      interestLevel: "HIGH",
      nextAction: "Follow up for appointment",
      confidence: 0.7,
    };
  }
  if (
    /\b(interested|send details|pricing|tell me more|share details)\b/.test(
      value,
    )
  ) {
    return {
      outcome: "INTERESTED" as const,
      leadStatus: "interested",
      interestLevel: "HIGH",
      nextAction: "Sales follow-up",
      confidence: 0.62,
    };
  }
  return null;
}

export const generateCallSummary: JobHandler<GenerateCallSummaryData> = async (job) => {
  const { organizationId, callId } = job.data;
  const call = await db.call.findFirst({
    where: { id: callId, organizationId },
    include: {
      conversation: { include: { messages: { orderBy: { createdAt: "asc" } } } },
      outcomeRecord: true,
      contact: true,
      agentVersion: true,
    },
  });
  if (!call) throw new PermanentJobError(`Call not found: ${callId}`);

  const messages = call.conversation?.messages ?? [];
  const text = messages.map((m) => `${m.role}: ${m.content}`).join("\n");
  const callerText = customerText(messages);
  const summary =
    text.length > 0
      ? `Call summary (${messages.length} turns):\n${text.slice(0, 2000)}`
      : `Call ${callId} ended with status ${call.status}${
          call.outcome ? ` / outcome ${call.outcome}` : ""
        }.`;

  if (call.conversation) {
    const existing = await db.callTranscript.findFirst({
      where: { conversationId: call.conversation.id },
    });
    const segments = messages.map((m) => ({
      id: m.id,
      speaker: m.role === "user" ? "customer" : m.role === "assistant" ? "ai" : m.role,
      text: m.content,
      language: m.language,
      createdAt: m.createdAt.toISOString(),
    }));
    if (existing) {
      await db.callTranscript.update({
        where: { id: existing.id },
        data: { fullText: text || summary, segments },
      });
    } else {
      await db.callTranscript.create({
        data: {
          conversationId: call.conversation.id,
          fullText: text || summary,
          segments,
        },
      });
    }
  }

  const config = agentConfigSchema.safeParse(call.agentVersion?.config);
  const purpose = config.success ? config.data.general.purpose : "sales";
  const inferredSales =
    !call.outcome && call.direction === "OUTBOUND" ? inferSalesOutcome(callerText) : null;
  const outcome = call.outcome ?? inferredSales?.outcome ?? null;

  if (
    purpose !== "sales" &&
    call.direction === "INBOUND" &&
    looksLikeSupportIssue(callerText)
  ) {
    const existingTicket = await db.supportTicket.findFirst({
      where: { organizationId, callId },
    });
    if (!existingTicket) {
      const subject = callerText
        .split(/[.!?\n]/)[0]
        ?.slice(0, 160)
        .trim();
      await db.supportTicket.create({
        data: {
          organizationId,
          contactId: call.contactId,
          callId,
          subject: subject || "Inbound support request",
          description:
            callerText || "Customer raised a support issue during the inbound AI call.",
          category: "general",
          priority: /urgent|immediately|critical|not working|failed|refund/i.test(
            callerText,
          )
            ? "high"
            : "normal",
          idempotencyKey: `auto-ticket:${callId}`,
          events: {
            create: {
              type: "auto_created_from_call",
              body: "Created by call finalizer because the inbound support call contained a support issue and no live ticket was created.",
            },
          },
        },
      });
    }
  }

  if (call.outcomeRecord) {
    await db.callOutcomeRecord.update({
      where: { id: call.outcomeRecord.id },
      data: {
        summary,
        outcome: outcome ?? call.outcomeRecord.outcome,
        leadStatus: inferredSales?.leadStatus ?? undefined,
        interestLevel: inferredSales?.interestLevel ?? undefined,
        nextAction: inferredSales?.nextAction ?? undefined,
        metadata: inferredSales
          ? {
              ...(call.outcomeRecord.metadata as object),
              classifier: "call_finalizer_heuristic",
              confidence: inferredSales.confidence,
            }
          : undefined,
      },
    });
  } else if (outcome) {
    await db.callOutcomeRecord.create({
      data: {
        organizationId,
        callId,
        outcome,
        summary,
        language: call.language,
        leadStatus: inferredSales?.leadStatus,
        interestLevel: inferredSales?.interestLevel,
        nextAction: inferredSales?.nextAction,
        metadata: inferredSales
          ? {
              classifier: "call_finalizer_heuristic",
              confidence: inferredSales.confidence,
            }
          : {},
      },
    });
  }

  await db.call.update({
    where: { id: callId },
    data: {
      outcome: outcome ?? undefined,
      transcriptReference: call.conversation?.id ?? undefined,
      metadata: {
        ...(call.metadata as object),
        summaryGeneratedAt: new Date().toISOString(),
      },
    },
  });

  return { summaryLength: summary.length };
};
