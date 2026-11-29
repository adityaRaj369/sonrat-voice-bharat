import { db } from "@sonrat/database";
import { getConfig } from "@sonrat/config";
import {
  AGENT_TOOLS,
  whatsAppSystemPrompt,
  agentConfigSchema,
  composeWhatsAppCatalogReply,
  runtimeToolsForPurpose,
  type ToolName,
} from "@sonrat/shared";
import type { JobHandler } from "./types.js";
import { logger } from "../lib/logger.js";
import { createHash } from "node:crypto";

type Data = { organizationId: string; messageId: string };
type GeminiPart = {
  text?: string;
  // Gemini 3.x requires this signature to be echoed unchanged on the next
  // request when a function call is followed by a function response.
  thoughtSignature?: string;
  functionCall?: {
    name?: string;
    args?: Record<string, unknown>;
    thoughtSignature?: string;
  };
  functionResponse?: { name?: string; response?: unknown };
};
type GeminiContent = { role: "user" | "model"; parts: GeminiPart[] };

function deterministicReplyId(inboundMessageId: string): string {
  const bytes = createHash("sha256")
    .update(`whatsapp-reply:${inboundMessageId}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function stableJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableJson);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nested]) => [key, stableJson(nested)]),
    );
  return value;
}

export function stableToolIdempotencyKey(
  callId: string,
  toolName: string,
  args: Record<string, unknown>,
) {
  const argsHash = createHash("sha256")
    .update(JSON.stringify(stableJson(args)))
    .digest("hex")
    .slice(0, 20);
  return `whatsapp:${callId}:${toolName}:${argsHash}`;
}

let vertexTokenCache: { token: string; expiresAt: number } | null = null;

async function vertexAccessToken(signal: AbortSignal): Promise<string> {
  if (vertexTokenCache && vertexTokenCache.expiresAt > Date.now() + 60_000)
    return vertexTokenCache.token;
  const response = await fetch(
    "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
    { headers: { "Metadata-Flavor": "Google" }, signal },
  );
  if (!response.ok)
    throw new Error(
      `Cloud identity token request failed with ${response.status}`,
    );
  const payload = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!payload.access_token)
    throw new Error("Cloud identity token response was empty");
  vertexTokenCache = {
    token: payload.access_token,
    expiresAt: Date.now() + (payload.expires_in ?? 300) * 1000,
  };
  return payload.access_token;
}

async function vertexGenerateContent(
  projectId: string,
  model: string,
  body: string,
  signal: AbortSignal,
): Promise<Response> {
  const token = await vertexAccessToken(signal);
  return fetch(
    `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/locations/global/publishers/google/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body,
      signal,
    },
  );
}

function faqReply(config: unknown, text: string): string | null {
  const knowledge = (
    config as {
      knowledge?: { faqs?: Array<{ question?: string; answer?: string }> };
    }
  )?.knowledge;
  const normalized = text
    .toLowerCase()
    .trim()
    .replace(/[?!.]+$/, "");
  const hit = knowledge?.faqs?.find(
    (faq) =>
      faq.question &&
      normalized ===
        faq.question
          .toLowerCase()
          .trim()
          .replace(/[?!.]+$/, ""),
  );
  return hit?.answer || null;
}

// Only a standalone request for the full catalog can use this text shortcut.
// Specific items, private records and media are resolved through the agent tools.
async function catalogReply(
  organizationId: string,
  text: string,
  config: ReturnType<typeof agentConfigSchema.parse>,
) {
  if (
    !/^(?:please )?(?:(?:list|show)(?: me)? (?:all |the |your )?|what (?:are your |)(?:available )?)(?:products|services|properties|items|courses|catalog)(?: are available| do you have)?[?!. ]*$/i.test(
      text.trim(),
    )
  )
    return null;
  if (!runtimeToolsForPurpose(config).includes("search_products")) return null;
  const items = await db.companyProduct.findMany({
    where: { organizationId, isActive: true },
    orderBy: { name: "asc" },
    take: 10,
  });
  return composeWhatsAppCatalogReply(config, items);
}

function toolDeclarations(names: readonly string[]) {
  const enabled = new Set(
    names.filter((name) => name !== "end_call" && name !== "transfer_to_human"),
  );
  return AGENT_TOOLS.filter((tool) => enabled.has(tool.name)).map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
  }));
}

async function executeCallTool(
  apiBaseUrl: string,
  internalToken: string,
  callId: string,
  toolName: string,
  args: Record<string, unknown>,
  idempotencyKey: string,
  timeoutMs = 10_000,
) {
  const response = await fetch(
    `${apiBaseUrl.replace(/\/$/, "")}/internal/voice/calls/${callId}/tools/${encodeURIComponent(toolName)}`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${internalToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ args, idempotencyKey }),
      signal: AbortSignal.timeout(timeoutMs),
    },
  );
  const payload = (await response.json().catch(() => ({}))) as {
    result?: unknown;
    error?: { message?: string };
  };
  if (!response.ok)
    throw new Error(
      payload.error?.message || `Tool failed with HTTP ${response.status}`,
    );
  return payload.result;
}

export async function runAgent(input: {
  organizationId: string;
  customerPhone: string;
  config: ReturnType<typeof agentConfigSchema.parse>;
  history: Array<{ direction: string; body: string | null }>;
  userText: string;
  callId: string;
  apiBaseUrl: string;
  internalToken: string;
}): Promise<string> {
  const cfg = getConfig();
  const faq = faqReply(input.config, input.userText);
  if (faq) return faq;
  const catalog = await catalogReply(
    input.organizationId,
    input.userText,
    input.config,
  );
  if (catalog) return catalog;
  const deterministicReply = () =>
    "I could not verify a response to that request right now. Please try again shortly.";
  if (cfg.AI_PROVIDER === "mock" || cfg.MOCK_AI || !cfg.GEMINI_API_KEY) {
    logger.warn(
      {
        callId: input.callId,
        provider: cfg.AI_PROVIDER,
        mockAi: cfg.MOCK_AI,
        hasGeminiKey: Boolean(cfg.GEMINI_API_KEY),
      },
      "whatsapp_agent_ai_disabled",
    );
    return deterministicReply();
  }
  const contents: GeminiContent[] = input.history
    .filter((message) => message.body)
    .slice(-12)
    .map((message) => ({
      role: message.direction === "OUTBOUND" ? "model" : "user",
      parts: [{ text: message.body! }],
    }));
  contents.push({ role: "user", parts: [{ text: input.userText }] });
  const routing = input.config.general.routing;
  const targets = routing?.enabled
    ? await db.agent.findMany({
        where: {
          organizationId: input.organizationId,
          id: { in: routing.agentIds },
          deletedAt: null,
          activeVersionId: { not: null },
        },
        select: { id: true, name: true, description: true },
      })
    : [];
  const directory = targets.length
    ? "\nEligible specialists (IDs are for routing only): " +
      JSON.stringify(targets)
    : "";
  let system = whatsAppSystemPrompt(input.config) + directory;
  let tools = toolDeclarations(runtimeToolsForPurpose(input.config));
  const models = [
    ...new Set([
      cfg.GEMINI_TEXT_MODEL,
      ...cfg.GEMINI_TEXT_FALLBACK_MODELS.split(",")
        .map((model) => model.trim())
        .filter(Boolean),
    ]),
  ];
  // One end-to-end budget, rather than four rounds of per-model timeouts.
  let mediaStatus: string | undefined;
  let correctedDeliveryClaim = false;
  const deadline = Date.now() + 12_000;
  for (let round = 0; round < 4 && Date.now() < deadline; round += 1) {
    let response: Response | null = null;
    let lastFailure: { model: string; status: number; body: string } | null =
      null;
    for (const model of models) {
      if (Date.now() >= deadline) break;
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        Math.min(
          cfg.GEMINI_TEXT_TIMEOUT_MS,
          Math.max(1, deadline - Date.now()),
        ),
      );
      try {
        const requestBody = JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: system,
              },
            ],
          },
          contents,
          ...(tools.length ? { tools: [{ functionDeclarations: tools }] } : {}),
          generationConfig: { temperature: 0.2, maxOutputTokens: 500 },
        });
        response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(cfg.GEMINI_API_KEY)}`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: requestBody,
            signal: controller.signal,
          },
        );
        if (
          !response.ok &&
          [404, 429, 503].includes(response.status) &&
          cfg.GCP_PROJECT_ID
        ) {
          response = await vertexGenerateContent(
            cfg.GCP_PROJECT_ID,
            model,
            requestBody,
            controller.signal,
          );
        }
        // Consume the body while the abort deadline is still active. A fast
        // response header must not leave a stalled body outside the budget.
        const payload = await response.text();
        response = new Response(payload, { status: response.status });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Network request failed";
        lastFailure = { model, status: 0, body: message.slice(0, 500) };
        logger.warn(
          { callId: input.callId, model, error: message },
          "whatsapp_agent_model_network_failed",
        );
        response = null;
      } finally {
        clearTimeout(timeout);
      }
      if (!response) continue;
      if (response.ok) break;
      const body = (await response.text().catch(() => "")).slice(0, 500);
      lastFailure = { model, status: response.status, body };
      logger.warn(
        {
          callId: input.callId,
          model,
          status: response.status,
          providerBody: body,
        },
        "whatsapp_agent_model_request_failed",
      );
      response = null;
      // A 404 means the configured model is unavailable. Try the current
      // compatibility model; other failures should not be hidden either.
    }
    if (!response) {
      logger.error(
        {
          callId: input.callId,
          configuredModel: cfg.GEMINI_TEXT_MODEL,
          lastFailure,
        },
        "whatsapp_agent_ai_unavailable",
      );
      return deterministicReply();
    }
    const data = (await response.json().catch(() => ({}))) as {
      candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
    };
    const parts = data.candidates?.[0]?.content?.parts || [];
    const functionCalls = parts.filter((part) => part.functionCall?.name);
    if (!functionCalls.length) {
      const text = parts
        .map((part) => part.text || "")
        .join("")
        .trim();
      const claimsDelivery =
        /(?:i(?:'ve| have)?|we(?:'ve| have)?) (?:just |already )?sent|(?:photo|image|catalog|details|message)s? (?:have been |has been |were |was )?(?:sent|delivered)|भेज (?:दिया|दी|दिए)|पहुंच गया/i.test(
          text,
        );
      const claimsReceipt = /delivered|received|पहुँच|पहुंच/i.test(text);
      const verified = claimsReceipt
        ? ["DELIVERED", "READ"].includes(mediaStatus || "")
        : ["SENT", "DELIVERED", "READ"].includes(mediaStatus || "");
      if (claimsDelivery && !verified) {
        if (correctedDeliveryClaim)
          return mediaStatus === "QUEUED"
            ? "Your WhatsApp message is queued. Delivery confirmation is pending."
            : deterministicReply();
        correctedDeliveryClaim = true;
        system += `\nThe draft made an unsupported delivery claim. Current send_whatsapp status for this request: ${mediaStatus || "no confirmed send"}. Answer accurately in the customer's language. If a requested send is still needed, use the available tool. Never retry an uncertain send.`;
        continue;
      }
      if (text) return text;
      return deterministicReply();
    }
    const responses: GeminiPart[] = [];
    for (const functionCallPart of functionCalls) {
      const functionCall = functionCallPart.functionCall!;
      const toolName = functionCall.name as ToolName;
      const args = functionCall.args || {};
      let result: unknown;
      try {
        if (!tools.some((tool) => tool.name === toolName))
          throw new Error("Tool unavailable for this conversation");
        result = await executeCallTool(
          input.apiBaseUrl,
          input.internalToken,
          input.callId,
          toolName,
          args,
          stableToolIdempotencyKey(input.callId, toolName, args),
          Math.max(1, Math.min(10_000, deadline - Date.now())),
        );
        if (
          toolName === "send_whatsapp" &&
          result &&
          typeof result === "object"
        ) {
          const receipt = result as {
            deliveryStatus?: string;
            messageId?: string;
            messageIds?: string[];
          };
          if (receipt.messageId || receipt.messageIds?.length)
            mediaStatus = receipt.deliveryStatus;
        }
        if (
          toolName === "route_to_agent" &&
          result &&
          typeof result === "object"
        ) {
          const routed = result as {
            routed?: boolean;
            instructions?: string;
            enabledTools?: string[];
          };
          if (
            routed.routed &&
            typeof routed.instructions === "string" &&
            Array.isArray(routed.enabledTools)
          ) {
            system = routed.instructions + directory;
            tools = toolDeclarations(routed.enabledTools);
            result = { routed: true };
          }
        }
      } catch (error) {
        result = {
          error: error instanceof Error ? error.message : "Action failed",
        };
      }
      responses.push({
        functionResponse: { name: toolName, response: result },
      });
    }
    // Preserve every call and its signature, including multi-tool responses.
    contents.push({ role: "model", parts });
    contents.push({
      role: "user",
      parts: responses,
    });
  }
  return deterministicReply();
}

const generateWhatsAppReply: JobHandler<Data> = async (job, ctx) => {
  const processingStartedAt = Date.now();
  const incoming = await db.whatsAppMessage.findFirst({
    where: {
      id: job.data.messageId,
      organizationId: job.data.organizationId,
      direction: "INBOUND",
    },
    include: {
      conversation: {
        include: { messages: { orderBy: { createdAt: "desc" }, take: 13 } },
      },
    },
  });
  if (!incoming || !incoming.body) return { skipped: true };
  logger.info(
    {
      messageId: incoming.id,
      queueWaitMs: processingStartedAt - incoming.createdAt.getTime(),
    },
    "whatsapp_reply_started",
  );
  const newerInbound = await db.whatsAppMessage.findFirst({
    where: {
      conversationId: incoming.conversationId,
      direction: "INBOUND",
      createdAt: { gt: incoming.createdAt },
    },
    select: { id: true },
  });
  if (newerInbound)
    return {
      skipped: true,
      reason: "superseded_by_newer_customer_message",
      newerMessageId: newerInbound.id,
    };
  let agentId = incoming.conversation.assignedAgentId;
  if (!agentId) {
    const connection = await db.whatsAppConnection.findUnique({
      where: { organizationId: job.data.organizationId },
      select: { agentId: true },
    });
    agentId = connection?.agentId ?? null;
  }
  if (!agentId) {
    const published = await db.agent.findMany({
      where: {
        organizationId: job.data.organizationId,
        status: "PUBLISHED",
        deletedAt: null,
        activeVersionId: { not: null },
      },
      orderBy: { updatedAt: "desc" },
      take: 2,
      select: { id: true },
    });
    if (published.length === 1) {
      agentId = published[0]!.id;
      await db.$transaction([
        db.whatsAppConnection.update({
          where: { organizationId: job.data.organizationId },
          data: { agentId },
        }),
        db.whatsAppConversation.update({
          where: { id: incoming.conversationId },
          data: { assignedAgentId: agentId },
        }),
      ]);
      logger.info(
        { organization_id: job.data.organizationId, agent_id: agentId },
        "whatsapp_agent_auto_assigned",
      );
    }
  }
  const agent = agentId
    ? await db.agent.findFirst({
        where: {
          id: agentId,
          organizationId: job.data.organizationId,
          status: "PUBLISHED",
          deletedAt: null,
        },
        include: {
          versions: {
            where: { status: "ACTIVE" },
            orderBy: { versionNumber: "desc" },
            take: 1,
          },
        },
      })
    : null;
  if (!agent)
    throw new Error(
      "No published WhatsApp agent is assigned to this organization",
    );
  const version = agent.versions[0];
  if (!version)
    throw new Error("The assigned WhatsApp agent has no active version");
  const config = agentConfigSchema.parse(version.config);

  const idempotencyKey = `whatsapp:${incoming.id}`;
  const replyId = deterministicReplyId(incoming.id);
  const alreadyReplied = await db.whatsAppMessage.findFirst({
    where: {
      organizationId: job.data.organizationId,
      conversationId: incoming.conversationId,
      OR: [
        { id: replyId },
        { metadata: { path: ["inReplyTo"], equals: incoming.id } },
      ],
    },
    select: { id: true },
  });
  if (alreadyReplied) {
    return { queued: true, messageId: alreadyReplied.id, duplicate: true };
  }

  const call = await db.call.upsert({
    where: {
      organizationId_idempotencyKey: {
        organizationId: job.data.organizationId,
        idempotencyKey,
      },
    },
    update: {},
    create: {
      organizationId: job.data.organizationId,
      contactId: incoming.conversation.contactId,
      agentId: agent.id,
      agentVersionId: version.id,
      provider: "whatsapp",
      providerCallId: incoming.providerMessageId,
      direction: "INBOUND",
      status: "AI_ACTIVE",
      startedAt: new Date(),
      connectedAt: new Date(),
      idempotencyKey,
      metadata: {
        channel: "whatsapp",
        whatsappConversationId: incoming.conversationId,
        callerPhone: incoming.conversation.customerPhone,
      },
    },
  });
  const callConversation = await db.conversation.upsert({
    where: { callId: call.id },
    update: {},
    create: {
      organizationId: job.data.organizationId,
      callId: call.id,
      language: config.languages.defaultLanguage,
    },
  });
  // The inbound WhatsApp message is already stored in the WhatsApp inbox.
  // Keep the call transcript linked without duplicating that message when a
  // queue retry resumes an existing call.
  const existingConversationMessage = await db.conversationMessage.findFirst({
    where: {
      conversationId: callConversation.id,
      providerMetadata: { path: ["whatsappMessageId"], equals: incoming.id },
    },
    select: { id: true },
  });
  if (!existingConversationMessage) {
    await db.conversationMessage.create({
      data: {
        conversationId: callConversation.id,
        role: "user",
        content: incoming.body,
        language: config.languages.defaultLanguage,
        providerMetadata: {
          channel: "whatsapp",
          whatsappMessageId: incoming.id,
        },
      },
    });
  }

  const reply = await runAgent({
    organizationId: job.data.organizationId,
    customerPhone: incoming.conversation.customerPhone,
    config,
    history: incoming.conversation.messages
      .slice()
      .reverse()
      .filter((message) => message.id !== incoming.id)
      .map((message) => {
        const metadata = message.metadata as {
          productIds?: string[];
          imagesPendingCustomerReply?: boolean;
        } | null;
        const pending =
          message.direction === "OUTBOUND" &&
          metadata?.imagesPendingCustomerReply &&
          Array.isArray(metadata.productIds);
        return {
          direction: message.direction,
          body: pending
            ? `${message.body || ""}\nPreviously requested images pending for catalog IDs ${metadata.productIds!.join(", ")}. On customer acceptance, use send_whatsapp with those verified products.`
            : message.body,
        };
      }),
    userText: incoming.body,
    callId: call.id,
    apiBaseUrl: getConfig().API_BASE_URL,
    internalToken:
      getConfig().INTERNAL_SERVICE_TOKEN || getConfig().AUTH_SECRET,
  });
  logger.info(
    { messageId: incoming.id, processingMs: Date.now() - processingStartedAt },
    "whatsapp_reply_generated",
  );
  let outbound;
  try {
    outbound = await db.$transaction(async (tx) => {
      const message = await tx.whatsAppMessage.create({
        data: {
          id: replyId,
          organizationId: job.data.organizationId,
          conversationId: incoming.conversationId,
          direction: "OUTBOUND",
          type: "text",
          body: reply,
          status: "QUEUED",
          metadata: {
            inReplyTo: incoming.id,
            agentId: agent.id,
            channel: "whatsapp",
          },
        },
      });
      const event = await tx.outboxEvent.create({
        data: {
          organizationId: job.data.organizationId,
          type: "whatsapp.send",
          payload: { messageId: message.id },
          availableAt: new Date(),
        },
      });
      await tx.conversationMessage.create({
        data: {
          conversationId: callConversation.id,
          role: "assistant",
          content: reply,
          language: config.languages.defaultLanguage,
          providerMetadata: {
            channel: "whatsapp",
            whatsappMessageId: message.id,
          },
        },
      });
      await tx.call.update({
        where: { id: call.id },
        data: { status: "COMPLETED", endedAt: new Date() },
      });
      return { id: message.id, eventId: event.id };
    });
  } catch (error) {
    if ((error as { code?: string }).code !== "P2002") throw error;
    const existing = await db.whatsAppMessage.findUnique({
      where: { id: replyId },
    });
    if (!existing) throw error;
    return { queued: true, messageId: existing.id, duplicate: true };
  }
  // Publish the response as soon as it is durable. Transcript/bookkeeping and
  // the maintenance outbox poll must not delay delivery to the customer.
  await ctx
    .enqueue(
      "send_whatsapp_message",
      {
        organizationId: job.data.organizationId,
        messageId: outbound.id,
      },
      { jobId: `whatsapp-send-${outbound.id}` },
    )
    .then(() =>
      db.outboxEvent.updateMany({
        where: { id: outbound.eventId, status: "PENDING" },
        data: { status: "COMPLETED", processedAt: new Date() },
      }),
    )
    .catch((error) => {
      logger.warn(
        { error, messageId: outbound.id },
        "whatsapp_reply_fast_enqueue_deferred",
      );
    });
  return { queued: true, messageId: outbound.id, callId: call.id };
};

// Pub/Sub may deliver both the fast publication and outbox recovery while
// generation is still running. Share that work on this worker. Durable reply
// IDs and tool idempotency still apply across workers and process restarts.
const activeReplies = new Map<string, Promise<unknown>>();
export const processWhatsAppInbound: JobHandler<Data> = (job, ctx) => {
  const key = `${job.data.organizationId}:${job.data.messageId}`;
  const active = activeReplies.get(key);
  if (active) return active;
  const generation = generateWhatsAppReply(job, ctx).finally(() =>
    activeReplies.delete(key),
  );
  activeReplies.set(key, generation);
  return generation;
};
