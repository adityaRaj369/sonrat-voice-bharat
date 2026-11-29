import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { bodyLimit } from "hono/body-limit";
import { db } from "@sonrat/database";
import { ConflictError, ValidationError } from "@sonrat/shared";
import { getConfig } from "@sonrat/config";
import { voiceLinkKycDetailsSchema } from "@sonrat/shared/telephony/voicelink";
import {
  authMiddleware,
  requirePerm,
  requirePlatformAdmin,
} from "../../middleware/auth.js";
import { tenantMiddleware, getOrgId, getUserId } from "../../middleware/tenant.js";
import type { AppVariables } from "../../lib/crypto.js";
import {
  VoiceLinkService,
  createVoiceLinkAccountSchema,
  getVoiceLinkClient,
} from "../../services/voicelink.service.js";
import { AuditService } from "../../services/audit.service.js";
import {
  VoiceLinkEventsService,
  voiceLinkEventSchema,
} from "../../services/voicelink-events.service.js";
import { CallService } from "../../services/call.service.js";

const routes = new Hono<{ Variables: AppVariables }>();
const service = new VoiceLinkService();
routes.use("*", authMiddleware, tenantMiddleware);
routes.use("/kyc/document", bodyLimit({ maxSize: 11 * 1024 * 1024 }));
routes.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});

routes.get("/status", requirePerm("phone_numbers.read"), async (c) =>
  c.json(await service.status(getOrgId(c))),
);
routes.get("/capacity", requirePerm("phone_numbers.read"), async (c) => c.json(await service.capacity(getOrgId(c))));
routes.get("/onboarding", requirePerm("phone_numbers.read"), async (c) =>
  c.json(await service.onboardingStatusFresh(getOrgId(c))),
);
routes.post("/onboarding/reconcile", requirePerm("settings.write"), async (c) =>
  c.json(await service.reconcileOnboarding(getOrgId(c))),
);
routes.post(
  "/account",
  requirePerm("settings.write"),
  zValidator("json", createVoiceLinkAccountSchema),
  async (c) =>
    c.json(await service.createAccount(getOrgId(c), getUserId(c), c.req.valid("json"))),
);
routes.post("/account/sync", requirePerm("settings.write"), async (c) =>
  c.json(await service.syncAccount(getOrgId(c))),
);
routes.post(
  "/kyc/details",
  requirePerm("settings.write"),
  zValidator("json", voiceLinkKycDetailsSchema),
  async (c) => c.json(await service.saveKyc(getOrgId(c), c.req.valid("json"))),
);
routes.post(
  "/kyc/pan",
  requirePerm("settings.write"),
  zValidator(
    "json",
    z.object({
      pan_number: z
        .string()
        .trim()
        .regex(/^[A-Za-z]{5}\d{4}[A-Za-z]$/),
      pan_holder_name: z.string().trim().min(2).max(200),
    }),
  ),
  async (c) => c.json(await service.pan(getOrgId(c), c.req.valid("json"))),
);
routes.post("/kyc/aadhaar", requirePerm("settings.write"), async (c) =>
  c.json(await service.aadhaar(getOrgId(c), c.req.header("origin"))),
);
routes.post(
  "/kyc/gst",
  requirePerm("settings.write"),
  zValidator(
    "json",
    z.object({
      gst_number: z
        .string()
        .trim()
        .regex(/^[0-9A-Za-z]{15}$/),
    }),
  ),
  async (c) => c.json(await service.gst(getOrgId(c), c.req.valid("json").gst_number)),
);
routes.post("/kyc/sync", requirePerm("settings.write"), async (c) =>
  c.json(await service.syncKyc(getOrgId(c))),
);
routes.post("/kyc/document", requirePerm("settings.write"), async (c) => {
  const length = Number(c.req.header("content-length"));
  if (
    c.req.header("content-length") &&
    (!Number.isFinite(length) || length <= 0 || length > 11 * 1024 * 1024)
  )
    throw new ValidationError("Document request must be at most 11 MB");
  const form = await c.req.formData();
  const type = z.enum(["pan", "aadhaar", "gst"]).parse(form.get("document_type"));
  const file = form.get("document");
  if (!(file instanceof File)) throw new ValidationError("A document file is required");
  return c.json(await service.upload(getOrgId(c), type, file));
});
routes.get("/numbers", requirePerm("phone_numbers.read"), async (c) =>
  c.json(await service.numbers(getOrgId(c))),
);
routes.get(
  "/numbers/recommendation",
  requirePerm("phone_numbers.write"),
  zValidator(
    "query",
    z.object({ months: z.coerce.number().int().min(1).max(36).default(1) }),
  ),
  async (c) =>
    c.json(await service.recommendNumber(getOrgId(c), c.req.valid("query").months)),
);
routes.get("/reservations", requirePerm("phone_numbers.write"), async (c) =>
  c.json(await service.reservations(getOrgId(c))),
);
routes.post(
  "/numbers/reserve",
  requirePerm("phone_numbers.write"),
  zValidator(
    "json",
    z.object({
      didId: z.number().int().positive(),
      months: z.number().int().min(1).max(36),
      operationKey: z.string().uuid(),
    }),
  ),
  async (c) => c.json(await service.reserveNumber(getOrgId(c), c.req.valid("json"))),
);
routes.get("/reservations/:id/summary", requirePerm("phone_numbers.write"), async (c) =>
  c.json(
    await service.numberSummary(getOrgId(c), z.string().uuid().parse(c.req.param("id"))),
  ),
);
routes.post(
  "/reservations/:id/confirm",
  requirePerm("phone_numbers.write"),
  zValidator(
    "json",
    z.object({
      expectedTotal: z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/),
      agentId: z.string().uuid(),
    }),
  ),
  async (c) =>
    c.json(
      await service.confirmNumber(
        getOrgId(c),
        getUserId(c),
        z.string().uuid().parse(c.req.param("id")),
        c.req.valid("json").expectedTotal,
        c.req.valid("json").agentId,
      ),
    ),
);
routes.post(
  "/numbers/activate",
  requirePerm("phone_numbers.write"),
  zValidator(
    "json",
    z.object({ didId: z.number().int().positive(), agentId: z.string().uuid() }),
  ),
  async (c) =>
    c.json(
      await service.activateNumber(
        getOrgId(c),
        c.req.valid("json").didId,
        c.req.valid("json").agentId,
      ),
    ),
);
routes.get("/catalog", requirePerm("phone_numbers.read"), async (c) =>
  c.json(await (await getVoiceLinkClient(getOrgId(c))).didTypes()),
);
routes.get(
  "/inventory",
  requirePerm("phone_numbers.write"),
  zValidator(
    "query",
    z.object({
      type: z.coerce.number().int().positive(),
      months: z.coerce.number().int().min(1).max(36),
      number: z
        .string()
        .regex(/^\d{1,15}$/)
        .optional(),
    }),
  ),
  async (c) => {
    const account = await service.account(getOrgId(c));
    if (!account.kycComplete)
      throw new ConflictError("Complete KYC before selecting a number");
    const query = c.req.valid("query");
    return c.json(
      await (
        await getVoiceLinkClient(getOrgId(c))
      ).availableDids(query.type, query.months, query.number),
    );
  },
);
routes.get("/billing", requirePerm("billing.read"), async (c) =>
  c.json(await service.financials(getOrgId(c))),
);
routes.get(
  "/billing/history",
  requirePerm("billing.read"),
  zValidator(
    "query",
    z.object({ limit: z.coerce.number().int().min(1).max(100).default(25) }),
  ),
  async (c) =>
    c.json(await service.billingHistory(getOrgId(c), c.req.valid("query").limit)),
);
routes.get("/readiness", requirePerm("phone_numbers.read"), async (c) =>
  c.json(await service.readiness(getOrgId(c))),
);
routes.post(
  "/test-call",
  requirePerm("phone_numbers.write"),
  zValidator(
    "json",
    z.object({
      destination: z.string().regex(/^(?:\+91|91)?[6-9]\d{9}$/),
      confirmConsent: z.literal(true),
      operationKey: z.string().uuid(),
    }),
  ),
  async (c) => {
    const input = c.req.valid("json");
    return c.json(
      await new CallService().initiateVoiceLinkTest({
        organizationId: getOrgId(c),
        destination: input.destination,
        confirmConsent: input.confirmConsent,
        idempotencyKey: input.operationKey,
      }),
    );
  },
);
routes.post("/billing/sync", requirePerm("billing.read"), async (c) =>
  c.json(await service.syncBalance(getOrgId(c))),
);

// Missing provider contracts must remain unavailable, rather than simulating successful KYC/payment.
routes.post("/kyc/submit", requirePerm("settings.write"), () => {
  throw new ConflictError(
    "VoiceLink must confirm client final-submit and photo/signature APIs before final verification can be completed in Sonrat",
  );
});
routes.use("/admin/*", requirePlatformAdmin());
routes.post(
  "/admin/reconcile-event",
  zValidator("json", z.object({ eventId: z.string().uuid() })),
  async (c) => {
    if (!getConfig().VOICELINK_CALLING_ENABLED)
      throw new ConflictError("VoiceLink calling is not enabled");
    const event = await db.webhookEvent.findFirst({
      where: {
        id: c.req.valid("json").eventId,
        provider: "voicelink",
        processedAt: null,
      },
    });
    if (!event?.organizationId)
      throw new ConflictError("Pending provider callback not found");
    const result = await new VoiceLinkEventsService().process(
      event.organizationId,
      voiceLinkEventSchema.parse(event.payload),
    );
    await new AuditService().log({
      organizationId: event.organizationId,
      actorUserId: getUserId(c),
      action: "voicelink.event.reconcile",
      resource: "webhook",
      resourceId: event.id,
    });
    return c.json(result);
  },
);
routes.get(
  "/admin/overview",
  zValidator("query", z.object({ page: z.coerce.number().int().min(1).default(1) })),
  async (c) => {
    const page = c.req.valid("query").page;
    if (!getConfig().VOICELINK_ENABLED)
      return c.json({ enabled: false, organizations: [], page, pageSize: 50, total: 0 });
    const accounts = await db.voiceLinkAccount.findMany({
      select: {
        id: true,
        organizationId: true,
        providerClientId: true,
        state: true,
        kycComplete: true,
        balance: true,
        currency: true,
        lastSyncedAt: true,
        balanceSyncedAt: true,
        createdAt: true,
        updatedAt: true,
        organization: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
      skip: (page - 1) * 50,
    });
    const organizations = await Promise.all(
      accounts.map(async (account: (typeof accounts)[number]) => ({
        ...account,
        financials: await service.financials(account.organizationId),
      })),
    );
    const reviewRequired = await db.voiceLinkOperation.findMany({
      where: { state: { in: ["REVIEW_REQUIRED", "PENDING"] } },
      take: 100,
      orderBy: { createdAt: "desc" },
    });
    return c.json({
      enabled: true,
      organizations,
      reviewRequired,
      pendingEvents: await db.webhookEvent.findMany({
        where: { provider: "voicelink", processedAt: null },
        select: { id: true, organizationId: true, eventKey: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      page,
      pageSize: 50,
      total: await db.voiceLinkAccount.count(),
    });
  },
);
routes.post(
  "/admin/sync-balance",
  zValidator("json", z.object({ organizationId: z.string().uuid() })),
  async (c) => c.json(await service.syncBalance(c.req.valid("json").organizationId)),
);
routes.post(
  "/admin/reconcile-onboarding",
  zValidator("json", z.object({ organizationId: z.string().uuid() })),
  async (c) =>
    c.json(await service.reconcileOnboarding(c.req.valid("json").organizationId)),
);
routes.post(
  "/admin/allocate-balance",
  zValidator(
    "json",
    z.object({
      organizationId: z.string().uuid(),
      amount: z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/),
      description: z.string().trim().min(3).max(500),
      operationKey: z.string().uuid(),
    }),
  ),
  async (c) =>
    c.json(
      await service.allocateBalance(
        c.req.valid("json").organizationId,
        getUserId(c),
        c.req.valid("json"),
      ),
    ),
);
routes.post(
  "/admin/suspend",
  zValidator(
    "json",
    z.object({
      organizationId: z.string().uuid(),
      reason: z.string().trim().min(3).max(500),
    }),
  ),
  async (c) =>
    c.json(
      await service.setSuspended(
        c.req.valid("json").organizationId,
        getUserId(c),
        true,
        c.req.valid("json").reason,
      ),
    ),
);
routes.post(
  "/admin/resume",
  zValidator("json", z.object({ organizationId: z.string().uuid() })),
  async (c) =>
    c.json(
      await service.setSuspended(c.req.valid("json").organizationId, getUserId(c), false),
    ),
);
routes.get("/admin/export", async (c) => {
  if (!getConfig().VOICELINK_ENABLED) throw new ConflictError("VoiceLink is not enabled");
  const rows: unknown[][] = [
    [
      "Organisation",
      "Organisation ID",
      "Currency",
      "Provider balance",
      "Calls",
      "Minutes",
      "Final call cost",
      "Number purchases",
      "Tracked cost",
    ],
  ];
  let cursor: string | undefined;
  for (;;) {
    const accounts = await db.voiceLinkAccount.findMany({
      take: 100,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: { id: "asc" },
      include: { organization: { select: { name: true } } },
    });
    if (!accounts.length) break;
    for (const account of accounts) {
      const report = await service.financials(account.organizationId);
      rows.push([
        account.organization.name,
        account.organizationId,
        report.currency,
        report.balance?.toString() ?? "",
        report.callCount,
        (report.durationSeconds / 60).toFixed(2),
        report.finalizedCallCost,
        report.numberPurchaseCost,
        report.trackedProviderCost,
      ]);
    }
    cursor = accounts[accounts.length - 1]!.id;
  }
  const cell = (value: unknown) => {
    let text = String(value ?? "");
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  c.header("Content-Type", "text/csv; charset=utf-8");
  c.header("Content-Disposition", 'attachment; filename="sonrat-calling-usage.csv"');
  return c.body(rows.map((row) => row.map(cell).join(",")).join("\r\n"));
});

export default routes;
