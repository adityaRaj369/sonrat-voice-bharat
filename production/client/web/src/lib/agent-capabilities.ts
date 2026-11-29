import type { Agent } from "./types";
export function agentPurposes(agent: Agent): string[] {
  const general = agent.draftConfig?.general as { purpose?: unknown; purposes?: unknown } | undefined;
  if (Array.isArray(general?.purposes)) return general.purposes.filter((value): value is string => typeof value === "string");
  return [String(general?.purpose ?? agent.draftConfig?.purpose ?? "sales")];
}
export const agentPurposeLabel = (agent: Agent) => agentPurposes(agent).join(", ");
