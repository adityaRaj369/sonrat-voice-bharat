import { db, type Prisma } from "@sonrat/database";
import {
  ConflictError,
  createCampaignSchema,
  agentPurposeFromConfig,
  isOutboundCampaignAgentPurpose,
  NotFoundError,
  ValidationError,
} from "@sonrat/shared";
import { z } from "zod";
import { enqueueJob, QUEUE_NAMES } from "../lib/queue.js";
import {
  cursorWhere,
  encodeCursor,
  paginateByCreatedAt,
} from "../lib/pagination.js";
import { AdmissionControlService } from "./admission-control.service.js";
import { AuditService } from "./audit.service.js";
import { AgentService } from "./agent.service.js";
import { getConfig } from "@sonrat/config";
import { getOrganizationTelephonyProvider } from "./telephony-provider.service.js";
import { logger } from "../lib/logger.js";

type ReportCampaignContact = Prisma.CampaignContactGetPayload<{
  include: { contact: true };
}>;
type ReportCall = Prisma.CallGetPayload<{
  include: {
    outcomeRecord: true;
    conversation: {
      select: {
        messages: { select: { id: true }; take: 1 };
        transcripts: { select: { id: true }; take: 1 };
      };
    };
  };
}>;

function assertOutboundCampaignAgent(config: unknown) {
  const purpose = agentPurposeFromConfig(config);
  if (!purpose || !isOutboundCampaignAgentPurpose(purpose)) {
    throw new ValidationError(
      "Select an Outbound Sales, Lead Qualification, or compatible legacy Hybrid agent for this campaign",
    );
  }
}

async function assertCampaignProducts(
  organizationId: string,
  productIds: string[],
) {
  if (!productIds.length) return;
  const count = await db.companyProduct.count({
    where: { organizationId, id: { in: productIds }, isActive: true },
  });
  if (count !== new Set(productIds).size)
    throw new ValidationError(
      "Every WhatsApp follow-up product must be active and belong to this organization",
    );
}

function isLocalUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    const url = new URL(raw);
    return ["localhost", "127.0.0.1", "0.0.0.0", "::1"].includes(url.hostname);
  } catch {
    return false;
  }
}

async function isVoiceRuntimeReady(config = getConfig()): Promise<boolean> {
  // The configured URL is the only production source of truth. Local
  // fallbacks are useful for local development, but must not add extra waits
  // or hide a bad production configuration during a launch preflight.
  const candidateUrls = [
    config.VOICE_RUNTIME_URL,
    ...(config.NODE_ENV === "production"
      ? []
      : ["http://localhost:4100", "http://127.0.0.1:4100"]),
  ].filter(Boolean) as string[];

  for (const rawUrl of candidateUrls) {
    const startedAt = Date.now();
    const url = rawUrl.replace(/\/$/, "");
    try {
      const res = await fetch(`${url}/health`, {
        signal: AbortSignal.timeout(config.VOICE_RUNTIME_READY_TIMEOUT_MS),
      });
      if (res.ok) {
        logger.debug("voice_runtime_preflight_ready", {
          voice_runtime_url: url,
          status: res.status,
          duration_ms: Date.now() - startedAt,
        });
        return true;
      }
      logger.warn("voice_runtime_preflight_unhealthy", {
        voice_runtime_url: url,
        status: res.status,
        duration_ms: Date.now() - startedAt,
      });
    } catch (error) {
      logger.warn("voice_runtime_preflight_failed", {
        voice_runtime_url: url,
        duration_ms: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return false;
}

function getOutcomeEvidence(metadata: unknown) {
  if (!metadata || typeof metadata !== "object") {
    return { evidence: [], confidence: null as number | null };
  }
  const raw = metadata as { evidence?: unknown; confidence?: unknown };
  const evidence = Array.isArray(raw.evidence)
    ? raw.evidence
        .map((item) => {
          if (!item || typeof item !== "object") return null;
          const value = item as {
            messageId?: unknown;
            text?: unknown;
            language?: unknown;
            at?: unknown;
          };
          const text = typeof value.text === "string" ? value.text.trim() : "";
          if (!text) return null;
          return {
            messageId:
              typeof value.messageId === "string" ? value.messageId : undefined,
            text,
            language:
              typeof value.language === "string" ? value.language : null,
            at: typeof value.at === "string" ? value.at : null,
          };
        })
        .filter(Boolean)
    : [];
  return {
    evidence,
    confidence: typeof raw.confidence === "number" ? raw.confidence : null,
  };
}

export class CampaignService {
  constructor(
    private readonly audit = new AuditService(),
    private readonly admission = new AdmissionControlService(),
  ) {}

  async list(
    organizationId: string,
    opts: {
      cursor?: string;
      limit: number;
      status?: string;
      search?: string;
      agentId?: string;
    },
  ) {
    const baseWhere: Prisma.CampaignWhereInput = {
      organizationId,
      deletedAt: null,
      ...(opts.status ? { status: opts.status as never } : {}),
      ...(opts.agentId ? { agentId: opts.agentId } : {}),
      ...(opts.search
        ? {
            OR: [
              { name: { contains: opts.search, mode: "insensitive" as const } },
              {
                objective: {
                  contains: opts.search,
                  mode: "insensitive" as const,
                },
              },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      db.campaign.findMany({
        where: { ...baseWhere, ...(cursorWhere(opts.cursor) ?? {}) },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: opts.limit + 1,
        include: {
          agent: { select: { id: true, name: true, status: true } },
          _count: { select: { contacts: true, calls: true } },
        },
      }),
      db.campaign.count({ where: baseWhere }),
    ]);
    return { ...paginateByCreatedAt(rows, opts.limit), total };
  }

  async get(organizationId: string, campaignId: string) {
    const campaign = await db.campaign.findFirst({
      where: { id: campaignId, organizationId, deletedAt: null },
      include: {
        agent: true,
        agentVersion: true,
        phoneNumber: true,
        _count: { select: { contacts: true, calls: true } },
      },
    });
    if (!campaign) throw new NotFoundError("Campaign");
    return campaign;
  }

  async preflight(organizationId: string, campaignId: string) {
    const campaign = await this.get(organizationId, campaignId);
    const config = getConfig();
    const organizationProvider =
      await getOrganizationTelephonyProvider(organizationId);
    const agentService = new AgentService();
    let agentReady = Boolean(
      campaign.agent?.activeVersionId && campaign.agent.status === "PUBLISHED",
    );
    let agentMessage = agentReady ? "Ready" : "Publish the selected agent";
    if (!agentReady && campaign.agent) {
      const validation = agentService.validateConfig(
        campaign.agent.draftConfig,
      );
      const purpose = agentPurposeFromConfig(campaign.agent.draftConfig);
      if (!purpose || !isOutboundCampaignAgentPurpose(purpose)) {
        agentReady = false;
        agentMessage = "Select an outbound sales-compatible agent";
      } else if (validation.valid) {
        agentReady = true;
        agentMessage = "Ready (Auto-publishes on launch)";
      } else {
        agentMessage =
          "Selected agent configuration has errors; please review and publish";
      }
    } else if (!campaign.agent) {
      agentMessage = "Select an agent for this campaign";
    }

    const phoneReady = Boolean(
      campaign.phoneNumber?.isActive &&
      campaign.phoneNumber.provider === "voicelink",
    );
    const contactCount = await db.campaignContact.count({
      where: {
        campaignId,
        contact: { callability: "callable", deletedAt: null },
      },
    });
    const providerReady =
      organizationProvider === "voicelink" ||
      (config.NODE_ENV !== "production" && organizationProvider === "mock");
    const voiceRuntimeReady =
      (config.NODE_ENV !== "production" && config.MOCK_TELEPHONY) ||
      (await isVoiceRuntimeReady(config));
    const checks = [
      {
        id: "agent",
        label: "Published agent",
        ready: agentReady,
        message: agentMessage,
      },
      {
        id: "phone",
        label: "Caller number",
        ready: phoneReady,
        message: phoneReady
          ? "Ready"
          : "Complete Calling Setup and select an activated VoiceLink number",
      },
      {
        id: "contacts",
        label: "Callable contacts",
        ready: contactCount > 0,
        message:
          contactCount > 0
            ? `${contactCount} callable contact${contactCount === 1 ? "" : "s"}`
            : "Add at least one callable contact",
      },
      {
        id: "provider",
        label: "Telephony provider",
        ready: providerReady,
        message: providerReady
          ? "Configured"
          : config.MOCK_TELEPHONY
            ? "Mock telephony is enabled"
            : `Organisation telephony provider is ${organizationProvider}`,
      },
      {
        id: "voice-runtime",
        label: "AI voice connection",
        ready: voiceRuntimeReady,
        message: voiceRuntimeReady
          ? "Reachable"
          : "AI voice runtime is not reachable; no call will be placed",
      },
    ];
    return { ready: checks.every((check) => check.ready), checks };
  }

  async create(organizationId: string, userId: string, input: unknown) {
    const data = createCampaignSchema.parse(input);

    const agent = await db.agent.findFirst({
      where: { id: data.agentId, organizationId, deletedAt: null },
    });
    if (!agent) throw new NotFoundError("Agent");
    assertOutboundCampaignAgent(agent.draftConfig);
    await assertCampaignProducts(organizationId, data.whatsappProductIds);

    if (data.phoneNumberId) {
      const phone = await db.phoneNumber.findFirst({
        where: { id: data.phoneNumberId, organizationId, isActive: true },
      });
      if (!phone) throw new NotFoundError("PhoneNumber");
    }

    const campaign = await db.$transaction(async (tx) => {
      const created = await tx.campaign.create({
        data: {
          organizationId,
          name: data.name,
          description: data.description,
          agentId: data.agentId,
          phoneNumberId: data.phoneNumberId,
          objective: data.objective,
          salesInstructions: data.salesInstructions,
          campaignInstructions: data.campaignInstructions,
          whatsappFollowUpEnabled: data.whatsappFollowUpEnabled,
          whatsappFollowUpMessage: data.whatsappFollowUpMessage,
          whatsappProductIds: data.whatsappProductIds,
          whatsappIncludeProductImages: data.whatsappIncludeProductImages,
          callingHoursStart: data.callingHoursStart,
          callingHoursEnd: data.callingHoursEnd,
          timezone: data.timezone,
          language: data.language,
          maxAttempts: data.maxAttempts,
          retryDelayMinutes: data.retryDelayMinutes,
          concurrencyLimit: data.concurrencyLimit,
          callTimeoutSeconds: data.callTimeoutSeconds,
          callbackBehavior: data.callbackBehavior,
          priority: data.priority,
          startAt: data.startAt ? new Date(data.startAt) : null,
          endAt: data.endAt ? new Date(data.endAt) : null,
          status: "DRAFT",
        },
      });

      if (data.contactIds.length) {
        await tx.campaignContact.createMany({
          data: data.contactIds.map((contactId) => ({
            campaignId: created.id,
            contactId,
          })),
          skipDuplicates: true,
        });
      }

      return created;
    });

    await this.audit.log({
      organizationId,
      actorUserId: userId,
      action: "campaign.create",
      resource: "campaign",
      resourceId: campaign.id,
    });

    return campaign;
  }

  async update(
    organizationId: string,
    userId: string,
    campaignId: string,
    input: unknown,
  ) {
    await this.get(organizationId, campaignId);

    const schema = createCampaignSchema.partial().omit({ contactIds: true });
    const data = schema.parse(input);
    if (data.whatsappProductIds)
      await assertCampaignProducts(organizationId, data.whatsappProductIds);

    if (data.agentId) {
      const agent = await db.agent.findFirst({
        where: { id: data.agentId, organizationId, deletedAt: null },
      });
      if (!agent) throw new NotFoundError("Agent");
      assertOutboundCampaignAgent(agent.draftConfig);
    }

    const updated = await db.campaign.update({
      where: { id: campaignId },
      data: {
        ...data,
        startAt:
          data.startAt === undefined
            ? undefined
            : data.startAt
              ? new Date(data.startAt)
              : null,
        endAt:
          data.endAt === undefined
            ? undefined
            : data.endAt
              ? new Date(data.endAt)
              : null,
      },
    });

    await this.audit.log({
      organizationId,
      actorUserId: userId,
      action: "campaign.update",
      resource: "campaign",
      resourceId: campaignId,
    });

    return updated;
  }

  async start(organizationId: string, userId: string, campaignId: string) {
    const campaign = await this.get(organizationId, campaignId);

    if (!campaign.agent) throw new NotFoundError("Agent");
    assertOutboundCampaignAgent(campaign.agent.draftConfig);

    if (
      !["DRAFT", "SCHEDULED", "PAUSED", "COMPLETED"].includes(campaign.status)
    ) {
      throw new ConflictError(
        `Cannot start campaign in status ${campaign.status}`,
      );
    }

    // If agent is not published yet, attempt to auto-publish if valid
    if (
      campaign.agent &&
      (!campaign.agent.activeVersionId || campaign.agent.status !== "PUBLISHED")
    ) {
      try {
        const agentSvc = new AgentService();
        await agentSvc.publish(organizationId, userId, campaign.agentId);
      } catch {
        // If validation fails, preflight below will report it cleanly
      }
    }

    // Never spend telephony credits unless the public AI WebSocket endpoint is live.
    const preflight = await this.preflight(organizationId, campaignId);
    if (!preflight.ready) {
      const failed = preflight.checks
        .filter((check) => !check.ready)
        .map((check) => `${check.label}: ${check.message}`)
        .join("; ");
      throw new ValidationError(`Campaign is not ready to start. ${failed}`);
    }

    // Always release any stuck INITIATING or scheduled retry contacts back to QUEUED
    await db.campaignContact.updateMany({
      where: {
        campaignId,
        status: { in: ["INITIATING", "RETRY_SCHEDULED"] },
      },
      data: {
        status: "QUEUED",
        nextAttemptAt: null,
      },
    });

    // If campaign is COMPLETED or all contacts have been attempted/failed, reset all non-connected contacts
    const readyCount = await db.campaignContact.count({
      where: {
        campaignId,
        status: "QUEUED",
      },
    });

    if (campaign.status === "COMPLETED" || readyCount === 0) {
      await db.campaignContact.updateMany({
        where: {
          campaignId,
          status: { notIn: ["CONNECTED"] },
        },
        data: {
          status: "QUEUED",
          attemptCount: 0,
          nextAttemptAt: null,
        },
      });
    }

    const agent = await db.agent.findFirst({
      where: { id: campaign.agentId, organizationId, deletedAt: null },
    });
    if (!agent) throw new NotFoundError("Agent");

    let version = agent.activeVersionId
      ? await db.agentVersion.findFirst({
          where: {
            id: agent.activeVersionId,
            agentId: agent.id,
            status: "ACTIVE",
          },
        })
      : null;

    // If agent has no active version or was edited into DRAFT status, auto-publish it
    if (!version || agent.status === "DRAFT") {
      try {
        const agentService = new AgentService(this.audit);
        const published = await agentService.publish(
          organizationId,
          userId,
          agent.id,
        );
        version = published.version;
      } catch (err) {
        if (!version) {
          throw new ValidationError(
            `Agent "${agent.name}" configuration is incomplete: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }

    if (!version) {
      throw new ValidationError("Published agent version not found");
    }

    const contactCount = await db.campaignContact.count({
      where: { campaignId },
    });
    if (contactCount === 0) {
      throw new ValidationError("Campaign has no contacts");
    }

    const canAdmit = await this.admission.canStartCampaign(organizationId);
    if (!canAdmit) {
      throw new ConflictError(
        "Organization at concurrent call capacity; cannot start campaign",
      );
    }

    const updated = await db.$transaction(async (tx) => {
      const next = await tx.campaign.update({
        where: { id: campaignId },
        data: {
          status: "RUNNING",
          agentVersionId: version.id,
          startAt: campaign.startAt ?? new Date(),
          endAt: null,
        },
      });

      await tx.outboxEvent.create({
        data: {
          organizationId,
          type: "campaign.started",
          payload: {
            campaignId,
            agentVersionId: version.id,
            concurrencyLimit: campaign.concurrencyLimit,
          },
        },
      });

      return next;
    });

    // Unique jobId each start — BullMQ rejects duplicate ids if a prior
    // schedule_campaign for this campaign still exists in Redis.
    await enqueueJob(
      QUEUE_NAMES.CAMPAIGN_DISPATCH,
      "schedule_campaign",
      {
        organizationId,
        campaignId,
        agentVersionId: version.id,
      },
      { jobId: `campaign-schedule-${campaignId}-${Date.now()}` },
    );

    await this.audit.log({
      organizationId,
      actorUserId: userId,
      action: "campaign.start",
      resource: "campaign",
      resourceId: campaignId,
    });

    return updated;
  }

  async pause(organizationId: string, userId: string, campaignId: string) {
    const campaign = await this.get(organizationId, campaignId);
    if (campaign.status !== "RUNNING") {
      throw new ConflictError("Only running campaigns can be paused");
    }

    const updated = await db.campaign.update({
      where: { id: campaignId },
      data: { status: "PAUSED" },
    });

    await db.outboxEvent.create({
      data: {
        organizationId,
        type: "campaign.paused",
        payload: { campaignId },
      },
    });

    await this.audit.log({
      organizationId,
      actorUserId: userId,
      action: "campaign.pause",
      resource: "campaign",
      resourceId: campaignId,
    });

    return updated;
  }

  async cancel(organizationId: string, userId: string, campaignId: string) {
    const campaign = await this.get(organizationId, campaignId);
    if (["COMPLETED", "CANCELLED"].includes(campaign.status)) {
      throw new ConflictError(`Campaign already ${campaign.status}`);
    }

    const updated = await db.campaign.update({
      where: { id: campaignId },
      data: { status: "CANCELLED" },
    });

    await db.outboxEvent.create({
      data: {
        organizationId,
        type: "campaign.cancelled",
        payload: { campaignId },
      },
    });

    await this.audit.log({
      organizationId,
      actorUserId: userId,
      action: "campaign.cancel",
      resource: "campaign",
      resourceId: campaignId,
    });

    return updated;
  }

  async addContacts(
    organizationId: string,
    userId: string,
    campaignId: string,
    contactIds: string[],
  ) {
    const campaign = await this.get(organizationId, campaignId);
    const schema = z.object({ contactIds: z.array(z.string().uuid()).min(1) });
    schema.parse({ contactIds });

    const valid = await db.contact.findMany({
      where: { organizationId, id: { in: contactIds }, deletedAt: null },
      select: { id: true },
    });

    await db.campaignContact.createMany({
      data: valid.map((c) => ({ campaignId, contactId: c.id })),
      skipDuplicates: true,
    });

    if (campaign.status === "RUNNING") {
      await enqueueJob(
        QUEUE_NAMES.CAMPAIGN_DISPATCH,
        "schedule_campaign",
        {
          organizationId,
          campaignId,
          agentVersionId: campaign.agentVersionId ?? undefined,
        },
        { jobId: `campaign-schedule-${campaignId}-${Date.now()}` },
      );
    }

    await this.audit.log({
      organizationId,
      actorUserId: userId,
      action: "campaign.add_contacts",
      resource: "campaign",
      resourceId: campaignId,
      metadata: { count: valid.length },
    });

    return { added: valid.length };
  }

  async removeContact(
    organizationId: string,
    userId: string,
    campaignId: string,
    contactId: string,
  ) {
    const campaign = await this.get(organizationId, campaignId);
    if (campaign.status === "RUNNING") {
      throw new ConflictError("Pause campaign before removing contacts");
    }

    const existing = await db.campaignContact.findFirst({
      where: { campaignId, contactId },
    });
    if (!existing) return { removed: 0 };

    if (
      ["INITIATING", "RINGING", "CONNECTED", "AI_ACTIVE"].includes(
        existing.status,
      )
    ) {
      throw new ConflictError(
        "Cannot remove a contact with an active or connected call",
      );
    }

    await db.campaignContact.delete({
      where: { id: existing.id },
    });

    await this.audit.log({
      organizationId,
      actorUserId: userId,
      action: "campaign.remove_contact",
      resource: "campaign",
      resourceId: campaignId,
      metadata: { contactId },
    });

    return { removed: 1 };
  }

  async listContacts(
    organizationId: string,
    campaignId: string,
    opts: { cursor?: string; limit: number },
  ) {
    await this.get(organizationId, campaignId);
    const rows = await db.campaignContact.findMany({
      where: {
        campaignId,
        ...(cursorWhere(opts.cursor) ?? {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: opts.limit + 1,
      include: { contact: true },
    });
    return paginateByCreatedAt(rows, opts.limit);
  }

  async report(
    organizationId: string,
    campaignId: string,
    opts: {
      cursor?: string;
      limit: number;
      outcome?: string;
      search?: string;
    },
  ) {
    const campaign = await this.get(organizationId, campaignId);
    const outcomeMatches = (row: {
      status: string;
      latestCall: ReportCall | undefined;
    }) => {
      const filter = opts.outcome?.toLowerCase();
      if (!filter || filter === "all") return true;
      const outcome =
        row.latestCall?.outcome ??
        row.latestCall?.outcomeRecord?.outcome ??
        null;
      const status = row.latestCall?.status ?? row.status;
      if (filter === "interested") {
        return [
          "INTERESTED",
          "CALLBACK_REQUESTED",
          "APPOINTMENT_BOOKED",
          "CONVERTED",
        ].includes(String(outcome));
      }
      if (filter === "not_interested") return outcome === "NOT_INTERESTED";
      if (filter === "callback") return outcome === "CALLBACK_REQUESTED";
      if (filter === "converted") return outcome === "CONVERTED";
      if (filter === "unreachable") {
        return (
          ["NO_ANSWER", "BUSY", "FAILED", "CANCELLED"].includes(
            String(status),
          ) ||
          ["NO_ANSWER", "BUSY", "WRONG_NUMBER", "FAILED"].includes(
            String(outcome),
          )
        );
      }
      if (filter === "hung_up") {
        return status === "COMPLETED" && !outcome;
      }
      return (
        String(outcome).toLowerCase() === filter ||
        String(status).toLowerCase() === filter
      );
    };

    // Outcome is a property of the latest call, not CampaignContact. Scan
    // cursor-ordered contact batches until a full matching page is collected;
    // filtering a single limited batch first silently omitted later matches.
    const rows: Array<{
      campaignContact: ReportCampaignContact;
      latestCall: ReportCall | undefined;
    }> = [];
    let scanCursor = opts.cursor;
    while (rows.length < opts.limit + 1) {
      const batch = await db.campaignContact.findMany({
        where: {
          campaignId,
          ...(cursorWhere(scanCursor) ?? {}),
          ...(opts.search
            ? {
                contact: {
                  OR: [
                    {
                      name: {
                        contains: opts.search,
                        mode: "insensitive" as const,
                      },
                    },
                    {
                      company: {
                        contains: opts.search,
                        mode: "insensitive" as const,
                      },
                    },
                    { normalizedPhone: { contains: opts.search } },
                    { rawPhone: { contains: opts.search } },
                  ],
                },
              }
            : {}),
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: Math.max(100, opts.limit + 1),
        include: { contact: true },
      });
      if (!batch.length) break;
      const batchCalls = await db.call.findMany({
        where: {
          organizationId,
          campaignId,
          contactId: { in: batch.map((row) => row.contactId) },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: {
          outcomeRecord: true,
          conversation: {
            select: {
              messages: { select: { id: true }, take: 1 },
              transcripts: { select: { id: true }, take: 1 },
            },
          },
        },
      });
      const latestByContact = new Map<string, ReportCall>();
      for (const call of batchCalls) {
        if (call.contactId && !latestByContact.has(call.contactId))
          latestByContact.set(call.contactId, call);
      }
      for (const campaignContact of batch) {
        const latestCall = latestByContact.get(campaignContact.contactId);
        if (outcomeMatches({ status: campaignContact.status, latestCall })) {
          rows.push({ campaignContact, latestCall });
          if (rows.length >= opts.limit + 1) break;
        }
      }
      if (batch.length < Math.max(100, opts.limit + 1)) break;
      const last = batch.at(-1)!;
      scanCursor = encodeCursor(last);
    }

    const latestCalls = rows
      .map((row) => row.latestCall)
      .filter((call): call is ReportCall => Boolean(call));
    const recordingCounts = latestCalls.length
      ? await db.callRecording.groupBy({
          by: ["callId"],
          where: {
            organizationId,
            callId: { in: latestCalls.map((call) => call.id) },
          },
          _count: { callId: true },
        })
      : [];
    const callsWithRecording = new Set(
      recordingCounts.map((row) => row.callId),
    );

    const page = paginateByCreatedAt(
      rows.map(({ campaignContact, latestCall }) => ({
        id: campaignContact.id,
        campaignId: campaignContact.campaignId,
        contactId: campaignContact.contactId,
        status: latestCall?.status ?? campaignContact.status,
        attemptCount: campaignContact.attemptCount,
        nextAttemptAt: campaignContact.nextAttemptAt,
        createdAt: campaignContact.createdAt,
        updatedAt: campaignContact.updatedAt,
        contact: campaignContact.contact,
        latestCall: latestCall
          ? (() => {
              const outcomeEvidence = getOutcomeEvidence(
                latestCall.outcomeRecord?.metadata,
              );
              return {
                id: latestCall.id,
                status: latestCall.status,
                outcome:
                  latestCall.outcome ??
                  latestCall.outcomeRecord?.outcome ??
                  null,
                summary: latestCall.outcomeRecord?.summary ?? null,
                sentiment: latestCall.outcomeRecord?.sentiment ?? null,
                leadStatus: latestCall.outcomeRecord?.leadStatus ?? null,
                interestLevel: latestCall.outcomeRecord?.interestLevel ?? null,
                nextAction: latestCall.outcomeRecord?.nextAction ?? null,
                durationSeconds: latestCall.durationSeconds,
                startedAt: latestCall.startedAt,
                endedAt: latestCall.endedAt,
                failureReason: latestCall.failureReason,
                evidence: outcomeEvidence.evidence,
                confidence: outcomeEvidence.confidence,
                recordingAvailable: callsWithRecording.has(latestCall.id),
                transcriptAvailable: Boolean(
                  latestCall.conversation?.messages.length ||
                  latestCall.conversation?.transcripts.length,
                ),
              };
            })()
          : null,
      })),
      opts.limit,
    );

    const latestLeadCalls = await db.call.findMany({
      where: { organizationId, campaignId, contactId: { not: null } },
      distinct: ["contactId"],
      orderBy: [{ contactId: "asc" }, { createdAt: "desc" }, { id: "desc" }],
      select: { status: true, outcome: true },
    });
    const callStats = new Map<string, number>();
    const outcomeStats = new Map<string, number>();
    for (const call of latestLeadCalls) {
      callStats.set(call.status, (callStats.get(call.status) ?? 0) + 1);
      if (call.outcome)
        outcomeStats.set(
          call.outcome,
          (outcomeStats.get(call.outcome) ?? 0) + 1,
        );
    }
    const totalLeads = await db.campaignContact.count({
      where: { campaignId },
    });

    return {
      campaign: {
        id: campaign.id,
        name: campaign.name,
        status: campaign.status,
        objective: campaign.objective,
        createdAt: campaign.createdAt,
        updatedAt: campaign.updatedAt,
      },
      stats: {
        totalLeads,
        calls: Object.fromEntries(callStats),
        outcomes: Object.fromEntries(outcomeStats),
      },
      ...page,
    };
  }

  async remove(organizationId: string, userId: string, campaignId: string) {
    const campaign = await this.get(organizationId, campaignId);
    if (campaign.status === "RUNNING") {
      throw new ConflictError("Pause or cancel campaign before deleting");
    }
    await db.campaign.update({
      where: { id: campaignId },
      data: { deletedAt: new Date() },
    });
    await this.audit.log({
      organizationId,
      actorUserId: userId,
      action: "campaign.delete",
      resource: "campaign",
      resourceId: campaignId,
    });
  }
}
