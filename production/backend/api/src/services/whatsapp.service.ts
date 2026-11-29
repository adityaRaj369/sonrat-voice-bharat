import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { db } from "@sonrat/database";
import { getConfig } from "@sonrat/config";
import {
  agentConfigSchema,
  composeWhatsAppOrderUpdate,
  isCustomerNameTemplateParameter,
  normalizePhone as normalizeSharedPhone,
  parseWhatsAppTemplateParameters,
  selectWhatsAppProviderTemplate,
  replaceCustomerNamePlaceholder,
  type ResolvedWhatsAppTemplate,
  type WhatsAppProviderTemplate,
  ValidationError,
  NotFoundError,
} from "@sonrat/shared";
import { generateToken, hashToken } from "../lib/crypto.js";
import { logger } from "../lib/logger.js";
import { enqueueJob, QUEUE_NAMES } from "../lib/queue.js";
import { getStorage } from "../lib/storage.js";

/**
 * Fast path for interactive messages. The transactional outbox remains the
 * recovery path, while the deterministic job id prevents duplicate sends.
 */
async function enqueueWhatsAppFast(
  jobName: "send_whatsapp_message" | "process_whatsapp_inbound",
  data: { organizationId: string; messageId: string },
  jobId: string,
  eventId: string,
): Promise<void> {
  await enqueueJob(QUEUE_NAMES.WHATSAPP, jobName, data, { jobId });
  await db.outboxEvent.updateMany({
    where: { id: eventId, status: "PENDING" },
    data: { status: "COMPLETED", processedAt: new Date() },
  });
}

function graphVersion(): string {
  return getConfig().WHATSAPP_GRAPH_API_VERSION;
}

function graphApiUrl(
  path: string,
  token: string,
  appSecret?: string | null,
  params: Record<string, string> = {},
): string {
  const url = new URL(
    `${graphVersion()}/${path.replace(/^\//, "")}`,
    "https://graph.facebook.com/",
  );
  for (const [key, value] of Object.entries(params))
    url.searchParams.set(key, value);
  if (appSecret) {
    url.searchParams.set(
      "appsecret_proof",
      createHmac("sha256", appSecret).update(token).digest("hex"),
    );
  }
  return url.toString();
}

function webhookUrl(): string {
  return `${getConfig().API_BASE_URL.replace(/\/$/, "")}/webhooks/whatsapp`;
}

function keyMaterial(): Buffer {
  return createHash("sha256")
    .update(getConfig().AUTH_SECRET)
    .update("sonrat-whatsapp-v1")
    .digest();
}

/** Encrypts provider credentials before persistence. Raw tokens never leave this service. */
export function encryptWhatsAppSecret(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyMaterial(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return `v1:${iv.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${ciphertext.toString("base64url")}`;
}

export function decryptWhatsAppSecret(value: string): string {
  const [version, ivRaw, tagRaw, ciphertextRaw] = value.split(":");
  if (version !== "v1" || !ivRaw || !tagRaw || !ciphertextRaw)
    throw new Error("Invalid encrypted WhatsApp secret");
  const d = createDecipheriv(
    "aes-256-gcm",
    keyMaterial(),
    Buffer.from(ivRaw, "base64url"),
  );
  d.setAuthTag(Buffer.from(tagRaw, "base64url"));
  return Buffer.concat([
    d.update(Buffer.from(ciphertextRaw, "base64url")),
    d.final(),
  ]).toString("utf8");
}

export function createShareToken(input: {
  organizationId: string;
  resource: "order" | "ticket";
  resourceId: string;
  expiresAt?: number;
}): string {
  const payload = Buffer.from(
    JSON.stringify({
      ...input,
      exp: input.expiresAt ?? Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60,
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", getConfig().AUTH_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${signature}`;
}

export function readShareToken(token: string): {
  organizationId: string;
  resource: "order" | "ticket";
  resourceId: string;
} | null {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = createHmac("sha256", getConfig().AUTH_SECRET)
    .update(payload)
    .digest("base64url");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString()) as {
      organizationId?: unknown;
      resource?: unknown;
      resourceId?: unknown;
      exp?: unknown;
    };
    if (
      typeof parsed.organizationId !== "string" ||
      typeof parsed.resourceId !== "string" ||
      (parsed.resource !== "order" && parsed.resource !== "ticket") ||
      typeof parsed.exp !== "number" ||
      parsed.exp < Date.now() / 1000
    )
      return null;
    return {
      organizationId: parsed.organizationId,
      resource: parsed.resource,
      resourceId: parsed.resourceId,
    };
  } catch {
    return null;
  }
}

function normalizePhone(phone: string): string {
  const normalized = normalizeSharedPhone(phone, "IN");
  if (!normalized.valid || !normalized.e164) {
    throw new ValidationError("A valid Indian WhatsApp number is required");
  }
  return normalized.e164.slice(1);
}

function configResponse(connection: {
  id: string;
  provider: string;
  wabaId: string | null;
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  agentId: string | null;
  encryptedAppSecret: string | null;
  orderTemplateName: string | null;
  ticketTemplateName: string | null;
  genericTemplateName: string | null;
  status: string;
  lastHealthCheckAt: Date | null;
  lastProviderError: string | null;
}) {
  return {
    id: connection.id,
    provider: connection.provider,
    wabaId: connection.wabaId,
    phoneNumberId: connection.phoneNumberId,
    displayPhoneNumber: connection.displayPhoneNumber,
    agentId: connection.agentId,
    orderTemplateName: connection.orderTemplateName,
    ticketTemplateName: connection.ticketTemplateName,
    genericTemplateName: connection.genericTemplateName,
    status: connection.status,
    lastHealthCheckAt: connection.lastHealthCheckAt,
    lastProviderError: connection.lastProviderError,
    hasCredentials: true,
    hasAppSecret: Boolean(connection.encryptedAppSecret),
    ownershipMode: "ORGANIZATION_OWNED" as const,
    webhookUrl: webhookUrl(),
    messagingReady: connection.status === "ACTIVE",
    webhookReady: Boolean(
      connection.wabaId &&
      connection.encryptedAppSecret &&
      (!connection.lastProviderError ||
        !connection.lastProviderError.startsWith(
          "Meta webhook subscription failed:",
        )),
    ),
    subscriptionStatus: !connection.wabaId
      ? "not_configured"
      : connection.lastProviderError?.startsWith(
            "Meta webhook subscription failed:",
          )
        ? "rejected"
        : "subscribed",
  };
}

function organizationAppSecret(connection: {
  encryptedAppSecret: string | null;
}) {
  if (!connection.encryptedAppSecret)
    throw new ValidationError(
      "This organization must configure its own Meta app secret",
    );
  return decryptWhatsAppSecret(connection.encryptedAppSecret);
}

export class WhatsAppService {
  private readonly productTemplates = new Map<
    string,
    { expiresAt: number; templates: WhatsAppProviderTemplate[] }
  >();
  async getConnection(organizationId: string) {
    const connection = await db.whatsAppConnection.findUnique({
      where: { organizationId },
    });
    return connection ? configResponse(connection) : null;
  }

  async rotateWebhookVerifyToken(organizationId: string) {
    const connection = await db.whatsAppConnection.findUnique({
      where: { organizationId },
      select: { id: true },
    });
    if (!connection) throw new NotFoundError("WhatsApp connection");
    const webhookVerifyToken = generateToken(24);
    await db.whatsAppConnection.update({
      where: { id: connection.id },
      data: { webhookVerifyTokenHash: hashToken(webhookVerifyToken) },
    });
    return { webhookVerifyToken };
  }

  async connect(
    organizationId: string,
    input: {
      wabaId: string;
      phoneNumberId: string;
      accessToken: string;
      appSecret: string;
      displayPhoneNumber?: string;
      agentId: string;
      orderTemplateName?: string;
      ticketTemplateName?: string;
      genericTemplateName?: string;
    },
  ) {
    this.productTemplates.delete(organizationId);
    if (!input.accessToken.trim())
      throw new ValidationError("WhatsApp access token is required");
    const normalizedWabaId = input.wabaId.trim();
    if (!/^\d+$/.test(normalizedWabaId))
      throw new ValidationError("WhatsApp Business Account ID must be numeric");
    const normalizedAppSecret = input.appSecret.trim();
    if (normalizedAppSecret.length < 16)
      throw new ValidationError(
        "Meta App Secret is required for secure webhooks",
      );
    const normalizedPhoneId = input.phoneNumberId.trim();
    if (!/^\d+$/.test(normalizedPhoneId))
      throw new ValidationError("Phone Number ID must be numeric");
    const accessToken = input.accessToken.trim();
    const response = await fetch(
      graphApiUrl(normalizedPhoneId, accessToken, normalizedAppSecret, {
        fields: "id,display_phone_number,verified_name,quality_rating",
      }),
      {
        headers: { authorization: `Bearer ${accessToken}` },
      },
    );
    if (!response.ok) {
      const result = (await response.json().catch(() => ({}))) as {
        error?: {
          message?: string;
          code?: number;
          error_subcode?: number;
          type?: string;
        };
      };
      throw new ValidationError(
        result.error?.message ||
          `Meta rejected these WhatsApp credentials (HTTP ${response.status})`,
      );
    }
    const existingPhone = await db.whatsAppConnection.findUnique({
      where: { phoneNumberId: normalizedPhoneId },
      select: { organizationId: true },
    });
    if (existingPhone && existingPhone.organizationId !== organizationId)
      throw new ValidationError(
        "This WhatsApp number is already connected to another organization",
      );
    const provider = (await response.json().catch(() => ({}))) as {
      id?: string;
      display_phone_number?: string;
    };
    // Validate the WABA and ensure the supplied phone number belongs to it.
    // This catches the common setup error where users paste the visible phone
    // number or an unrelated Business Manager ID into the Phone Number ID box.
    const [wabaResponse, phonesResponse] = await Promise.all([
      fetch(
        graphApiUrl(normalizedWabaId, accessToken, normalizedAppSecret, {
          fields: "id,name",
        }),
        { headers: { authorization: `Bearer ${accessToken}` } },
      ),
      fetch(
        graphApiUrl(
          `${normalizedWabaId}/phone_numbers`,
          accessToken,
          normalizedAppSecret,
          { fields: "id", limit: "100" },
        ),
        { headers: { authorization: `Bearer ${accessToken}` } },
      ),
    ]);
    if (!wabaResponse.ok || !phonesResponse.ok) {
      const failed = !wabaResponse.ok ? wabaResponse : phonesResponse;
      const result = (await failed.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      throw new ValidationError(
        result.error?.message ||
          "Meta could not validate the WhatsApp Business Account. Ensure the token has whatsapp_business_management permission.",
      );
    }
    const phones = (await phonesResponse.json().catch(() => ({}))) as {
      data?: Array<{ id?: string }>;
    };
    if (!(phones.data ?? []).some((item) => item.id === normalizedPhoneId))
      throw new ValidationError(
        "The Phone Number ID does not belong to the supplied WhatsApp Business Account",
      );
    const resolvedWabaId = normalizedWabaId;
    const agent = await db.agent.findFirst({
      where: {
        id: input.agentId,
        organizationId,
        status: "PUBLISHED",
        deletedAt: null,
        activeVersionId: { not: null },
      },
      select: { id: true },
    });
    if (!agent)
      throw new ValidationError(
        "Select a published agent from this organization before connecting WhatsApp",
      );
    const verifyToken = generateToken(24);
    const connection = await db.whatsAppConnection.upsert({
      where: { organizationId },
      update: {
        wabaId: resolvedWabaId,
        phoneNumberId: normalizedPhoneId,
        agentId: input.agentId,
        orderTemplateName: input.orderTemplateName?.trim() || null,
        ticketTemplateName: input.ticketTemplateName?.trim() || null,
        genericTemplateName: input.genericTemplateName?.trim() || null,
        displayPhoneNumber:
          provider.display_phone_number || input.displayPhoneNumber || null,
        encryptedAccessToken: encryptWhatsAppSecret(accessToken),
        encryptedAppSecret: encryptWhatsAppSecret(normalizedAppSecret),
        webhookVerifyTokenHash: hashToken(verifyToken),
        status: "ACTIVE",
        lastProviderError: null,
      },
      create: {
        organizationId,
        wabaId: resolvedWabaId,
        phoneNumberId: normalizedPhoneId,
        agentId: input.agentId,
        orderTemplateName: input.orderTemplateName?.trim() || null,
        ticketTemplateName: input.ticketTemplateName?.trim() || null,
        genericTemplateName: input.genericTemplateName?.trim() || null,
        displayPhoneNumber:
          provider.display_phone_number || input.displayPhoneNumber || null,
        encryptedAccessToken: encryptWhatsAppSecret(accessToken),
        encryptedAppSecret: encryptWhatsAppSecret(normalizedAppSecret),
        webhookVerifyTokenHash: hashToken(verifyToken),
      },
    });
    let subscriptionStatus: "subscribed" | "not_configured" | "rejected" =
      "not_configured";
    if (resolvedWabaId) {
      const subscription = await fetch(
        graphApiUrl(
          `${resolvedWabaId}/subscribed_apps`,
          accessToken,
          normalizedAppSecret,
        ),
        {
          method: "POST",
          headers: { authorization: `Bearer ${accessToken}` },
        },
      );
      const subscriptionResult = (await subscription
        .json()
        .catch(() => ({}))) as {
        success?: boolean;
        error?: {
          message?: string;
          type?: string;
          code?: number;
          error_subcode?: number;
          fbtrace_id?: string;
        };
      };
      subscriptionStatus = subscription.ok ? "subscribed" : "rejected";
      if (!subscription.ok) {
        const metaError = subscriptionResult.error;
        const detail =
          metaError?.message || `Meta returned HTTP ${subscription.status}`;
        await db.whatsAppConnection.update({
          where: { id: connection.id },
          data: {
            lastProviderError: `Meta webhook subscription failed: ${detail}`,
          },
        });
      }
    }
    const responseConnection =
      subscriptionStatus === "rejected"
        ? await db.whatsAppConnection.findUniqueOrThrow({
            where: { id: connection.id },
          })
        : connection;
    return {
      ...configResponse(responseConnection),
      webhookVerifyToken: verifyToken,
      subscriptionStatus,
    };
  }

  async updateSettings(
    organizationId: string,
    input: {
      agentId?: string;
      orderTemplateName?: string | null;
      ticketTemplateName?: string | null;
      genericTemplateName?: string | null;
    },
  ) {
    if (input.agentId !== undefined) {
      const agent = await db.agent.findFirst({
        where: {
          id: input.agentId,
          organizationId,
          status: "PUBLISHED",
          deletedAt: null,
          activeVersionId: { not: null },
        },
        select: { id: true },
      });
      if (!agent)
        throw new ValidationError(
          "Selected WhatsApp agent is not published in this organization",
        );
    }
    const result = await db.whatsAppConnection.updateMany({
      where: { organizationId },
      data: {
        agentId: input.agentId,
        orderTemplateName: input.orderTemplateName?.trim() || null,
        ticketTemplateName: input.ticketTemplateName?.trim() || null,
        genericTemplateName: input.genericTemplateName?.trim() || null,
      },
    });
    if (!result.count) throw new NotFoundError("WhatsApp connection");
    const connection = await db.whatsAppConnection.findUniqueOrThrow({
      where: { organizationId },
    });
    return configResponse(connection);
  }

  /**
   * Replace only the encrypted Meta token. This deliberately preserves the
   * WABA, phone number, webhook hash, templates, agent binding, and history.
   * It is the safe recovery path for Meta error 190 without disconnecting.
   */
  async updateAccessToken(organizationId: string, accessToken: string) {
    this.productTemplates.delete(organizationId);
    const token = accessToken.trim();
    if (!token) throw new ValidationError("WhatsApp access token is required");
    const connection = await db.whatsAppConnection.findUnique({
      where: { organizationId },
    });
    if (!connection) throw new NotFoundError("WhatsApp connection");
    const response = await fetch(
      graphApiUrl(
        connection.phoneNumberId,
        token,
        organizationAppSecret(connection),
        { fields: "id,display_phone_number,verified_name,quality_rating" },
      ),
      { headers: { authorization: `Bearer ${token}` } },
    );
    const result = (await response.json().catch(() => ({}))) as {
      display_phone_number?: string;
      error?: { message?: string };
    };
    if (!response.ok)
      throw new ValidationError(
        result.error?.message ||
          `Meta rejected the access token (HTTP ${response.status})`,
      );
    const updated = await db.whatsAppConnection.update({
      where: { id: connection.id },
      data: {
        encryptedAccessToken: encryptWhatsAppSecret(token),
        displayPhoneNumber:
          result.display_phone_number || connection.displayPhoneNumber,
        status: "ACTIVE",
        lastHealthCheckAt: new Date(),
        lastProviderError: connection.lastProviderError?.startsWith(
          "Meta webhook subscription failed:",
        )
          ? connection.lastProviderError
          : null,
      },
    });
    return configResponse(updated);
  }

  async updateAppSecret(organizationId: string, appSecret: string) {
    const secret = appSecret.trim();
    if (secret.length < 16)
      throw new ValidationError("Meta App Secret is required");
    const connection = await db.whatsAppConnection.findUnique({
      where: { organizationId },
    });
    if (!connection) throw new NotFoundError("WhatsApp connection");
    const updated = await db.whatsAppConnection.update({
      where: { id: connection.id },
      data: { encryptedAppSecret: encryptWhatsAppSecret(secret) },
    });
    return configResponse(updated);
  }

  async health(organizationId: string) {
    const connection = await db.whatsAppConnection.findUnique({
      where: { organizationId },
    });
    if (!connection) throw new NotFoundError("WhatsApp connection");
    try {
      const token = decryptWhatsAppSecret(connection.encryptedAccessToken);
      const appSecret = organizationAppSecret(connection);
      const response = await fetch(
        graphApiUrl(connection.phoneNumberId, token, appSecret, {
          fields: "id,display_phone_number,verified_name,quality_rating",
        }),
        {
          headers: { authorization: `Bearer ${token}` },
        },
      );
      const result = (await response.json().catch(() => ({}))) as {
        id?: string;
        display_phone_number?: string;
        verified_name?: string;
        quality_rating?: string;
        error?: { message?: string };
      };
      if (!response.ok)
        throw new Error(
          result.error?.message || `Meta returned ${response.status}`,
        );
      const updated = await db.whatsAppConnection.update({
        where: { id: connection.id },
        data: {
          status: "ACTIVE",
          lastHealthCheckAt: new Date(),
          // A successful phone-number check must not erase a separate
          // webhook-subscription failure.
          lastProviderError: connection.lastProviderError?.startsWith(
            "Meta webhook subscription failed:",
          )
            ? connection.lastProviderError
            : null,
          displayPhoneNumber:
            result.display_phone_number || connection.displayPhoneNumber,
        },
      });
      return {
        ...configResponse(updated),
        provider: {
          id: result.id,
          displayPhoneNumber: result.display_phone_number,
          verifiedName: result.verified_name,
          qualityRating: result.quality_rating,
        },
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Meta health check failed";
      await db.whatsAppConnection.update({
        where: { id: connection.id },
        data: {
          status: "ERROR",
          lastHealthCheckAt: new Date(),
          lastProviderError: message,
        },
      });
      throw new ValidationError(message);
    }
  }

  async subscribe(organizationId: string) {
    const connection = await db.whatsAppConnection.findUnique({
      where: { organizationId },
    });
    if (!connection?.wabaId)
      throw new ValidationError(
        "A WhatsApp Business Account ID is required before subscribing webhooks",
      );
    const token = decryptWhatsAppSecret(connection.encryptedAccessToken);
    const appSecret = organizationAppSecret(connection);
    const response = await fetch(
      graphApiUrl(`${connection.wabaId}/subscribed_apps`, token, appSecret),
      {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
      },
    );
    const result = (await response.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    if (!response.ok) {
      const message = `Meta webhook subscription failed: ${result.error?.message || `Meta returned HTTP ${response.status}`}`;
      const updated = await db.whatsAppConnection.update({
        where: { id: connection.id },
        data: { lastProviderError: message },
      });
      throw new ValidationError(message);
    }
    const updated = await db.whatsAppConnection.update({
      where: { id: connection.id },
      data: { lastProviderError: null, status: "ACTIVE" },
    });
    return {
      ...configResponse(updated),
      subscriptionStatus: "subscribed" as const,
    };
  }

  async listTemplates(organizationId: string) {
    return db.whatsAppTemplate.findMany({
      where: { organizationId },
      orderBy: [{ status: "asc" }, { name: "asc" }],
    });
  }

  private async providerTemplates(
    organizationId: string,
  ): Promise<WhatsAppProviderTemplate[]> {
    const connection = await db.whatsAppConnection.findUnique({
      where: { organizationId },
    });
    if (!connection?.wabaId)
      throw new ValidationError(
        "A WhatsApp Business Account ID is required to sync Meta templates",
      );
    const token = decryptWhatsAppSecret(connection.encryptedAccessToken);
    const appSecret = organizationAppSecret(connection);
    const templates: WhatsAppProviderTemplate[] = [];
    const cursors = new Set<string>();
    let cursor: string | undefined;
    do {
      const response = await fetch(
        graphApiUrl(
          `${connection.wabaId}/message_templates`,
          token,
          appSecret,
          {
            fields: "name,status,language,category,parameter_format,components",
            limit: "250",
            ...(cursor ? { after: cursor } : {}),
          },
        ),
        {
          headers: { authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(4000),
        },
      );
      const result = (await response.json()) as {
        data?: WhatsAppProviderTemplate[];
        error?: { message?: string };
        paging?: { next?: string; cursors?: { after?: string } };
      };
      if (!response.ok)
        throw new ValidationError(
          result.error?.message || `Meta returned ${response.status}`,
        );
      templates.push(...(result.data ?? []));
      cursor = result.paging?.next ? result.paging.cursors?.after : undefined;
      if (cursor && cursors.has(cursor))
        throw new ValidationError("Meta repeated a template page");
      if (cursor) cursors.add(cursor);
    } while (cursor);
    return templates;
  }

  async syncTemplates(organizationId: string) {
    const templates = await this.providerTemplates(organizationId);
    this.productTemplates.delete(organizationId);
    for (const item of templates) {
      if (!item.name || !item.language) continue;
      const body =
        item.components?.find((component) => component.type === "BODY")?.text ||
        "";
      await db.whatsAppTemplate.upsert({
        where: {
          organizationId_name_language: {
            organizationId,
            name: item.name,
            language: item.language,
          },
        },
        update: {
          category: item.category || "UTILITY",
          body,
          variables: parseWhatsAppTemplateParameters(body).names,
          status: item.status || "PENDING",
          providerId: item.id || undefined,
        },
        create: {
          organizationId,
          name: item.name,
          language: item.language,
          category: item.category || "UTILITY",
          body,
          status: item.status || "PENDING",
          providerId: item.id || null,
          variables: parseWhatsAppTemplateParameters(body).names,
        },
      });
    }
    return this.listTemplates(organizationId);
  }

  /**
   * Resolve a product template from Meta's live approved component catalog.
   * This intentionally does not infer rich-media support from a naming
   * convention: the template must actually declare an IMAGE header.
   */
  async approvedProductTemplateFor(
    organizationId: string,
    language: string,
    withinCustomerWindow: boolean,
  ): Promise<ResolvedWhatsAppTemplate | null> {
    try {
      const cached = this.productTemplates.get(organizationId);
      let templates = cached?.templates;
      if (!cached || cached.expiresAt <= Date.now() || !templates) {
        templates = await this.providerTemplates(organizationId);
        if (this.productTemplates.size >= 256)
          this.productTemplates.delete(
            this.productTemplates.keys().next().value!,
          );
        this.productTemplates.set(organizationId, {
          templates,
          expiresAt: Date.now() + 60_000,
        });
      }
      const locale = language.toLowerCase().split(/[-_]/)[0];
      const eligible = templates.filter(
        (template) =>
          template.language?.toLowerCase().split(/[-_]/)[0] === locale &&
          (!withinCustomerWindow ||
            template.category?.toUpperCase() === "UTILITY"),
      );
      return selectWhatsAppProviderTemplate(eligible, {
        kind: "product",
        requireImageHeader: true,
      });
    } catch (error) {
      logger.warn("whatsapp_product_template_discovery_failed", {
        organization_id: organizationId,
        err: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  async createTemplate(
    organizationId: string,
    input: {
      name: string;
      language: string;
      category: string;
      body: string;
      variables?: string[];
    },
  ) {
    const name = input.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_");
    if (!/^[a-z0-9_]{3,100}$/.test(name))
      throw new ValidationError(
        "Template name must use lowercase letters, numbers, and underscores",
      );
    let parameters;
    try {
      parameters = parseWhatsAppTemplateParameters(input.body);
    } catch (error) {
      throw new ValidationError(
        error instanceof Error ? error.message : "Invalid template parameters",
      );
    }
    const connection = await db.whatsAppConnection.findUnique({
      where: { organizationId },
    });
    if (!connection?.wabaId)
      throw new ValidationError(
        "Connect a WhatsApp Business Account before creating templates",
      );
    const token = decryptWhatsAppSecret(connection.encryptedAccessToken);
    const appSecret = organizationAppSecret(connection);
    const bodyComponent: Record<string, unknown> = {
      type: "BODY",
      text: input.body.trim(),
    };
    if (parameters.names.length) {
      bodyComponent.example = {
        body_text: [
          parameters.names.map(
            (name, index) =>
              input.variables?.[index]?.trim() ||
              (isCustomerNameTemplateParameter(name)
                ? "Customer"
                : `Sample ${index + 1}`),
          ),
        ],
      };
    }
    const response = await fetch(
      graphApiUrl(`${connection.wabaId}/message_templates`, token, appSecret),
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          name,
          language: input.language,
          category: input.category,
          parameter_format: parameters.format,
          components: [bodyComponent],
        }),
      },
    );
    const result = (await response.json().catch(() => ({}))) as {
      id?: string;
      status?: string;
      category?: string;
      error?: { message?: string; error_user_msg?: string };
    };
    if (!response.ok)
      throw new ValidationError(
        result.error?.error_user_msg ||
          result.error?.message ||
          `Meta returned ${response.status}`,
      );
    return db.whatsAppTemplate.upsert({
      where: {
        organizationId_name_language: {
          organizationId,
          name,
          language: input.language,
        },
      },
      update: {
        category: result.category || input.category,
        body: input.body.trim(),
        variables: parameters.names,
        providerId: result.id || null,
        status: result.status || "PENDING",
        rejectionReason: null,
      },
      create: {
        organizationId,
        name,
        language: input.language,
        category: result.category || input.category,
        body: input.body.trim(),
        variables: parameters.names,
        providerId: result.id || null,
        status: result.status || "PENDING",
      },
    });
  }

  async updateTemplate(
    organizationId: string,
    id: string,
    input: {
      status?: string;
      providerId?: string;
      rejectionReason?: string | null;
    },
  ) {
    const existing = await db.whatsAppTemplate.findFirst({
      where: { id, organizationId },
    });
    if (!existing) throw new NotFoundError("WhatsApp template");
    return db.whatsAppTemplate.update({ where: { id }, data: input });
  }

  async deleteTemplate(organizationId: string, id: string) {
    const deleted = await db.whatsAppTemplate.deleteMany({
      where: { id, organizationId, status: "DRAFT" },
    });
    if (!deleted.count)
      throw new ValidationError("Only draft WhatsApp templates can be deleted");
    return { ok: true as const };
  }

  async disconnect(organizationId: string) {
    this.productTemplates.delete(organizationId);
    await db.whatsAppConnection.deleteMany({ where: { organizationId } });
    return { ok: true as const };
  }

  async upsertOptIn(
    organizationId: string,
    input: { phone: string; source: string; categories?: string[] },
  ) {
    const phone = normalizePhone(input.phone);
    if (phone.length < 8)
      throw new ValidationError("A valid WhatsApp phone number is required");
    const existing = await db.whatsAppOptIn.findFirst({
      where: {
        organizationId,
        OR: [{ phone }, { phone: { endsWith: phone.slice(-10) } }],
      },
    });
    if (existing) {
      return db.whatsAppOptIn.update({
        where: { id: existing.id },
        data: {
          phone,
          source: input.source,
          categories: input.categories ?? [],
          consentedAt: new Date(),
          revokedAt: null,
        },
      });
    }
    return db.whatsAppOptIn.create({
      data: {
        organizationId,
        phone,
        source: input.source,
        categories: input.categories ?? [],
        consentedAt: new Date(),
      },
    });
  }

  async revokeOptIn(organizationId: string, phoneInput: string) {
    const phone = normalizePhone(phoneInput);
    return db.whatsAppOptIn.updateMany({
      where: { organizationId, phone },
      data: { revokedAt: new Date() },
    });
  }

  async queueMessage(input: {
    organizationId: string;
    phone: string;
    body?: string;
    type?: string;
    templateName?: string;
    orderId?: string;
    ticketId?: string;
    metadata?: Record<string, unknown>;
  }) {
    const { organizationId } = input;
    const connection = await db.whatsAppConnection.findUnique({
      where: { organizationId },
    });
    if (!connection || connection.status !== "ACTIVE")
      throw new ValidationError(
        "WhatsApp is not connected for this organization",
      );
    const phone = normalizePhone(input.phone);
    const hasImage =
      input.type === "image" &&
      Boolean((input.metadata as { imageUrl?: unknown } | null)?.imageUrl);
    if (!input.body?.trim() && !input.templateName && !hasImage)
      throw new ValidationError("WhatsApp message content is required");
    const requestedTemplateLanguage =
      typeof input.metadata?.templateLanguage === "string"
        ? input.metadata.templateLanguage
        : undefined;
    const template = input.templateName
      ? await db.whatsAppTemplate.findFirst({
          where: {
            organizationId,
            name: input.templateName,
            status: "APPROVED",
            ...(requestedTemplateLanguage
              ? { language: requestedTemplateLanguage }
              : {}),
          },
        })
      : null;
    // Meta remains authoritative for provider-managed templates. This also
    // supports Meta's Try It Out sandbox when the WABA template-list API is
    // unavailable to the supplied token.
    if (input.templateName && !template)
      logger.warn("whatsapp_provider_template_not_synced", {
        organization_id: organizationId,
        template_name: input.templateName,
      });
    const conversation = await db.whatsAppConversation.upsert({
      where: {
        organizationId_customerPhone: { organizationId, customerPhone: phone },
      },
      update: { connectionId: connection.id, optedOutAt: null },
      create: {
        organizationId,
        connectionId: connection.id,
        customerPhone: phone,
      },
    });
    const [order, ticket, contact] = await Promise.all([
      input.orderId
        ? db.companyOrder.findFirst({
            where: { id: input.orderId, organizationId },
            select: { customerName: true },
          })
        : Promise.resolve(null),
      input.ticketId
        ? db.supportTicket.findFirst({
            where: { id: input.ticketId, organizationId },
            select: { contact: { select: { name: true } } },
          })
        : Promise.resolve(null),
      db.contact.findFirst({
        where: conversation.contactId
          ? { id: conversation.contactId, organizationId, deletedAt: null }
          : {
              organizationId,
              normalizedPhone: { endsWith: phone.slice(-10) },
              deletedAt: null,
            },
        select: { name: true },
      }),
    ]);
    const customerName =
      order?.customerName?.trim() ||
      ticket?.contact?.name?.trim() ||
      contact?.name?.trim() ||
      "Customer";
    const rawTemplateVariables = Array.isArray(
      input.metadata?.templateVariables,
    )
      ? input.metadata.templateVariables.map((value) => String(value))
      : [];
    const namedTemplateValues =
      input.metadata?.templateVariableValues &&
      typeof input.metadata.templateVariableValues === "object" &&
      !Array.isArray(input.metadata.templateVariableValues)
        ? (input.metadata.templateVariableValues as Record<string, unknown>)
        : {};
    let resolvedTemplateVariables = rawTemplateVariables.map((value) =>
      replaceCustomerNamePlaceholder(value, customerName),
    );
    let templateParameterNames: string[] = Array.isArray(
      input.metadata?.templateParameterNames,
    )
      ? input.metadata.templateParameterNames.map(String)
      : [];
    let templateParameterFormat: "NAMED" | "POSITIONAL" | undefined =
      input.metadata?.templateParameterFormat === "NAMED" ? "NAMED" : undefined;
    if (template) {
      let parameters;
      try {
        parameters = parseWhatsAppTemplateParameters(template.body);
      } catch (error) {
        throw new ValidationError(
          error instanceof Error
            ? error.message
            : "Invalid template parameters",
        );
      }
      templateParameterNames = parameters.names;
      templateParameterFormat = parameters.format;
      resolvedTemplateVariables = parameters.names.map((name, index) =>
        isCustomerNameTemplateParameter(name)
          ? customerName
          : replaceCustomerNamePlaceholder(
              String(
                namedTemplateValues[name] ?? rawTemplateVariables[index] ?? "",
              ),
              customerName,
            ),
      );
      const supplied = resolvedTemplateVariables.filter((value) =>
        value.trim(),
      ).length;
      if (parameters.names.length !== supplied) {
        throw new ValidationError(
          `Template ${template.name} requires ${parameters.names.length} value${parameters.names.length === 1 ? "" : "s"}; received ${supplied}`,
        );
      }
    }
    const resolvedMetadata = {
      ...(input.metadata ?? {}),
      ...(input.templateName
        ? {
            templateVariables: resolvedTemplateVariables,
            templateParameterNames,
            templateParameterFormat,
            customerName,
          }
        : {}),
    };
    const resolvedBody = input.body
      ? replaceCustomerNamePlaceholder(input.body, customerName)
      : input.body;
    const optIn = await db.whatsAppOptIn.findFirst({
      where: {
        organizationId,
        OR: [{ phone }, { phone: { endsWith: phone.slice(-10) } }],
      },
    });
    if (optIn && optIn.phone !== phone) {
      await db.whatsAppOptIn.update({
        where: { id: optIn.id },
        data: { phone },
      });
    }
    const withinCustomerWindow = Boolean(
      conversation.windowExpiresAt && conversation.windowExpiresAt > new Date(),
    );
    if (!input.templateName && !withinCustomerWindow)
      throw new ValidationError(
        "The 24-hour WhatsApp customer-service window is closed. Send an approved template or ask the customer to message the business first.",
      );
    if ((!optIn || optIn.revokedAt) && !withinCustomerWindow)
      throw new ValidationError(
        "Customer has not opted in to WhatsApp messages",
      );
    const { message, event } = await db.$transaction(async (tx) => {
      const message = await tx.whatsAppMessage.create({
        data: {
          organizationId,
          conversationId: conversation.id,
          direction: "OUTBOUND",
          // A template name always means a template delivery. Keeping this
          // invariant here prevents callers that omit `type` from silently
          // sending an invalid free-form message outside Meta's 24-hour window.
          type: input.type ?? (input.templateName ? "template" : "text"),
          body: resolvedBody?.trim() || null,
          templateName: input.templateName || null,
          orderId: input.orderId || null,
          ticketId: input.ticketId || null,
          metadata: resolvedMetadata as object,
        },
      });
      const event = await tx.outboxEvent.create({
        data: {
          organizationId,
          type: "whatsapp.send",
          payload: { messageId: message.id },
          availableAt: new Date(),
        },
      });
      return { message, event };
    });
    try {
      await enqueueWhatsAppFast(
        "send_whatsapp_message",
        { organizationId, messageId: message.id },
        `whatsapp-send-${message.id}`,
        event.id,
      );
    } catch (error) {
      const reason =
        error instanceof Error
          ? error.message
          : "WhatsApp delivery queue is unavailable";
      logger.warn("whatsapp_send_fast_enqueue_deferred", {
        organization_id: organizationId,
        message_id: message.id,
        error: reason,
      });
    }
    return message;
  }

  async approvedTemplateFor(
    organizationId: string,
    kind: "order" | "ticket" | "generic",
  ): Promise<string> {
    const connection = await db.whatsAppConnection.findUnique({
      where: { organizationId },
      select: {
        orderTemplateName: true,
        ticketTemplateName: true,
        genericTemplateName: true,
      },
    });
    const configured =
      kind === "order"
        ? connection?.orderTemplateName
        : kind === "ticket"
          ? connection?.ticketTemplateName
          : connection?.genericTemplateName;
    const name = configured;
    if (name && name.toLowerCase() !== "hello_world") {
      const template = await db.whatsAppTemplate.findFirst({
        where: {
          organizationId,
          name,
          status: "APPROVED",
          category: "UTILITY",
          NOT: { name: { equals: "hello_world", mode: "insensitive" } },
        },
        select: { name: true },
      });
      if (template) return template.name;
    }
    // Lazily refresh provider templates on first use. A new organization must
    // not depend on a manual dashboard sync before its agent can send.
    try {
      await this.syncTemplates(organizationId);
    } catch (error) {
      logger.warn("whatsapp_template_sync_deferred", {
        err: error instanceof Error ? error.message : String(error),
        organization_id: organizationId,
        kind,
      });
    }
    const refreshed = name
      ? await db.whatsAppTemplate.findFirst({
          where: {
            organizationId,
            name,
            status: "APPROVED",
            category: "UTILITY",
            NOT: { name: { equals: "hello_world", mode: "insensitive" } },
          },
          select: { name: true },
        })
      : null;
    if (refreshed) return refreshed.name;
    throw new ValidationError(
      `No approved ${kind} WhatsApp template is configured for this organization`,
    );
  }

  async notifyOrder(
    organizationId: string,
    input: {
      phone?: string | null;
      orderId: string;
      status: string;
      customerName?: string | null;
      totalMinor?: number;
      currency?: string;
      agentId?: string | null;
    },
  ) {
    if (!input.phone)
      return { skipped: true as const, reason: "missing_phone" };
    const shareToken = createShareToken({
      organizationId,
      resource: "order",
      resourceId: input.orderId,
    });
    const url = `${getConfig().PUBLIC_APP_URL}/share/${shareToken}`;
    try {
      const [connection, order] = await Promise.all([
        db.whatsAppConnection.findUnique({
          where: { organizationId },
          select: { orderTemplateName: true, agentId: true },
        }),
        db.companyOrder.findFirst({
          where: { id: input.orderId, organizationId },
          select: {
            agentId: true,
            customerName: true,
            totalMinor: true,
            currency: true,
            items: {
              orderBy: { createdAt: "asc" },
              select: {
                name: true,
                quantity: true,
                product: { select: { imageUrl: true, imageStorageKey: true } },
              },
              take: 8,
            },
          },
        }),
      ]);
      const agentId = input.agentId || order?.agentId || connection?.agentId;
      const activeVersion = agentId
        ? await db.agentVersion.findFirst({
            where: {
              organizationId,
              agentId,
              status: "ACTIVE",
              agent: { status: "PUBLISHED", deletedAt: null },
            },
            orderBy: { versionNumber: "desc" },
            select: { config: true },
          })
        : null;
      const parsedConfig = agentConfigSchema.safeParse(activeVersion?.config);
      const agentConfig = parsedConfig.success ? parsedConfig.data : null;
      // An approved template is required outside Meta's 24-hour customer
      // service window. Inside an active window, fall back to a normal text
      // message while a newly submitted template is still under review.
      const templateName = await this.approvedTemplateFor(
        organizationId,
        "order",
      ).catch(() => undefined);
      const customerName = input.customerName || order?.customerName;
      const firstProduct = order?.items.find(
        (item) => item.product?.imageUrl || item.product?.imageStorageKey,
      )?.product;
      const headerImageUrl = firstProduct?.imageStorageKey
        ? ((await getStorage().getSignedUrl?.(
            firstProduct.imageStorageKey,
            600,
          )) ?? firstProduct.imageUrl)
        : firstProduct?.imageUrl;
      const body = composeWhatsAppOrderUpdate(agentConfig, {
        orderId: input.orderId,
        status: input.status,
        customerName,
        totalMinor: input.totalMinor ?? order?.totalMinor,
        currency: input.currency || order?.currency,
        items: order?.items,
        url,
      });
      await this.queueMessage({
        organizationId,
        phone: input.phone,
        orderId: input.orderId,
        type: templateName ? "template" : "text",
        templateName,
        body,
        metadata: {
          event:
            input.status.toLowerCase() === "confirmed"
              ? "order.confirmed"
              : "order.status_changed",
          url,
          agentId: agentId || null,
          agentBehaviorApplied: Boolean(agentConfig),
          templateVariables: [
            customerName || "Customer",
            `ORD-${input.orderId.slice(0, 8).toUpperCase()}`,
            input.status,
          ],
          templateButtonUrlSuffix: shareToken,
          templateHasUrlButton: templateName?.includes("_rich_") === true,
          templateHeaderImageUrl: templateName?.includes("_rich_")
            ? headerImageUrl || `${getConfig().PUBLIC_APP_URL}/sonrat-logo.png`
            : undefined,
          templateVariableValues: {
            customer_name: customerName || "Customer",
            status: input.status,
            details_url: url,
            order_reference: input.orderId.slice(0, 8).toUpperCase(),
            total: String(input.totalMinor ?? order?.totalMinor ?? ""),
          },
        },
      });
      return { queued: true as const };
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : "whatsapp_unavailable";
      logger.warn("whatsapp_order_notification_skipped", {
        organization_id: organizationId,
        order_id: input.orderId,
        reason,
      });
      return { skipped: true as const, reason };
    }
  }

  async notifyTicket(
    organizationId: string,
    input: {
      phone?: string | null;
      ticketId: string;
      status: string;
      subject: string;
    },
  ) {
    if (!input.phone)
      return { skipped: true as const, reason: "missing_phone" };
    const shareToken = createShareToken({
      organizationId,
      resource: "ticket",
      resourceId: input.ticketId,
    });
    const url = `${getConfig().PUBLIC_APP_URL}/share/${shareToken}`;
    try {
      const templateName = await this.approvedTemplateFor(
        organizationId,
        "ticket",
      ).catch(() => undefined);
      await this.queueMessage({
        organizationId,
        phone: input.phone,
        ticketId: input.ticketId,
        type: templateName ? "template" : "text",
        templateName,
        body: `Support ticket update: ${input.subject}. Status: ${input.status}. Details: ${url}`,
        metadata: {
          event: "ticket.status_changed",
          url,
          templateVariables: [
            `TKT-${input.ticketId.slice(0, 8).toUpperCase()}`,
            input.subject,
            input.status,
          ],
          templateButtonUrlSuffix: shareToken,
          templateHasUrlButton: templateName?.includes("_rich_") === true,
          templateVariableValues: {
            subject: input.subject,
            status: input.status,
            details_url: url,
          },
        },
      });
      return { queued: true as const };
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : "whatsapp_unavailable";
      logger.warn("whatsapp_ticket_notification_skipped", {
        organization_id: organizationId,
        ticket_id: input.ticketId,
        reason,
      });
      return { skipped: true as const, reason };
    }
  }

  async inbound(
    organizationId: string,
    phoneInput: string,
    body: string,
    providerMessageId?: string,
    profileName?: string,
  ) {
    const connection = await db.whatsAppConnection.findUnique({
      where: { organizationId },
    });
    if (!connection) throw new NotFoundError("WhatsApp connection");
    if (providerMessageId) {
      const existing = await db.whatsAppMessage.findFirst({
        where: { providerMessageId, organizationId },
      });
      if (existing) return existing;
    }
    const phone = normalizePhone(phoneInput);
    const normalizedContactPhone = normalizeSharedPhone(phoneInput, "IN").e164;
    let contact = await db.contact.findFirst({
      where: {
        organizationId,
        deletedAt: null,
        OR: [
          ...(normalizedContactPhone
            ? [{ normalizedPhone: normalizedContactPhone }]
            : []),
          { normalizedPhone: { endsWith: phone.slice(-10) } },
        ],
      },
    });
    const safeProfileName = profileName
      ?.replace(/\s+/g, " ")
      .trim()
      .slice(0, 200);
    if (!contact && normalizedContactPhone) {
      try {
        contact = await db.contact.create({
          data: {
            organizationId,
            name:
              safeProfileName || `WhatsApp ${normalizedContactPhone.slice(-4)}`,
            rawPhone: phoneInput,
            normalizedPhone: normalizedContactPhone,
            source: "whatsapp",
          },
        });
      } catch (error) {
        if ((error as { code?: string }).code !== "P2002") throw error;
        contact = await db.contact.findFirst({
          where: {
            organizationId,
            normalizedPhone: normalizedContactPhone,
            deletedAt: null,
          },
        });
      }
    } else if (
      contact &&
      safeProfileName &&
      (!contact.name.trim() ||
        /^(customer|whatsapp user|\+?\d+)$/i.test(contact.name.trim()))
    ) {
      contact = await db.contact.update({
        where: { id: contact.id },
        data: { name: safeProfileName },
      });
    }
    const conversation = await db.whatsAppConversation.upsert({
      where: {
        organizationId_customerPhone: { organizationId, customerPhone: phone },
      },
      update: {
        connectionId: connection.id,
        contactId: contact?.id ?? undefined,
        assignedAgentId: connection.agentId,
        lastCustomerMessageAt: new Date(),
        windowExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        status: "OPEN",
        optedOutAt: null,
      },
      create: {
        organizationId,
        connectionId: connection.id,
        customerPhone: phone,
        contactId: contact?.id ?? null,
        assignedAgentId: connection.agentId,
        lastCustomerMessageAt: new Date(),
        windowExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
    let persisted;
    try {
      persisted = await db.$transaction(async (tx) => {
        const incoming = await tx.whatsAppMessage.create({
          data: {
            organizationId,
            conversationId: conversation.id,
            direction: "INBOUND",
            body,
            providerMessageId: providerMessageId || null,
            status: "DELIVERED",
          },
        });
        const event = await tx.outboxEvent.create({
          data: {
            organizationId,
            type: "whatsapp.inbound.reply",
            payload: { messageId: incoming.id },
            availableAt: new Date(),
          },
        });
        return { message: incoming, event };
      });
    } catch (error) {
      // Meta retries the same webhook when the first acknowledgement is slow
      // or lost. providerMessageId is unique, so a concurrent retry may win
      // the insert; treat that as an idempotent success instead of enqueueing
      // a second AI reply.
      if (providerMessageId && (error as { code?: string }).code === "P2002") {
        const existing = await db.whatsAppMessage.findFirst({
          where: { organizationId, providerMessageId },
        });
        if (existing) return existing;
      }
      throw error;
    }
    const { message, event } = persisted;
    // The message and outbox event are already durable. Fast enqueue is a
    // latency optimization; the outbox worker remains the recovery path if
    // Pub/Sub is temporarily unavailable after the webhook is acknowledged.
    void enqueueWhatsAppFast(
      "process_whatsapp_inbound",
      { organizationId, messageId: message.id },
      `whatsapp-inbound-${message.id}`,
      event.id,
    ).catch((error) => {
      logger.warn("whatsapp_inbound_fast_enqueue_deferred", {
        organization_id: organizationId,
        message_id: message.id,
        error: error instanceof Error ? error.message : String(error),
      });
    });
    return message;
  }
}

export const whatsappService = new WhatsAppService();
