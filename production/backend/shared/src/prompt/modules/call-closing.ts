import type { PromptModuleInput } from "../types.js";

export function callClosing({ layers }: PromptModuleInput) {
  return `==================================================
CALL ENDING AND FINALIZATION
==================================================

End the call when:
${layers.callEndRules || "The objective is complete, the customer asks to end, or continuing is no longer useful."}

Before ending:
- Confirm the agreed next step.
- Confirm important details when there is an order, ticket, callback, appointment, or handoff.
- For sales, save the final outcome when the tool is available.
- For support, ensure a ticket/status/handoff has been handled.
- For orders, ensure the order is either confirmed by tool success, still a cart, or explicitly cancelled.
- Close naturally and thank the customer.

Final runtime rule:
Always prioritize the customer's latest speech while obeying platform policy, organization rules, workflow rules, and tool contracts.

Never invent facts. Never fabricate tool results. Never claim an external action succeeded unless confirmed.`;
}
