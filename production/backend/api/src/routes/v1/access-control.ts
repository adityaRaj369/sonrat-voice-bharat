import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import type { AppVariables } from "../../lib/crypto.js";
import { authMiddleware, invalidateSessionCache, requirePerm, requirePlatformAdmin } from "../../middleware/auth.js";
import { tenantMiddleware, getOrgId, getUserId } from "../../middleware/tenant.js";
import { AccessControlService } from "../../services/access-control.service.js";
import { VoiceLinkService } from "../../services/voicelink.service.js";
import { VoiceLinkCapacityService } from "../../services/voicelink-capacity.service.js";

const access = new Hono<{ Variables: AppVariables }>();
const service = new AccessControlService();

const listUsersSchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  name: z.string().optional(),
  email: z.string().optional(),
});

const userPayloadSchema = z.object({
  username: z.string().min(1).max(200).optional(),
  useremail: z.string().email().optional(),
  password: z.string().min(8).max(200).optional(),
  role_ids: z.array(z.string().min(1).max(128)).optional(),
  is_approved: z.boolean().optional(),
  is_blocked: z.boolean().optional(),
});

const createUserSchema = userPayloadSchema.extend({
  username: z.string().min(1).max(200),
  useremail: z.string().email(),
});

const roleSchema = z.object({
  roleName: z.string().min(1).max(100).optional(),
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(1000).optional(),
});

const matrixSchema = z.object({
  changes: z.array(
    z.object({
      role_id: z.string().min(1).max(128).optional(),
      permission_key: z.string().min(1).max(256).optional(),
      allowed: z.boolean().optional(),
    }),
  ),
});

const auditQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  name: z.string().optional(),
  email: z.string().optional(),
  module: z.union([z.string(), z.array(z.string())]).optional(),
  action: z.union([z.string(), z.array(z.string())]).optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
});

const taxonomyCatalogSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  catalogKey: z.string().max(120).optional(),
});

const taxonomyCatalogUpdateSchema = taxonomyCatalogSchema.partial();

const taxonomyTermSchema = z.object({
  label: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  key: z.string().max(120).optional(),
  pairs: z.array(z.object({
    key: z.string().min(1).max(120),
    value: z.unknown(),
    type: z.string().max(40).optional(),
  })).optional(),
});

const taxonomyTermUpdateSchema = taxonomyTermSchema.partial();

access.use("/org/*", authMiddleware, tenantMiddleware);

access.get("/org/users", requirePerm("users.read"), zValidator("query", listUsersSchema), async (c) =>
  c.json(await service.listUsers(getOrgId(c), c.req.valid("query"))),
);

access.post("/org/users", requirePerm("user.administer_users"), zValidator("json", createUserSchema), async (c) =>
  c.json(await service.createUser(getOrgId(c), getUserId(c), c.req.valid("json")), 201),
);

access.put("/org/users/:id", requirePerm("user.administer_users"), zValidator("json", userPayloadSchema), async (c) =>
  c.json(await service.updateUser(getOrgId(c), getUserId(c), c.req.param("id"), c.req.valid("json"))),
);

access.patch(
  "/org/users/:id/roles",
  requirePerm("user.administer_users"),
  zValidator("json", z.object({ role_ids: z.array(z.string().min(1).max(128)).min(1) })),
  async (c) => {
    const result = await service.updateUserRoles(
      getOrgId(c),
      getUserId(c),
      c.req.param("id"),
      c.req.valid("json").role_ids,
    );
    invalidateSessionCache();
    return c.json(result);
  },
);

access.delete("/org/users/:id", requirePerm("user.administer_users"), async (c) =>
  c.json(await service.deleteUser(getOrgId(c), getUserId(c), c.req.param("id")!)),
);

access.get("/org/roles", requirePerm("users.read"), async (c) =>
  c.json(await service.listRoles(getOrgId(c))),
);

access.post("/org/roles", requirePerm("user.administer_roles_permissions"), zValidator("json", roleSchema), async (c) =>
  c.json(await service.createRole(getOrgId(c), getUserId(c), c.req.valid("json")), 201),
);

access.put("/org/roles/:roleId", requirePerm("user.administer_roles_permissions"), zValidator("json", roleSchema), async (c) =>
  c.json(await service.updateRole(getOrgId(c), getUserId(c), c.req.param("roleId"), {
    role_name: c.req.valid("json").roleName ?? c.req.valid("json").name,
    description: c.req.valid("json").description,
  })),
);

access.delete("/org/roles/:roleId", requirePerm("user.administer_roles_permissions"), async (c) =>
  c.json(await service.deleteRole(getOrgId(c), getUserId(c), c.req.param("roleId")!)),
);

access.get("/org/permissions/matrix", requirePerm("users.read"), async (c) =>
  c.json(await service.getMatrix(getOrgId(c))),
);

access.post("/org/permissions/matrix", requirePerm("user.administer_roles_permissions"), zValidator("json", matrixSchema), async (c) =>
  c.json(await service.saveMatrix(getOrgId(c), getUserId(c), c.req.valid("json").changes)),
);

access.post(
  "/org/invitations",
  requirePerm("user.administer_users"),
  zValidator("json", z.object({
    email: z.string().email(),
    role_ids: z.array(z.string()).optional(),
    expiresInDays: z.coerce.number().int().positive().max(30).optional(),
  })),
  async (c) => c.json(await service.createInvitation(getOrgId(c), getUserId(c), c.req.valid("json")), 201),
);

access.get(
  "/org/audit-logs",
  requirePerm("user.administer_roles_permissions"),
  zValidator("query", auditQuerySchema),
  async (c) => c.json(await service.listAuditLogs(getOrgId(c), c.req.valid("query"))),
);

access.get("/org/taxonomy/catalogs", async (c) =>
  c.json(await service.listTaxonomyCatalogs(getOrgId(c))),
);

access.post(
  "/org/taxonomy/catalogs",
  requirePlatformAdmin(),
  zValidator("json", taxonomyCatalogSchema),
  async (c) => c.json(
    await service.createTaxonomyCatalog(getOrgId(c), getUserId(c), c.req.valid("json")),
    201,
  ),
);

access.put(
  "/org/taxonomy/catalogs/:catalogId",
  requirePlatformAdmin(),
  zValidator("json", taxonomyCatalogUpdateSchema),
  async (c) => c.json(
    await service.updateTaxonomyCatalog(
      getOrgId(c),
      getUserId(c),
      c.req.param("catalogId")!,
      c.req.valid("json"),
    ),
  ),
);

access.delete(
  "/org/taxonomy/catalogs/:catalogId",
  requirePlatformAdmin(),
  async (c) => c.json(
    await service.deleteTaxonomyCatalog(getOrgId(c), getUserId(c), c.req.param("catalogId")!),
  ),
);

access.get("/org/taxonomy/catalogs/:catalogId/terms", async (c) =>
  c.json(await service.listTaxonomyTerms(getOrgId(c), c.req.param("catalogId")!)),
);

access.post(
  "/org/taxonomy/catalogs/:catalogId/terms",
  requirePlatformAdmin(),
  zValidator("json", taxonomyTermSchema),
  async (c) => c.json(
    await service.createTaxonomyTerm(
      getOrgId(c),
      getUserId(c),
      c.req.param("catalogId")!,
      c.req.valid("json"),
    ),
    201,
  ),
);

access.put(
  "/org/taxonomy/catalogs/:catalogId/terms/:termId",
  requirePlatformAdmin(),
  zValidator("json", taxonomyTermUpdateSchema),
  async (c) => c.json(
    await service.updateTaxonomyTerm(
      getOrgId(c),
      getUserId(c),
      c.req.param("catalogId")!,
      c.req.param("termId")!,
      c.req.valid("json"),
    ),
  ),
);

access.delete(
  "/org/taxonomy/catalogs/:catalogId/terms/:termId",
  requirePlatformAdmin(),
  async (c) => c.json(
    await service.deleteTaxonomyTerm(
      getOrgId(c),
      getUserId(c),
      c.req.param("catalogId")!,
      c.req.param("termId")!,
    ),
  ),
);

access.use("/platform/*", authMiddleware, requirePlatformAdmin());

access.get(
  "/platform/audit-logs",
  zValidator("query", auditQuerySchema),
  async (c) => {
    await service.assertPlatformAdmin(getUserId(c));
    return c.json(await service.listAuditLogs(null, c.req.valid("query")));
  },
);

access.get("/platform/organizations/:id/operations", async (c) =>
  c.json(
    await service.getOrganizationOperations(getUserId(c), c.req.param("id")!),
  ),
);

access.patch(
  "/platform/organizations/:id/calling-policy",
  zValidator(
    "json",
    z.object({
      callingPlan: z.string().min(1).max(40).optional(),
      maxConcurrentCalls: z.number().int().min(1).max(10000).optional(),
      reservedInboundCalls: z.number().int().min(0).max(10000).optional(),
      maxOutboundCps: z.number().int().min(1).max(1000).optional(),
      retentionDays: z.number().int().min(7).max(3650).optional(),
    }),
  ),
  async (c) =>
    c.json(
      await service.updateOrganizationCallingPolicy(
        getUserId(c),
        c.req.param("id")!,
        c.req.valid("json"),
      ),
    ),
);

access.post("/platform/organizations/:id/calling-capacity/sync", async (c) => {
  await service.assertPlatformAdmin(getUserId(c));
  const organizationId = c.req.param("id")!;
  const capacity = await new VoiceLinkService().capacity(organizationId);
  return c.json({ capacity });
});

access.get("/platform/telephony/overview", async (c) => {
  await service.assertPlatformAdmin(getUserId(c));
  return c.json(await new VoiceLinkCapacityService().platformOverview());
});

access.get(
  "/platform/telephony/clients",
  zValidator(
    "query",
    z.object({
      page: z.coerce.number().int().positive().optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
      search: z.string().trim().max(200).optional(),
      kyc: z.enum(["pending", "verified"]).optional(),
      provisioningStatus: z
        .enum([
          "NOT_REQUESTED",
          "PENDING",
          "APPLYING",
          "ACTIVE",
          "ACTION_REQUIRED",
          "FAILED",
          "SUSPENDED",
        ])
        .optional(),
    }),
  ),
  async (c) => {
    await service.assertPlatformAdmin(getUserId(c));
    return c.json(
      await new VoiceLinkCapacityService().platformClients(c.req.valid("query")),
    );
  },
);

access.get("/platform/telephony/clients/:id", async (c) => {
  await service.assertPlatformAdmin(getUserId(c));
  return c.json(
    await new VoiceLinkCapacityService().snapshot(c.req.param("id")!),
  );
});

access.post("/platform/telephony/clients/:id/provision", async (c) => {
  await service.assertPlatformAdmin(getUserId(c));
  return c.json(
    await new VoiceLinkCapacityService().provision(c.req.param("id")!, {
      reason: "ADMIN_RECONCILE",
      actorUserId: getUserId(c),
      operationKey: `admin:${c.req.header("Idempotency-Key") ?? randomUUID()}`,
    }),
  );
});

access.post(
  "/platform/telephony/clients/:id/reconcile",
  zValidator("json", z.object({ repair: z.boolean().default(false) })),
  async (c) => {
    await service.assertPlatformAdmin(getUserId(c));
    return c.json(
      await new VoiceLinkCapacityService().reconcile(
        c.req.param("id")!,
        c.req.valid("json").repair,
        getUserId(c),
      ),
    );
  },
);

access.post(
  "/platform/telephony/clients/:id/balance",
  zValidator(
    "json",
    z.object({
      amount: z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/),
      description: z.string().trim().min(3).max(500),
      operationKey: z.string().uuid(),
    }),
  ),
  async (c) => {
    await service.assertPlatformAdmin(getUserId(c));
    const input = c.req.valid("json");
    return c.json(
      await new VoiceLinkService().allocateBalance(
        c.req.param("id")!,
        getUserId(c),
        input,
      ),
    );
  },
);

const subscriptionSchema = z.object({
  planKey: z.string().min(1).max(60),
  status: z.enum(["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED", "CANCELLED"]),
  currency: z.string().length(3),
  monthlyPriceMinor: z.number().int().min(0).max(1_000_000_000),
  channelEntitlement: z.number().int().min(1).max(10_000),
  providerPlanId: z.string().trim().max(200).optional().nullable(),
  currentPeriodStart: z.string().datetime().nullable().optional(),
  currentPeriodEnd: z.string().datetime().nullable().optional(),
  cancelAtPeriodEnd: z.boolean().optional(),
});

const paymentSchema = z.object({
  amountMinor: z.number().int().positive().max(1_000_000_000),
  currency: z.string().length(3),
  status: z.enum(["PENDING", "PAID", "FAILED", "REFUNDED"]),
  method: z.enum(["BANK_TRANSFER", "UPI", "CARD", "CASH", "OTHER"]),
  externalReference: z.string().max(200).optional(),
  description: z.string().max(1000).optional(),
});

access.get("/platform/organizations/:id/billing", async (c) =>
  c.json(await service.getOrganizationBilling(getUserId(c), c.req.param("id")!)),
);

access.post(
  "/platform/organizations/:id/credits/grant",
  zValidator(
    "json",
    z.object({
      credits: z.string().regex(/^\d{1,9}$/),
      operationKey: z.string().uuid(),
      description: z.string().trim().min(3).max(500),
      expiresAt: z.string().datetime().nullable().optional(),
      enforce: z.boolean().optional(),
    }),
  ),
  async (c) =>
    c.json(
      await service.grantOrganizationCredits(
        getUserId(c),
        c.req.param("id")!,
        c.req.valid("json"),
      ),
      201,
    ),
);

access.put(
  "/platform/organizations/:id/subscription",
  zValidator("json", subscriptionSchema),
  async (c) =>
    c.json(
      await service.updateOrganizationSubscription(
        getUserId(c),
        c.req.param("id")!,
        c.req.valid("json"),
      ),
    ),
);

access.post(
  "/platform/organizations/:id/payments",
  zValidator("json", paymentSchema),
  async (c) =>
    c.json(
      await service.recordPlatformPayment(
        getUserId(c),
        c.req.param("id")!,
        c.req.valid("json"),
      ),
      201,
    ),
);

access.patch(
  "/platform/organizations/:id/payments/:paymentId",
  zValidator("json", z.object({ status: paymentSchema.shape.status })),
  async (c) =>
    c.json(
      await service.updatePlatformPaymentStatus(
        getUserId(c),
        c.req.param("id")!,
        c.req.param("paymentId")!,
        c.req.valid("json").status,
      ),
    ),
);

access.put(
  "/platform/organizations/:id/users/:userId",
  zValidator("json", userPayloadSchema),
  async (c) =>
    c.json(
      await service.updateUser(
        c.req.param("id")!,
        getUserId(c),
        c.req.param("userId")!,
        c.req.valid("json"),
      ),
    ),
);

access.delete("/platform/organizations/:id/users/:userId", async (c) =>
  c.json(
    await service.deleteUser(
      c.req.param("id")!,
      getUserId(c),
      c.req.param("userId")!,
    ),
  ),
);

access.get("/platform/organizations", async (c) =>
  c.json(await service.listOrganizations(getUserId(c))),
);

access.patch(
  "/platform/organizations/:id/status",
  zValidator("json", z.object({ banned: z.boolean(), reason: z.string().max(1000).optional() })),
  async (c) => {
    const body = c.req.valid("json");
    return c.json(
      await service.setOrganizationBan(
        getUserId(c),
        c.req.param("id")!,
        body.banned,
        body.reason,
      ),
    );
  },
);

access.post(
  "/platform/organizations",
  zValidator(
    "json",
    z.object({
      name: z.string().min(1).max(200),
      slug: z.string().max(120).optional(),
      primaryEmailDomain: z.string().min(1).max(255),
      allowedEmailDomains: z.array(z.string().max(255)).optional(),
      adminName: z.string().min(1).max(200),
      adminEmail: z.string().email(),
      adminPassword: z.string().min(8).max(200).optional(),
      permissionKeys: z.array(z.string()).optional(),
    }),
  ),
  async (c) => c.json(await service.createOrganization(getUserId(c), c.req.valid("json")), 201),
);

access.get("/platform/organizations/:id/access", async (c) =>
  c.json(await service.getOrganizationAccess(getUserId(c), c.req.param("id"))),
);

access.post(
  "/platform/organizations/:id/roles",
  zValidator("json", roleSchema),
  async (c) =>
    c.json(await service.createRole(c.req.param("id")!, getUserId(c), c.req.valid("json")), 201),
);

access.put(
  "/platform/organizations/:id/roles/:roleId",
  zValidator("json", roleSchema),
  async (c) =>
    c.json(
      await service.updateRole(c.req.param("id")!, getUserId(c), c.req.param("roleId")!, {
        role_name: c.req.valid("json").roleName ?? c.req.valid("json").name,
        description: c.req.valid("json").description,
      }),
    ),
);

access.delete("/platform/organizations/:id/roles/:roleId", async (c) =>
  c.json(await service.deleteRole(c.req.param("id")!, getUserId(c), c.req.param("roleId")!)),
);

access.put(
  "/platform/organizations/:id/entitlements",
  zValidator("json", z.object({ permissionKeys: z.array(z.string()) })),
  async (c) =>
    c.json(
      await service.setEntitlements(
        getUserId(c),
        c.req.param("id"),
        c.req.valid("json").permissionKeys,
      ),
    ),
);

access.put(
  "/platform/organizations/:id/security",
  zValidator(
    "json",
    z.object({
      primaryEmailDomain: z.string().max(255).nullable().optional(),
      allowedEmailDomains: z.array(z.string().max(255)).optional(),
    }),
  ),
  async (c) =>
    c.json(
      await service.updateOrganizationSecurity(
        getUserId(c),
        c.req.param("id")!,
        c.req.valid("json"),
      ),
    ),
);

export default access;
