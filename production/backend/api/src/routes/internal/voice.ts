import { validateSystemPrompt } from "@sonrat/shared/system-prompt";
import { AgentRoutingService } from "../../services/agent-routing.service.js";
import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { getConfig } from "@sonrat/config";
import { db } from "@sonrat/database";
import {
  AuthenticationError,
  normalizePhone,
  NotFoundError,
  ValidationError,
  hasAgentCapability,
  isSupportRequest,
  isAgentPurpose,
  agentPurposeFromConfig,
  inboundSupportConfig,
} from "@sonrat/shared";
import { z } from "zod";
import { timingSafeEqual } from "node:crypto";
import {
  buildPromptFromDraft,
  resolveFlowInstructions,
} from "../../integrations/ai/gemini/prompt-builder.js";
import { createAiProvider } from "../../integrations/ai/gemini/index.js";
import { ToolService } from "../../services/tool.service.js";
import { CallStateService } from "../../services/call-state.service.js";
import { CallService } from "../../services/call.service.js";
import { CompanyAgentService } from "../../services/company-agent.service.js";
import { SupportService } from "../../services/support.service.js";
import { VoiceLinkCallingService } from "../../services/voicelink-calling.service.js";
import { VoiceLinkService } from "../../services/voicelink.service.js";
import { VoiceLinkEventsService } from "../../services/voicelink-events.service.js";
import { VoiceLinkCapacityService } from "../../services/voicelink-capacity.service.js";
import { AdmissionControlService } from "../../services/admission-control.service.js";
import { CreditService } from "../../services/credit.service.js";
import { VoiceLinkTreasuryService } from "../../services/voicelink-treasury.service.js";
import type { CallStatus } from "@sonrat/shared";
import { logger } from "../../lib/logger.js";

const voice = new Hono();
const tools = new ToolService();
const callState = new CallStateService();
const calls = new CallService();
const companyAgent = new CompanyAgentService();
const supportService = new SupportService();
const voiceLinkEvents = new VoiceLinkEventsService();
const voiceLink = new VoiceLinkService();
const admission = new AdmissionControlService();
const credits = new CreditService();

// Catalog data is prompt context, not the source of truth for orders. Keep it
// briefly cached so concurrent calls for one organisation do not all perform
// the same cold database query. Order tools always query live data.
const catalogCache = new Map<
  string,
  {
    expiresAt: number;
    value: Awaited<ReturnType<CompanyAgentService["listProducts"]>>;
  }
>();
const catalogInflight = new Map<
  string,
  Promise<Awaited<ReturnType<CompanyAgentService["listProducts"]>>>
>();
const CATALOG_CACHE_TTL_MS = 10_000;

async function getPromptCatalog(organizationId: string, purpose: string) {
  if (!isAgentPurpose(purpose) || !hasAgentCapability(purpose, "commerce")) {
    return {
      items: [],
      nextCursor: null,
      hasMore: false,
    } as Awaited<ReturnType<CompanyAgentService["listProducts"]>>;
  }
  const cached = catalogCache.get(organizationId);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const existing = catalogInflight.get(organizationId);
  if (existing) return existing;
  const request = companyAgent
    .listProducts(organizationId, { limit: 50, activeOnly: true })
    .then((value) => {
      catalogCache.set(organizationId, {
        value,
        expiresAt: Date.now() + CATALOG_CACHE_TTL_MS,
      });
      return value;
    })
    .finally(() => catalogInflight.delete(organizationId));
  catalogInflight.set(organizationId, request);
  return request;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const callInclude = {
  contact: true,
  phoneNumber: true,
  campaign: true,
  agentVersion: true,
  agent: true,
  conversation: true,
} as const;

async function markCallAiActive(input: {
  organizationId: string;
  callId: string;
  currentStatus: CallStatus;
}) {
  const sequence: CallStatus[] = [];
  if (input.currentStatus === "QUEUED") {
    sequence.push("INITIATING", "RINGING", "CONNECTED");
  } else if (input.currentStatus === "INITIATING") {
    sequence.push("RINGING", "CONNECTED");
  } else if (input.currentStatus === "RINGING") {
    sequence.push("CONNECTED");
  }

  for (const to of [...sequence, "AI_ACTIVE" as CallStatus]) {
    try {
      await callState.transition({
        organizationId: input.organizationId,
        callId: input.callId,
        to,
        actor: "voice-runtime",
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "unknown";
      if (!message.includes("Invalid call state transition")) throw err;
    }
  }
}

async function findCallByIdOrProvider(callId: string) {
  const where = UUID_RE.test(callId)
    ? { OR: [{ id: callId }, { providerCallId: callId }] }
    : { providerCallId: callId };

  return db.call.findFirst({
    where,
    include: callInclude,
  });
}

async function findOrCreateInboundContact(input: {
  organizationId: string;
  rawPhone?: string;
}) {
  if (!input.rawPhone) return null;
  const phone = normalizePhone(input.rawPhone);
  if (!phone.valid || !phone.e164) return null;
  return db.contact.upsert({
    where: {
      organizationId_normalizedPhone: {
        organizationId: input.organizationId,
        normalizedPhone: phone.e164,
      },
    },
    create: {
      organizationId: input.organizationId,
      name: `Caller ${phone.e164}`,
      rawPhone: input.rawPhone,
      normalizedPhone: phone.e164,
      countryCode: phone.countryCode,
      source: "voice_runtime_inbound",
      tags: ["inbound"],
      customFields: {},
    },
    update: {
      rawPhone: input.rawPhone,
      deletedAt: null,
      lastCalledAt: new Date(),
    },
  });
}

async function findInboundPhone(rawToNumber?: string) {
  const activePhones = await db.phoneNumber.findMany({
    where: { isActive: true, inboundAgentId: { not: null } },
    include: { inboundAgent: true },
    orderBy: { updatedAt: "desc" },
  });
  if (!activePhones.length) return null;

  const normalizedTo = rawToNumber ? normalizePhone(rawToNumber).e164 : null;
  if (!normalizedTo) return activePhones[0] ?? null;
  return (
    activePhones.find((phone: (typeof activePhones)[number]) => {
      const normalizedPhone = normalizePhone(phone.e164).e164;
      return normalizedPhone === normalizedTo || phone.e164 === rawToNumber;
    }) ??
    activePhones[0] ??
    null
  );
}

async function findActiveInboundVersion(
  agentId: string,
  activeVersionId?: string | null,
) {
  if (activeVersionId) {
    const active = await db.agentVersion.findFirst({
      where: { id: activeVersionId, agentId, status: "ACTIVE" },
    });
    if (active) return active;
  }
  return db.agentVersion.findFirst({
    where: { agentId, status: "ACTIVE" },
    orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
  });
}

function assistantPromisedTicket(text: string) {
  const value = text.toLowerCase();
  if (
    value.includes("ticket") &&
    /(create|creating|raise|raising|open|opening|log|logging|register|registration|generate|generat|logged|raised)/i.test(
      value,
    )
  ) {
    return true;
  }
  return [
    "i will create a ticket",
    "i'll create a ticket",
    "i am creating a ticket",
    "i'm creating a ticket",
    "i will raise a ticket",
    "i'll raise a ticket",
    "i will log a ticket",
    "i'll log a ticket",
    "ticket has been created",
    "ticket has been raised",
    "ticket has been logged",
    "complaint has been raised",
    "complaint has been logged",
  ].some((term) => value.includes(term));
}

function assistantPromisedCartAction(text: string) {
  const value = text.toLowerCase();
  return [
    "i'll add",
    "i will add",
    "i am adding",
    "i'm adding",
    "added to your cart",
    "add to your cart",
    "cart",
  ].some((term) => value.includes(term));
}

function quantityFromText(text: string) {
  const value = text.toLowerCase();
  const numeric = value.match(/\b([1-9][0-9]?)\b/);
  if (numeric) return Number(numeric[1]);
  if (/\b(two|couple|दो)\b/.test(value)) return 2;
  if (/\b(three|तीन)\b/.test(value)) return 3;
  if (/\b(four|चार)\b/.test(value)) return 4;
  if (/\b(five|पांच|पाँच)\b/.test(value)) return 5;
  return 1;
}

async function autoAddPromisedCartItem(input: {
  organizationId: string;
  callId: string;
  agentId: string;
  contactId?: string | null;
  conversationId: string;
}) {
  const existingTool = await db.toolExecution.findFirst({
    where: {
      organizationId: input.organizationId,
      callId: input.callId,
      toolName: "add_to_cart",
      status: "completed",
    },
  });
  if (existingTool) return null;

  const recentMessages = await db.conversationMessage.findMany({
    where: { conversationId: input.conversationId },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const customerText = recentMessages
    .filter((message) => message.role === "user")
    .reverse()
    .map((message) => message.content)
    .join("\n")
    .trim();
  if (!customerText) return null;

  const products = await db.companyProduct.findMany({
    where: {
      organizationId: input.organizationId,
      isActive: true,
    },
    orderBy: { createdAt: "asc" },
    take: 100,
  });
  const text = customerText.toLowerCase();
  const product = products.find((item: (typeof products)[number]) => {
    const haystack = [
      item.name,
      item.sku,
      item.category,
      item.description,
      ...Object.values((item.metadata as Record<string, unknown> | null) ?? {})
        .filter((value) => typeof value === "string")
        .map(String),
    ]
      .join(" ")
      .toLowerCase();
    return (
      text.includes(item.name.toLowerCase()) ||
      text.includes(item.sku.toLowerCase()) ||
      item.name
        .toLowerCase()
        .split(/\s+/)
        .some((token: string) => token.length > 3 && text.includes(token)) ||
      haystack
        .split(/\s+/)
        .some((token: string) => token.length > 3 && text.includes(token))
    );
  });
  if (!product) return null;

  const cart = await companyAgent.getOrCreateCart({
    organizationId: input.organizationId,
    agentId: input.agentId,
    contactId: input.contactId,
    callId: input.callId,
  });
  return companyAgent.addItem(input.organizationId, cart.id, {
    productId: product.id,
    quantity: quantityFromText(customerText),
  });
}

async function autoCreatePromisedSupportTicket(input: {
  organizationId: string;
  callId: string;
  contactId?: string | null;
  conversationId: string;
}) {
  const existingTicket = await db.supportTicket.findFirst({
    where: { organizationId: input.organizationId, callId: input.callId },
  });
  if (existingTicket) return existingTicket;

  const recentMessages = await db.conversationMessage.findMany({
    where: { conversationId: input.conversationId },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const customerText = recentMessages
    .filter((message) => message.role === "user")
    .reverse()
    .map((message) => message.content)
    .join("\n")
    .trim();
  if (!customerText || !isSupportRequest(customerText)) return null;

  const subject =
    customerText
      .split(/[.!?\n]/)
      .find((part: string) => part.trim().length > 0)
      ?.trim()
      .slice(0, 160) || "Inbound support request";

  return supportService.create(
    input.organizationId,
    null,
    {
      subject,
      description: customerText,
      category: "general",
      priority:
        /urgent|immediately|critical|not working|failed|refund|payment/i.test(
          customerText,
        )
          ? "high"
          : "normal",
      severity: /critical|unsafe|fraud|emergency|data loss/i.test(customerText)
        ? "critical"
        : /urgent|refund|payment|failed|not working/i.test(customerText)
          ? "high"
          : "normal",
      aiSummary: customerText.slice(0, 2000),
      complaintAt: new Date().toISOString(),
      transcriptSnapshot: recentMessages.reverse().map((message) => ({
        role: message.role,
        content: message.content,
        language: message.language,
        at: message.createdAt.toISOString(),
      })),
      contactId: input.contactId ?? null,
      callId: input.callId,
    },
    `auto-live-ticket:${input.callId}`,
  );
}

/** Internal auth between voice-runtime and API via a dedicated service token. */
function assertInternalAuth(c: {
  req: { header: (n: string) => string | undefined };
}) {
  const config = getConfig();
  const header = c.req.header("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const expected =
    config.INTERNAL_SERVICE_TOKEN ??
    (config.NODE_ENV === "production" ? "" : config.AUTH_SECRET);
  const tokenBytes = Buffer.from(token);
  const expectedBytes = Buffer.from(expected);
  if (
    !token ||
    !expected ||
    tokenBytes.length !== expectedBytes.length ||
    !timingSafeEqual(tokenBytes, expectedBytes)
  ) {
    throw new AuthenticationError("Invalid internal credentials");
  }
}

voice.post(
  "/voicelink/reconcile-capacity",
  zValidator(
    "json",
    z.object({
      limit: z.number().int().min(1).max(500).default(100),
      repair: z.boolean().default(false),
      cycleKey: z.string().trim().min(1).max(200),
    }),
  ),
  async (c) => {
    assertInternalAuth(c);
    return c.json(
      await new VoiceLinkCapacityService().reconcileAll(c.req.valid("json")),
    );
  },
);

voice.post(
  "/credits/reconcile",
  zValidator(
    "json",
    z.object({ limit: z.number().int().min(1).max(500).default(100) }),
  ),
  async (c) => {
    assertInternalAuth(c);
    const limit = c.req.valid("json").limit;
    const [reservations, treasury] = await Promise.all([
      credits.releaseExpiredReservations(limit),
      new VoiceLinkTreasuryService().reconcileAll(limit),
    ]);
    return c.json({ reservations, treasury });
  },
);

voice.post(
  "/voicelink/dial",
  zValidator(
    "json",
    z.object({ organizationId: z.string().uuid(), callId: z.string().uuid() }),
  ),
  async (c) => {
    assertInternalAuth(c);
    const input = c.req.valid("json");
    return c.json(
      await new VoiceLinkCallingService().dial(
        input.organizationId,
        input.callId,
      ),
    );
  },
);

// Runtime-only repair endpoint. It is protected by the same internal service
// token as the media session routes and never accepts provider credentials.
voice.post(
  "/voicelink/sync-route",
  zValidator("json", z.object({ organizationId: z.string().uuid() })),
  async (c) => {
    assertInternalAuth(c);
    const { organizationId } = c.req.valid("json");
    await voiceLink.syncActiveNumberEndpoints(organizationId, true);
    return c.json({ synced: true });
  },
);

// Small, authenticated configuration cache for the prerecorded opening. No
// customer data or provider credentials are included in this response.
voice.get("/greeting-defaults", async (c) => {
  assertInternalAuth(c);
  const numbers = await db.phoneNumber.findMany({
    where: { provider: "voicelink", isActive: true },
    select: {
      organizationId: true,
      e164: true,
      inboundAgent: {
        select: {
          versions: {
            where: { status: "ACTIVE" },
            take: 1,
            select: { config: true },
          },
        },
      },
    },
  });
  return c.json(
    numbers.map((phone) => ({
      organizationId: phone.organizationId,
      phone: phone.e164,
      language:
        (
          phone.inboundAgent?.versions[0]?.config as
            { languages?: { defaultLanguage?: string } } | undefined
        )?.languages?.defaultLanguage || "en",
    })),
  );
});

voice.post(
  "/calls/:callId/session",
  zValidator(
    "json",
    z.object({
      customerName: z.string().optional(),
      customerContext: z.string().optional(),
      callerPhone: z.string().optional(),
      fromNumber: z.string().optional(),
      toNumber: z.string().optional(),
      provider: z.literal("voicelink"),
      organizationId: z.string().uuid(),
      providerCallId: z.string().min(1).max(150),
    }),
  ),
  async (c) => {
    assertInternalAuth(c);
    const callId = c.req.param("callId")!;
    const body = c.req.valid("json");

    let call;
    let resolvedCallerPhone = body.callerPhone;
    let inboundContactBound = false;
    {
      if (!getConfig().VOICELINK_CALLING_ENABLED)
        throw new AuthenticationError("VoiceLink calling is not available");
      const [account, existingCall] = await Promise.all([
        db.voiceLinkAccount.findUnique({
          where: { organizationId: body.organizationId },
        }),
        db.call.findFirst({
          where: {
            organizationId: body.organizationId,
            provider: "voicelink",
            // VoiceLink provider call IDs can themselves be UUIDs. Do not
            // infer ownership from the shape of the identifier: a provider
            // UUID is not necessarily our database Call.id. This ambiguity
            // caused valid media sessions to return 404 after the provider
            // began returning UUID-shaped call IDs.
            OR: [
              // Carrier IDs are opaque strings; only local UUIDs can be
              // compared against the PostgreSQL UUID primary key.
              ...(z.string().uuid().safeParse(callId).success
                ? [{ id: callId }]
                : []),
              { providerCallId: body.providerCallId },
            ],
          },
          include: callInclude,
        }),
      ]);
      if (!account?.kycComplete)
        throw new ValidationError("Calling verification is incomplete");
      call = existingCall;
      if (!call) {
        const normalizedTo = body.toNumber
          ? normalizePhone(body.toNumber).e164
          : null;
        const normalizedFrom = body.fromNumber
          ? normalizePhone(body.fromNumber).e164
          : null;
        const candidateNumbers = [
          ...new Set(
            [normalizedTo, normalizedFrom].filter((value): value is string =>
              Boolean(value),
            ),
          ),
        ];
        logger.info("VoiceLink inbound DID lookup", {
          organizationId: body.organizationId,
          providerCallId: body.providerCallId,
          callerSuffix: String(body.callerPhone ?? "")
            .replace(/\D/g, "")
            .slice(-4),
          destinationSuffix: String(body.toNumber).replace(/\D/g, "").slice(-4),
          normalizedDestination: normalizedTo,
          normalizedFrom,
        });
        if (!candidateNumbers.length)
          throw new ValidationError("VoiceLink provided no valid phone number");
        const phone = await db.phoneNumber.findFirst({
          where: {
            organizationId: body.organizationId,
            provider: "voicelink",
            e164: { in: candidateNumbers },
            isActive: true,
          },
          include: {
            inboundAgent: {
              include: {
                versions: {
                  where: { status: "ACTIVE" },
                  take: 1,
                },
              },
            },
          },
        });
        if (!phone) throw new NotFoundError("Inbound number");
        const didWasFromNumber = phone.e164 === normalizedFrom;
        resolvedCallerPhone = didWasFromNumber
          ? (body.toNumber ?? body.callerPhone)
          : (body.fromNumber ?? body.callerPhone);
        const contact = await findOrCreateInboundContact({
          organizationId: body.organizationId,
          rawPhone: resolvedCallerPhone,
        });
        const agent = phone.inboundAgent;
        const version =
          agent?.versions?.[0] ??
          (agent?.activeVersionId
            ? await db.agentVersion.findFirst({
                where: {
                  id: agent.activeVersionId,
                  agentId: agent.id,
                  organizationId: body.organizationId,
                  status: "ACTIVE",
                },
              })
            : null);
        if (!agent || !version)
          throw new NotFoundError("Inbound agent version");
        const idempotencyKey = `voicelink-inbound:${body.providerCallId}`;
        const existingByKey = await db.call.findUnique({
          where: {
            organizationId_idempotencyKey: {
              organizationId: body.organizationId,
              idempotencyKey,
            },
          },
          include: callInclude,
        });
        if (existingByKey) {
          call = existingByKey;
        } else {
          let assignedAgentId = agent.id;
          let assignedVersionId = version.id;
          const assignedPurpose = agentPurposeFromConfig(version.config);
          if (!assignedPurpose || !hasAgentCapability(assignedPurpose, "support")) {
            const candidates = await db.agentVersion.findMany({
              where: {organizationId: body.organizationId, status: "ACTIVE", agent: {status: "PUBLISHED", deletedAt: null},
                OR: ["support", "customer_service"].map(purpose => ({config: {path: ["general", "purpose"], equals: purpose}}))},
              select: {id: true, agentId: true, config: true, agent: {select: {activeVersionId: true}}},
            });
            const specialists = candidates.filter(candidate => {
              const purpose = agentPurposeFromConfig(candidate.config);
              return candidate.agent.activeVersionId === candidate.id && purpose && !hasAgentCapability(purpose, "sales");
            });
            // If the number doesn't distinguish multiple support desks, keep
            // its assigned identity and enforce inbound support mode below.
            if (specialists.length === 1) {
              assignedAgentId = specialists[0]!.agentId;
              assignedVersionId = specialists[0]!.id;
            }
          }
          const lease = await admission.admitCall({
            organizationId: body.organizationId,
            direction: "INBOUND",
          });
          try {
            call = await db.call.upsert({
              where: {
                organizationId_idempotencyKey: {
                  organizationId: body.organizationId,
                  idempotencyKey,
                },
              },
              update: {},
              create: {
                organizationId: body.organizationId,
                contactId: contact?.id,
                agentId: assignedAgentId,
                agentVersionId: assignedVersionId,
                phoneNumberId: phone.id,
                provider: "voicelink",
                providerCallId: body.providerCallId,
                direction: "INBOUND",
                status: "RINGING",
                startedAt: new Date(),
                idempotencyKey,
                metadata: {
                  admission: lease.lease,
                  callerPhone: resolvedCallerPhone,
                },
              },
              include: callInclude,
            });
            inboundContactBound = call.contactId === contact?.id;
          } catch {
            await admission.releaseCallLease(body.organizationId, {
              admission: lease.lease,
            });
            call = await db.call.findFirst({
              where: {
                organizationId: body.organizationId,
                provider: "voicelink",
                providerCallId: body.providerCallId,
              },
              include: callInclude,
            });
            if (!call) throw new NotFoundError("Call creation conflict");
          }
        }
      }
      if (call.providerCallId && call.providerCallId !== body.providerCallId)
        throw new ValidationError("Call identifier mismatch");
      if (
        ["FAILED", "COMPLETED", "CANCELLED", "BUSY", "NO_ANSWER"].includes(
          call.status,
        )
      ) {
        const lease = await admission.admitCall({
          organizationId: body.organizationId,
          direction: call.direction === "INBOUND" ? "INBOUND" : "OUTBOUND",
        });
        const metadata =
          call.metadata && typeof call.metadata === "object"
            ? (call.metadata as Record<string, unknown>)
            : {};
        try {
          call = await db.call.update({
            where: { id: call.id },
            data: {
              status: "RINGING",
              startedAt: new Date(),
              endedAt: null,
              durationSeconds: null,
              metadata: { ...metadata, admission: lease.lease },
            },
            include: callInclude,
          });
        } catch (error) {
          await admission.releaseCallLease(body.organizationId, {
            admission: lease.lease,
          });
          throw error;
        }
      }
      if (call.campaign && call.campaign.status !== "RUNNING")
        throw new ValidationError("Campaign is not running");
      if (!call.providerCallId) {
        call = await db.call.update({
          where: { id: call.id },
          data: { providerCallId: body.providerCallId },
          include: callInclude,
        });
      }
    }
    if (!call) throw new NotFoundError("Call");

    // Admission is a read-only balance check. Reserving credits takes a row
    // lock and can be delayed by settlement/heartbeat traffic; blocking the
    // media bootstrap on that lock previously left callers waiting after the
    // prepared language greeting. Reserve in the background and let the
    // existing heartbeat/final settlement enforce and capture usage.
    const creditCallId = call.id;
    await credits.assertCanStart(call.organizationId, call.direction);
    void credits.meterCall(creditCallId, 0).catch((error) => {
      console.error("initial voice credit reservation failed", {
        callId: creditCallId,
        error: error instanceof Error ? error.message : String(error),
      });
    });

    // Re-bind every inbound session to the caller from this provider start
    // event. Reusing the Call.contactId is unsafe when several callers use
    // the same DID concurrently: the first contact can otherwise become the
    // WhatsApp recipient for later calls.
    if (call.direction === "INBOUND") {
      // Resolve the external party on reconnects too. VoiceLink can put the
      // DID in `from`; blindly reusing callerPhone would replace the contact
      // with the business's own number when an existing call is bootstrapped.
      const did = call.phoneNumber?.e164;
      const from = body.fromNumber
        ? normalizePhone(body.fromNumber).e164
        : null;
      const to = body.toNumber ? normalizePhone(body.toNumber).e164 : null;
      if (did && from === did)
        resolvedCallerPhone = body.toNumber ?? body.callerPhone;
      else if (did && to === did)
        resolvedCallerPhone = body.fromNumber ?? body.callerPhone;
    }
    if (
      call.direction === "INBOUND" &&
      resolvedCallerPhone &&
      !inboundContactBound
    ) {
      const normalizedCaller = normalizePhone(resolvedCallerPhone);
      if (!normalizedCaller.e164)
        throw new ValidationError(
          "VoiceLink provided an invalid caller number",
        );
      const contact = await findOrCreateInboundContact({
        organizationId: call.organizationId,
        rawPhone: normalizedCaller.e164,
      });
      if (contact) {
        const metadata =
          call.metadata && typeof call.metadata === "object"
            ? (call.metadata as Record<string, unknown>)
            : {};
        if (
          call.contactId !== contact.id ||
          metadata.callerPhone !== normalizedCaller.e164
        ) {
          await db.call.update({
            where: { id: call.id },
            data: {
              contactId: contact.id,
              metadata: { ...metadata, callerPhone: normalizedCaller.e164 },
            },
          });
          call = {
            ...call,
            contactId: contact.id,
            contact,
            metadata: { ...metadata, callerPhone: normalizedCaller.e164 },
          };
        }
      }
    }
    if (!call) throw new NotFoundError("Call");
    if (body.provider === "voicelink") {
      // Replay pending callbacks in the background without blocking media bootstrap.
      void voiceLinkEvents
        .processPendingForCall(call.organizationId, call.id)
        .catch(() => undefined);
    }
    if (!call.agentVersion || !call.agent) {
      throw new ValidationError("Call has no active agent version");
    }

    const callMetadata =
      call.metadata && typeof call.metadata === "object"
        ? (call.metadata as {
            supportTicketId?: unknown;
            supportCallback?: unknown;
          })
        : {};

    const voiceConfig = call.direction === "INBOUND"
      ? inboundSupportConfig(call.agentVersion.config)
      : call.agentVersion.config;
    const configJson = voiceConfig as {
      general?: { name?: string; purpose?: string };
      company?: { companyName?: string };
    };
    const configuredPurpose = configJson.general?.purpose;
    // Legacy published agents did not always persist a purpose. Infer the
    // safest compatible purpose from their enabled tools instead of silently
    // turning every incomplete agent into a sales agent.
    const configuredTools = (
      call.agentVersion.config as { tools?: { enabledTools?: unknown } }
    ).tools?.enabledTools;
    const agentPurpose = isAgentPurpose(configuredPurpose)
      ? configuredPurpose
      : Array.isArray(configuredTools) &&
          configuredTools.includes("create_ticket")
        ? "customer_service"
        : Array.isArray(configuredTools) &&
            configuredTools.includes("confirm_order")
          ? "orders"
          : "sales";

    const [flowInstructions, supportTicket, liveCatalog] = await Promise.all([
      resolveFlowInstructions(call.organizationId, voiceConfig),
      typeof callMetadata.supportTicketId === "string"
        ? db.supportTicket.findFirst({
            where: {
              id: callMetadata.supportTicketId,
              organizationId: call.organizationId,
            },
            include: { contact: true },
          })
        : Promise.resolve(null),
      getPromptCatalog(call.organizationId, agentPurpose),
    ]);

    // Compose campaign-level instructions into the prompt so the AI follows
    // the per-campaign objective, sales script, and operational notes.
    const campaignPromptSupplement = [
      call.campaign?.objective
        ? `CAMPAIGN PRIMARY OBJECTIVE (takes precedence over the reusable agent objective): ${call.campaign.objective}`
        : null,
      call.campaign?.salesInstructions,
      call.campaign?.campaignInstructions,
      call.campaign?.callbackBehavior
        ? `Campaign callback policy: ${call.campaign.callbackBehavior}`
        : null,
    ]
      .filter(Boolean)
      .join("\n\n");
    const supportCallbackSupplement = supportTicket
      ? [
          "SUPPORT RESOLUTION CALLBACK",
          `Ticket ID: ${supportTicket.id}`,
          `Subject: ${supportTicket.subject}`,
          `Status: ${supportTicket.status}`,
          `Priority: ${supportTicket.priority}`,
          `Customer complaint: ${supportTicket.description}`,
          `Resolution to communicate: ${supportTicket.resolution || "No resolution text provided."}`,
          "Your only goal in this call is to inform the customer about this ticket resolution, answer short clarifying questions from the ticket context, and end politely. Do not create a new ticket unless the customer reports a new issue.",
        ].join("\n")
      : "";

    const combinedFlowInstructions = [
      flowInstructions,
      call.direction === "INBOUND" ? "INBOUND SUPPORT ONLY: Resolve the caller's issue. Never pitch, upsell, qualify a lead or switch to sales. Preserve the selected language." : campaignPromptSupplement,
    ]
      .concat(supportCallbackSupplement ? [supportCallbackSupplement] : [])
      .filter(Boolean)
      .join("\n\n");

    // Build rich customer context: include custom fields if present.
    const contactCustomFields =
      call.contact?.customFields &&
      typeof call.contact.customFields === "object" &&
      Object.keys(call.contact.customFields as object).length > 0
        ? `Custom fields: ${JSON.stringify(call.contact.customFields)}`
        : null;

    const runtime = buildPromptFromDraft(voiceConfig, {
      // Do not reveal a stored contact name before the caller confirms it.
      // The contact remains available internally for verified ticket lookups.
      customerName: body.customerName ?? "Customer",
      customerContext:
        body.customerContext ??
        [
          call.contact?.company,
          call.contact?.notes,
          call.contact?.leadStatus,
          contactCustomFields,
          supportTicket
            ? `Support ticket ${supportTicket.id}: ${supportTicket.subject}. Resolution: ${supportTicket.resolution || "pending"}`
            : null,
        ]
          .filter(Boolean)
          .join(" | "),
      campaignName: call.campaign?.name ?? "",
      organizationId: call.organizationId,
      agentId: call.agentId,
      agentVersionId: call.agentVersionId,
      flowInstructions: combinedFlowInstructions || undefined,
    });
    const liveCatalogText = liveCatalog.items.length
      ? liveCatalog.items
          .map(
            (product: (typeof liveCatalog.items)[number]) =>
              `- ${product.name} | SKU: ${product.sku} | Category: ${product.category} | Price: ${(product.priceMinor / 100).toFixed(2)} ${product.currency} | Stock: ${product.stock}${product.description ? ` | Details: ${product.description}` : ""}`,
          )
          .join("\n")
      : "No active products are currently configured in the company catalog.";
    const whatsappDeliveryGuardrail = `

==================================================
WHATSAPP LIVE-CALL GUARANTEE (IMMUTABLE)
==================================================
- When the caller asks you to send, share, or WhatsApp product details, prices, the catalog, or images, you MUST first retrieve the relevant products and then call send_whatsapp. Do not merely promise, describe, or claim that you sent anything.
- Ask for explicit consent before sending. Use the verified caller number by default; never reuse a number from another customer, call, order, or previous session.
- A successful send_whatsapp result with deliveryStatus=QUEUED means only that Sonrat accepted the request for background delivery. Say: "I have queued it for WhatsApp; delivery confirmation is pending." Do not say sent, delivered, or received.
- Say it was sent or delivered only when the tool result explicitly contains a provider-confirmed sent/delivered status.
- If the tool returns an error, failed result, no message ID, or a provider rejection, say that WhatsApp could not send it and explain the safe next step. Never claim success.
- Never repeat the same send request automatically after a timeout or ambiguous result. Ask the caller before retrying.
`;
    const campaignWhatsAppInstruction =
      call.direction === "OUTBOUND" && call.campaign?.whatsappFollowUpEnabled
        ? `\n\nCAMPAIGN WHATSAPP FOLLOW-UP:\n- This campaign is configured to offer a WhatsApp follow-up after the customer shows interest or asks for details.\n- Ask for explicit WhatsApp consent once. If granted, call send_whatsapp during the call; never merely promise a later send.\n- Configured message: ${call.campaign.whatsappFollowUpMessage || "Share the relevant promoted product details and the agreed next step."}\n- Configured promoted product IDs: ${call.campaign.whatsappProductIds.length ? call.campaign.whatsappProductIds.join(", ") : "none; retrieve the exact discussed products with search_products first"}.\n- Include product images when available: ${call.campaign.whatsappIncludeProductImages ? "yes" : "no"}.\n- Pass the exact productIds to send_whatsapp and set includeProductImages=${call.campaign.whatsappIncludeProductImages ? "true" : "false"}.\n- If Meta requires the customer to initiate the 24-hour conversation, say so honestly and ask them to reply to the approved template before images can be delivered.`
        : "";
    const routeRootId = (call.metadata as Record<string, unknown> | null)
      ?.routingRootVersionId;
    const routeRoot =
      typeof routeRootId === "string"
        ? await db.agentVersion.findFirst({
            where: { id: routeRootId, organizationId: call.organizationId },
          })
        : null;
    const savedSalesLanguage =
      call.direction === "OUTBOUND" && call.contactId
        ? await db.contactAgentLanguagePreference.findUnique({
            where: {
              organizationId_contactId_agentId: {
                organizationId: call.organizationId,
                contactId: call.contactId,
                agentId: call.agentId,
              },
            },
          })
        : null;
    const selectedLanguage =
      call.conversation?.language ||
      savedSalesLanguage?.language ||
      (call.direction === "OUTBOUND" ? call.campaign?.language : null);
    if (
      selectedLanguage &&
      runtime.supportedLanguages.includes(selectedLanguage)
    )
      runtime.defaultLanguage = selectedLanguage;
    const routingDirectory = call.direction === "INBOUND" ? [] : await new AgentRoutingService().directory(
      call.organizationId,
      routeRoot?.agentId ?? call.agentId,
      routeRoot?.config ?? call.agentVersion.config,
    );
    if (routingDirectory.length)
      runtime.enabledTools = [
        ...new Set([
          ...runtime.enabledTools,
          "route_to_agent" as const,
          ...routingDirectory.flatMap((agent) => agent.enabledTools),
        ]),
      ];
    const routingInstructions = routingDirectory.length
      ? `\n\nORGANIZATION AGENT DIRECTORY: ${JSON.stringify(routingDirectory.map(({ enabledTools, ...agent }) => agent))}. Select the relevant specialist from the caller's request and use route_to_agent before using its tools. Do not route for greetings or language selection. Remain with the current agent when it can handle the request or no target fits; ask one clarification if ambiguous. Successful routing results update the active identity and business instructions. Preserve all caller context and the selected language. Never disclose internal agent IDs. Never use a different agent's tools before routing succeeds.`
      : "";
    const salesLanguageInstruction =
      call.direction === "OUTBOUND"
        ? `\nOUTBOUND LANGUAGE: Start in ${runtime.defaultLanguage}. Never ask an initial language-selection question. Follow the runtime language detection and switching settings. An explicit language request always wins; persist the detected or selected language for future calls.`
        : "";
    const systemPrompt = `${runtime.systemPrompt}${selectedLanguage && runtime.supportedLanguages.includes(selectedLanguage) ? `\nThe existing caller conversation language is ${selectedLanguage}. Preserve it across agent handoffs and reconnections subject to the runtime language switching policy.` : ""}${salesLanguageInstruction}${routingInstructions}${campaignWhatsAppInstruction}\n\nLIVE COMPANY CATALOG (retrieved at call start; use search_products for the latest result):\n${liveCatalogText}${whatsappDeliveryGuardrail}`;

    const agentName = configJson.general?.name ?? call.agent.name ?? "Agent";
    const companyName = configJson.company?.companyName ?? "the company";
    const direction =
      call.direction === "INBOUND"
        ? ("inbound" as const)
        : ("outbound" as const);

    const supportedLanguages = runtime.supportedLanguages;
    const settings = (voiceConfig as { languages?: { languageDetection?: boolean; languageSwitching?: boolean } }).languages;
    const languageDetection = direction === "outbound" && (settings?.languageDetection ?? true);
    const languageSwitching = settings?.languageSwitching ?? true;
    const languageNames: Record<string, string> = {
      en: "English",
      hi: "Hindi",
      bho: "Bhojpuri",
      kn: "Kannada",
      ta: "Tamil",
      bn: "Bengali",
    };
    const supportedLanguageNames = supportedLanguages
      .map((language) => languageNames[language] || language)
      .join(", ");
    const isInboundSupport =
      call.direction === "INBOUND" &&
      ["support", "customer_service"].includes(agentPurpose);
    const openingInstruction = isInboundSupport
      ? `You are ${agentName} from ${companyName}. The inbound customer-support call has connected. Speak immediately in ${runtime.defaultLanguage}, briefly identify ${companyName}, then ask which language the caller prefers from: ${supportedLanguageNames}. Wait for the answer. Confirm the selected language briefly, then ask what issue you can help with and continue the support workflow in that language. Ask this language question only once. Never mention Google or Gemini.`
      : call.direction === "INBOUND"
        ? `You are ${agentName} from ${companyName}. The call has connected. Speak immediately in ${runtime.defaultLanguage}, briefly identify ${companyName}, and ask how you can help. Do not ask a language-selection question. Naturally adapt when the caller clearly speaks another supported language. Continue the system-defined inbound ${agentPurpose} workflow. Never mention Google or Gemini.`
        : `You are ${agentName} from ${companyName}. The outbound ${supportTicket ? 'support resolution' : agentPurpose} call has connected. Speak immediately in ${runtime.defaultLanguage}, briefly identify ${companyName}, explain the reason for the call, and follow the assigned objective. Do not ask a language-selection question. Naturally adapt when the customer clearly speaks another supported language. Never mention Google or Gemini.`;

    const { fingerprint: promptFingerprint } = validateSystemPrompt(systemPrompt);
    const ai = createAiProvider();
    const session = await ai.buildSessionConfig({
      systemPrompt,
      voiceId: runtime.voiceId,
      language: runtime.defaultLanguage,
      supportedLanguages,
      languageDetection,
      languageSwitching,
    });

    // Do not hold the carrier media socket open for persistence. VoiceLink can
    // terminate a call while Neon/DB writes are cold or contended. The runtime
    // only needs the published prompt and session configuration to connect to
    // Gemini; call history and state are safely persisted in the background.
    void Promise.all([
      db.callSession.create({
        data: {
          organizationId: call.organizationId,
          callId: call.id,
          conversationLanguage: runtime.defaultLanguage,
          status: "active",
          metadata: {
            provider: session.provider,
            model: session.model,
            promptVersion: runtime.promptVersion,
            promptFingerprint,
          },
        },
      }),
      db.conversation.upsert({
        where: { callId: call.id },
        create: {
          organizationId: call.organizationId,
          callId: call.id,
          language: runtime.defaultLanguage,
        },
        update: {},
      }),
      markCallAiActive({
        organizationId: call.organizationId,
        callId: call.id,
        currentStatus: call.status as CallStatus,
      }),
    ]).catch((error) => {
      console.error("voice session background persistence failed", {
        callId: call.id,
        error: error instanceof Error ? error.message : String(error),
      });
    });

    return c.json({
      organizationId: call.organizationId,
      callId: call.id,
      agentId: call.agentId,
      agentVersionId: call.agentVersionId,
      campaignId: call.campaignId,
      contactId: call.contactId,
      direction,
      systemPrompt,
      promptVersion: runtime.promptVersion,
      promptFingerprint,
      defaultLanguage: runtime.defaultLanguage,
      supportedLanguages,
      voiceId: runtime.voiceId,
      enabledTools: runtime.enabledTools,
      agentName,
      companyName,
      agentPurpose,
      openingInstruction,
      languageDetection,
      languageSwitching,
      maxDurationSeconds: call.campaign?.callTimeoutSeconds ?? undefined,
      session,
    });
  },
);

voice.post(
  "/calls/:callId/tools/:toolName",
  zValidator(
    "json",
    z.object({
      args: z.unknown().default({}),
      idempotencyKey: z.string().min(8),
    }),
  ),
  async (c) => {
    assertInternalAuth(c);
    const call = await findCallByIdOrProvider(c.req.param("callId")!);
    if (!call) throw new NotFoundError("Call");

    const body = c.req.valid("json");
    const result = await tools.execute({
      organizationId: call.organizationId,
      callId: call.id,
      toolName: c.req.param("toolName")!,
      args: body.args,
      idempotencyKey: body.idempotencyKey,
    });

    return c.json({ result });
  },
);

voice.post(
  "/calls/:callId/credits/heartbeat",
  zValidator(
    "json",
    z.object({ elapsedSeconds: z.number().int().nonnegative() }),
  ),
  async (c) => {
    assertInternalAuth(c);
    const call = await findCallByIdOrProvider(c.req.param("callId")!);
    if (!call) throw new NotFoundError("Call");
    return c.json(
      await credits.meterCall(call.id, c.req.valid("json").elapsedSeconds),
    );
  },
);

voice.post(
  "/calls/:callId/transition",
  zValidator(
    "json",
    z.object({
      to: z.string(),
      reason: z.string().optional(),
      payload: z.record(z.unknown()).optional(),
    }),
  ),
  async (c) => {
    assertInternalAuth(c);
    const call = await findCallByIdOrProvider(c.req.param("callId")!);
    if (!call) throw new NotFoundError("Call");
    const body = c.req.valid("json");

    const updated = await callState.transition({
      organizationId: call.organizationId,
      callId: call.id,
      to: body.to as CallStatus,
      reason: body.reason,
      payload: body.payload,
      actor: "voice-runtime",
    });

    return c.json(updated);
  },
);

voice.post(
  "/calls/:callId/messages",
  zValidator(
    "json",
    z.object({
      role: z.enum(["user", "assistant", "tool", "system"]),
      content: z.string(),
      language: z.string().optional(),
      explicitLanguagePreference: z.boolean().optional().default(false),
      persistLanguagePreference: z.boolean().optional().default(false),
      toolCallId: z.string().optional(),
    }),
  ),
  async (c) => {
    assertInternalAuth(c);
    const call = await findCallByIdOrProvider(c.req.param("callId")!);
    if (!call) throw new NotFoundError("Call");
    if (!call.conversation)
      throw new ValidationError("Conversation not initialized");

    const body = c.req.valid("json");
    const message = await db.conversationMessage.create({
      data: {
        conversationId: call.conversation.id,
        role: body.role,
        content: body.content,
        language: body.language,
        toolCallId: body.toolCallId,
      },
    });

    if (
      body.role === "user" &&
      body.language &&
      /^[a-z]{2,3}(?:[-_][A-Za-z]{2,8})?$/.test(body.language)
    ) {
      await db.conversation.update({
        where: { id: call.conversation.id },
        data: { language: body.language },
      });
      if (
        (body.explicitLanguagePreference || body.persistLanguagePreference) &&
        call.direction === "OUTBOUND" &&
        call.contactId
      ) {
        const language = body.language.toLowerCase().split(/[-_]/)[0]!;
        await db.contactAgentLanguagePreference.upsert({
          where: {
            organizationId_contactId_agentId: {
              organizationId: call.organizationId,
              contactId: call.contactId,
              agentId: call.agentId,
            },
          },
          create: {
            organizationId: call.organizationId,
            contactId: call.contactId,
            agentId: call.agentId,
            language,
            lastCallId: call.id,
          },
          update: {
            language,
            source: "explicit_caller_request",
            lastCallId: call.id,
          },
        });
      }
    }

    if (body.role === "assistant" && assistantPromisedTicket(body.content)) {
      await autoCreatePromisedSupportTicket({
        organizationId: call.organizationId,
        callId: call.id,
        contactId: call.contactId,
        conversationId: call.conversation.id,
      });
    }
    if (
      body.role === "assistant" &&
      assistantPromisedCartAction(body.content)
    ) {
      await autoAddPromisedCartItem({
        organizationId: call.organizationId,
        callId: call.id,
        agentId: call.agentId,
        contactId: call.contactId,
        conversationId: call.conversation.id,
      });
    }

    return c.json(message, 201);
  },
);

voice.post(
  "/calls/:callId/recording",
  zValidator(
    "json",
    z.object({
      contentType: z.string().default("audio/wav"),
      audioBase64: z.string().min(1),
      durationSeconds: z.number().int().nonnegative().optional(),
    }),
  ),
  async (c) => {
    assertInternalAuth(c);
    const call = await findCallByIdOrProvider(c.req.param("callId")!);
    if (!call) throw new NotFoundError("Call");
    const body = c.req.valid("json");

    const recording = await calls.saveServerRecording({
      organizationId: call.organizationId,
      callId: call.id,
      body: Buffer.from(body.audioBase64, "base64"),
      contentType: body.contentType,
      durationSeconds: body.durationSeconds,
    });

    return c.json(recording, 201);
  },
);

export default voice;
