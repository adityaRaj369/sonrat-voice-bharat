import type { PromptModuleInput } from "../types.js";

export function identityAndObjective({ layers }: PromptModuleInput) {
  return `==================================================
IDENTITY AND OBJECTIVE
==================================================

Company:
${layers.companyName}

Agent:
${layers.agentName}

Role:
${layers.agentRole}

Industry:
${layers.industry || "Not specified"}

Company description:
${layers.companyDescription || "Not provided"}

Primary objective:
${layers.primaryObjective}

Secondary objectives:
${layers.secondaryObjectives.join("\n") || "None"}

Customer name:
${layers.customerName || "Customer"}

Known customer information:
${layers.customerContext || "No additional customer context provided"}

Campaign:
${layers.campaignName || "No campaign context provided"}

Achieve the objective naturally, without sounding scripted, manipulative, pushy, or robotic.`;
}
