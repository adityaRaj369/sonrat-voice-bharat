# Sonrat Implementation Audit

Reviewed: 4 October 2026, Asia/Kolkata.
Repository: `/Users/syright/sonratdashboard`.
HEAD at review: `c4ea0fc` (management pages and slide-over drawers).

This is a research and design deliverable, not a claim that the defects below have been fixed. Existing application code was not changed during this audit. The pre-existing modification to `auth-gate.tsx` was preserved. No telephone calls or campaign launches were initiated.

## Scope and Evidence

Read the active agent create/edit/list components, sales create/edit/list components and data hooks, outbound detail component, shared schemas, Prisma models, agent and knowledge services, campaign preflight, import service, tool dispatcher, handoff service, Exotel entry points, WhatsApp webhook, Gemini adapter, voice session and tool executor. Reviewed the Max Casino Ads table source as the UI reference.

Used a separate headless Chrome session and the existing demo login to inspect `/agents`, `/sales`, `/sales/calls`, and `/admin`. Opened both create drawers and existing agent/campaign editors without saving. Screenshots are in `screenshots/`. Inspected the initial rendered create and edit panels; later tabs/steps were assessed from source. This was not a full CRUD or live voice acceptance test.

Public competitor documentation, documented UI images and API references were reviewed. Private competitor dashboards were not accessed. Exact visual parity with the Max Casino dashboard has not been measured in this research pass.

## What Exists

| Area | Current implementation | Assessment |
|---|---|---|
| Organization membership | Organization, users, sessions, membership and tenant middleware | Useful foundation; still needs an isolation test suite across every integration |
| Agents | Draft JSON config, validation, publish and agent versions | Useful foundation with broken UI-to-schema mappings |
| Agent UI | Four-step creator; five-tab editor; list, clone/delete, bookmarks | Covers only a fraction of the backend configuration |
| Sales | Campaigns, contacts, rules, start/pause and queues | Existing orchestration should be repaired and extended |
| Lead upload | Client file parsing and batch creation; separate asynchronous import backend | Two paths need to become one import workflow |
| Voice | Exotel WebSocket bridge and Gemini Live | Transport exists; business reliability is not established |
| Inbound | Exotel route resolves phone number and inbound agent | Backend starting point; no complete customer-support console |
| Transcripts | Conversation/message/transcript storage; runtime events | Audio transcription finalization has a gap |
| Outcomes | Lead, appointment and outcome models; call detail tabs | Structured business analysis is incomplete |
| Tools | Customer lookup/update, lead, callback, handoff, end call and product lookup | Runtime and API tool catalogs disagree |
| WhatsApp | Verification route, basic FAQ text reply and send request | Prototype, not the shared business agent described by the user |
| Admin console | User/role/permission UI | Its management services use a local demo store |
| Commerce/support | No cart, order, refund or ticket models | New domain implementation required |

## Critical Configuration Defects

### A1. Agent creation can report success after section saves fail

Evidence: `apps/web/src/views/agents/components/AgentNewCreateDrawer.tsx:196` onward. The nested save block catches and ignores errors; publishing also has an empty catch.

The voice payload contains `provider`, `speakingStyle` and `greeting`, but the shared voice schema expects `voiceProvider` and requires `language`. Greeting belongs to `callBehavior`; speaking style belongs to `personality`. Validation can fail before later sections are saved, yet the drawer reports creation success.

Required fix: submit one validated config through an atomic draft-save operation; show field errors and accurate saved/published state. Partial saves must not be presented as a complete agent.

### A2. Editing can lose fields and fail midway

Evidence: `AgentNewEditDrawer.tsx:274` and `apps/api/src/services/agent.service.ts:152` onward.

The API validates and replaces an entire section. The editor supplies subsets, rather than preserving all existing fields. Company fields such as address, phone, hours and locations can disappear or reset. The voice payload omits required `language`. Safety submits `disallowedTopics`, whereas the schema uses `prohibitedTopics`. Unknown fields are stripped by the Zod object schema.

Required fix: use a complete canonical form model, preserve unedited properties, reject unknown payload keys, and save transactionally with a revision check.

### A3. Purpose/name and live version can diverge

Evidence: `AgentNewEditDrawer.tsx:268`; `AgentService.update`, `patchSection`, and the editor's publish check.

The editor tracks purpose but does not save `general.purpose` in its save handler. A basic name update changes the agent row without updating `draftConfig.general.name`. Section updates turn a published agent into a draft, but the editor decides whether to publish using the old loaded status; edits to an already-published agent can remain unpublished.

Required fix: consistent canonical config, separate draft/live status, explicit publish action and version preview. Calls must display the immutable agent version they used.

### A4. Description validation differs between create and edit

Evidence: `packages/shared/src/schemas/index.ts`, `AgentService.update`.

Create/general description permit 10,000 characters; the basic update endpoint permits 2,000. A valid created agent can become impossible to edit without shortening its description.

Required fix: shared validation contract and identical field limits in UI and API.

### A5. Language switching is enabled with only one supported language

Both agent drawers save `supportedLanguages: [selectedLanguage]` while enabling switching. This does not configure a multilingual agent. The editor also exposes a speech-speed control, but the inspected Live adapter does not apply `voice.speed` to its speech configuration.

Required fix: supported-language multi-select, default/fallback consistency, provider capability validation, and tests of actual language switching. Only show voice controls that the selected provider supports.

## Agent Runtime Defects and Missing Capabilities

### R1. Flow connections do not execute

Evidence: `apps/api/src/integrations/ai/gemini/prompt-builder.ts:10`.

`flowGraphToInstructions` lists nodes in array order and does not use edge conditions. It converts the graph to prompt prose rather than maintaining an active workflow state. A drawn decision branch therefore has no deterministic execution semantics here.

Required fix: a workflow runtime with typed states, slots, transitions, tool results, confirmations and failure paths. Natural conversation can remain flexible while transactions use explicit server checks.

### R2. Tool catalogs disagree and an empty allowlist enables all runtime defaults

Evidence: `apps/voice-runtime/src/tools/registry.ts:41`, `:105`; `apps/api/src/services/tool.service.ts:14`.

The runtime includes `book_appointment` and `mark_do_not_call`, but the API does not recognize either. Conversely, API customer/product tools are absent from the default runtime catalog. `toAiTools([])` returns all defaults instead of no tools.

Required fix: one shared typed registry; an empty enabled list means no enabled actions; server enforcement of tenant, agent version, allowed action, identity and business policy. Add contract tests for every exposed function.

### R3. A slow tool can stall the AI event consumer

Evidence: `apps/voice-runtime/src/sessions/call-session.ts:335`; `apps/voice-runtime/src/tools/tool-executor.ts:52`.

The event loop awaits the tool HTTP request before consuming subsequent model events. The request has no explicit abort timeout. A slow/unresponsive action can therefore block later audio/transcript/interrupt handling.

Required fix: bounded tool execution, separate audio and control processing, appropriate asynchronous tool responses, and idempotent write reconciliation. This is a plausible contributor to delays, not a measured explanation of every 10-15 second pause.

### R4. Audio transcripts are partial but only final events are persisted

Evidence: `gemini-live-session.ts:178` and `:190`; `call-session.ts:288`.

The adapter emits incoming/outgoing audio transcription as `transcript.partial`; the persistence branch stores only `transcript.final`. The adapter's message handler does not finalize those transcription fragments on a completed turn. Text parts may produce final events, but that does not establish complete audio conversation capture.

Required fix: provider-aware turn assembly, ordered/deduplicated segments, finalization on turn completion/interruption/close, durable flush before analysis, and reconnect continuity.

### R5. The summary job is transcript truncation, not sales intelligence

Evidence: `apps/worker/src/jobs/generate-call-summary.ts:30`.

The job constructs a summary by copying up to 2,000 characters of dialogue. It does not implement evidence-based interest scoring, configurable question-answer extraction, objections, conversion verification or confidence/review states.

Required fix: post-call schema extraction with source turn references; separate raw customer speech, normalized answers, inferred interest and confirmed business actions.

### R6. Knowledge ingestion is not reliable retrieval

Evidence: `apps/api/src/services/agent-knowledge.service.ts:15`; prompt builder's documents/services mapping.

PDF extraction searches printable byte runs rather than parsing PDF text. Uploaded content is also copied into `additionalKnowledge`, then included again from documents in the prompt. Removing a document does not remove that copied knowledge. Large documents are truncated in the prompt rather than retrieved by relevance.

Required fix: real parsers/OCR as needed, source and version records, asynchronous processing, tenant-scoped retrieval, deletion/invalidation and citations. Catalog availability and order/payment status need live actions, not static document retrieval.

### R7. Handoff state can precede successful provider transfer

Evidence: `apps/api/src/services/handoff.service.ts:62`; Exotel call-service transfer implementation.

The service transitions to `HUMAN_HANDOFF` before invoking the provider; no destination also produces a successful handoff response. A recorded request is not evidence that a human accepted the call. The Exotel transfer path needs a provider-specific end-to-end audit.

Required fix: requested/connecting/accepted/failed handoff states, real supported routing, timeout/fallback and correlated provider events.

## WhatsApp and Multi-company Gaps

Evidence: `apps/api/src/routes/webhooks/whatsapp.ts`.

The route handles only the first message in the first entry/change, only text messages, scans organizations, permits a loose phone-number match, and uses FAQ substring matching instead of a conversational model/session. It makes the send request before returning, despite its quick-ACK comment. It does not check the HTTP response status. The reviewed route does not verify POST webhook signatures or deduplicate incoming message IDs.

Credentials reside in organization feature flags. The Graph API version is hardcoded. There is no shared cart/order/ticket state, media/catalog/interactive handling, template-window policy, send ledger, delivery reconciliation or human-owned inbox in this route.

Required replacement: exact `(provider, externalPhoneNumberId)` channel mapping; signed event ingestion; durable inbox/outbox; encrypted channel credentials; queued conversation processing; shared action layer; media/interactive/template support; delivery and read statuses; retry/dead-letter visibility. Missing or ambiguous channel mapping must reject routing rather than choose a company.

## Admin and Pagination Gaps

Evidence: `apps/web/src/services/adminConsole/user-role-permission.ts:1` and `demo-admin-store.ts:240`.

The admin management services read/write `localStorage` demo users, roles, permissions and audit entries. User creation includes a password property in that store. This UI must not be treated as authoritative access control. Existing API role enforcement is a separate mechanism and must be connected to the real admin features.

Evidence: `apps/web/src/views/sales/hooks/useSalesNewData.ts:45` and corresponding agent/outbound hooks.

Listings fetch a limited first page then filter/sort/paginate locally. Counts and filtering become incomplete beyond that fetch limit. Audience editors also fetch bounded contact sets. Use server filtering/sorting/pagination and explicit selection semantics for large imports.

## Rendered UI Findings

| Screen | Observation | Required behavior |
|---|---|---|
| Agent list | Dense reference-style table exists; long descriptions dominate the data model | Show readiness, purpose, channels and published version; retain row edit and compact previews |
| Agent creator | Sales-goal language appears even when support is selectable | Role-specific onboarding and task configuration |
| Agent editor | Loaded identity fields appeared; five tabs only | Expose knowledge, products, support actions, workflow, integrations, tests and versions |
| Campaign list | Status labels use similar red error-like styling for draft/paused/cancelled | Semantically distinct statuses with accurate progress and costs |
| Campaign creator | Agent selector lists all agents as large repeated choices | Searchable compact selector with compatible role/version/readiness |
| Campaign editor | Initial existing campaign name/description/phone populated | Preserve every field and audience across tabs; explicit unsaved state |
| Outbound calls | Historical calls from the previous day still show Ringing | Provider reconciliation and stale-state alerting; never infer a call is active merely from stale UI state |
| Admin console | Seeded demo staff/roles are visible | Real organization membership and server-enforced permissions |

Captured evidence: [Agent list](screenshots/agents.png), [Agent creator](screenshots/agents-create.png), [Agent editor](screenshots/agents-edit.png), [Sales list](screenshots/sales.png), [Campaign creator](screenshots/sales-create.png), [Campaign editor](screenshots/sales-edit.png), [Outbound calls](screenshots/sales-calls.png), [Admin](screenshots/admin.png).

## Cost and Latency: What This Audit Can Establish

The current outbound Exotel paths explicitly disable recording, separate ringing timeout from answered-call time limit, and use a stream for the company's own AI. This does not prove the provider account is not charging for streaming, call legs, applet recording or other configured services.

An eight-minute call consuming 150 credits implies an effective 18.75 credits/minute if the entire deduction belongs to that call. It does not identify the tariff or billing unit. Provider call records, all legs, billable units, rate card and ledger entries are needed. No four/five-credit guarantee can be made from code alone. A WebSocket is not itself proof of a bug or the price cause.

For latency, the identified blocking-tool path and oversized knowledge context warrant fixes. Exact attribution requires per-turn timestamps: customer speech end, provider turn detection, first model audio, first socket send and playback acknowledgment. No paid voice benchmark was run in this audit.

## Immediate Implementation Order

1. Fix canonical configuration/save/publish contracts and expose errors.
2. Unify tool declarations/execution and implement requested actions with policy checks.
3. Finalize/persist speech turns and replace the placeholder analysis job.
4. Instrument audio latency; bound tools; reconcile stale calls and billing.
5. Replace demo admin persistence with real membership/roles/audit APIs.
6. Unify spreadsheet import and server pagination.
7. Add inbound support and durable WhatsApp on the shared action/conversation engine.
8. Add commerce and appointment capabilities with executable scenario tests.

See [the build blueprint](SONRAT_PLATFORM_BLUEPRINT.md) for the detailed target screens, fields, architecture and acceptance criteria.
