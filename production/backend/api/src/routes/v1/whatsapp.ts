import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { db } from "@sonrat/database";
import { ValidationError } from "@sonrat/shared";
import type { AppVariables } from "../../lib/crypto.js";
import { authMiddleware, requirePerm } from "../../middleware/auth.js";
import {
  getOrgId,
  getUserId,
  tenantMiddleware,
} from "../../middleware/tenant.js";
import { whatsappService } from "../../services/whatsapp.service.js";
import { getStorage } from "../../lib/storage.js";
import { AuditService } from "../../services/audit.service.js";

const whatsapp = new Hono<{ Variables: AppVariables }>();
const audit = new AuditService();
whatsapp.use("*", authMiddleware, tenantMiddleware);

whatsapp.get("/connection", requirePerm("settings.write"), async (c) =>
  c.json({ connection: await whatsappService.getConnection(getOrgId(c)) }),
);

whatsapp.post(
  "/connection/webhook-token",
  requirePerm("settings.write"),
  async (c) => {
    const organizationId = getOrgId(c);
    const result =
      await whatsappService.rotateWebhookVerifyToken(organizationId);
    await audit.log({
      organizationId,
      actorUserId: getUserId(c),
      action: "whatsapp.connection.rotate_webhook_token",
      resource: "whatsapp_connection",
    });
    return c.json(result);
  },
);

whatsapp.post(
  "/connection",
  requirePerm("settings.write"),
  zValidator(
    "json",
    z.object({
      wabaId: z.string().regex(/^\d+$/).min(5).max(100),
      phoneNumberId: z.string().min(5).max(32),
      accessToken: z.string().min(20),
      appSecret: z.string().min(16),
      displayPhoneNumber: z.string().max(30).optional(),
      agentId: z.string().uuid(),
      orderTemplateName: z.string().max(100).optional(),
      ticketTemplateName: z.string().max(100).optional(),
      genericTemplateName: z.string().max(100).optional(),
    }),
  ),
  async (c) => {
    const organizationId = getOrgId(c);
    const input = c.req.valid("json");
    const connection = await whatsappService.connect(organizationId, input);
    await audit.log({
      organizationId,
      actorUserId: getUserId(c),
      action: "whatsapp.connection.connect",
      resource: "whatsapp_connection",
      resourceId: connection.id,
      metadata: {
        phoneNumberId: connection.phoneNumberId,
        wabaId: connection.wabaId,
        agentId: connection.agentId,
        ownershipMode: "ORGANIZATION_OWNED",
      },
    });
    return c.json({ connection }, 201);
  },
);

whatsapp.patch(
  "/connection",
  requirePerm("settings.write"),
  zValidator(
    "json",
    z.object({
      agentId: z.string().uuid().optional(),
      orderTemplateName: z.string().max(100).nullable().optional(),
      ticketTemplateName: z.string().max(100).nullable().optional(),
      genericTemplateName: z.string().max(100).nullable().optional(),
    }),
  ),
  async (c) => {
    const organizationId = getOrgId(c);
    const input = c.req.valid("json");
    const connection = await whatsappService.updateSettings(
      organizationId,
      input,
    );
    await audit.log({
      organizationId,
      actorUserId: getUserId(c),
      action: "whatsapp.connection.update_settings",
      resource: "whatsapp_connection",
      resourceId: connection.id,
      metadata: {
        agentId: connection.agentId,
        orderTemplateName: connection.orderTemplateName,
        ticketTemplateName: connection.ticketTemplateName,
        genericTemplateName: connection.genericTemplateName,
      },
    });
    return c.json({ connection });
  },
);

whatsapp.post(
  "/connection/access-token",
  requirePerm("settings.write"),
  zValidator("json", z.object({ accessToken: z.string().min(20) })),
  async (c) => {
    const organizationId = getOrgId(c);
    const connection = await whatsappService.updateAccessToken(
      organizationId,
      c.req.valid("json").accessToken,
    );
    await audit.log({
      organizationId,
      actorUserId: getUserId(c),
      action: "whatsapp.connection.rotate_access_token",
      resource: "whatsapp_connection",
      resourceId: connection.id,
      metadata: { phoneNumberId: connection.phoneNumberId },
    });
    return c.json({ connection });
  },
);

whatsapp.post(
  "/connection/app-secret",
  requirePerm("settings.write"),
  zValidator("json", z.object({ appSecret: z.string().min(16) })),
  async (c) => {
    const organizationId = getOrgId(c);
    const connection = await whatsappService.updateAppSecret(
      organizationId,
      c.req.valid("json").appSecret,
    );
    await audit.log({
      organizationId,
      actorUserId: getUserId(c),
      action: "whatsapp.connection.rotate_app_secret",
      resource: "whatsapp_connection",
      resourceId: connection.id,
      metadata: { phoneNumberId: connection.phoneNumberId },
    });
    return c.json({ connection });
  },
);

whatsapp.delete("/connection", requirePerm("settings.write"), async (c) => {
  const organizationId = getOrgId(c);
  const connection = await whatsappService.getConnection(organizationId);
  const result = await whatsappService.disconnect(organizationId);
  await audit.log({
    organizationId,
    actorUserId: getUserId(c),
    action: "whatsapp.connection.disconnect",
    resource: "whatsapp_connection",
    resourceId: connection?.id,
    metadata: { phoneNumberId: connection?.phoneNumberId ?? null },
  });
  return c.json(result);
});

whatsapp.post("/connection/health", requirePerm("settings.write"), async (c) =>
  c.json({ connection: await whatsappService.health(getOrgId(c)) }),
);

whatsapp.post(
  "/connection/subscribe",
  requirePerm("settings.write"),
  async (c) =>
    c.json({ connection: await whatsappService.subscribe(getOrgId(c)) }),
);

whatsapp.get("/templates", requirePerm("settings.write"), async (c) =>
  c.json({ items: await whatsappService.listTemplates(getOrgId(c)) }),
);

whatsapp.post("/templates/sync", requirePerm("settings.write"), async (c) =>
  c.json({ items: await whatsappService.syncTemplates(getOrgId(c)) }),
);

whatsapp.post(
  "/templates",
  requirePerm("settings.write"),
  zValidator(
    "json",
    z.object({
      name: z.string().min(3).max(100),
      language: z.string().min(2).max(20).default("en_US"),
      category: z.enum(["UTILITY", "MARKETING", "AUTHENTICATION"]),
      body: z.string().min(1).max(1024),
      variables: z.array(z.string().max(80)).max(20).optional(),
    }),
  ),
  async (c) =>
    c.json(
      await whatsappService.createTemplate(getOrgId(c), c.req.valid("json")),
      201,
    ),
);

whatsapp.patch(
  "/templates/:id",
  requirePerm("settings.write"),
  zValidator(
    "json",
    z.object({
      status: z.enum(["DRAFT", "PENDING", "APPROVED", "REJECTED"]).optional(),
      providerId: z.string().max(200).optional(),
      rejectionReason: z.string().max(500).nullable().optional(),
    }),
  ),
  async (c) =>
    c.json(
      await whatsappService.updateTemplate(
        getOrgId(c),
        c.req.param("id"),
        c.req.valid("json"),
      ),
    ),
);

whatsapp.delete("/templates/:id", requirePerm("settings.write"), async (c) =>
  c.json(
    await whatsappService.deleteTemplate(getOrgId(c), c.req.param("id") || ""),
  ),
);

whatsapp.post(
  "/opt-ins",
  requirePerm("settings.write"),
  zValidator(
    "json",
    z.object({
      phone: z.string().min(8).max(30),
      source: z.string().min(1).max(100),
      categories: z.array(z.string().max(50)).max(20).optional(),
    }),
  ),
  async (c) =>
    c.json(
      await whatsappService.upsertOptIn(getOrgId(c), c.req.valid("json")),
      201,
    ),
);

whatsapp.post(
  "/opt-outs",
  requirePerm("settings.write"),
  zValidator("json", z.object({ phone: z.string().min(8).max(30) })),
  async (c) =>
    c.json(
      await whatsappService.revokeOptIn(getOrgId(c), c.req.valid("json").phone),
    ),
);

whatsapp.post(
  "/messages",
  requirePerm("settings.write"),
  zValidator(
    "json",
    z.object({
      phone: z.string().min(8).max(30),
      body: z.string().max(4096).optional(),
      type: z.string().max(30).optional(),
      templateName: z.string().max(100).optional(),
      orderId: z.string().uuid().optional(),
      ticketId: z.string().uuid().optional(),
      metadata: z.record(z.unknown()).optional(),
    }),
  ),
  async (c) =>
    c.json(
      await whatsappService.queueMessage({
        organizationId: getOrgId(c),
        ...c.req.valid("json"),
      }),
      202,
    ),
);

whatsapp.post("/media", requirePerm("settings.write"), async (c) => {
  const form = await c.req.parseBody();
  const uploaded = form.file;
  if (
    !uploaded ||
    typeof uploaded !== "object" ||
    !("arrayBuffer" in uploaded)
  ) {
    throw new ValidationError("An image file is required");
  }
  const file = uploaded as File;
  const allowedTypes = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
  ]);
  if (!allowedTypes.has(file.type)) {
    throw new ValidationError("Image must be JPEG, PNG, WebP, or GIF");
  }
  const maxBytes = 16 * 1024 * 1024;
  const body = Buffer.from(await file.arrayBuffer());
  if (body.byteLength > maxBytes) {
    throw new ValidationError("Image exceeds max size of 16MB");
  }
  const ext = file.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
  const key = `whatsapp/${getOrgId(c)}/${randomUUID()}.${ext}`;
  const storage = getStorage();
  await storage.putObject({
    key,
    body,
    contentType: file.type,
    metadata: { originalFileName: file.name.slice(0, 120) },
  });
  const signed = await storage.getSignedUrl?.(key, 86400 * 7);
  const url = signed || `/api/v1/whatsapp/media/${encodeURIComponent(key)}`;
  return c.json(
    {
      url,
      key,
      name: file.name,
      size: body.byteLength,
      contentType: file.type,
    },
    201,
  );
});

whatsapp.get("/media/:key", async (c) => {
  const key = decodeURIComponent(c.req.param("key"));
  const storage = getStorage();
  const exists = await storage.exists(key);
  if (!exists) return c.json({ error: "Media not found" }, 404);
  const { body, contentType } = await storage.getObject(key);
  return c.body(Uint8Array.from(body), 200, {
    "content-type": contentType || "image/png",
    "cache-control": "public, max-age=86400",
  });
});

whatsapp.get("/conversations", requirePerm("settings.write"), async (c) => {
  const organizationId = getOrgId(c);
  const query = c.req.query();
  const search = query.search?.trim();
  const limit = Math.min(Math.max(Number(query.limit || 100) || 100, 1), 100);
  const items = await db.whatsAppConversation.findMany({
    where: {
      organizationId,
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            OR: [
              { customerPhone: { contains: search } },
              { contact: { name: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: limit,
    include: {
      messages: { orderBy: { createdAt: "asc" }, take: 100 },
      contact: { select: { id: true, name: true, normalizedPhone: true } },
    },
  });

  const callIds = Array.from(
    new Set(
      items.flatMap((conversation) =>
        conversation.messages.flatMap((message) => {
          const metadata = message.metadata;
          if (
            metadata &&
            typeof metadata === "object" &&
            !Array.isArray(metadata) &&
            "callId" in metadata &&
            typeof metadata.callId === "string"
          ) {
            return [metadata.callId];
          }
          return [];
        }),
      ),
    ),
  );

  const calls = callIds.length
    ? await db.call.findMany({
        where: { organizationId, id: { in: callIds } },
        select: {
          id: true,
          direction: true,
          status: true,
          provider: true,
          providerCallId: true,
          startedAt: true,
          endedAt: true,
          agent: { select: { id: true, name: true } },
          contact: { select: { id: true, name: true, normalizedPhone: true } },
        },
      })
    : [];

  const callsById = new Map(calls.map((call) => [call.id, call]));
  return c.json({
    items: items.map((conversation) => ({
      ...conversation,
      calls: Array.from(
        new Set(
          conversation.messages.flatMap((message) => {
            const metadata = message.metadata;
            return metadata &&
              typeof metadata === "object" &&
              !Array.isArray(metadata) &&
              "callId" in metadata &&
              typeof metadata.callId === "string"
              ? [metadata.callId]
              : [];
          }),
        ),
      )
        .map((callId) => callsById.get(callId))
        .filter(Boolean),
    })),
  });
});

whatsapp.get("/conversations/:id", requirePerm("settings.write"), async (c) => {
  const conversation = await db.whatsAppConversation.findFirst({
    where: { id: c.req.param("id"), organizationId: getOrgId(c) },
    include: {
      messages: { orderBy: { createdAt: "asc" }, take: 500 },
      contact: { select: { id: true, name: true, normalizedPhone: true } },
    },
  });
  if (!conversation) return c.json({ error: "Conversation not found" }, 404);
  return c.json({ conversation });
});

/**
 * Queue approved template deliveries for a bounded audience. Each recipient
 * still passes through queueMessage, so opt-in, tenant scope, idempotency and
 * provider delivery tracking remain identical to one-to-one sending.
 */
whatsapp.post(
  "/bulk",
  requirePerm("settings.write"),
  zValidator(
    "json",
    z.object({
      phones: z.array(z.string().min(8).max(30)).min(1).max(500),
      templateName: z.string().min(1).max(100),
      templateVariables: z.array(z.string().max(500)).max(20).optional(),
      metadata: z.record(z.unknown()).optional(),
    }),
  ),
  async (c) => {
    const body = c.req.valid("json");
    const results: Array<{ phone: string; queued: boolean; error?: string }> =
      [];
    // Keep provider and Redis pressure bounded while still making the request
    // useful for operational broadcasts.
    for (let index = 0; index < body.phones.length; index += 10) {
      const batch = body.phones.slice(index, index + 10);
      const settled = await Promise.all(
        batch.map(async (phone) => {
          try {
            await whatsappService.queueMessage({
              organizationId: getOrgId(c),
              phone,
              type: "template",
              templateName: body.templateName,
              metadata: {
                ...(body.metadata ?? {}),
                templateVariables: body.templateVariables ?? [],
                bulk: true,
              },
            });
            return { phone, queued: true };
          } catch (error) {
            return {
              phone,
              queued: false,
              error: error instanceof Error ? error.message : "Unable to queue",
            };
          }
        }),
      );
      results.push(...settled);
    }
    return c.json(
      {
        total: results.length,
        queued: results.filter((item) => item.queued).length,
        failed: results.filter((item) => !item.queued).length,
        results,
      },
      202,
    );
  },
);

export default whatsapp;
