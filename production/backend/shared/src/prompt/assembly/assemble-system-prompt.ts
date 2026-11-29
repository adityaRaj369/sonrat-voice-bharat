import { businessKnowledge } from "../modules/business-knowledge.js";
import { callClosing } from "../modules/call-closing.js";
import { companyAgentWorkflow } from "../modules/company-agent-workflow.js";
import { conversationControl } from "../modules/conversation-control.js";
import { identityAndObjective } from "../modules/identity.js";
import { languagePolicy } from "../modules/language-policy.js";
import { platformPolicy } from "../modules/platform-policy.js";
import { salesWorkflow } from "../modules/sales-workflow.js";
import { supportWorkflow } from "../modules/support-workflow.js";
import { toolContracts } from "../modules/tool-contracts.js";
import { voiceConversation } from "../modules/voice-conversation.js";
import type { PromptLayers } from "../types.js";

export function assembleSystemPrompt(input: {
  layers: PromptLayers;
  supportedLanguages?: string[];
  defaultLanguage?: string;
}) {
  const moduleInput = { layers: input.layers };
  return [
    platformPolicy(moduleInput),
    identityAndObjective(moduleInput),
    voiceConversation(moduleInput),
    conversationControl(moduleInput),
    languagePolicy({
      supportedLanguages: input.supportedLanguages,
      defaultLanguage: input.defaultLanguage,
    }),
    businessKnowledge(moduleInput),
    toolContracts(moduleInput),
    ...(input.layers.workflows?.sales === false ? [] : [salesWorkflow(moduleInput)]),
    ...(input.layers.workflows?.support === false ? [] : [supportWorkflow(moduleInput)]),
    ...(input.layers.workflows?.commerce === false ? [] : [companyAgentWorkflow(moduleInput)]),
    callClosing(moduleInput),
  ]
    .map((part) => part.trim())
    .join("\n\n");
}
