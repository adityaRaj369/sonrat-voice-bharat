import { getConfig } from "@sonrat/config";
import { AgentRoutingService } from "./agent-routing.service.js";
import { db } from "@sonrat/database";
import {
  agentConfigSchema,
  completeAgentConfigSchema,
  saveAgentDraftSchema,
  ConflictError,
  createAgentSchema,
  defaultSupportedLanguages,
  defaultToolsForPurpose,
  NotFoundError,
  updateAgentSectionSchema,
  ValidationError,
  type AgentConfig,
} from "@sonrat/shared";
import { z } from "zod";
import {
  buildPromptFromDraft,
  resolveFlowInstructions,
} from "../integrations/ai/gemini/prompt-builder.js";
import { cursorWhere, paginateByCreatedAt } from "../lib/pagination.js";
import { AuditService } from "./audit.service.js";

const SECTION_SCHEMAS: Record<string, z.ZodTypeAny> = {
  general: agentConfigSchema.shape.general,
  company: agentConfigSchema.shape.company,
  products: agentConfigSchema.shape.products,
  knowledge: agentConfigSchema.shape.knowledge,
  personality: agentConfigSchema.shape.personality,
  voice: agentConfigSchema.shape.voice,
  languages: agentConfigSchema.shape.languages,
  sales: agentConfigSchema.shape.sales,
  support: agentConfigSchema.shape.support,
  safety: agentConfigSchema.shape.safety,
  callBehavior: agentConfigSchema.shape.callBehavior,
  tools: agentConfigSchema.shape.tools,
};

export class AgentService {
  constructor(private readonly audit = new AuditService()) {}

  async saveDraft(
    organizationId: string,
    userId: string,
    agentId: string | null,
    input: unknown,
    actionOverride?: string,
  ) {
    const { config, expectedUpdatedAt } = saveAgentDraftSchema.parse(input);
    if (agentId && !expectedUpdatedAt)
      throw new ValidationError("Reload the agent before saving; revision is required");
    const agent = await db.$transaction(async (tx) => {
      const data = {
        name: config.general.name,
        description: config.general.description,
        draftConfig: config,

      };
      if (!agentId) return tx.agent.create({ data: { organizationId, status: "DRAFT", ...data } });
      const updated = await tx.agent.updateMany({
        where: {
          id: agentId,
          organizationId,
          deletedAt: null,
          updatedAt: new Date(expectedUpdatedAt!),
        },
        data,
      });
      if (updated.count !== 1)
        throw new ConflictError(
          "This agent changed in another session. Reload before saving your changes.",
        );
      return tx.agent.findFirstOrThrow({ where: { id: agentId, organizationId } });
    });
    await this.audit.log({
      organizationId,
      actorUserId: userId,
      action: actionOverride ?? (agentId ? "agent.save_draft" : "agent.create"),
      resource: "agent",
      resourceId: agent.id,
    });
    return agent;
  }

  async clone(organizationId: string, userId: string, agentId: string) {
    const source = await this.get(organizationId, agentId);
    const config = agentConfigSchema.parse(source.draftConfig);
    config.general.name = `${source.name.slice(0, 113)} (copy)`;
    return this.saveDraft(organizationId, userId, null, { config }, "agent.clone");
  }

  async list(
    organizationId: string,
    opts: { cursor?: string; limit: number; search?: string },
  ) {
    const where = {
      organizationId,
      deletedAt: null,
      ...(opts.search
        ? {
            OR: [
              { name: { contains: opts.search, mode: "insensitive" as const } },
              { description: { contains: opts.search, mode: "insensitive" as const } },
            ],
          }
        : {}),
      ...(cursorWhere(opts.cursor) ?? {}),
    };
    const rows = await db.agent.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: opts.limit + 1,
    });
    return paginateByCreatedAt(rows, opts.limit);
  }

  async get(organizationId: string, agentId: string) {
    const agent = await db.agent.findFirst({
      where: { id: agentId, organizationId, deletedAt: null },
      include: {
        versions: {
          orderBy: { versionNumber: "desc" },
          take: 10,
        },
      },
    });
    if (!agent) throw new NotFoundError("Agent");
    return agent;
  }

  async create(organizationId: string, userId: string, input: unknown) {
    const data = createAgentSchema.parse(input);
    const supportedLanguages = defaultSupportedLanguages(data.defaultLanguage);
    const draftConfig = {
      general: {
        name: data.name,
        description: data.description ?? null,
        role:
          data.purpose === "support"
            ? "Customer Support Specialist"
            : data.purpose === "orders"
              ? "Product and Order Specialist"
              : data.purpose === "customer_service" || data.purpose === "whatsapp"
                ? "Customer Service Specialist"
                : data.purpose === "lead_qualification"
                  ? "Lead Qualification Specialist"
                  : data.purpose === "hybrid"
                    ? "Client Success Specialist"
                    : "Sales Development Representative",
        industry: "",
        purpose: data.purpose,
        flowId: null,
      },
      languages: {
        supportedLanguages,
        defaultLanguage: data.defaultLanguage,
        languageDetection: true,
        languageSwitching: true,
        fallbackLanguage: data.defaultLanguage,
      },
      company: {
        companyName: data.companyName,
        companyDescription: null,
        website: "",
        address: null,
        contactEmail: "",
        contactPhone: null,
        businessHours: [],
        timezone: "UTC",
        locations: [],
      },
      products: [],
      knowledge: {
        faqs: [],
        policies: [],
        supportInformation: [],
        salesInformation: [],
        additionalKnowledge: [],
        documents: [],
      },
      personality: {
        personality: "Helpful, confident, and respectful",
        tone: "Warm and professional",
        friendliness: 7,
        professionalism: 8,
        verbosity: "concise",
        speakingStyle: "Use short, natural sentences and ask one question at a time.",
      },
      voice: {
        voiceProvider: "gemini",
        voiceId: "Kore",
        voiceGender: "neutral",
        language: data.defaultLanguage,
        style: "Warm, natural, conversational, and human",
        speed: 1,
      },
      sales: {
        primaryObjective: data.primaryObjective,
        secondaryObjectives: [],
        qualificationQuestions: [],
        discoveryQuestions: [],
        offers: [],
        objectionHandling: [],
        closingBehavior:
          "Ask permission before scheduling a follow-up or creating a lead.",
        leadQualificationRules: [],
      },
      support: {
        supportWorkflows: [],
        escalationRules: [],
        humanHandoffRules: [],
        prohibitedAnswers: [],
        issueCategories: [],
      },
      safety: {
        prohibitedTopics: [],
        unsupportedClaims: [],
        privacyBehavior:
          "Never request or repeat sensitive information unless required for the customer's request.",
        sensitiveInformationRules: [],
        escalationRequirements: [],
      },
      callBehavior: {
        greeting: "Hello, this is the company team. How are you today?",
        interruptionHandling: "Stop speaking immediately and listen.",
        silenceBehavior: "Ask a brief clarifying question after a short pause.",
        closing: "Thank the customer and clearly explain the next step.",
        maximumCallDurationSeconds: 600,
        callbackBehavior: null,
        callEndRules: [],
      },
      tools: { enabledTools: defaultToolsForPurpose(data.purpose) },
    };

    const agent = await db.agent.create({
      data: {
        organizationId,
        name: data.name,
        description: data.description,
        draftConfig,
        status: "DRAFT",
      },
    });

    await this.audit.log({
      organizationId,
      actorUserId: userId,
      action: "agent.create",
      resource: "agent",
      resourceId: agent.id,
    });

    return agent;
  }

  async update(organizationId: string, userId: string, agentId: string, input: unknown) {
    const schema = z.object({
      name: z.string().min(1).max(120).optional(),
      description: z.string().max(10000).optional().nullable(),
    });
    const data = schema.parse(input);
    const current = await this.get(organizationId, agentId);
    const draft = current.draftConfig as Record<string, unknown>;

    const agent = await db.agent.update({
      where: { id: agentId },
      data: {
        draftConfig: { ...draft, general: { ...(draft.general as object), ...data } },
        ...(data.name != null ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
      },
    });

    await this.audit.log({
      organizationId,
      actorUserId: userId,
      action: "agent.update",
      resource: "agent",
      resourceId: agentId,
    });

    return agent;
  }

  async patchSection(
    organizationId: string,
    userId: string,
    agentId: string,
    input: unknown,
  ) {
    const parsed = updateAgentSectionSchema.parse(input);
    const schema = SECTION_SCHEMAS[parsed.section];
    if (!schema) throw new ValidationError(`Unknown section: ${parsed.section}`);

    const agent = await this.get(organizationId, agentId);
    const draft = { ...((agent.draftConfig as Record<string, unknown>) ?? {}) };
    const existing = draft[parsed.section];
    const incoming = parsed.data;
    const sectionData = schema.parse(
      existing &&
        incoming &&
        typeof existing === "object" &&
        typeof incoming === "object" &&
        !Array.isArray(existing) &&
        !Array.isArray(incoming)
        ? { ...existing, ...incoming }
        : incoming,
    );
    draft[parsed.section] = sectionData;

    if (parsed.section === "general" && sectionData && typeof sectionData === "object") {
      const general = sectionData as { name?: string; description?: string | null };
      const updated = await db.agent.update({
        where: { id: agentId },
        data: {
          draftConfig: draft as object,
          ...(general.name ? { name: general.name } : {}),
          ...(general.description !== undefined
            ? { description: general.description }
            : {}),
        },
      });
      await this.audit.log({
        organizationId,
        actorUserId: userId,
        action: "agent.patch_section",
        resource: "agent",
        resourceId: agentId,
        metadata: { section: parsed.section },
      });
      return updated;
    }

    const updated = await db.agent.update({
      where: { id: agentId },
      data: {
        draftConfig: draft as object,
      },
    });

    await this.audit.log({
      organizationId,
      actorUserId: userId,
      action: "agent.patch_section",
      resource: "agent",
      resourceId: agentId,
      metadata: { section: parsed.section },
    });

    return updated;
  }

  validateConfig(
    draft: unknown,
  ): { valid: true; config: AgentConfig } | { valid: false; errors: unknown } {
    const result = completeAgentConfigSchema.safeParse(draft);
    if (!result.success) {
      return { valid: false, errors: result.error.flatten() };
    }
    return { valid: true, config: result.data };
  }

  async validate(organizationId: string, agentId: string) {
    const agent = await this.get(organizationId, agentId);
    return this.validateConfig(agent.draftConfig);
  }

  async publish(organizationId: string, userId: string, agentId: string) {
    const agent = await this.get(organizationId, agentId);
    const validation = this.validateConfig(agent.draftConfig);
    if (!validation.valid) {
      throw new ValidationError("Agent configuration is invalid", validation.errors);
    }

    await new AgentRoutingService().validateTargets(organizationId, agentId, agent.draftConfig);
    const config = validation.config;
    config.languages.supportedLanguages = Array.from(new Set([...config.languages.supportedLanguages, config.languages.defaultLanguage]));
    const { systemPrompt } = buildPromptFromDraft(config);

    const published = await db.$transaction(async (tx) => {
      const last = await tx.agentVersion.findFirst({
        where: { agentId },
        orderBy: { versionNumber: "desc" },
      });
      const versionNumber = (last?.versionNumber ?? 0) + 1;

      await tx.agentVersion.updateMany({
        where: { agentId, status: "ACTIVE" },
        data: { status: "SUPERSEDED" },
      });

      const version = await tx.agentVersion.create({
        data: {
          organizationId,
          agentId,
          versionNumber,
          status: "ACTIVE",
          config,
          systemPrompt,
          publishedAt: new Date(),
        },
      });

      const updatedAgent = await tx.agent.update({
        where: { id: agentId },
        data: {
          status: "PUBLISHED",
          activeVersionId: version.id,
          name: config.general.name,
          description: config.general.description,
        },
      });

      return { agent: updatedAgent, version };
    });

    await this.audit.log({
      organizationId,
      actorUserId: userId,
      action: "agent.publish",
      resource: "agent",
      resourceId: agentId,
      metadata: {
        versionId: published.version.id,
        versionNumber: published.version.versionNumber,
      },
    });

    return published;
  }

  async versions(organizationId: string, agentId: string) {
    await this.get(organizationId, agentId);
    return db.agentVersion.findMany({
      where: { agentId, organizationId },
      orderBy: { versionNumber: "desc" },
    });
  }

  async test(
    organizationId: string,
    agentId: string,
    input?: { customerName?: string; message?: string; language?: string },
  ) {
    const agent = await this.get(organizationId, agentId);
    const validation = this.validateConfig(agent.draftConfig);
    if (!validation.valid) {
      throw new ValidationError("Agent configuration is invalid", validation.errors);
    }

    const flowInstructions = await resolveFlowInstructions(
      organizationId,
      agent.draftConfig,
    );
    const runtime = buildPromptFromDraft(agent.draftConfig, {
      customerName: input?.customerName ?? "Test Customer",
      customerContext: input?.message ? `Test message: ${input.message}` : "Test call",
      campaignName: "Test",
      organizationId,
      agentId,
      agentVersionId: agent.activeVersionId ?? "00000000-0000-0000-0000-000000000000",
      flowInstructions,
    });

    let reply: string | undefined;
    if (input?.message?.trim()) {
      const settings = getConfig();
      if (!settings.GEMINI_API_KEY) throw new ValidationError("Gemini credentials are not configured");
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(settings.GEMINI_TEXT_MODEL)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": settings.GEMINI_API_KEY },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: runtime.systemPrompt + `\nTEXT PREVIEW ONLY: No actions can be executed here. Never claim to create tickets, orders, bookings or messages. Explain what details you would collect in a real call. Respond in ${input.language || runtime.defaultLanguage}.` }] },
          contents: [{ role: "user", parts: [{ text: input.message }] }],
          generationConfig: { maxOutputTokens: 600 },
        }),
      });
      if (!response.ok) throw new ValidationError(`AI preview unavailable (${response.status}); retry shortly`);
      const result = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      reply = result.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("").trim();
      if (!reply) throw new ValidationError("AI preview did not return a response");
    }
    return {
      ok: true,
      reply,
      preview: {
        systemPromptLength: runtime.systemPrompt.length,
        systemPromptPreview: runtime.systemPrompt.slice(0, 500),
        voiceId: runtime.voiceId,
        languages: input?.language
          ? Array.from(new Set([input.language, ...runtime.supportedLanguages]))
          : runtime.supportedLanguages,
        tools: runtime.enabledTools,
      },
    };
  }

  async archive(organizationId: string, userId: string, agentId: string) {
    await this.get(organizationId, agentId);
    const running = await db.campaign.count({
      where: { organizationId, agentId, status: { in: ["RUNNING", "SCHEDULED"] } },
    });
    if (running > 0) {
      throw new ConflictError("Cannot archive agent with active campaigns");
    }

    const [boundNumbers, activeCalls] = await Promise.all([
      db.phoneNumber.count({ where: { organizationId, inboundAgentId: agentId, isActive: true } }),
      db.call.count({ where: { organizationId, agentId, endedAt: null, status: { in: ["QUEUED", "INITIATING", "RINGING", "CONNECTED", "AI_ACTIVE", "HUMAN_HANDOFF"] } } }),
    ]);
    if (boundNumbers || activeCalls) throw new ConflictError("Reassign this agent's numbers and finish active calls before archiving");
    const agent = await db.agent.update({
      where: { id: agentId },
      data: { status: "ARCHIVED", deletedAt: new Date() },
    });

    await this.audit.log({
      organizationId,
      actorUserId: userId,
      action: "agent.archive",
      resource: "agent",
      resourceId: agentId,
    });

    return agent;
  }
}
