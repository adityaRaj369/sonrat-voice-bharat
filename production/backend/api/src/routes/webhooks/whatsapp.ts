import { Hono } from "hono";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@sonrat/database";
import { logger } from "../../lib/logger.js";
import {
  decryptWhatsAppSecret,
  whatsappService,
} from "../../services/whatsapp.service.js";
import { hashToken } from "../../lib/crypto.js";

const whatsapp = new Hono();

/** Accept only a tenant token generated in that organization’s dashboard. */
whatsapp.get("/", async (c) => {
  const mode = c.req.query("hub.mode");
  const token = c.req.query("hub.verify_token");
  const challenge = c.req.query("hub.challenge");
  if (
    mode === "subscribe" &&
    token &&
    Boolean(
      await db.whatsAppConnection.findFirst({
        where: { webhookVerifyTokenHash: hashToken(token), status: "ACTIVE" },
        select: { id: true },
      }),
    )
  )
    return c.text(challenge || "", 200);
  return c.json({ error: "Verification failed" }, 403);
});

/** Webhooks are acknowledged quickly; messages are persisted after tenant resolution. */
whatsapp.post("/", async (c) => {
  const rawBody = await c.req.text();
  const body = (JSON.parse(rawBody || "{}") || {}) as Record<string, unknown>;
  const entries = Array.isArray(body.entry) ? body.entry : [];
  const phoneIds = entries
    .flatMap((rawEntry) => {
      const entry = rawEntry as { changes?: unknown[] };
      return (Array.isArray(entry.changes) ? entry.changes : []).map(
        (rawChange) =>
          String(
            (
              rawChange as {
                value?: { metadata?: { phone_number_id?: string } };
              }
            ).value?.metadata?.phone_number_id || "",
          ),
      );
    })
    .filter(Boolean);
  const connections = phoneIds.length
    ? await db.whatsAppConnection.findMany({
        where: { phoneNumberId: { in: phoneIds }, status: "ACTIVE" },
        select: {
          organizationId: true,
          phoneNumberId: true,
          encryptedAppSecret: true,
        },
      })
    : [];
  if (connections.length !== 1 || !connections[0]?.encryptedAppSecret)
    return c.json({ error: "Unknown or incomplete WhatsApp connection" }, 401);
  const appSecret = decryptWhatsAppSecret(connections[0].encryptedAppSecret);
  const signature = c.req.header("x-hub-signature-256");
  if (appSecret) {
    const expected = `sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`;
    const actual = Buffer.from(signature || "");
    const expectedBuffer = Buffer.from(expected);
    if (
      actual.length !== expectedBuffer.length ||
      !timingSafeEqual(actual, expectedBuffer)
    )
      return c.json({ error: "Invalid webhook signature" }, 401);
  }
  let accepted = 0;
  for (const rawEntry of entries) {
    const entry = rawEntry as { changes?: unknown[] };
    for (const rawChange of Array.isArray(entry.changes) ? entry.changes : []) {
      const value =
        (rawChange as { value?: Record<string, unknown> }).value ?? {};
      const metadata = (value.metadata ?? {}) as { phone_number_id?: string };
      const phoneNumberId = metadata.phone_number_id;
      if (!phoneNumberId) continue;
      const connection = connections[0];
      if (!connection || connection.phoneNumberId !== phoneNumberId) continue;
      const profileNames = new Map<string, string>();
      for (const rawContact of Array.isArray(value.contacts)
        ? value.contacts
        : []) {
        const contact = rawContact as {
          wa_id?: string;
          profile?: { name?: string };
        };
        const profileName = contact.profile?.name?.trim();
        if (contact.wa_id && profileName)
          profileNames.set(contact.wa_id, profileName);
      }
      const messages = Array.isArray(value.messages) ? value.messages : [];
      for (const rawMessage of messages) {
        const message = rawMessage as {
          from?: string;
          id?: string;
          text?: { body?: string };
          button?: { text?: string };
          interactive?: {
            button_reply?: { title?: string };
            list_reply?: { title?: string };
          };
        };
        if (!message.from) continue;
        const text = (
          message.text?.body ??
          message.button?.text ??
          message.interactive?.button_reply?.title ??
          message.interactive?.list_reply?.title
        )?.trim();
        if (!text) continue;
        if (/^(stop|unsubscribe|cancel)$/i.test(text)) {
          await whatsappService.revokeOptIn(
            connection.organizationId,
            message.from,
          );
          accepted += 1;
          continue;
        }
        // Acknowledge only after the inbound message and outbox event are
        // durable. AI generation and provider delivery remain asynchronous.
        try {
          await whatsappService.inbound(
            connection.organizationId,
            message.from,
            text,
            message.id,
            profileNames.get(message.from),
          );
        } catch (error) {
          logger.error("whatsapp_inbound_persistence_failed", {
            organization_id: connection.organizationId,
            provider_message_id: message.id,
            error: error instanceof Error ? error.message : String(error),
          });
          // Meta will retry the webhook. providerMessageId uniqueness makes
          // that retry safe when a previous attempt partially completed.
          return c.json({ error: "Inbound message was not persisted" }, 503);
        }
        accepted += 1;
      }
      const statuses = Array.isArray(value.statuses) ? value.statuses : [];
      for (const rawStatus of statuses) {
        const status = rawStatus as {
          id?: string;
          status?: string;
          errors?: Array<{
            code?: string;
            title?: string;
            message?: string;
            error_data?: { details?: string };
          }>;
        };
        if (!status.id || !status.status) continue;
        const mapped =
          status.status === "delivered"
            ? "DELIVERED"
            : status.status === "read"
              ? "READ"
              : status.status === "failed"
                ? "FAILED"
                : status.status === "sent"
                  ? "SENT"
                  : null;
        if (!mapped) continue;
        await db.whatsAppMessage.updateMany({
          where: {
            providerMessageId: status.id,
            organizationId: connection.organizationId,
            // Meta can deliver receipts out of order or retry the same receipt.
            ...(mapped === "SENT"
              ? { status: { notIn: ["DELIVERED", "READ", "FAILED"] as const } }
              : mapped === "DELIVERED" || mapped === "FAILED"
                ? { status: { notIn: ["DELIVERED", "READ"] as const } }
                : {}),
          },
          data: {
            status: mapped,
            deliveredAt: mapped === "DELIVERED" ? new Date() : undefined,
            readAt: mapped === "READ" ? new Date() : undefined,
            errorCode: status.errors?.[0]?.code
              ? String(status.errors[0].code)
              : undefined,
            errorMessage:
              [
                status.errors?.[0]?.title,
                status.errors?.[0]?.message,
                status.errors?.[0]?.error_data?.details,
              ]
                .filter(Boolean)
                .join(" — ") || undefined,
          },
        });
      }
    }
  }
  logger.info("whatsapp_webhook_accepted", { accepted });
  return c.json({ ok: true, accepted });
});

export default whatsapp;
