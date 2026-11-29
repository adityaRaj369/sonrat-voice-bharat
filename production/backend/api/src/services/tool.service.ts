import { AgentRoutingService } from "./agent-routing.service.js";
import { db, type Prisma } from "@sonrat/database";
import {
  NotFoundError,
  ToolExecutionError,
  ValidationError,
  normalizePhone,
  TOOL_NAMES,
  toolInputSchemas,
  type ToolName,
  agentConfigSchema,
  composeWhatsAppCatalogReply,
  resolveProductTemplateValues,
  runtimeToolsForPurpose,
  inboundSupportConfig,
  isCommerceRequest,
  isSupportRequest,
  type AgentConfig,
} from "@sonrat/shared";
import { z } from "zod";
import { logger } from "../lib/logger.js";
import { CallStateService } from "./call-state.service.js";
import { LeadService } from "./lead.service.js";
import { HandoffService } from "./handoff.service.js";
import { SupportService } from "./support.service.js";
import { CompanyAgentService } from "./company-agent.service.js";
import { AuditService } from "./audit.service.js";
import { whatsappService } from "./whatsapp.service.js";
import { getStorage } from "../lib/storage.js";

export { TOOL_NAMES } from "@sonrat/shared";

async function awaitWhatsAppProviderAcceptance(messageId: string) {
  const deadline = Date.now() + 2_500;
  do {
    const message = await db.whatsAppMessage.findUnique({
      where: { id: messageId },
      select: { status: true, errorMessage: true, providerMessageId: true },
    });
    if (!message) throw new ValidationError("WhatsApp message was not found");
    if (message.status === "FAILED")
      throw new ValidationError(
        message.errorMessage || "WhatsApp rejected the message",
      );
    if (["SENT", "DELIVERED", "READ"].includes(message.status)) return message;
    await new Promise((resolve) => setTimeout(resolve, 250));
  } while (Date.now() < deadline);
  return null;
}

type SalesDisposition = {
  outcome:
    | "INTERESTED"
    | "NOT_INTERESTED"
    | "CALLBACK_REQUESTED"
    | "APPOINTMENT_BOOKED"
    | "CONVERTED"
    | "WRONG_NUMBER"
    | "NO_ANSWER"
    | "BUSY"
    | "FAILED"
    | "HUMAN_HANDOFF"
    | "DO_NOT_CALL";
  leadStatus: string;
  interestLevel?: string;
};

export function inferSalesDisposition(
  args: Record<string, unknown>,
): SalesDisposition {
  const status = String(args.status ?? "")
    .trim()
    .toLowerCase()
    .replace(/[ _-]+/g, "_");
  const aliases: Record<string, SalesDisposition> = {
    interested: {
      outcome: "INTERESTED",
      leadStatus: "interested",
      interestLevel: "HIGH",
    },
    qualified: {
      outcome: "INTERESTED",
      leadStatus: "interested",
      interestLevel: "HIGH",
    },
    not_interested: {
      outcome: "NOT_INTERESTED",
      leadStatus: "not_interested",
      interestLevel: "LOW",
    },
    declined: {
      outcome: "NOT_INTERESTED",
      leadStatus: "not_interested",
      interestLevel: "LOW",
    },
    callback_requested: {
      outcome: "CALLBACK_REQUESTED",
      leadStatus: "callback_requested",
      interestLevel: "MEDIUM",
    },
    callback: {
      outcome: "CALLBACK_REQUESTED",
      leadStatus: "callback_requested",
      interestLevel: "MEDIUM",
    },
    appointment_booked: {
      outcome: "APPOINTMENT_BOOKED",
      leadStatus: "appointment_booked",
      interestLevel: "HIGH",
    },
    converted: {
      outcome: "CONVERTED",
      leadStatus: "converted",
      interestLevel: "HIGH",
    },
    do_not_call: {
      outcome: "DO_NOT_CALL",
      leadStatus: "do_not_call",
      interestLevel: "NONE",
    },
    dnc: {
      outcome: "DO_NOT_CALL",
      leadStatus: "do_not_call",
      interestLevel: "NONE",
    },
    wrong_number: {
      outcome: "WRONG_NUMBER",
      leadStatus: "wrong_number",
      interestLevel: "NONE",
    },
  };
  if (Object.hasOwn(aliases, status)) return aliases[status]!;
  throw new ValidationError(
    "A clear sales disposition is required; use interested, not_interested, callback_requested, appointment_booked, converted, do_not_call, or wrong_number",
  );
}

async function latestCustomerEvidence(callId: string, organizationId: string) {
  const message = await db.conversationMessage.findFirst({
    where: {
      conversation: { callId, organizationId },
      role: "user",
    },
    orderBy: { createdAt: "desc" },
  });
  return message
    ? {
        messageId: message.id,
        text: message.content,
        language: message.language,
        at: message.createdAt.toISOString(),
      }
    : null;
}

function outcomeMetadata(input: {
  evidence?: Record<string, unknown> | null;
  confidence?: number;
}): Prisma.InputJsonObject {
  return {
    evidence: input.evidence ? [input.evidence as Prisma.InputJsonObject] : [],
    confidence: input.confidence ?? null,
    classifier: "tool_execution",
  };
}

function readableReference(prefix: "TKT" | "ORD", id: string) {
  return `${prefix}-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

function withOrderReference<T extends { id: string }>(order: T) {
  return { ...order, orderReference: readableReference("ORD", order.id) };
}

function referencePrefix(value: string | undefined, prefix: "TKT" | "ORD") {
  if (!value) return undefined;
  const normalized = value.trim().toUpperCase().replace(/-/g, "");
  const expected = prefix;
  const raw = normalized.startsWith(expected)
    ? normalized.slice(expected.length)
    : normalized;
  return /^[0-9A-F]{8,32}$/.test(raw) ? raw.toLowerCase() : undefined;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

async function ensureSupportTicketForCall(input: {
  organizationId: string;
  callId: string;
  contactId: string | null;
  evidence: { text: string };
}) {
  const existing = await db.supportTicket.findFirst({
    where: { organizationId: input.organizationId, callId: input.callId },
  });
  if (existing) return existing;
  const description = input.evidence.text.trim();
  const subject =
    description
      .split(/[.!?\n]/)
      .find((part) => part.trim())
      ?.trim()
      .slice(0, 160) || "Inbound support request";
  return new SupportService().create(
    input.organizationId,
    null,
    {
      subject,
      description,
      category: "general",
      priority: /urgent|critical|not working|failed|refund|payment/i.test(
        description,
      )
        ? "high"
        : "normal",
      contactId: input.contactId,
      callId: input.callId,
    },
    `auto-live-ticket:${input.callId}`,
  );
}

export class ToolService {
  constructor(
    private readonly leads = new LeadService(),
    private readonly handoff = new HandoffService(),
    private readonly callState = new CallStateService(),
    private readonly companyAgent = new CompanyAgentService(),
    private readonly audit = new AuditService(),
  ) {}

  async execute(input: {
    organizationId: string;
    callId: string;
    toolName: string;
    args: unknown;
    idempotencyKey: string;
  }) {
    if (!TOOL_NAMES.includes(input.toolName as ToolName)) {
      throw new ValidationError(`Unknown tool: ${input.toolName}`);
    }
    const toolName = input.toolName as ToolName;

    const call = await db.call.findFirst({
      where: { id: input.callId, organizationId: input.organizationId },
      include: { agentVersion: true },
    });
    if (!call) throw new NotFoundError("Call");
    const supportCall = call.direction === "INBOUND" && call.provider !== "whatsapp";
    const config = supportCall ? inboundSupportConfig(call.agentVersion.config) : agentConfigSchema.parse(call.agentVersion.config);
    if (supportCall && toolName === "route_to_agent")
      throw new ValidationError("Inbound support cannot route to a sales agent");
    if (
      !(
        toolName === "route_to_agent" &&
        (call.metadata as Record<string, unknown> | null)?.routingRootVersionId
      ) &&
      !runtimeToolsForPurpose(config).includes(toolName)
    )
      throw new ValidationError(
        `Action is not enabled for this agent version: ${toolName}`,
      );
    const args = toolInputSchemas[toolName].parse(input.args);
    if (
      "contactId" in args &&
      args.contactId &&
      args.contactId !== call.contactId
    )
      throw new ValidationError("Action must target the customer on this call");

    const latestEvidence =
      toolName === "get_order_status" || toolName === "get_ticket"
        ? await latestCustomerEvidence(input.callId, input.organizationId)
        : null;
    if (
      latestEvidence &&
      toolName === "get_order_status" &&
      isSupportRequest(latestEvidence.text) && !/order|delivery|shipment|tracking/i.test(latestEvidence.text)
    ) {
      throw new ValidationError(
        "This caller is asking about a complaint or support ticket. Use get_ticket, not get_order_status.",
      );
    }
    if (
      latestEvidence &&
      toolName === "get_ticket" &&
      isCommerceRequest(latestEvidence.text)
    ) {
      throw new ValidationError(
        "This caller is asking about an order or product. Use get_order_status, not get_ticket.",
      );
    }
    if (
      toolName !== "get_ticket" &&
      "phone" in args &&
      typeof args.phone === "string" &&
      args.phone
    ) {
      const contact = call.contactId
        ? await db.contact.findFirst({
            where: { id: call.contactId, organizationId: input.organizationId },
          })
        : null;
      const phone = normalizePhone(args.phone);
      if (!phone.e164 || phone.e164 !== contact?.normalizedPhone)
        throw new ValidationError("Phone does not match this call's customer");
    }

    const existing = await db.toolExecution.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId: input.organizationId,
          idempotencyKey: input.idempotencyKey,
        },
      },
    });
    if (existing?.status === "completed" && existing.output != null) {
      if (existing.callId !== input.callId || existing.toolName !== toolName)
        throw new ValidationError("Idempotency key belongs to another action");
      return existing.output;
    }
    if (existing?.status === "pending") {
      throw new ToolExecutionError("Tool execution already in progress");
    }

    if (existing)
      throw new ToolExecutionError(
        "Previous action failed; reconcile its result before retrying",
      );

    const execution = existing
      ? existing
      : await db.toolExecution.create({
          data: {
            organizationId: input.organizationId,
            callId: input.callId,
            toolName,
            input: args as object,
            status: "pending",
            idempotencyKey: input.idempotencyKey,
          },
        });

    const started = Date.now();
    try {
      const output = await this.dispatch(toolName, {
        organizationId: input.organizationId,
        call,
        config,
        args: args as Record<string, unknown>,
      });

      await db.toolExecution.update({
        where: { id: execution.id },
        data: {
          status: "completed",
          output: output as object,
          completedAt: new Date(),
          durationMs: Date.now() - started,
        },
      });

      logger.info("tool_executed", {
        organization_id: input.organizationId,
        call_id: input.callId,
        tool: toolName,
      });
      await this.audit.log({
        organizationId: input.organizationId,
        action: "voice.tool.execute",
        resource: "tool_execution",
        resourceId: execution.id,
        metadata: {
          toolName,
          callId: input.callId,
          durationMs: Date.now() - started,
        },
        outcome: "success",
      });

      return output;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Tool failed";
      await db.toolExecution.update({
        where: { id: execution.id },
        data: {
          status: "failed",
          error: message,
          completedAt: new Date(),
          durationMs: Date.now() - started,
        },
      });
      await this.audit.log({
        organizationId: input.organizationId,
        action: "voice.tool.execute",
        resource: "tool_execution",
        resourceId: execution.id,
        metadata: { toolName, callId: input.callId, error: message },
        outcome: "failure",
      });
      throw err;
    }
  }

  private async dispatch(
    toolName: ToolName,
    ctx: {
      organizationId: string;
      call: {
        id: string;
        contactId: string | null;
        agentId: string;
        agentVersionId: string;
        metadata: unknown;
      };
      config: AgentConfig;
      args: Record<string, unknown>;
    },
  ) {
    const callMetadata =
      ctx.call.metadata && typeof ctx.call.metadata === "object"
        ? (ctx.call.metadata as Record<string, unknown>)
        : {};
    // Every inbound WhatsApp message has its own technical Call record. Keep
    // one cart per verified WhatsApp contact instead of creating a new cart
    // for every chat bubble.
    const cartCallId = callMetadata.channel === "whatsapp" ? null : ctx.call.id;
    switch (toolName) {
      case "send_whatsapp": {
        if (ctx.args.customerConsented !== true) {
          throw new ValidationError(
            "Ask for explicit WhatsApp consent before sending a message",
          );
        }
        const metadata =
          ctx.call.metadata && typeof ctx.call.metadata === "object"
            ? (ctx.call.metadata as { callerPhone?: unknown })
            : {};
        // Provider callbacks do not always persist callerPhone into call
        // metadata. Fall back to the contact created/verified for this call,
        // scoped to the same organization, instead of trusting a number
        // supplied by the model or another customer record.
        const contact =
          !metadata.callerPhone && ctx.call.contactId
            ? await db.contact.findFirst({
                where: {
                  id: ctx.call.contactId,
                  organizationId: ctx.organizationId,
                  deletedAt: null,
                },
                select: { normalizedPhone: true, rawPhone: true },
              })
            : null;
        const callerPhone =
          typeof metadata.callerPhone === "string"
            ? metadata.callerPhone
            : (contact?.normalizedPhone ?? contact?.rawPhone ?? undefined);
        if (!callerPhone)
          throw new ValidationError(
            "A verified caller phone number is required before sending WhatsApp",
          );
        if (
          typeof ctx.args.phone === "string" &&
          normalizePhone(ctx.args.phone).e164 !==
            normalizePhone(callerPhone).e164
        ) {
          throw new ValidationError(
            "WhatsApp can only be sent to the verified caller number",
          );
        }
        const phone = callerPhone;
        const normalizedWhatsAppPhone = normalizePhone(phone).e164;
        if (!normalizedWhatsAppPhone)
          throw new ValidationError(
            "A valid verified WhatsApp phone number is required",
          );
        const orderId =
          typeof ctx.args.orderId === "string" ? ctx.args.orderId : undefined;
        const ticketId =
          typeof ctx.args.ticketId === "string" ? ctx.args.ticketId : undefined;
        const productIds = Array.isArray(ctx.args.productIds)
          ? ctx.args.productIds.filter(
              (value): value is string => typeof value === "string",
            )
          : [];
        const productNames = Array.isArray(ctx.args.productNames)
          ? ctx.args.productNames.filter(
              (value): value is string => typeof value === "string",
            )
          : [];
        if (productIds.length || productNames.length) {
          const validProductIds = productIds.filter(
            (value) => z.string().uuid().safeParse(value).success,
          );
          const products = await db.companyProduct.findMany({
            where: {
              organizationId: ctx.organizationId,
              ...(validProductIds.length
                ? { id: { in: validProductIds } }
                : productNames.length
                  ? {
                      OR: productNames.flatMap((name) => [
                        {
                          name: {
                            contains: name,
                            mode: "insensitive" as const,
                          },
                        },
                        {
                          sku: { contains: name, mode: "insensitive" as const },
                        },
                      ]),
                    }
                  : { id: { in: [] } }),
              isActive: true,
            },
            select: {
              id: true,
              name: true,
              sku: true,
              category: true,
              description: true,
              priceMinor: true,
              currency: true,
              stock: true,
              imageUrl: true,
              imageStorageKey: true,
            },
          });
          const byId = new Map(
            products.map((product) => [product.id, product]),
          );
          const selected = validProductIds.length
            ? validProductIds.map((id) => byId.get(id)).filter(Boolean)
            : products;
          if (!selected.length)
            throw new ValidationError(
              "The requested products are not active in this organization catalog",
            );
          const missing = validProductIds.filter((id) => !byId.has(id));
          if (missing.length)
            throw new ValidationError(
              "One or more requested products are no longer active",
            );
          const resolvedSelected = await Promise.all(
            selected.map(async (product) => {
              if (!product) return product;
              const imageUrl = product.imageStorageKey
                ? await getStorage().getSignedUrl?.(
                    product.imageStorageKey,
                    3600,
                  )
                : product.imageUrl;
              return { ...product, imageUrl: imageUrl ?? product.imageUrl };
            }),
          );
          const productSummary = composeWhatsAppCatalogReply(
            ctx.config,
            resolvedSelected.filter(
              (product): product is NonNullable<typeof product> =>
                Boolean(product),
            ),
          );
          const conversation = await db.whatsAppConversation.findUnique({
            where: {
              organizationId_customerPhone: {
                organizationId: ctx.organizationId,
                customerPhone: normalizedWhatsAppPhone,
              },
            },
            select: { windowExpiresAt: true },
          });
          const withinCustomerWindow = Boolean(
            conversation?.windowExpiresAt &&
            conversation.windowExpiresAt > new Date(),
          );
          if (callMetadata.channel !== "whatsapp") await whatsappService.upsertOptIn(ctx.organizationId, {
            phone,
            source: "voice_call_consent",
            categories: ["marketing", "order_updates"],
          });
          const firstProduct = resolvedSelected.find(Boolean);
          // Multiple items inside the window retain their individual image captions.
          const richTemplate = ctx.args.includeProductImages === true && firstProduct?.imageUrl && selected.length === 1
            ? await whatsappService.approvedProductTemplateFor(ctx.organizationId, typeof ctx.args.language === "string" ? ctx.args.language : ctx.config.languages.defaultLanguage, withinCustomerWindow)
            : null;
          if (!withinCustomerWindow || richTemplate) {
            const templateName =
              richTemplate?.name ||
              (await whatsappService.approvedTemplateFor(
                ctx.organizationId,
                "generic",
              ));
            if (!templateName)
              throw new ValidationError(
                "Meta requires an approved generic WhatsApp template before this business can start a new customer conversation",
              );
            const price = firstProduct
              ? new Intl.NumberFormat("en-IN", {
                  style: "currency",
                  currency: firstProduct.currency.toUpperCase(),
                  maximumFractionDigits: 2,
                }).format(firstProduct.priceMinor / 100)
              : "";
            const templateVariables = richTemplate
              ? resolveProductTemplateValues(richTemplate, {
                  customerName: "{{customer_name}}",
                  productName: firstProduct?.name || "Product details",
                  price,
                  description: firstProduct?.description || "",
                  summary: productSummary.slice(0, 900),
                })
              : templateName.toLowerCase() === "hello_world"
                ? []
                : [
                    firstProduct?.name ?? "Product details",
                    productSummary.slice(0, 900),
                    "Reply to continue and receive available product images.",
                  ];
            const message = await whatsappService.queueMessage({
              organizationId: ctx.organizationId,
              phone,
              body: productSummary,
              type: "template",
              templateName,
              orderId,
              ticketId,
              metadata: {
                event: "voice_agent_product_details_template",
                callId: ctx.call.id,
                agentId: ctx.call.agentId,
                productIds: selected.map((product) => product!.id),
                imagesPendingCustomerReply:
                  ctx.args.includeProductImages === true && !richTemplate,
                templateVariables,
                templateLanguage: richTemplate?.language,
                templateParameterNames: richTemplate?.parameterNames,
                templateParameterFormat: richTemplate?.parameterFormat,
                templateHeaderImageUrl: richTemplate?.hasImageHeader
                  ? firstProduct?.imageUrl
                  : undefined,
                templateHasUrlButton: Boolean(
                  richTemplate && richTemplate.dynamicUrlButtonIndex !== null,
                ),
                templateButtonIndex:
                  richTemplate?.dynamicUrlButtonIndex ?? undefined,
                templateButtonUrlSuffix:
                  richTemplate && richTemplate.dynamicUrlButtonIndex !== null
                    ? firstProduct?.id
                    : undefined,
              },
            });
            const providerAcceptance = callMetadata.channel === "whatsapp" ? null : await awaitWhatsAppProviderAcceptance(
              message.id,
            );
            return {
              acceptedForDelivery: true,
              deliveryStatus: providerAcceptance?.status ?? "QUEUED",
              messageIds: [message.id],
              providerMessageId: providerAcceptance?.providerMessageId ?? null,
              phone,
              imagesPendingCustomerReply:
                ctx.args.includeProductImages === true && !richTemplate,
              customerMessage: providerAcceptance
                ? richTemplate
                  ? "Meta accepted the product template with its image header. Do not claim delivery until the status is DELIVERED or READ."
                  : "Meta accepted the approved product template. The customer must reply before separate product images can be sent. Do not claim delivery until the status is DELIVERED or READ."
                : "The product template is queued, but Meta has not confirmed acceptance yet. Do not say it was sent, delivered, or received.",
            };
          }
          const queued = [];
          const textMessage = await whatsappService.queueMessage({
            organizationId: ctx.organizationId,
            phone,
            body: productSummary,
            type: "text",
            orderId,
            ticketId,
            metadata: {
              event: "voice_agent_product_details",
              callId: ctx.call.id,
              agentId: ctx.call.agentId,
              agentBehaviorApplied: true,
              productIds: selected.map((product) => product!.id),
            },
          });
          queued.push(textMessage.id);
          if (ctx.args.includeProductImages === true) {
            for (const product of resolvedSelected) {
              if (!product?.imageUrl) continue;
              const imageMessage = await whatsappService.queueMessage({
                organizationId: ctx.organizationId,
                phone,
                body: composeWhatsAppCatalogReply(ctx.config, [product]),
                type: "image",
                metadata: {
                  event: "voice_agent_product_image",
                  callId: ctx.call.id,
                  agentId: ctx.call.agentId,
                  productId: product.id,
                  imageUrl: product.imageUrl,
                },
              });
              queued.push(imageMessage.id);
            }
          }
          return {
            acceptedForDelivery: true,
            deliveryStatus: "QUEUED",
            messageIds: queued,
            phone,
            customerMessage:
              "I have queued the product details for WhatsApp. Delivery confirmation will follow separately.",
          };
        }
        if (orderId && ticketId)
          throw new ValidationError(
            "Provide either an order or ticket reference, not both",
          );
        const conversation = await db.whatsAppConversation.findUnique({
          where: {
            organizationId_customerPhone: {
              organizationId: ctx.organizationId,
              customerPhone: normalizedWhatsAppPhone,
            },
          },
          select: { windowExpiresAt: true },
        });
        const withinCustomerWindow = Boolean(
          conversation?.windowExpiresAt &&
          conversation.windowExpiresAt > new Date(),
        );
        const templateName = withinCustomerWindow
          ? undefined
          : typeof ctx.args.templateName === "string"
            ? ctx.args.templateName
            : orderId
              ? await whatsappService.approvedTemplateFor(
                  ctx.organizationId,
                  "order",
                )
              : ticketId
                ? await whatsappService.approvedTemplateFor(
                    ctx.organizationId,
                    "ticket",
                  )
                : await whatsappService.approvedTemplateFor(
                    ctx.organizationId,
                    "generic",
                  );
        if (callMetadata.channel !== "whatsapp") await whatsappService.upsertOptIn(ctx.organizationId, {
          phone,
          source: "voice_call_consent",
          categories: ["order_updates", "support_updates"],
        });
        const variables =
          templateName?.toLowerCase() === "hello_world"
            ? []
            : Array.isArray(ctx.args.templateVariables)
              ? ctx.args.templateVariables.filter(
                  (value): value is string => typeof value === "string",
                )
              : [
                  String(ctx.args.body),
                  "Sonrat",
                  new Date().toLocaleDateString("en-IN"),
                ];
        const message = await whatsappService.queueMessage({
          organizationId: ctx.organizationId,
          phone,
          body: String(ctx.args.body),
          orderId,
          ticketId,
          type: templateName ? "template" : "text",
          templateName,
          metadata: {
            event: "voice_agent_requested",
            callId: ctx.call.id,
            agentId: ctx.call.agentId,
            templateVariables: variables,
          },
        });
        const providerAcceptance = callMetadata.channel === "whatsapp" ? null : await awaitWhatsAppProviderAcceptance(
          message.id,
        );
        return {
          acceptedForDelivery: true,
          deliveryStatus: providerAcceptance?.status ?? "QUEUED",
          messageId: message.id,
          providerMessageId: providerAcceptance?.providerMessageId ?? null,
          phone,
          customerMessage: providerAcceptance
            ? "Meta accepted the WhatsApp message for delivery. Do not claim the customer received it until the status is DELIVERED or READ."
            : "I have queued the WhatsApp message, but Meta has not confirmed acceptance yet. Do not say it was sent, delivered, or received.",
        };
      }
      case "route_to_agent":
        return new AgentRoutingService().route(
          ctx.organizationId,
          ctx.call.id,
          String(ctx.args.agentId),
          String(ctx.args.reason),
        );
      case "create_ticket": {
        const conversation = await db.conversation.findUnique({
          where: { callId: ctx.call.id },
          include: { messages: { orderBy: { createdAt: "asc" }, take: 200 } },
        });
        const ticket = await new SupportService().create(
          ctx.organizationId,
          null,
          {
            ...ctx.args,
            callId: ctx.call.id,
            contactId: ctx.call.contactId,
            complaintAt: new Date().toISOString(),
            transcriptSnapshot: (conversation?.messages || []).map(
              (message) => ({
                role: message.role,
                content: message.content,
                language: message.language,
                at: message.createdAt.toISOString(),
              }),
            ),
          },
          `ticket:${ctx.call.id}:${String(ctx.args.subject)}`,
        );
        return {
          ticketId: ticket.id,
          ticketReference: readableReference("TKT", ticket.id),
          status: ticket.status,
          subject: ticket.subject,
          followUpStatus: ticket.followUpStatus,
          whatsappNotification: ticket.whatsappNotification,
          humanFollowUpAuthorized: false,
        };
      }
      case "get_ticket": {
        const suppliedPhone =
          typeof ctx.args.phone === "string"
            ? normalizePhone(ctx.args.phone).e164
            : null;
        const suppliedName =
          typeof ctx.args.customerName === "string"
            ? ctx.args.customerName.trim().toLowerCase()
            : null;
        const hasIdentityLookup = Boolean(
          ctx.args.phone || ctx.args.customerName,
        );

        if (hasIdentityLookup && !suppliedPhone) {
          throw new ValidationError(
            "Ask for the customer's phone number before looking up a ticket",
          );
        }

        let contactId = ctx.call.contactId;
        if (suppliedPhone) {
          const activeContact = contactId
            ? await db.contact.findFirst({
                where: {
                  id: contactId,
                  organizationId: ctx.organizationId,
                  deletedAt: null,
                },
              })
            : null;
          const callMetadata =
            ctx.call.metadata && typeof ctx.call.metadata === "object"
              ? (ctx.call.metadata as { callerPhone?: unknown })
              : {};
          const callPhone =
            typeof callMetadata.callerPhone === "string"
              ? normalizePhone(callMetadata.callerPhone).e164
              : null;

          if (
            activeContact &&
            activeContact.normalizedPhone !== suppliedPhone
          ) {
            throw new ValidationError(
              "Phone does not match this call's customer",
            );
          }
          if (!activeContact && !callPhone) {
            throw new ValidationError(
              "Unable to verify the caller's phone number",
            );
          }
          if (!activeContact && callPhone !== suppliedPhone) {
            throw new ValidationError("Phone does not match this call");
          }

          const contact =
            activeContact ??
            (await db.contact.findFirst({
              where: {
                organizationId: ctx.organizationId,
                normalizedPhone: suppliedPhone,
                deletedAt: null,
              },
            }));
          if (!contact) throw new NotFoundError("Customer");
          if (
            suppliedName &&
            !contact.name.toLowerCase().startsWith("caller ") &&
            !contact.name.toLowerCase().includes(suppliedName)
          ) {
            throw new ValidationError(
              "The name does not match this phone number",
            );
          }
          contactId = contact.id;
        }

        if (!contactId)
          throw new ValidationError("No customer associated with this call");
        const ticketCustomerWhere = {
          OR: [{ contactId }, { call: { contactId } }],
        };
        if (!ctx.args.ticketId) {
          const tickets = await db.supportTicket.findMany({
            where: {
              organizationId: ctx.organizationId,
              ...ticketCustomerWhere,
            },
            orderBy: { createdAt: "desc" },
            take: 20,
          });
          return {
            tickets: tickets.map((ticket) => ({
              ticketId: ticket.id,
              ticketReference: readableReference("TKT", ticket.id),
              subject: ticket.subject,
              status: ticket.status,
              resolution: ticket.resolution,
              dueAt: ticket.dueAt,
              followUpStatus: ticket.followUpStatus,
              humanFollowUpAuthorized: [
                "authorized",
                "pending",
                "completed",
              ].includes(ticket.followUpStatus),
              updatedAt: ticket.updatedAt,
            })),
          };
        }
        const ticketRef = referencePrefix(String(ctx.args.ticketId), "TKT");
        const exactTicketId = String(ctx.args.ticketId);
        if (!ticketRef && !isUuid(exactTicketId))
          throw new NotFoundError("Ticket");
        const ticket = await db.supportTicket.findFirst({
          where: {
            organizationId: ctx.organizationId,
            ...ticketCustomerWhere,
            ...(isUuid(exactTicketId) ? { id: exactTicketId } : {}),
          },
          orderBy: { createdAt: "desc" },
        });
        const matchedTicket = ticketRef
          ? ticket &&
            ticket.id.replace(/-/g, "").toLowerCase().startsWith(ticketRef)
            ? ticket
            : await db.supportTicket
                .findMany({
                  where: {
                    organizationId: ctx.organizationId,
                    ...ticketCustomerWhere,
                  },
                  orderBy: { createdAt: "desc" },
                  take: 50,
                })
                .then((rows) =>
                  rows.find((row) =>
                    row.id
                      .replace(/-/g, "")
                      .toLowerCase()
                      .startsWith(ticketRef),
                  ),
                )
          : ticket;
        if (!matchedTicket) throw new NotFoundError("Ticket");
        return {
          ticketId: matchedTicket.id,
          ticketReference: readableReference("TKT", matchedTicket.id),
          subject: matchedTicket.subject,
          status: matchedTicket.status,
          resolution: matchedTicket.resolution,
          followUpStatus: matchedTicket.followUpStatus,
          humanFollowUpAuthorized: [
            "authorized",
            "pending",
            "completed",
          ].includes(matchedTicket.followUpStatus),
        };
      }
      case "get_order_status": {
        const activeContact = ctx.call.contactId
          ? await db.contact.findFirst({
              where: {
                id: ctx.call.contactId,
                organizationId: ctx.organizationId,
                deletedAt: null,
              },
            })
          : null;
        const callMetadata =
          ctx.call.metadata && typeof ctx.call.metadata === "object"
            ? (ctx.call.metadata as { callerPhone?: unknown })
            : {};
        const callPhone =
          typeof callMetadata.callerPhone === "string"
            ? normalizePhone(callMetadata.callerPhone).e164
            : null;
        const requestedPhone =
          typeof ctx.args.phone === "string"
            ? normalizePhone(ctx.args.phone).e164
            : null;
        const verifiedCallerPhone = activeContact?.normalizedPhone ?? callPhone;
        const suppliedPhone = requestedPhone ?? verifiedCallerPhone;
        const suppliedName =
          typeof ctx.args.customerName === "string"
            ? ctx.args.customerName.trim().toLowerCase()
            : null;
        if (!suppliedPhone) {
          throw new ValidationError(
            "Ask for the customer's phone number before checking an order",
          );
        }
        if (
          requestedPhone &&
          activeContact &&
          activeContact.normalizedPhone !== requestedPhone
        ) {
          throw new ValidationError(
            "Phone does not match this call's customer",
          );
        }
        if (requestedPhone && !activeContact && callPhone !== requestedPhone) {
          throw new ValidationError("Phone does not match this call");
        }
        const verifiedContact =
          activeContact ??
          (await db.contact.findFirst({
            where: {
              organizationId: ctx.organizationId,
              normalizedPhone: suppliedPhone,
              deletedAt: null,
            },
          }));
        if (!verifiedContact) throw new NotFoundError("Customer");
        if (
          suppliedName &&
          !verifiedContact.name.toLowerCase().startsWith("caller ") &&
          !verifiedContact.name.toLowerCase().includes(suppliedName)
        ) {
          throw new ValidationError(
            "The name does not match this phone number",
          );
        }
        const verifiedContactId = verifiedContact.id;
        const orderRef = referencePrefix(
          typeof ctx.args.orderId === "string" ? ctx.args.orderId : undefined,
          "ORD",
        );
        const exactOrderId =
          typeof ctx.args.orderId === "string" ? ctx.args.orderId : undefined;
        if (exactOrderId && !orderRef && !isUuid(exactOrderId)) {
          throw new NotFoundError("Order");
        }
        // Some orders were created before contact linking was enabled. Search those
        // records by the verified phone too, then re-check the normalized value below.
        const phoneDigits = suppliedPhone.replace(/\D/g, "").slice(-10);
        const orderSelect = {
          items: { orderBy: { createdAt: "asc" as const } },
        };
        const orderQuery = {
          organizationId: ctx.organizationId,
          ...(exactOrderId && isUuid(exactOrderId) ? { id: exactOrderId } : {}),
        };
        let orders = await db.companyOrder.findMany({
          where: {
            ...orderQuery,
            ...(verifiedContactId ? { contactId: verifiedContactId } : {}),
          },
          orderBy: { createdAt: "desc" },
          take: orderRef ? 50 : 20,
          include: orderSelect,
        });

        // Legacy orders may not have a contactId. Use the indexed normalized phone
        // key only when the fast contact lookup found nothing.
        if (!orders.length && phoneDigits.length >= 7) {
          orders = await db.companyOrder.findMany({
            where: {
              ...orderQuery,
              customerPhoneDigits: phoneDigits,
            },
            orderBy: { createdAt: "desc" },
            take: orderRef ? 50 : 20,
            include: orderSelect,
          });
        }
        const matchedOrders = orders.filter(
          (order) =>
            !orderRef ||
            order.id.replace(/-/g, "").toLowerCase().startsWith(orderRef),
        );
        if (ctx.args.orderId && matchedOrders.length === 0)
          throw new NotFoundError("Order");
        return {
          orders: matchedOrders.map((order) => ({
            orderId: order.id,
            orderReference: readableReference("ORD", order.id),
            status: order.status,
            customerName: order.customerName,
            totalMinor: order.totalMinor,
            currency: order.currency,
            deliveryAddress: order.deliveryAddress,
            items: order.items.map((item) => ({
              name: item.name,
              sku: item.sku,
              quantity: item.quantity,
              unitMinor: item.unitMinor,
            })),
            updatedAt: order.updatedAt,
          })),
        };
      }
      case "get_customer": {
        let contact = null;
        if (typeof ctx.args.contactId === "string") {
          contact = await db.contact.findFirst({
            where: {
              id: ctx.args.contactId,
              organizationId: ctx.organizationId,
              deletedAt: null,
            },
          });
        } else if (typeof ctx.args.phone === "string") {
          const phone = normalizePhone(ctx.args.phone);
          contact = await db.contact.findFirst({
            where: {
              organizationId: ctx.organizationId,
              normalizedPhone: phone.e164 ?? undefined,
              deletedAt: null,
            },
          });
        } else if (ctx.call.contactId) {
          contact = await db.contact.findFirst({
            where: {
              id: ctx.call.contactId,
              organizationId: ctx.organizationId,
            },
          });
        }
        if (!contact) return { found: false };
        return {
          found: true,
          customer: {
            id: contact.id,
            name: contact.name,
            phone: contact.normalizedPhone,
            email: contact.email,
            company: contact.company,
            leadStatus: contact.leadStatus,
            notes: contact.notes,
            customFields: contact.customFields,
          },
        };
      }

      case "update_customer": {
        const contactId = ctx.call.contactId;
        if (!contactId)
          throw new ValidationError("No customer associated with this call");
        const updated = await db.contact.updateMany({
          where: { id: contactId, organizationId: ctx.organizationId },
          data: {
            ...(ctx.args.name != null ? { name: String(ctx.args.name) } : {}),
            ...(ctx.args.email !== undefined
              ? { email: (ctx.args.email as string | null) || null }
              : {}),
            ...(ctx.args.notes != null
              ? { notes: String(ctx.args.notes) }
              : {}),
            ...(ctx.args.leadStatus != null
              ? { leadStatus: String(ctx.args.leadStatus) }
              : {}),
            ...(ctx.args.customFields != null
              ? { customFields: ctx.args.customFields as object }
              : {}),
          },
        });
        return { updated: updated.count > 0 };
      }

      case "create_lead": {
        const disposition = inferSalesDisposition(ctx.args);
        const evidence = await latestCustomerEvidence(
          ctx.call.id,
          ctx.organizationId,
        );
        const lead = await this.leads.create({
          organizationId: ctx.organizationId,
          contactId:
            (ctx.args.contactId as string | undefined) ??
            ctx.call.contactId ??
            undefined,
          callId: ctx.call.id,
          status: String(ctx.args.status ?? disposition.leadStatus),
          interestLevel: disposition.interestLevel,
          notes: ctx.args.notes as string | undefined,
          idempotencyKey: `lead:${ctx.call.id}:${ctx.args.contactId ?? "none"}`,
        });
        await this.persistOutcome(ctx.organizationId, ctx.call.id, {
          outcome: disposition.outcome,
          summary: ctx.args.notes ? String(ctx.args.notes) : null,
          leadStatus: disposition.leadStatus,
          interestLevel: disposition.interestLevel ?? null,
          nextAction:
            disposition.outcome === "CALLBACK_REQUESTED"
              ? "Schedule callback"
              : disposition.outcome === "APPOINTMENT_BOOKED"
                ? "Follow up for appointment"
                : disposition.outcome === "INTERESTED"
                  ? "Sales follow-up"
                  : null,
          evidence,
          confidence: evidence ? 0.72 : 0.45,
        });
        if (ctx.call.contactId) {
          await db.contact.updateMany({
            where: {
              id: ctx.call.contactId,
              organizationId: ctx.organizationId,
            },
            data: { leadStatus: disposition.leadStatus },
          });
        }
        return { leadId: lead.id, status: lead.status };
      }

      case "schedule_callback": {
        if (new Date(String(ctx.args.scheduledAt)).getTime() <= Date.now())
          throw new ValidationError("Callback must be in the future");
        const idempotencyKey = `callback:${ctx.call.id}:${ctx.args.scheduledAt}`;
        const existingAppt = await db.appointment.findUnique({
          where: {
            organizationId_idempotencyKey: {
              organizationId: ctx.organizationId,
              idempotencyKey,
            },
          },
        });
        if (existingAppt) {
          return {
            appointmentId: existingAppt.id,
            scheduledAt: existingAppt.scheduledAt,
            duplicate: true,
          };
        }

        try {
          const appt = await db.appointment.create({
            data: {
              organizationId: ctx.organizationId,
              contactId:
                (ctx.args.contactId as string | undefined) ??
                ctx.call.contactId ??
                undefined,
              callId: ctx.call.id,
              scheduledAt: new Date(String(ctx.args.scheduledAt)),
              timezone: String(ctx.args.timezone ?? "UTC"),
              notes: ctx.args.notes as string | undefined,
              idempotencyKey,
            },
          });
          return { appointmentId: appt.id, scheduledAt: appt.scheduledAt };
        } catch (err) {
          if (
            err &&
            typeof err === "object" &&
            "code" in err &&
            (err as { code: string }).code === "P2002"
          ) {
            const raced = await db.appointment.findUnique({
              where: {
                organizationId_idempotencyKey: {
                  organizationId: ctx.organizationId,
                  idempotencyKey,
                },
              },
            });
            if (raced) {
              return {
                appointmentId: raced.id,
                scheduledAt: raced.scheduledAt,
                duplicate: true,
              };
            }
          }
          throw err;
        }
      }

      case "transfer_to_human": {
        return this.handoff.transfer({
          organizationId: ctx.organizationId,
          callId: ctx.call.id,
          reason: String(ctx.args.reason),
          destination: ctx.args.destination as string | undefined,
          idempotencyKey: `handoff:${ctx.call.id}:${String(ctx.args.reason)}`,
        });
      }

      case "end_call": {
        const callForGuard = await db.call.findFirst({
          where: { id: ctx.call.id, organizationId: ctx.organizationId },
        });
        const isInbound = callForGuard?.direction === "INBOUND";
        if (isInbound) {
          const existingTicket = await db.supportTicket.findFirst({
            where: { organizationId: ctx.organizationId, callId: ctx.call.id },
          });
          const evidence = await latestCustomerEvidence(
            ctx.call.id,
            ctx.organizationId,
          );
          if (
            !existingTicket &&
            evidence?.text &&
            isSupportRequest(evidence.text)
          ) {
            await ensureSupportTicketForCall({
              organizationId: ctx.organizationId,
              callId: ctx.call.id,
              contactId: ctx.call.contactId,
              evidence,
            });
          }
        }
        await this.callState.transition({
          organizationId: ctx.organizationId,
          callId: ctx.call.id,
          to: "COMPLETED",
          reason: (ctx.args.reason as string | undefined) ?? "ended_by_agent",
          actor: "tool.end_call",
          payload: { outcome: ctx.args.outcome },
        });
        if (ctx.args.outcome) {
          const evidence = await latestCustomerEvidence(
            ctx.call.id,
            ctx.organizationId,
          );
          await db.call.update({
            where: { id: ctx.call.id },
            data: { outcome: ctx.args.outcome as never },
          });
          await this.persistOutcome(ctx.organizationId, ctx.call.id, {
            outcome: ctx.args.outcome as SalesDisposition["outcome"],
            summary: (ctx.args.reason as string | undefined) ?? null,
            evidence,
            confidence: evidence ? 0.7 : 0.4,
          });
        }
        return { ended: true };
      }

      case "get_product": {
        const productName = ctx.args.productName
          ? String(ctx.args.productName).toLowerCase()
          : "";
        const catalog = await db.companyProduct.findMany({
          where: {
            organizationId: ctx.organizationId,
            isActive: true,
            ...(productName
              ? {
                  AND: [
                    {
                      OR: [
                        {
                          name: {
                            contains: productName,
                            mode: "insensitive" as const,
                          },
                        },
                        {
                          sku: {
                            contains: productName,
                            mode: "insensitive" as const,
                          },
                        },
                      ],
                    },
                  ],
                }
              : {}),
          },
          take: productName ? 5 : 25,
        });
        const resolvedCatalog = await Promise.all(
          catalog.map(async (product) => ({
            id: product.id,
            sku: product.sku,
            name: product.name,
            category: product.category,
            description: product.description,
            priceMinor: product.priceMinor,
            currency: product.currency,
            stock: product.stock,
            imageUrl: product.imageStorageKey
              ? ((await getStorage().getSignedUrl?.(
                  product.imageStorageKey,
                  300,
                )) ?? product.imageUrl)
              : product.imageUrl,
          })),
        );
        return { products: resolvedCatalog };
      }

      case "search_products": {
        const data = await this.companyAgent.listProducts(ctx.organizationId, {
          limit: 10,
          search:
            typeof ctx.args.query === "string" ? ctx.args.query : undefined,
          activeOnly: true,
        });
        return {
          products: data.items,
        };
      }

      case "add_to_cart": {
        const cart = await this.companyAgent.getOrCreateCart({
          organizationId: ctx.organizationId,
          agentId: ctx.call.agentId,
          contactId: ctx.call.contactId,
          callId: cartCallId,
          actorUserId: null,
        });
        return this.companyAgent
          .addItem(ctx.organizationId, cart.id, ctx.args)
          .then(withOrderReference);
      }

      case "remove_from_cart": {
        const cart = await this.companyAgent.getOrCreateCart({
          organizationId: ctx.organizationId,
          agentId: ctx.call.agentId,
          contactId: ctx.call.contactId,
          callId: cartCallId,
          actorUserId: null,
        });
        return this.companyAgent
          .removeItem(ctx.organizationId, cart.id, {
            sku: String(ctx.args.sku),
            quantity:
              typeof ctx.args.quantity === "number"
                ? ctx.args.quantity
                : undefined,
          })
          .then(withOrderReference);
      }

      case "get_cart": {
        return this.companyAgent
          .getOrCreateCart({
            organizationId: ctx.organizationId,
            agentId: ctx.call.agentId,
            contactId: ctx.call.contactId,
            callId: cartCallId,
            actorUserId: null,
          })
          .then(withOrderReference);
      }

      case "confirm_order": {
        if (ctx.args.customerConfirmed !== true) {
          throw new ValidationError(
            "Customer confirmation is required before placing the order",
          );
        }
        const cart = await this.companyAgent.getOrCreateCart({
          organizationId: ctx.organizationId,
          agentId: ctx.call.agentId,
          contactId: ctx.call.contactId,
          callId: cartCallId,
          actorUserId: null,
        });
        return this.companyAgent
          .confirmOrder(ctx.organizationId, cart.id, {
            customerName:
              typeof ctx.args.customerName === "string"
                ? ctx.args.customerName
                : undefined,
            customerPhone:
              typeof ctx.args.customerPhone === "string"
                ? ctx.args.customerPhone
                : undefined,
            deliveryAddress:
              typeof ctx.args.deliveryAddress === "string"
                ? ctx.args.deliveryAddress
                : undefined,
            paymentMethod:
              typeof ctx.args.paymentMethod === "string"
                ? ctx.args.paymentMethod
                : undefined,
            confirmationSummary:
              typeof ctx.args.confirmationSummary === "string"
                ? ctx.args.confirmationSummary
                : undefined,
            notes:
              typeof ctx.args.notes === "string" ? ctx.args.notes : undefined,
          })
          .then(withOrderReference);
      }

      case "cancel_order": {
        const requestedOrderId =
          typeof ctx.args.orderId === "string"
            ? ctx.args.orderId.trim()
            : undefined;
        let orderId: string;
        if (requestedOrderId) {
          const orderRef = referencePrefix(requestedOrderId, "ORD");
          if (!orderRef && !isUuid(requestedOrderId))
            throw new NotFoundError("Order");
          const callMetadata =
            (ctx.call.metadata as Record<string, unknown> | null) ?? {};
          const callPhone =
            typeof callMetadata.callerPhone === "string"
              ? normalizePhone(callMetadata.callerPhone).e164
              : null;
          const customerPhoneDigits = callPhone?.replace(/\D/g, "").slice(-10);
          const candidates = await db.companyOrder.findMany({
            where: {
              organizationId: ctx.organizationId,
              ...(isUuid(requestedOrderId) ? { id: requestedOrderId } : {}),
              OR: [
                ...(ctx.call.contactId
                  ? [{ contactId: ctx.call.contactId }]
                  : []),
                { callId: ctx.call.id },
                ...(customerPhoneDigits ? [{ customerPhoneDigits }] : []),
              ],
            },
            orderBy: { createdAt: "desc" },
            take: orderRef ? 50 : 2,
          });
          const matched = candidates.filter(
            (order) =>
              !orderRef ||
              order.id.replace(/-/g, "").toLowerCase().startsWith(orderRef),
          );
          if (matched.length !== 1) throw new NotFoundError("Order");
          orderId = matched[0]!.id;
        } else {
          const cart = await this.companyAgent.getOrCreateCart({
            organizationId: ctx.organizationId,
            agentId: ctx.call.agentId,
            contactId: ctx.call.contactId,
            callId: ctx.call.id,
            actorUserId: null,
          });
          orderId = cart.id;
        }
        return this.companyAgent
          .cancelOrder(
            ctx.organizationId,
            orderId,
            typeof ctx.args.reason === "string" ? ctx.args.reason : undefined,
          )
          .then(withOrderReference);
      }

      case "mark_do_not_call": {
        if (!ctx.call.contactId)
          throw new ValidationError("No customer associated with this call");
        await db.contact.updateMany({
          where: { id: ctx.call.contactId, organizationId: ctx.organizationId },
          data: { callability: "do_not_call" },
        });
        return { recorded: true, callability: "do_not_call" };
      }

      case "record_answer": {
        const version = await db.agentVersion.findFirst({
          where: {
            id: ctx.call.agentVersionId,
            organizationId: ctx.organizationId,
          },
        });
        const config = agentConfigSchema.parse(version?.config);
        const question = config.questions.find(
          (item) => item.key === ctx.args.key,
        );
        if (!question) throw new ValidationError("Unknown question key");
        const value = ctx.args.value;
        const expected =
          question.answerType === "number"
            ? "number"
            : question.answerType === "boolean"
              ? "boolean"
              : "string";
        if (typeof value !== expected)
          throw new ValidationError(`Answer must be ${expected}`);
        if (
          question.answerType === "choice" &&
          !question.choices.includes(String(value))
        )
          throw new ValidationError("Answer is not an allowed choice");
        if (
          question.answerType === "date" &&
          !/^\d{4}-\d{2}-\d{2}$/.test(String(value))
        )
          throw new ValidationError("Date must use YYYY-MM-DD");
        const evidence = await db.conversationMessage.findFirst({
          where: {
            conversation: {
              callId: ctx.call.id,
              organizationId: ctx.organizationId,
            },
            role: "user",
            content: { contains: String(ctx.args.rawText) },
          },
          orderBy: { createdAt: "desc" },
        });
        if (!evidence)
          throw new ValidationError(
            "Answer evidence must match a persisted customer turn",
          );
        return {
          key: question.key,
          value,
          rawText: ctx.args.rawText,
          evidenceTurnIds: [evidence.id],
          status: "answered",
          sensitive: question.sensitive,
        };
      }

      default:
        throw new ToolExecutionError(`Unhandled tool: ${toolName}`);
    }
  }

  private async persistOutcome(
    organizationId: string,
    callId: string,
    input: {
      outcome: SalesDisposition["outcome"];
      summary?: string | null;
      leadStatus?: string | null;
      interestLevel?: string | null;
      nextAction?: string | null;
      evidence?: Record<string, unknown> | null;
      confidence?: number;
    },
  ) {
    await db.call.update({
      where: { id: callId },
      data: { outcome: input.outcome as never },
    });
    await db.callOutcomeRecord.upsert({
      where: { callId },
      create: {
        organizationId,
        callId,
        outcome: input.outcome as never,
        summary: input.summary,
        leadStatus: input.leadStatus,
        interestLevel: input.interestLevel,
        nextAction: input.nextAction,
        metadata: outcomeMetadata(input),
      },
      update: {
        outcome: input.outcome as never,
        summary: input.summary ?? undefined,
        leadStatus: input.leadStatus ?? undefined,
        interestLevel: input.interestLevel ?? undefined,
        nextAction: input.nextAction ?? undefined,
        metadata: outcomeMetadata(input),
      },
    });
  }
}
