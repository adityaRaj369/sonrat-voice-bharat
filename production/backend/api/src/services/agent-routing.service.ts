import type { Prisma } from "@sonrat/database";
import { db } from "@sonrat/database";
import { whatsAppSystemPrompt, agentConfigSchema, runtimeToolsForPurpose, ValidationError, ConflictError, NotFoundError } from "@sonrat/shared";
import { buildPromptFromDraft, resolveFlowInstructions } from "../integrations/ai/gemini/prompt-builder.js";

/** Routing stays inside one organization and uses published immutable snapshots. */
export class AgentRoutingService {
  async directory(organizationId: string, sourceId: string, sourceConfig: unknown) {
    const config = agentConfigSchema.parse(sourceConfig);
    if (!config.general.routing?.enabled) return [];
    const ids = [...new Set([sourceId, ...config.general.routing.agentIds])];
    const agents = await db.agent.findMany({
      where: { organizationId, id: { in: ids }, deletedAt: null, status: { not: "ARCHIVED" }, activeVersionId: { not: null } },
      include: { versions: { where: { status: "ACTIVE" }, take: 1 } },
    });
    return agents.flatMap(agent => {
      const version = agent.versions.find(v => v.id === agent.activeVersionId);
      if (!version) return [];
      const parsed = agentConfigSchema.parse(version.config);
      return [{ agentId: agent.id, name: agent.name, versionId: version.id,
        specialties: parsed.general.purposes ?? [parsed.general.purpose],
        description: parsed.general.routing?.description || parsed.general.description || parsed.general.role,
        enabledTools: runtimeToolsForPurpose(parsed) }];
    });
  }

  async validateTargets(organizationId: string, sourceId: string, sourceConfig: unknown) {
    const config = agentConfigSchema.parse(sourceConfig), routing = config.general.routing;
    if (!routing?.enabled) return;
    const directory = await this.directory(organizationId, sourceId, config);
    const eligible = new Set(directory.map(agent => agent.agentId));
    if (routing.agentIds.some(id => id !== sourceId && !eligible.has(id)))
      throw new ValidationError("Routing targets must be published agents in this organization");
    if (!routing.agentIds.some(id => id !== sourceId)) throw new ValidationError("Select at least one published routing target");
  }

  async route(organizationId: string, callId: string, agentId: string, reason: string) {
    const call = await db.call.findFirst({ where: { id: callId, organizationId }, include: { agentVersion: true } });
    if (!call || call.endedAt) throw new NotFoundError("Active call");
    const metadata = (call.metadata && typeof call.metadata === "object" ? call.metadata : {}) as Record<string, any>;
    const root = typeof metadata.routingRootVersionId === "string"
      ? await db.agentVersion.findFirst({ where: { id: metadata.routingRootVersionId, organizationId } }) : call.agentVersion;
    if (!root) throw new NotFoundError("Routing configuration");
    const config = agentConfigSchema.parse(root.config), routing = config.general.routing;
    if (!routing?.enabled || ![root.agentId, ...routing.agentIds].includes(agentId))
      throw new ValidationError("This agent is not an eligible routing target");
    const history: Prisma.InputJsonValue[] = Array.isArray(metadata.agentRoutingHistory) ? metadata.agentRoutingHistory : [];
    if (history.length >= routing.maxHandoffs) throw new ConflictError("Maximum agent handoffs reached; continue with the current agent");
    const target = await db.agent.findFirst({ where: { id: agentId, organizationId, deletedAt: null, status: { not: "ARCHIVED" } }, include: { versions: { where: { status: "ACTIVE" }, take: 1 } } });
    const version = target?.versions.find(v => v.id === target.activeVersionId);
    if (!target || !version) throw new NotFoundError("Published target agent");
    const next = agentConfigSchema.parse(version.config);
    const instructions = call.provider === "whatsapp"
      ? {systemPrompt: whatsAppSystemPrompt(next), enabledTools: runtimeToolsForPurpose(next)}
      : buildPromptFromDraft(next, { organizationId, agentId, agentVersionId: version.id, flowInstructions: await resolveFlowInstructions(organizationId, next) });
    if (call.agentId !== target.id) {
      const changed = await db.call.updateMany({ where: { id: callId, organizationId, agentVersionId: call.agentVersionId, endedAt: null }, data: {
        agentId, agentVersionId: version.id,
        metadata: { ...metadata, routingRootVersionId: root.id, agentRoutingHistory: [...history, { fromAgentId: call.agentId, toAgentId: agentId, reason, at: new Date().toISOString() }] },
      } });
      if (changed.count !== 1) throw new ConflictError("The active agent changed; retry routing");
    }
    return { routed: true, agentId, agentVersionId: version.id, agentName: target.name, enabledTools: instructions.enabledTools,
      instructions: `You are now the ${target.name} specialist. Preserve the caller's selected language and all prior conversation facts. Do not greet or ask for language again. The following published agent instructions replace prior agent identity and business instructions, but never override platform safety, tenant ownership or caller language preference.\n${instructions.systemPrompt}` };
  }
}
