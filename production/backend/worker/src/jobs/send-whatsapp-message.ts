import { createDecipheriv, createHash, createHmac } from "node:crypto";
import { db } from "@sonrat/database";
import { getConfig } from "@sonrat/config";
import {
  normalizePhone as normalizeSharedPhone,
  parseWhatsAppTemplateParameters,
} from "@sonrat/shared";
import type { JobHandler } from "./types.js";
import { PermanentJobError, TransientJobError } from "../lib/retry.js";

type Data = { organizationId: string; messageId: string };

const TRANSIENT_META_CODES = new Set([
  "1",
  "2",
  "4",
  "17",
  "32",
  "613",
  "80007",
]);

export function isTransientMetaFailure(status: number, code?: string): boolean {
  return (
    status === 408 ||
    status === 425 ||
    status === 429 ||
    status >= 500 ||
    Boolean(code && TRANSIENT_META_CODES.has(code))
  );
}

function decrypt(value: string): string {
  const [version, iv, tag, ciphertext] = value.split(":");
  if (version !== "v1" || !iv || !tag || !ciphertext)
    throw new Error("Invalid WhatsApp credential");
  const key = createHash("sha256")
    .update(getConfig().AUTH_SECRET)
    .update("sonrat-whatsapp-v1")
    .digest();
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

function normalizeWhatsAppRecipient(phone: string): string {
  const normalized = normalizeSharedPhone(phone, "IN");
  if (!normalized.valid || !normalized.e164)
    throw new Error("Invalid WhatsApp recipient number");
  return normalized.e164.slice(1);
}

export const sendWhatsAppMessage: JobHandler<Data> = async (job) => {
  const message = await db.whatsAppMessage.findFirst({
    where: {
      id: job.data.messageId,
      organizationId: job.data.organizationId,
      status: "QUEUED",
    },
    include: { conversation: { include: { connection: true } } },
  });
  if (!message) return { skipped: true };
  const claimed = await db.whatsAppMessage.updateMany({
    where: {
      id: message.id,
      organizationId: job.data.organizationId,
      status: "QUEUED",
    },
    data: { status: "SENDING", errorCode: null, errorMessage: null },
  });
  if (claimed.count !== 1) return { skipped: true, reason: "already_claimed" };
  const connection = message.conversation.connection;
  if (
    message.type !== "template" &&
    (!message.conversation.windowExpiresAt ||
      message.conversation.windowExpiresAt <= new Date())
  ) {
    await db.whatsAppMessage.update({
      where: { id: message.id },
      data: {
        status: "FAILED",
        errorCode: "WINDOW_EXPIRED",
        errorMessage:
          "Use an approved template outside the 24-hour customer-service window",
      },
    });
    return { failed: true, reason: "window_expired" };
  }
  const token = decrypt(connection.encryptedAccessToken);
  if (!connection.encryptedAppSecret) {
    await db.whatsAppMessage.update({
      where: { id: message.id },
      data: {
        status: "FAILED",
        errorCode: "ORG_APP_SECRET_MISSING",
        errorMessage:
          "This organization has not configured its Meta app secret",
      },
    });
    return { failed: true, reason: "organization_app_secret_missing" };
  }
  const appSecret = decrypt(connection.encryptedAppSecret);
  let templateLanguage = "en_US";
  let expectedTemplateVariables: number | null = null;
  let templateParameterNames: string[] = [];
  let templateParameterFormat: "NAMED" | "POSITIONAL" = "POSITIONAL";
  if (message.type === "template" && message.templateName) {
    const metadataLanguage = (
      message.metadata as { templateLanguage?: unknown } | null
    )?.templateLanguage;
    const template = await db.whatsAppTemplate.findFirst({
      where: {
        organizationId: job.data.organizationId,
        name: message.templateName,
        status: "APPROVED",
        ...(typeof metadataLanguage === "string" && metadataLanguage
          ? { language: metadataLanguage }
          : {}),
      },
    });
    if (template) {
      templateLanguage = template.language;
      const parameters = parseWhatsAppTemplateParameters(template.body);
      expectedTemplateVariables = parameters.names.length;
      templateParameterNames = parameters.names;
      templateParameterFormat = parameters.format;
    } else {
      if (typeof metadataLanguage === "string" && metadataLanguage)
        templateLanguage = metadataLanguage;
      const metadataNames = (
        message.metadata as { templateParameterNames?: unknown } | null
      )?.templateParameterNames;
      const metadataFormat = (
        message.metadata as { templateParameterFormat?: unknown } | null
      )?.templateParameterFormat;
      if (Array.isArray(metadataNames))
        templateParameterNames = metadataNames.map(String);
      if (metadataFormat === "NAMED") templateParameterFormat = "NAMED";
    }
  }
  const templateVariables = Array.isArray(
    (message.metadata as { templateVariables?: unknown[] } | null)
      ?.templateVariables,
  )
    ? (
        message.metadata as { templateVariables: unknown[] }
      ).templateVariables.map((text, index) => ({
        type: "text",
        text: String(text),
        ...(templateParameterFormat === "NAMED" && templateParameterNames[index]
          ? { parameter_name: templateParameterNames[index] }
          : {}),
      }))
    : [];
  if (
    message.type === "template" &&
    expectedTemplateVariables !== null &&
    message.templateName?.toLowerCase() !== "hello_world" &&
    templateVariables.length !== expectedTemplateVariables
  ) {
    const errorMessage = `Template ${message.templateName} requires ${expectedTemplateVariables} value${expectedTemplateVariables === 1 ? "" : "s"}; received ${templateVariables.length}`;
    await db.whatsAppMessage.update({
      where: { id: message.id },
      data: {
        status: "FAILED",
        errorCode: "TEMPLATE_PARAMETER_MISMATCH",
        errorMessage,
      },
    });
    return { failed: true, reason: "template_parameter_mismatch" };
  }
  // Meta's built-in hello_world template has no body placeholders. Sending a
  // body component, even with one value, is rejected with error 132000.
  const buttonUrlSuffix = (
    message.metadata as { templateButtonUrlSuffix?: unknown } | null
  )?.templateButtonUrlSuffix;
  const templateHasUrlButton =
    (message.metadata as { templateHasUrlButton?: unknown } | null)
      ?.templateHasUrlButton === true;
  const templateButtonIndex = (
    message.metadata as { templateButtonIndex?: unknown } | null
  )?.templateButtonIndex;
  const headerImageUrl = (
    message.metadata as { templateHeaderImageUrl?: unknown } | null
  )?.templateHeaderImageUrl;
  const templateComponents =
    message.templateName?.toLowerCase() === "hello_world"
      ? undefined
      : [
          ...(templateVariables.length
            ? [{ type: "body", parameters: templateVariables }]
            : []),
          ...(typeof headerImageUrl === "string" &&
          /^https:\/\//i.test(headerImageUrl)
            ? [
                {
                  type: "header",
                  parameters: [
                    { type: "image", image: { link: headerImageUrl } },
                  ],
                },
              ]
            : []),
          ...(templateHasUrlButton &&
          typeof buttonUrlSuffix === "string" &&
          buttonUrlSuffix
            ? [
                {
                  type: "button",
                  sub_type: "url",
                  index:
                    typeof templateButtonIndex === "number" &&
                    Number.isInteger(templateButtonIndex) &&
                    templateButtonIndex >= 0
                      ? String(templateButtonIndex)
                      : "0",
                  parameters: [{ type: "text", text: buttonUrlSuffix }],
                },
              ]
            : []),
        ];
  const recipient = normalizeWhatsAppRecipient(
    message.conversation.customerPhone,
  );
  const body =
    message.type === "template"
      ? {
          messaging_product: "whatsapp",
          to: recipient,
          type: "template",
          template: {
            name: message.templateName,
            language: { code: templateLanguage },
            components: templateComponents?.length
              ? templateComponents
              : undefined,
          },
        }
      : message.type === "image"
        ? (() => {
            const imageUrl = (message.metadata as { imageUrl?: unknown } | null)
              ?.imageUrl;
            if (typeof imageUrl !== "string" || !/^https:\/\//i.test(imageUrl))
              throw new Error(
                "Product image must be a publicly reachable HTTPS URL",
              );
            return {
              messaging_product: "whatsapp",
              to: recipient,
              type: "image",
              image: { link: imageUrl, caption: message.body || undefined },
            };
          })()
        : {
            messaging_product: "whatsapp",
            to: recipient,
            type: "text",
            text: { body: message.body || "" },
          };
  const messageUrl = new URL(
    `${getConfig().WHATSAPP_GRAPH_API_VERSION}/${connection.phoneNumberId}/messages`,
    "https://graph.facebook.com/",
  );
  if (appSecret)
    messageUrl.searchParams.set(
      "appsecret_proof",
      createHmac("sha256", appSecret).update(token).digest("hex"),
    );
  let response: Response;
  try {
    response = await fetch(messageUrl, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch (error) {
    const messageText =
      error instanceof Error ? error.message : "Meta network request failed";
    await db.whatsAppMessage.update({
      where: { id: message.id },
      data: {
        status: "QUEUED",
        errorCode: "NETWORK_ERROR",
        errorMessage: messageText,
      },
    });
    throw new TransientJobError(messageText);
  }
  const result = (await response.json().catch(() => ({}))) as {
    messages?: Array<{ id?: string }>;
    error?: {
      code?: string;
      message?: string;
      error_data?: { details?: string };
    };
  };
  if (!response.ok) {
    const detail = result.error?.error_data?.details;
    const errorMessage =
      [result.error?.message, detail].filter(Boolean).join(" — ") ||
      "WhatsApp provider rejected the message";
    const errorCode = String(result.error?.code || response.status);
    const transient = isTransientMetaFailure(response.status, errorCode);
    const finalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 5);
    await db.whatsAppMessage.update({
      where: { id: message.id },
      data: {
        // Keep retryable deliveries queued. The worker retries them with
        // backoff; only the final attempt becomes terminal.
        status: transient && !finalAttempt ? "QUEUED" : "FAILED",
        errorCode,
        errorMessage,
      },
    });
    if (String(result.error?.code) === "190") {
      await db.whatsAppConnection.update({
        where: { id: connection.id },
        data: {
          status: "ERROR",
          lastProviderError:
            "Meta rejected outbound authentication (190). Update this organization’s WhatsApp access token; the existing webhook connection was preserved.",
        },
      });
    }
    if (transient) throw new TransientJobError(errorMessage);
    throw new PermanentJobError(errorMessage);
  }
  const providerMessageId = result.messages?.[0]?.id;
  if (!providerMessageId) {
    const errorMessage =
      "WhatsApp accepted no message ID; delivery cannot be confirmed";
    await db.whatsAppMessage.update({
      where: { id: message.id },
      data: {
        status: "FAILED",
        errorCode: "MISSING_PROVIDER_MESSAGE_ID",
        errorMessage,
      },
    });
    throw new Error(errorMessage);
  }
  await db.whatsAppMessage.update({
    where: { id: message.id },
    data: {
      status: "SENT",
      providerMessageId,
      sentAt: new Date(),
      errorCode: null,
      errorMessage: null,
    },
  });
  return { sent: true, providerMessageId };
};
