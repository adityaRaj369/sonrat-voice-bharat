# Agent Module Requirements

**Source review date:** 16 November 2026  
**Scope:** Frontend `sonrat-client` and read-only source review of the paired backend. This document describes verified source behavior; it does not claim that every external telephony, storage, or model-provider action has been exercised in a live environment.

## Agent Module

- **Purpose:** Create, configure, validate, publish, reuse, and archive AI voice agents for an organisation. Operations users configure the business identity, voice, conversation rules, knowledge, structured data capture, and permitted tools. A published version is the immutable configuration intended for live runtime use.
- **Contents:** An agent list with filtering, bookmarking, sorting, pagination, edit, clone, archive, and create actions; a five-step configuration drawer; document upload; a version list API; validation, publish, and preview/test APIs.
- **Displayed Information:** The list shows status (Live, Draft, or Archived), agent name, internal description, purpose, company, default language, and last update time in UTC. The form shows draft status and a compact summary of name, purpose, voice/language, and enabled tool count.

### Forms and Fields

The primary current UI is the five-step **Create/Edit Agent** form. Fields marked * are required by client step validation or the complete configuration schema.

| Field | Type | Select Options | Purpose / Information Displayed |
|---|---|---|---|
| Agent capabilities | Multi-select cards | Outbound Sales; Lead Qualification; Inbound Customer Support; Orders & Product Assistant; Customer Service & Orders | Selects one or more intended capabilities. The first selected capability is stored as the primary purpose and changes recommended defaults and enabled tools. |
| Route requests to specialist agents | Checkbox | On/Off | Enables transfer/routing configuration to other published organisational agents. |
| Specialist agents | Multi-checkbox | Published agents other than the current one | Identifies agents eligible to receive a routed conversation. |
| Specialist expertise | Text area, 500-character UI limit | — | Describes when specialist routing should be used. |
| Agent Name * | Text | — | Internal dashboard name; becomes the persisted agent name. |
| Spoken Role / Title * | Text | — | Role the assistant introduces to callers. |
| Internal Notes | Text area | — | Team or campaign scope notes; the UI labels it as not spoken on calls. |
| Company Name * | Text | — | Company identity supplied to the agent. |
| Website | URL/text | — | Company website context. |
| Industry | Text | — | Industry context for language and routing. |
| Timezone | Text | — | Company timezone context. |
| Company Description | Text area | — | Products/services context supplied to the assistant. |
| Voice model * | Single-select voice card | Kore, Aoede, Puck, Fenrir, Charon | Selects the Gemini voice identifier and displays gender, tone, description, and recommended use. |
| Speech pacing | Range | 0.75x–1.25x in UI; schema permits 0.5–2 | Intended voice rate. |
| Default language * | Dropdown | Available language catalog | Initial language and voice language. Must be one of supported languages. |
| Fallback language | Dropdown | Supported language catalog | Used when the caller language cannot be identified confidently. |
| Supported languages | Toggle chips | Bhojpuri, English, Hindi, Spanish, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, French, Arabic, Chinese | Languages the agent can use. |
| Auto-detect spoken language | Checkbox | On/Off | Enables language detection. |
| Allow mid-call switching | Checkbox | On/Off | Enables switching among supported languages during a conversation. |
| Tone preset | Choice chips | Warm & Consultative; Professional & Direct; Empathetic & Patient; High-Energy & Persuasive | Applies a tone description to the agent configuration. |
| Specific tone definition | Text | — | Free-text tone instructions. |
| Personality persona | Text | — | Free-text personality description. |
| Response verbosity | Single-select card | Concise; Balanced; Detailed | Intended response length preference. |
| Speaking style and phrasing | Text area | — | Free-text conversational style instructions. |
| Opening greeting * | Text area | Variable insertions for customer, company, and agent name | First spoken line; supports template variables in the editor. |
| Primary conversation objective * | Text area | — | Main outcome the agent should pursue. |
| Graceful call closing * | Text | — | Closing script. |
| Maximum conversation duration | Single-select radio | 5, 10, 15, or 20 minutes | Intended duration cap; stored as seconds. The schema accepts 30–3,600 seconds. |
| Interruption handling | Text | — | Instruction for handling caller interruption. |
| Silence and pause behavior | Text | — | Instruction for handling silence. |
| Privacy and authentication rules | Text area | — | Safety prompt for identity checks and sensitive information handling. |
| Tool capability | Toggle switch | End call; warm transfer; schedule callback; DNC; record qualified lead; save question response; create/lookup ticket; search catalog; confirm order; track order | Declares which named runtime actions can be exposed to the agent. The server further constrains tools by the primary purpose. |
| FAQ question / answer | Repeating text + text area | — | Curated question-answer knowledge. |
| Structured question answer key | Text | Lowercase letters, numbers, underscores; must start with letter | Stable key under which an answer can be recorded. |
| Structured question answer type | Dropdown | Text; Numeric; Yes / No; Multiple Choice; Date / Time | Defines expected answer validation and capture format. |
| Structured question spoken text | Text | — | Question the agent should ask the caller. |
| Multiple-choice options | Comma-separated text | Required for choice type; at least two | Allowed answer values. |
| Knowledge document | File upload | `.pdf`, `.txt`, `.md`, `.csv`, `.xls`, `.xlsx`; UI says max 10 MB | Uploads a knowledge source, extracts text, and attaches it to draft knowledge. Actual maximum is server configuration. |
| Product name | Text | — | Catalog product context. |
| Product currency | Text, three characters | e.g. USD | Currency code. |
| Product price | Decimal number | — | Price entered in major units and stored as minor units. |
| Product SKU | Text | — | Product identifier. |
| Product description | Text area | — | Product context for conversation and product tools. |

### AI Agent Usage

- **Does an AI agent use this module?** Yes. This is the configuration source for the organisation's voice AI agents. A published agent version is used by voice-session runtime context assembly.
- **Which agent?** The particular published agent selected for a live call/campaign. The code uses Gemini Live voice runtime and the active published agent version; it does not identify a separate named “manager” AI agent that operates this screen.
- **Information the runtime should use:** Identity/role, company context, language and voice selection, personality, greeting/objective/closing/guardrails, FAQs and document-derived knowledge, products, structured questions, and purpose-permitted tools.
- **Current verified use:** Publishing validates the complete config, builds a system prompt, snapshots config and prompt in an `ACTIVE` version, and points the agent at that version. Internal voice session code starts from the published version configuration. Runtime tool availability is purpose-constrained, rather than trusting arbitrary UI toggles alone.
- **Why this information exists:** It gives business users a controlled, auditable way to provide the facts, scripts, safety limits, and actions a caller-facing assistant needs, without developers editing a prompt per agent.
- **User-provided information:** Company facts, products, FAQs, documents, desired purpose, voice/language, conversation instructions, safety guidance, and data-capture questions. Users should provide accurate, authorised business information and should not place secrets, payment credentials, or unsupported promises in free text.
- **Does current usage match intended purpose?** Broadly yes: config is validated and published as a versioned runtime input. Important qualifications are listed in **Requirement alignment gaps** below, including that the `/test` endpoint is a prompt/runtime preview response rather than a verified live model conversation, and that direct draft editing changes an agent back to Draft.
- **Human purpose beyond AI:** Teams use the list, draft summary, versions, audit trail, and permissions to govern agent rollout, collaboration, and retirement.

## Subpages

The Agent module has one route-level management page. Its create/edit drawer has five form subflows, documented separately because they are the practical subpages users navigate.

### Agent Management (`/agents`)

- **Purpose:** Find and govern all agents available to the organisation.
- **Contents:** Search, purpose/status filters, refresh, client-side sorting and pagination, a table, row preview, bookmarks, and row actions for edit, clone, and delete/archive.
- **Displayed information:** Status; name; internal description; purpose; company; default language; and updated time in UTC. The row preview derives additional draft details such as voice/persona where present.
- **Forms and fields:**

| Field | Type | Select Options | Purpose / Information Displayed |
|---|---|---|---|
| Search | Text | — | Searches agent name/description server-side. |
| Purpose | Dropdown | Taxonomy-driven; fallback UI includes Sales, Support, WhatsApp, Hybrid | Filters loaded records by stored purpose(s). |
| Status | Dropdown | Taxonomy-driven; fallback: All, Live/Published, Draft, Archived | Filters loaded records by status. |
| Bookmark | Toggle/action | — | Saves/removes a workspace bookmark for quick human access. |
| Edit, Clone, Delete | Row actions | — | Opens configuration, copies an agent to a draft, or archives it. |

- **Human / AI Usage:** Humans administer inventory. The table itself is not evidence that a model consumes its rows; published agent versions are the runtime input.
- **Backend:** `agents.list`; `agents.get`; `agents.clone`; `agents.archive`; workspace bookmark APIs; **keywords:** inventory, search, cursor pagination, clone, soft archive, audit.

### Create/Edit Agent — Identity & Mission

- **Purpose:** Define business identity, primary capabilities, internal identity, company context, and optional specialist routing.
- **Contents:** Capability selection, routing options, persona fields, and company context.
- **Forms and fields:** Capability cards; routing enablement, target published agents, expertise; agent name; spoken role; internal notes; company name; website; industry; timezone; company description. See the master field table for semantics.
- **Human / AI Usage:** Humans describe who the assistant represents and its boundaries. Published configuration contributes identity/company prompt layers; routing settings identify allowed specialist targets.
- **Backend:** draft create/save; section patch; publish validation; **keywords:** config validation, org isolation, optimistic concurrency, routing configuration.

### Create/Edit Agent — Voice & Language

- **Purpose:** Set how the assistant speaks and which caller languages it can support.
- **Contents:** Voice cards, pacing, language selection, automatic language controls, tone/persona, and verbosity/style choices.
- **Forms and fields:** Voice model, speed, supported/default/fallback languages, detect/switch checkboxes, tone preset, custom tone, personality, verbosity, speaking style.
- **Human / AI Usage:** Humans choose an appropriate voice and language policy. The published runtime context uses voice ID, supported languages, default language, and the personality/instruction layers.
- **Backend:** draft save/validate/publish/test; **keywords:** voice selection, language validation, runtime context, prompt preview.

### Create/Edit Agent — Behavior & Script

- **Purpose:** Configure caller-facing conversation behavior and guardrails.
- **Contents:** Opening greeting with variable buttons, primary objective, closing, duration, interruption/silence behavior, and privacy rules.
- **Forms and fields:** Greeting, objective, closing, duration, interruption handling, silence behavior, privacy/authentication rules.
- **Human / AI Usage:** Humans provide the intended script and safety policy. Runtime prompt assembly uses these configuration layers; callers receive agent-generated speech rather than this screen directly.
- **Backend:** draft save/validate/publish; internal voice session bootstrap; **keywords:** prompt assembly, call instructions, guardrails, immutable version.

### Create/Edit Agent — Knowledge & Tools

- **Purpose:** Supply factual business context and select available actions/data capture.
- **Contents:** Tool capability grid plus tabs for FAQs, structured questions, indexed documents, and catalog products.
- **Forms and fields:** Tool toggles; repeating FAQ pairs; structured question key/type/question/options; file upload; repeating product fields. See the master field table.
- **Human / AI Usage:** Humans add authorised knowledge and operational capabilities. At upload, text is extracted from supported documents and appended to draft knowledge. At runtime, tools are additionally filtered to the primary capability/purpose; structured questions can be used for answer recording.
- **Backend:** document upload/delete; draft save; tool dispatch; **keywords:** object storage, text extraction, knowledge injection, tool allowlist, structured answers, audit.

### Create/Edit Agent — Review & Draft

- **Purpose:** Review readiness, save a draft, or publish a validated immutable live version.
- **Contents:** Readiness checklist, a configuration summary, draft status, navigation, Save Draft, and Publish Agent actions.
- **Forms and fields:** No new business fields. It displays selected purpose, company identity, voice/languages, tools, and conversation settings.
- **Human / AI Usage:** Humans check configuration before rollout. Publish creates an immutable active version used by runtime; saving retains an editable Draft.
- **Backend:** `agents.validate`; `agents.publish`; `agents.versions`; **keywords:** schema validation, version snapshot, active/superseded versions, audit.

## Backend

All API routes below require authenticated, tenant-scoped access. Permissions shown are the backend permission checks; UI visibility may additionally use `agents.show_menu`, `agents.create`, or `agents.write`.

| API / Backend Function | Purpose |
|---|---|
| `GET /api/v1/agents` (`agents.read`) | List agents; cursor pagination; name/description search. |
| `POST /api/v1/agents` (`agents.write`) | Create baseline agent draft from compact fields. |
| `GET /api/v1/agents/:id` (`agents.read`) | Read agent and recent versions. |
| `POST /api/v1/agents/drafts` (`agents.write`) | Create complete configuration draft; idempotent. |
| `PUT /api/v1/agents/:id/draft` (`agents.write`) | Save complete draft with `expectedUpdatedAt` conflict protection. |
| `POST /api/v1/agents/:id/clone` (`agents.write`) | Clone configuration into a named draft; idempotent. |
| `PATCH /api/v1/agents/:id` (`agents.write`) | Update name/description and return to Draft. |
| `PATCH /api/v1/agents/:id/sections` (`agents.write`) | Patch one named configuration section. |
| `PATCH /api/v1/agents/:id/sections/:section` (`agents.write`) | Alternate single-section patch route used by the client API wrapper. |
| `POST /api/v1/agents/:id/knowledge/documents` (`agents.write`) | Store supported file and extract text into knowledge. |
| `DELETE /api/v1/agents/:id/knowledge/documents/:documentId` (`agents.write`) | Remove file storage object and associated draft knowledge block. |
| `POST /api/v1/agents/:id/validate` (`agents.write`) | Validate complete agent configuration and return field errors. |
| `POST /api/v1/agents/:id/publish` (`agents.publish`) | Validate, build prompt, snapshot immutable active version, supersede prior version. |
| `GET /api/v1/agents/:id/versions` (`agents.read`) | List agent versions. |
| `POST /api/v1/agents/:id/test` (`agents.write`) | Build draft runtime preview; returns configuration/prompt metadata response. |
| `DELETE /api/v1/agents/:id` (`agents.write`) | Archive/soft-delete agent; rejects if campaigns are Running or Scheduled. |
| `AgentService.saveDraft` | Persist draft; update optimistic lock; audit. |
| `AgentService.clone` | Copy validated source draft and rename it. |
| `AgentService.validate` / `publish` | Schema check; prompt build; active-version lifecycle. |
| `AgentService.archive` | Active-campaign protection; soft archive; audit. |
| `AgentKnowledgeService.uploadDocument` | File type/size check; storage; PDF/text/spreadsheet extraction; append knowledge. |
| `AgentKnowledgeService.removeDocument` | Delete storage object best-effort; remove matched knowledge block. |
| Internal voice session bootstrap | Load published config and assemble voice-runtime context. |

## Requirement Alignment Gaps and Decisions

These are source-observed items to resolve before calling the module fully production-complete.

| ID | Observation / decision needed |
|---|---|
| AGENT-01 | The primary UI allows multi-capability selection, while the backend's authoritative `general.purpose` is a single primary enum. Confirm whether the additional `purposes` array is meant to affect runtime or is only a UI convenience. |
| AGENT-02 | The primary create form exposes five purposes; older API compatibility includes `whatsapp` and `hybrid`. Decide whether those purposes belong in this UI or should be owned only by their dedicated modules. |
| AGENT-03 | The form's duration choices are 5–20 minutes, while schema supports 30–3,600 seconds and provider enforcement is separate. Do not present it as a guaranteed hard call cutoff without runtime/provider confirmation. |
| AGENT-04 | The UI says uploaded documents are “indexed successfully”; source extracts text and adds it to draft knowledge. It does not by itself prove vector indexing, retrieval ranking, or live availability until publishing. |
| AGENT-05 | Document upload can create/save a draft before the user completes the rest of the form. Closing afterward leaves that draft and uploaded document in place; there is no rollback action. |
| AGENT-06 | The server maximum upload size is configurable. The UI's 10 MB label must stay aligned with `MAX_UPLOAD_BYTES`. |
| AGENT-07 | `POST /test` returns a generated acknowledgement plus prompt/voice/tool metadata. It is a runtime configuration preview, not evidence of an actual end-to-end model conversation or tool execution. |
| AGENT-08 | The filter fallback includes WhatsApp and Hybrid, but current primary capability cards do not. Taxonomy values should be kept consistent across filters, create flow, permissions, and runtime. |
| AGENT-09 | UI uses `agents.create || agents.write` to show create but backend create/draft APIs require `agents.write`; simplify/document the permission model. |
| AGENT-10 | UI labels deletion as delete, but backend performs soft archive and refuses active Running/Scheduled campaign assignments. Use “Archive” wording and explain the dependency. |
| AGENT-11 | Any direct `PATCH` or section patch against a Published agent changes status to Draft. Ensure users understand that editing does not silently alter the previously active immutable version. |
| AGENT-12 | The list loads every cursor page then applies status/purpose/description filters and pagination in the browser. Large organisations may need server-side filters and a bounded query strategy. |
| AGENT-13 | Specialist routing UI selects published agents, but this review did not verify complete runtime transfer/orchestration semantics. Define handoff limits, failure behavior, consent, and transcript ownership before relying on it operationally. |
| AGENT-14 | The summary card displays a tool count from configuration; effective runtime tools are purpose-allowlisted. Show effective tools or explain that some toggles may be constrained. |

## Acceptance Checklist

- [ ] Product owner confirms the single-primary-purpose versus multi-capability contract.
- [ ] Product and engineering align UI duration language with actual provider/runtime enforcement.
- [ ] Knowledge upload status distinguishes extraction, publication, and any retrieval/indexing state.
- [ ] Test action is labelled as preview unless a live model/tool test is implemented.
- [ ] Archive UI states that active campaign assignments must be paused/stopped first.
- [ ] Permission names and UI gates are reconciled and documented per role.
- [ ] Runtime routing behavior and escalation ownership are defined and tested.
- [ ] Large-list filtering/pagination performance is tested with realistic organisation data.

## Source Inventory

- Client routing/list: `web/src/components/workspace/ModuleRouter.tsx`, `web/src/views/agents/AgentNewManagementPage.tsx`, `web/src/views/agents/hooks/useAgentNewData.ts`.
- Client configuration UI: `web/src/views/agents/components/AgentConfigurationForm.tsx`, `web/src/views/agents/components/form/AgentFormStepper.tsx`, `StepIdentity.tsx`, `StepVoicePersona.tsx`, `StepBehavior.tsx`, `StepKnowledgeTools.tsx`, `StepReview.tsx`.
- Client API boundary: `web/src/services/api/agents.ts`.
- Shared contracts/defaults: `shared/src/schemas/index.ts`, `shared/src/schemas/agent-defaults.ts`.
- Backend routes/services (read-only review): `api/src/routes/v1/agents.ts`, `api/src/services/agent.service.ts`, `api/src/services/agent-knowledge.service.ts`, and internal voice runtime routes/prompt assembly.

## Current Behavior and Evidence Detail

### Management-list behavior

| Area | Verified behavior | Actual limitation / risk |
|---|---|---|
| Data retrieval | The client follows every backend cursor page at 100 records, then filters, sorts, and paginates in the browser. | Large organisations can cause high initial transfer/memory work. Status, purpose and description are not server-side filters. |
| Search | Server receives only the entered name query; backend searches agent name and description. | The UI wording is accurate for name/description, but other filters apply only after all pages load. |
| Status | Backend list excludes soft-deleted records. UI contains an Archived option. | Archived agents are soft-deleted and therefore cannot normally be returned by the list endpoint; the Archived filter is not an accessible archive view. |
| Create visibility | UI allows create for `agents.create` or `agents.write`. | Backend create/draft APIs require `agents.write`; a role with only `agents.create` can see an action it cannot complete. |
| Delete wording | UI action/modal says Delete. | Backend is `archive`: it sets `ARCHIVED`/`deletedAt` and refuses an agent assigned to `RUNNING` or `SCHEDULED` campaigns. |
| Clone | Backend validates/parses the source draft, makes a new draft, and renames it `… (copy)`. | It copies draft configuration, not an immutable published version selection; clone safety depends on the source draft being valid. |
| Bookmark | Workspace bookmark uses local optimistic UI then saves a workspace record. | It is a human shortcut, not an agent preference, deployment state, or runtime signal. |

### Draft, validation, and publishing lifecycle

1. The create drawer starts from shared defaults but clears agent and company name. It is immediately marked unsaved.
2. Step navigation validates the active step only: identity requires name/role/company; voice requires voice/default language; behavior requires greeting/objective.
3. Save Draft validates the entire `AgentConfig`, normalises duplicate languages, and creates or updates a draft. Updates require the last `updatedAt`; the backend rejects conflicting saves.
4. Uploading a knowledge document first creates/saves a draft if necessary, then uploads and refreshes the agent. It is a persistence operation, not local staging.
5. Publish validates the whole draft, constructs a system prompt, creates the next immutable `ACTIVE` agent version, marks prior active versions `SUPERSEDED`, and makes the agent `PUBLISHED` with that active version ID.
6. Any subsequent direct name/description/section patch returns a Published agent to Draft. The old active version remains a separate snapshot; the user must publish again for new configuration to be selected for new runtime use.

### Runtime input traceability

| Information | Current verified use | Important boundary |
|---|---|---|
| Published agent config | Converted into prompt layers during publish; immutable config/system prompt stored with version. | Draft values do not become live merely by editing. |
| Voice ID, supported/default languages, enabled tools | Included in runtime context and preview metadata. | Runtime tool set is purpose allowlisted; UI count can differ from effective execution set. |
| Company, personality, sales/support/safety/call behavior | Used by prompt-building layers. | Free text is instruction/context, not a guarantee of factual correctness or legal compliance. |
| FAQs, products, document extracted text | Persisted in draft knowledge and fed through configuration/prompt pathways after publishing. | “Indexed” means extraction/attachment in this code path; vector retrieval quality was not verified. |
| Structured questions | Persisted with types/choices and available for runtime answer capture. | A configured question does not prove it was asked on every call. |
| Specialist routing | UI saves selected target IDs/expertise. | End-to-end transfer/routing execution, maximum-handoff enforcement, and failure behavior were not established in this review. |
| `/test` request | Backend validates/builds a draft runtime preview and returns a templated acknowledgement plus prompt metadata. | It does not invoke a live Gemini turn, synthesize speech, or execute tools in the inspected endpoint. |
