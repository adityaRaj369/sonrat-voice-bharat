import { db } from "@sonrat/database";
import {
  agentConfigSchema,
  hasAgentCapability,
  defaultSupportedLanguages,
  type AgentConfig,
  runtimeToolsForPurpose,
} from "@sonrat/shared";
import { buildValidatedSystemPrompt } from "@sonrat/shared/system-prompt";
import { buildAgentRuntimeContext, type PromptLayers } from "@sonrat/shared/prompt";

function flowGraphToInstructions(graph: {
  nodes?: Array<{
    id: string;
    type: string;
    label?: string;
    data?: Record<string, unknown>;
  }>;
  edges?: Array<{ source: string; target: string; label?: string }>;
}): string {
  const nodes = graph.nodes ?? [];
  if (!nodes.length) return "";
  const lines = nodes.map((n, i) => {
    const text =
      (typeof n.data?.text === "string" && n.data.text) ||
      (typeof n.data?.prompt === "string" && n.data.prompt) ||
      n.label ||
      "";
    return `${i + 1}. [${n.id}: ${n.type}] ${text}`.trim();
  });
  return [
    graph.edges?.length ? "Conversation flow: follow the matching transition between steps." : "Conversation flow: follow the listed steps.",
    ...lines,
    ...(graph.edges ?? []).map(edge => `${edge.source} -> ${edge.target}${edge.label ? ` when ${edge.label}` : ""}`),
  ].join("\n");
}

export function configToPromptLayers(
  config: AgentConfig,
  extras?: {
    customerName?: string;
    customerContext?: string;
    campaignName?: string;
  },
): PromptLayers {
  const purposes = config.general.purposes ?? [config.general.purpose];
  const sales = purposes.some(purpose => hasAgentCapability(purpose, "sales"));
  const support = purposes.some(purpose => hasAgentCapability(purpose, "support"));
  const commerce = purposes.some(purpose => hasAgentCapability(purpose, "commerce"));
  const products = config.products
    .map((p) => `${p.name}: ${p.description ?? ""} features=${p.features.join(", ")}`)
    .join("\n");
  const pricing = config.products
    .map((p) =>
      p.priceMinor != null
        ? `${p.name}: ${(p.priceMinor / 100).toFixed(2)} ${p.currency} (${p.pricingNotes ?? ""})`
        : `${p.name}: ${p.pricingNotes ?? "see notes"}`,
    )
    .join("\n");

  return {
    workflows: { sales, support, commerce },
    agentName: config.general.name,
    companyName: config.company.companyName,
    agentRole: config.general.role,
    industry: config.general.industry ?? "",
    companyDescription: config.company.companyDescription ?? "",
    primaryObjective: sales ? config.sales.primaryObjective : support ? "Resolve the customer’s service request accurately." : "Assist with the requested products and orders.",
    secondaryObjectives: sales ? config.sales.secondaryObjectives : [],
    customerName: extras?.customerName ?? "Customer",
    customerContext: extras?.customerContext ?? "",
    campaignName: extras?.campaignName ?? "",
    personality: config.personality.personality,
    tone: config.personality.tone,
    speakingStyle: config.personality.speakingStyle,
    products,
    services: [
      ...config.knowledge.supportInformation,
      ...(sales ? config.knowledge.salesInformation : []),
      ...config.knowledge.additionalKnowledge,
      ...config.knowledge.documents.map(
        (d) => `[Document: ${d.fileName}]\n${(d.extractedText || "").slice(0, 8000)}`,
      ),
    ]
      .filter(Boolean)
      .join("\n\n"),
    pricing,
    policies: config.knowledge.policies.join("\n"),
    faqs: config.knowledge.faqs.map((f) => `Q: ${f.question}\nA: ${f.answer}`).join("\n"),
    businessRules: [
      `Purpose: ${(config.general.purposes ?? [config.general.purpose]).join(", ")}. Adapt the conversation to the customer's request and this role.`,
      `Greeting: ${config.callBehavior.greeting}`,
      `Closing: ${config.callBehavior.closing}`,
      `Interruption: ${config.callBehavior.interruptionHandling}`,
      `Silence: ${config.callBehavior.silenceBehavior}`,
      `Privacy: ${config.safety.privacyBehavior || "Protect customer information"}`,
      `Company contact: ${config.company.contactPhone || ""} ${config.company.contactEmail || ""}. Address: ${config.company.address || "Not provided"}.`,
      `Business hours (${config.company.timezone}): ${JSON.stringify(config.company.businessHours)}. Locations: ${config.company.locations.join(", ")}.`,
      ...config.safety.sensitiveInformationRules,
      ...config.safety.escalationRequirements,
      "Never claim that an order, payment, refund, booking, ticket or transfer succeeded without a successful action result. When an action is unavailable explain that and offer an available next step.",
      "Ask one relevant question at a time. Use information already provided, accept answers out of order, confirm corrections, and do not repeat answered questions. Missing answers remain unknown.",
      ...(config.questions ?? []).map(
        (question) =>
          `Question ${question.key}: ${question.question}. Type: ${question.answerType}. Choices: ${question.choices.join(", ")}. Required: ${question.required}. Ask when: ${question.askWhen || "relevant"}. Qualification: ${question.qualificationRule || "not specified"}. Record the customer's actual answer with record_answer when available, including their exact words.`,
      ),
      ...config.safety.prohibitedTopics.map((t) => `Prohibited topic: ${t}`),
      ...config.safety.unsupportedClaims.map((t) => `Do not claim: ${t}`),
      // Support section rules — never leave these out
      ...config.support.prohibitedAnswers.map((t) => `Never answer: ${t}`),
      ...config.support.escalationRules.map((t) => `Escalation rule: ${t}`),
      ...config.support.supportWorkflows.map((t) => `Support workflow: ${t}`),
    ].join("\n"),
    salesObjective: config.sales.primaryObjective,
    qualificationQuestions: config.sales.qualificationQuestions.join("\n"),
    discoveryQuestions: config.sales.discoveryQuestions.join("\n"),
    offers: config.sales.offers.join("\n"),
    objectionHandling: config.sales.objectionHandling.join("\n"),
    availableTools: config.tools.enabledTools.join(", "),
    handoffRules: config.support.humanHandoffRules.join("\n"),
    callEndRules:
      config.callBehavior.callEndRules.join("\n") || config.callBehavior.closing,
  };
}

export function buildPromptFromDraft(
  draft: unknown,
  extras?: {
    customerName?: string;
    customerContext?: string;
    campaignName?: string;
    organizationId?: string;
    agentId?: string;
    agentVersionId?: string;
    flowInstructions?: string;
  },
) {
  const config = agentConfigSchema.parse(draft);
  const effectiveConfig = {
    ...config,
    languages: { ...config.languages, supportedLanguages: Array.from(new Set([...config.languages.supportedLanguages, ...(config.general.purposes ? [config.languages.defaultLanguage] : defaultSupportedLanguages(config.languages.defaultLanguage))])) },
    tools: {
      ...config.tools,
      enabledTools: runtimeToolsForPurpose(config),
    },
  } as AgentConfig;
  const layers = configToPromptLayers(effectiveConfig, extras);
  const effectiveLayers = extras?.flowInstructions
    ? {
        ...layers,
        businessRules: [layers.businessRules, extras.flowInstructions]
          .filter(Boolean)
          .join("\n"),
      }
    : layers;
  if (extras?.organizationId && extras.agentId && extras.agentVersionId) {
    return buildAgentRuntimeContext({
      layers: effectiveLayers,
      supportedLanguages: effectiveConfig.languages.supportedLanguages,
      defaultLanguage: effectiveConfig.languages.defaultLanguage,
      voiceId: effectiveConfig.voice.voiceId,
      enabledTools: effectiveConfig.tools.enabledTools,
      organizationId: extras.organizationId,
      agentId: extras.agentId,
      agentVersionId: extras.agentVersionId,
    });
  }

  const validatedPrompt = buildValidatedSystemPrompt({
    layers: effectiveLayers,
    supportedLanguages: effectiveConfig.languages.supportedLanguages,
    defaultLanguage: effectiveConfig.languages.defaultLanguage,
  });

  return {
    systemPrompt: validatedPrompt.text,
    promptVersion: validatedPrompt.version,
    promptFingerprint: validatedPrompt.fingerprint,
    supportedLanguages: effectiveConfig.languages.supportedLanguages,
    defaultLanguage: effectiveConfig.languages.defaultLanguage,
    voiceId: effectiveConfig.voice.voiceId,
    enabledTools: effectiveConfig.tools.enabledTools,
  };
}

/** Load published flow graph instructions when agent.general.flowId is set. */
export async function resolveFlowInstructions(
  organizationId: string,
  draft: unknown,
): Promise<string | undefined> {
  try {
    const general = (draft as { general?: { flowId?: string | null } })?.general;
    const flowId = general?.flowId;
    if (!flowId) return undefined;
    const flow = await db.agentFlow.findFirst({
      where: { id: flowId, organizationId, deletedAt: null },
    });
    if (!flow?.activeVersionId) return undefined;
    const version = await db.agentFlowVersion.findFirst({
      where: { id: flow.activeVersionId, organizationId },
    });
    if (!version) return undefined;
    return flowGraphToInstructions(
      version.graph as {
        nodes?: Array<{
          id: string;
          type: string;
          label?: string;
          data?: Record<string, unknown>;
        }>;
      },
    );
  } catch {
    return undefined;
  }
}
