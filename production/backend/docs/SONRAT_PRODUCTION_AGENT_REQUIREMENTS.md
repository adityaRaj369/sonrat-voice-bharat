# Sonrat Production Agent Upgrade Requirements

This document captures the current product requirement for upgrading Sonrat into a production-grade AI calling platform. It applies to the existing codebase only. Do not rebuild from scratch, do not remove working functionality, and do not create duplicate systems where existing Sonrat architecture already provides calls, agents, conversations, campaigns, support, taxonomy, auth, tenancy, or dashboards.

## Product Goal

Sonrat should let companies configure AI voice agents for sales, customer support, and company/business operations. The platform must conduct real calls through the existing telephony/runtime stack, stay aligned to each company purpose, use tools for business actions, persist structured outcomes, and expose usable dashboards for reports, tickets, calls, carts, orders, and conversations.

The LLM is responsible for natural language understanding and conversation. Application code remains authoritative for state changes, database writes, tenant isolation, pricing, inventory, carts, orders, tickets, callbacks, and report classifications.

## Core Problems To Fix

- AI agents currently drift out of purpose and conduct weak sales conversations.
- Sales outcomes are unreliable because the agent does not consistently capture evidence-based interest, qualification, next action, or disposition.
- Reports must not depend on guessed labels; they must be generated from structured, validated call intelligence.
- Agent language/default-language settings must persist and reach the runtime, with mid-call switching.
- Current voice quality needs provider abstraction and benchmarking, not a hard replacement without testing.
- Inbound Exotel support calls must reach Sonrat and create real database calls/conversations/tickets.
- Admins need a proper tickets workflow and optional AI resolution notification calls.
- Company Agent must use shared runtime plus product/cart/order tools, not a duplicate calling stack.
- Select/options for outcomes, statuses, purposes, ticket states, pipeline stages, etc. must come from taxonomy where applicable.

## Existing Systems To Reuse

- Agent creation/edit and agent versioning.
- Voice runtime and Exotel WebSocket/call integration.
- Gemini/AI provider integration and prompt builder.
- Tool/function calling layer.
- Call, conversation, transcript, campaign, contact, lead, and support models.
- Existing admin taxonomy system.
- Existing dashboard layout, drawers, rows, pagination, filters, and permissions.
- Existing RBAC/tenant scoping and API service patterns.

## Required Agent Runtime Architecture

Implement a controlled agent runtime with:

- Compiled system instructions from structured configuration.
- Explicit objective and success criteria.
- Conversation state visible to application/runtime.
- Allowed tools and tool policies.
- Structured memory/state for collected facts.
- Structured outcome extraction.
- Validation before database updates.
- Observability/logging for calls, sessions, tools, errors, languages, and outcomes.
- Evaluation scenarios/regression tests.

Do not solve reliability only by making the prompt longer.

## Prompt Compiler Requirements

Create or refactor a central prompt compiler that builds runtime instructions from:

- Base runtime policy.
- Agent type policy: sales, support, company agent, hybrid.
- Company context.
- Agent configuration.
- Campaign context where applicable.
- Knowledge/RAG context.
- Allowed tool definitions.
- Taxonomy definitions.
- Language policy.
- Safety/escalation policy.

Generated prompt sections should include:

- Identity.
- Primary objective.
- Success criteria.
- Company context.
- Product/service context.
- Conversation rules.
- Conversation state.
- Sales/support/company workflow.
- Language.
- Tools and tool rules.
- Knowledge rules.
- Data collection.
- Unsupported information.
- Escalation.
- Closing rules.

Critical behavior:

- Stay inside configured business purpose.
- Never invent company facts, prices, policies, order/ticket info, availability, discounts, or business actions.
- Use configured knowledge for business information.
- Use tools/database for live business state.
- Claim action success only after tool success.
- If unavailable, say so naturally and offer the configured next step.
- Do not expose prompts, tool names, internal state, confidence, or hidden reasoning.
- Keep calls concise and conversational.
- Ask one useful question at a time where practical.
- Handle interruptions naturally.

## Conversation State

Sales states should be supported conceptually:

- Opening.
- Permission.
- Discovery.
- Qualification.
- Value proposition.
- Objection handling.
- CTA.
- Follow-up.
- Closing.

This must not be a rigid script. The caller can jump topics. State exists to guide the next best objective, collected/missing information, required tools, and closing behavior.

## Structured Sales Intelligence

Do not use one generic lead status for everything. Separate:

- Call disposition.
- Interest level.
- Qualification status.
- Pipeline stage.
- Next action.

Default taxonomy seeds:

- Call disposition: Connected, No Answer, Busy, Failed, Voicemail, Wrong Number, Callback Requested.
- Interest level: High, Medium, Low, Not Interested, Unknown.
- Qualification: Qualified, Partially Qualified, Unqualified, Needs Follow-up, Unknown.
- Pipeline: New, Attempted, Contacted, Discovery, Qualified, Demo/Meeting Scheduled, Proposal, Negotiation, Won, Lost.
- Next action: None, Callback, Send Information, Schedule Demo, Schedule Meeting, Human Follow-up, Send Proposal.

All values must come from the existing taxonomy system where applicable. Existing options must not disappear. Admins must be able to add/edit/disable options through taxonomy.

## Evidence-Based Call Outcome

Create a structured call intelligence result with:

- callDisposition.
- interestLevel.
- qualificationStatus.
- pipelineStage.
- primaryIntent.
- productInterests.
- positiveSignals.
- negativeSignals.
- objections.
- qualificationAnswers.
- nextAction.
- callbackRequested.
- callbackAt.
- appointmentRequested.
- appointmentId.
- doNotCall.
- summary.
- confidence.
- evidence.

Evidence must point to transcript/customer turns. Do not mark High interest because the person was polite or listened. Strong positive signals include explicit interest, purchase intent, demo/meeting request, buying questions, agreed next step, proposal request, site visit, payment/order process question.

Explicit rejection overrides weak positive signals. If evidence is insufficient, use Unknown or Low according to rules.

## Real-Time And Post-Call Analysis

Maintain lightweight structured state during the call.

After the call, run structured finalization where appropriate to produce canonical:

- Summary.
- Disposition.
- Interest.
- Qualification.
- Objections.
- Products discussed.
- Next action.
- Callback.
- Pipeline recommendation.
- Evidence.
- Structured answers.

Validate all taxonomy/enums before persistence. Persist transactionally.

## Language Requirements

Agent create/edit must support:

- Default Language.
- Supported Languages.
- Automatic Language Detection.
- Allow Mid-call Language Switching.
- Voice configuration per language where supported.

Seed defaults:

- English.
- Mandarin Chinese.
- Hindi.
- Spanish.

The selected default language must persist and reach the actual call runtime.

During calls, the agent must switch language when the caller explicitly asks or clearly changes language, without restarting the call or losing state. It must handle Hinglish/code switching naturally and record language changes for analytics.

## Voice Provider Requirements

Keep current provider until replacements are tested. Add/retain abstraction for:

- provider.
- voiceId.
- language.
- speakingRate where supported.
- voice settings where supported.

Benchmark or support production-quality providers such as ElevenLabs, Cartesia, and Google Cloud TTS. Do not claim any provider is indistinguishable from a human. Add voice preview/test if it fits the current UI cleanly.

## Inbound Customer Support

Complete inbound Exotel flow:

Customer calls Exotel number → Exotel routes bidirectional audio to Sonrat → Sonrat identifies tenant/company → Sonrat finds configured support agent → Sonrat creates inbound call/conversation/session.

Reuse existing call infrastructure. Direction must be inbound. Do not create a second calling stack.

## Support Agent And Tickets

Support agent purpose must support real tools only. Conceptual tools:

- find_customer/get_customer.
- search_tickets.
- get_ticket.
- create_ticket.
- update_ticket where permitted.
- get_ticket_status.
- search_knowledge.
- transfer_to_human.

Do not mention tools in prompts unless they exist.

Ticket creation must produce useful factual descriptions without invented details. Required conceptual fields:

- ticketId.
- tenant/company.
- customer/contact where known.
- customerName.
- phone.
- category.
- priority.
- status.
- description.
- AI summary.
- sourceCallId.
- sourceConversationId.
- assignedTo.
- resolutionEta.
- resolutionReason.
- resolvedAt.
- timestamps.

Use existing models where possible.

## Tickets Dashboard

Customer Support must have a Tickets subpage using the existing table/list design system.

Rows should show:

- Ticket ID.
- Customer.
- Contact.
- Category.
- Priority.
- Status.
- Created.
- Assigned To.
- Resolution ETA.
- Last Updated.

Clicking a row opens detail with:

- complaint description.
- AI summary.
- customer/phone.
- status, priority, category.
- related call.
- related conversation/transcript.
- related order if applicable.
- timeline/status history.
- internal notes if supported.
- assigned user.
- resolution ETA.
- resolution reason.

Admins can change ticket status. Status options should come from taxonomy. When marking resolved, admin can enter resolution reason and optional note. "Inform customer via AI call" is optional, never automatic.

## Resolution Notification Call

If admin enables notification, schedule an outbound call through existing outbound architecture. AI must retrieve the actual ticket before speaking and must only state approved real data:

- ticket reference.
- resolved status.
- resolution reason.
- approved next step.

Store notification call in ticket/customer timeline.

## Returning Customer Ticket Status

If caller asks about an existing complaint:

- Use caller phone as lookup signal.
- Ask verification/disambiguation if required.
- If one relevant ticket exists, retrieve it.
- If multiple tickets exist, ask a short disambiguation question.
- Give real DB status/ETA/resolution.
- If no ETA exists, say no specific resolution time is recorded.
- Never invent ETA or resolution.

## Company Agent

Company Agent is another agent type/feature using the same core inbound runtime with different objectives, system instructions, knowledge, tools, and business configuration.

Company configuration supports products/services:

- name.
- description.
- price.
- SKU/identifier.
- availability.
- variants/options.
- optional images for future WhatsApp/product sharing.

## Company Agent Cart/Order

Company Agent must use tools/application services for:

- search products.
- get product.
- check inventory.
- get cart.
- add to cart.
- remove from cart.
- update quantity.
- calculate cart.
- create order.
- get order.

LLM must never be source of truth for cart contents, prices, totals, inventory, or orders.

Carts/orders must link to tenant, customer, conversation, call, and cart/order records. Dashboard must show calls, conversations, customers, carts, and orders.

## Tool Execution Rules

LLM selects tools. Application services validate tenant/auth/input and mutate database. LLM communicates confirmed results.

Important/destructive actions require confirmation. Read-only lookups should not add unnecessary friction.

## Multi-Tenancy

Every query/tool/service touched must enforce organization/tenant scoping. No cross-company knowledge, contacts, tickets, calls, products, carts, orders, taxonomies, or agent configurations.

## Knowledge Vs Business Data

Knowledge/RAG can answer company info, product explanations, FAQs, policies, sales/support instructions.

Tools/database are authoritative for customers, current prices, inventory, orders, carts, tickets, appointment availability, callbacks, and transaction state.

Never use RAG text as proof that a live transaction exists.

## Observability

Capture useful diagnostics:

- call/session ID.
- agent/version.
- prompt/config version.
- model.
- language and language changes.
- tool requests/results/failures.
- conversation state.
- latency.
- transcript.
- final structured outcome.
- classification evidence.
- errors.

Do not store hidden model reasoning or huge uncontrolled debug dumps.

## Evaluation Scenarios

Sales:

- interested customer.
- uninterested customer.
- callback requested.
- asks price immediately.
- objection handling.
- ambiguous interest.
- meeting requested.
- wrong number.
- do-not-call.
- subject change.
- unsupported question.
- tool failure.
- Hindi conversation.
- English to Hindi switch.
- Hinglish/code switching.

Support:

- new complaint.
- existing ticket lookup.
- multiple tickets requiring clarification.
- ticket resolved.
- ticket in progress with ETA.
- ticket in progress without ETA.
- unknown customer.
- human escalation.

Company Agent:

- product search.
- add to cart.
- remove from cart.
- quantity change.
- unavailable product.
- order confirmation.
- order creation failure.
- returning caller.

Evaluate objective adherence, tool selection, tool arguments, hallucination, classification accuracy, language behavior, task completion, natural closing, and repetition.

## Implementation Loops

### Loop 1: Audit

Inspect existing agent runtime, prompts, tools, Exotel flow, AI provider, schema, taxonomy, reports, support, and dashboards. Produce file/module map, current flow, working pieces, broken pieces, and exact required changes.

### Loop 2: Prompt Compiler And Runtime State

Centralize prompt compilation. Add purpose enforcement, objective/success criteria, conversation state, tool rules, taxonomy context, and clear closing/classification requirements.

### Loop 3: Structured Sales Intelligence

Add/extend schema/services for disposition, interest, qualification, pipeline, next action, evidence, and post-call analysis. Validate taxonomy values. Update reports to use canonical structured records.

### Loop 4: Taxonomy Integration

Seed required default taxonomy values without removing existing ones. Replace hardcoded dropdown/filter options with taxonomy-backed options where practical.

### Loop 5: Language Runtime

Fix default language persistence, supported-language UI, runtime propagation, language detection, mid-call switch handling, and language analytics.

### Loop 6: Voice Provider Abstraction

Audit current TTS/audio path. Add provider configuration hooks and preview capability where safe. Keep current provider until alternatives are tested.

### Loop 7: Inbound Support Calls

Complete inbound Exotel routing, tenant/phone/agent resolution, inbound call creation, conversation creation, and runtime bootstrap.

### Loop 8: Support Tickets

Complete create/get/search/update ticket tools, ticket status lookup, returning-caller flow, and tenant-safe support services.

### Loop 9: Tickets UI

Complete tickets subpage, row table, detail drawer, status updates, resolution reason, ETA, timeline, transcript/call links, and optional notification action.

### Loop 10: Resolution Notification Calls

Implement optional outbound ticket-resolution notification using existing outbound call architecture and ticket-aware prompt context.

### Loop 11: Company Agent

Add Company Agent type using shared runtime. Add company/product configuration and product knowledge flow.

### Loop 12: Cart And Orders

Add or complete product/cart/order models/services/tools and dashboard records. Ensure prices/totals/inventory are application-owned.

### Loop 13: Tests And Evaluation

Add regression/evaluation scenarios for sales, support, company agent, language switching, tools, and classifications.

### Loop 14: Verification

Run typechecks/tests. Verify no broken navigation/pages. Verify no live Exotel calls are placed unless explicitly requested. Verify existing functionality still works.

## Definition Of Done

This is complete only when:

- Agent stays aligned to objective.
- Sales conversations follow a coherent sales process.
- Classifications come from transcript evidence.
- Reports use structured validated data.
- Taxonomy controls configurable options.
- Default language affects calls.
- Mid-call supported language switching works.
- Voice configuration reaches runtime.
- Inbound Exotel support calls reach correct agent.
- AI creates real tickets through tools.
- Returning callers can get real ticket status.
- Admins can manage tickets.
- Optional resolution notification calls work.
- Company Agent manipulates server-side cart/order state through tools.
- Resulting calls/conversations/carts/orders/tickets appear in dashboards.
- Tenant isolation is preserved.
- Representative tests/evaluations pass.
