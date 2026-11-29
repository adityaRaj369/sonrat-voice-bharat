# Sonrat: Company AI Sales and Support Platform

Research and proposed implementation specification, 4 October 2026.

## 1. Product Definition

Sonrat lets a company configure AI representatives that answer incoming calls, conduct outbound sales calls, continue conversations on WhatsApp, and perform authorized business actions. A company supplies its knowledge, catalog, questions, policies and connected systems. Sonrat runs the conversations and gives staff a complete operational record of customers, actions and outcomes.

The core product is a multi-company system of configurable business workflows. The AI handles language and intent; the server owns prices, cart totals, inventory, cancellation eligibility, calendar availability, permissions, identity checks and transaction results.

A support agent can answer questions and resolve requests. A sales agent can qualify leads and advance a deal. Companies can enable both against shared company data. Industry templates simplify setup without creating a separate platform for every industry.

This document specifies the target; it does not claim those capabilities currently work. Read [the implementation audit](CURRENT_IMPLEMENTATION_AUDIT.md) for confirmed defects and existing foundations.

## 2. Research Basis and Limits

Use Max Casino's existing code as the visual and component-structure reference. Use the products below to learn functional patterns. Their authenticated dashboards were not available; the research used official public guides, UI examples and API contracts.

| Reference | Verified pattern | Proposed Sonrat use |
|---|---|---|
| [Retell conversation flows](https://docs.retellai.com/build/conversation-flow/overview) | Global configuration, dialogue/action nodes and conditional transitions | Executable task workflows with reusable steps |
| [Retell knowledge base](https://docs.retellai.com/build/knowledge-base) | Document/URL ingestion and retrieval of relevant material | Shared company knowledge with source readiness and grounded answers |
| [Retell custom functions](https://docs.retellai.com/build/single-multi-prompt/custom-function) | Live API actions with parameters, response mappings and configurable waiting speech | Validated catalog/order/ticket/calendar actions and visible failures |
| [Retell batch calls](https://docs.retellai.com/deploy/make-batch-call) | Recipient upload, dynamic fields, calling windows and batch progress | Import-to-campaign journey and per-recipient results |
| [Vapi structured outputs](https://docs.vapi.ai/assistants/structured-outputs-quickstart) | Define extraction through a JSON schema | Company-defined questions and typed result columns |
| [Respond.io AI agents](https://respond.io/faqs/what-can-respondio-ai-agents-handle-and-how-are-they-trained) | Business knowledge, qualification, contact updates and routing | Unified staff inbox and company-specific actions |
| [WhatsApp Flows](https://whatsappbusiness.com/products/whatsapp-flows/) | Structured in-chat interactions for business journeys | Address/appointment/feedback collection where supported |
| [Shopify cart API](https://shopify.dev/docs/api/storefront/latest/mutations/cartCreate) | Persistent cart identity and checkout URL | Commerce adapter rather than simulated order placement |
| [Shopify cancellation API](https://shopify.dev/docs/api/admin-graphql/latest/mutations/orderCancel) | Provider-backed cancellation operation | Treat cancellation as an audited business action |
| [Cal.com booking API](https://cal.com/docs/api-reference/v2/bookings/create-a-booking) | External booking endpoint | Calendar adapter with verified availability and booking IDs |

All screen designs, fields, defaults, architecture choices and proposed performance targets below are Sonrat recommendations. They are not claims that a competitor uses exactly these fields or meets these targets.

## 3. Company Onboarding

Flow: register -> create workspace -> select use case -> company profile -> add knowledge/catalog -> connect channels and business systems -> configure agent -> test -> publish -> enable inbound route or launch campaign.

| Step | Fields and controls | Validation/result |
|---|---|---|
| Register | Full name, business email, password, organization name | Create user and owner membership together; email verification; real reset flow |
| Workspace | Display name, industry, country, timezone, currency, default language | Currency/timezone explicit; no inferred browser timezone overwrites |
| Use cases | Inbound support, outbound sales, WhatsApp; industry template | Multiple selections; enable relevant features |
| Business profile | Trading name, legal name where needed, description, website, support email/phone, addresses/branches, hours and holidays | Verified facts remain distinct from generated onboarding suggestions |
| Business systems | Native Sonrat records or existing catalog/order/CRM/helpdesk/calendar provider | State which system owns each entity |
| Channels | Phone provider/number, WhatsApp business account/number, agent routing | Exact channel-to-company mapping and readiness diagnostics |
| Launch readiness | Knowledge processed, tools tested, agent version, route, permission, usage budget | Save as draft independently of launching |

The company profile is shared workspace data. Agent-specific overrides are explicit. Do not make staff retype company details into every agent.

## 4. Navigation and Screen Inventory

Primary navigation: Agents, Sales, Customer Support. Shared operations: Conversations, Customers, Knowledge, Catalog, Orders, Appointments, Integrations, Usage, Admin. Industry-specific operations appear when the company enables them; all implemented routes require real permissions and persisted data.

| Screen | Listing columns | Filters and actions | Detail/editor |
|---|---|---|---|
| Agents | Name, role, channels, draft/live version, readiness, updated, owner | Search, role, status; create, edit, clone, archive, test, publish | Right editor with task/knowledge/action/voice/test/version tabs |
| Sales campaigns | Name, status, agent version, audience, attempted/answered/qualified, spend, schedule | Status, agent, date; create, clone, launch, pause, resume, stop, archive | Setup + audience + rules + results |
| Sales leads | Customer, campaign, interest, qualification, next action, assigned owner, last contact | Interested/unknown/not interested, objections, unanswered questions; export, assign, callback, opt-out | Customer timeline and evidence-backed answers |
| Outbound calls | State, customer, campaign, agent version, duration, outcome, latency, cost | Provider state, date, outcome; open details, export | Transcript, results, actions, costs and diagnostics |
| Customer Support | Queue, customer, channel, issue, priority, AI/human ownership, SLA, updated | Open/escalated/awaiting/resolved; take over, assign, close, reopen | Conversation and linked business records |
| Tickets | Number, customer, subject, category, priority, status, assignee, due | Search, queue, age; create, assign, update, merge, resolve | Issue, messages, notes, attachments, actions |
| Conversations | Customer, channel, task, state, owner, last message, related record | Inbound/outbound, channel, status, agent; open, assign, export | Shared timeline, channel threads and business state |
| Customers | Name, verified identities, tags, lead state, last activity | Search, tags, source; import, edit, archive, manage opt-outs | Contact profile + conversations + orders/tickets/bookings |
| Knowledge | Name, type, status, scope, version, last sync, errors | Source type, agent; upload, URL import, FAQ, refresh, archive | Extracted-content preview and retrieval test |
| Catalog | Item, SKU/external ID, type, category, price, availability, source | Category, status; create/import/sync/edit/archive | Product/property/service editor |
| Orders | Number, customer, amount, payment, fulfillment, channel, placed | Status/date; open, fulfill, request cancel/refund | Items, totals, policy decisions, payment and event history |
| Appointments | Customer, service/property, staff/location, start, timezone, state | Date/staff/state; book, reschedule, cancel | Availability, participants and confirmation history |
| Integrations | Connector, owner company, status, last successful operation | Connect, test, rotate/reconnect, disable | Credentials, scopes, entity ownership, event health |
| Usage | Date, campaign/agent/channel, billable units, estimate, actual | Provider/date; export, budgets, reconciliation | Per-call/message cost ledger |
| Admin | Staff, membership, role, invitation status, last activity | Invite, edit roles, deactivate, audit | Server-backed role/action matrix |

## 5. Reference UI Contract

Use the Max Casino implementation as the source of truth for shell, table density, typography, hover behavior, bookmark controls, action menus, pagination, and right-hand editors. The Ads module is a useful starting pattern because it contains list/create/edit/clone/delete behavior. Do not copy its mock business services into production data access.

Each module follows: management page orchestrator -> data hooks -> shared table -> shared filter/pagination -> workspace editor panel -> create/edit form -> confirmation dialogs -> typed API service.

Detailed behavior:

- One primary create action in the reference's header placement. Any additional allowed entry point invokes the same create controller and same form instance.
- Clicking a permitted row opens the editor for that row ID. Bookmark/menu clicks stop row propagation. Read-only users open details without edit controls.
- Edit displays skeleton/loading, then the complete current record. Never show empty editable defaults while the record is loading or overwrite dirty input during background refresh.
- Create and edit share field components and validation. Multi-step create keeps values when moving backwards; Next never opens another entity's editor.
- Footer is sticky: Cancel, Save Draft/Save, Save & Close. Publishing and campaign launching are separate explicit operations.
- Clone creates a draft copy of configuration, with a new identity. It does not duplicate calls, sales results, customer transactions or automatically launch a campaign. Copy audience only through an explicit choice.
- Archive checks active usage; historical call/version references remain accessible. Permanent purge is separate from normal Delete/Archive.
- Server-backed filtering, sorting and pagination; total counts correspond to the filtered query. Preserve filter/page state while editing and returning.
- Hover previews summarize records and support copy/pin according to the reference; no credential or sensitive raw JSON in a general preview.
- Buttons have disabled/pending/error states and accessible names. All visible actions must perform a real supported operation.
- Support keyboard row activation, visible focus, drawer focus management, dirty-close confirmation, and viewport-safe layouts. Verify both narrow and wide screens against the reference.

## 6. Agent Creator and Editor

Six setup steps: Role -> Company & Knowledge -> Tasks & Questions -> Actions & Policies -> Voice & Channels -> Test & Publish. Companies can save a draft at each step. The editor exposes the same data as tabs, plus Versions and Activity.

### Identity, Role and Company

| Field | Control | Required/default | Meaning |
|---|---|---|---|
| Agent name | Text | Required | Name visible to staff and, if configured, customers |
| Role | Select | Required | Sales, support, ordering, appointments or combined supported tasks |
| Industry template | Select | Optional | Restaurant, property, commerce support, general sales/support |
| Description | Textarea | Optional | Staff-facing description, separate from runtime instructions |
| Company profile | Select/reference | Required | Shared workspace business context |
| Allowed branches | Multi-select | Explicit scope | Products, delivery areas, staff and opening hours available to this agent |
| Introduction/disclosure | Textarea | Template default | Company identity and configured AI introduction |
| Goal | Text + type | Required | Resolve issue, qualify lead, book, order or route |
| Success definition | Typed rule builder | Required to publish | Verified event/answer conditions used for reporting |
| Owner | Staff select | Current user | Who maintains this agent |

### Knowledge and Catalog

| Field | Control | Behavior |
|---|---|---|
| Knowledge collections | Multi-select | Only company-scoped sources; show processing/ready/failed/stale |
| Source | File upload, URL, FAQ, text or connector | Preview ingestion results before activation |
| FAQ | Repeatable question + answer | Empty question/answer rejected; version changes |
| Products/services/properties | Catalog selection | Live catalog records; field and location scope |
| Policies | Structured policy references | Delivery, returns, cancellations, refunds, discounts and escalation |
| Factual fallback | Select + response | Ask clarification, retrieve, route or say information unavailable |
| Refresh | Schedule/manual | Only if the source supports refresh; report last successful sync |
| Retrieval test | Question + result | Show relevant sources and answer support |

Prices, available stock, order states, payment status and booking slots come from live business APIs. A static FAQ can explain the refund policy but cannot confirm that a refund was paid.

### Questions and Collected Data

A question is a structured field rather than a line of prompt text. Example: `budget` can preserve the customer's original answer while normalizing a number and currency.

| Field | Control | Rule |
|---|---|---|
| Label | Text | Human-readable question/result column |
| Stable key | Text/generated | Unique key used in JSON/export; immutable after published use or explicitly migrated |
| Question phrasing | Text | Ask naturally; alternatives for each configured language |
| Answer type | Select | Text, number, money, boolean, choice, multiple choice, date/time, email, phone, address |
| Allowed choices | Repeatable options | Required for choice types |
| Required | Toggle | Task-dependent; support skipped/refused/not understood states |
| Ask when | Condition builder | Branch on intent, prior answer or verified record state |
| Validation | Type-specific fields | Range, allowed values, timezone/currency and normalization |
| Clarification limit | Stepper | Bounded re-asking; graceful unknown/handoff |
| Save destination | Select | Conversation answer, approved customer field, lead or ticket field |
| Qualification contribution | Rule/weight | Optional; deterministic criteria distinct from inferred interest |
| Sensitive field | Toggle/classification | Access and retention handling |

The agent skips questions already answered, accepts answers given out of order, handles corrections, asks one question at a time, and resumes after interruptions. An absent answer remains null/unknown, never a fabricated value.

### Actions and Policies

| Field | Control | Meaning |
|---|---|---|
| Enabled actions | Action picker | Only actions implemented and tested for the company's connectors |
| When to use | Text + conditions | Agent decision guidance plus server policy |
| Input fields | Typed schema | Required arguments and customer-confirmed details |
| Confirmation | Select | None for reads; explicit confirmation for committing/cancelling/booking |
| Identity requirement | Select | Contact match, verified account or stronger verification per action |
| Approval | Role/rule select | Escalate actions above configured limits |
| Timeout | Numeric per action | Bounded; pending state for long work |
| Failure response | Text/routing | No false success; retry or handoff with context |
| Result mapping | Field mapping | Store confirmed IDs/status and speak verified results |
| Human destination | Queue/number select | Provider-supported route, hours, wait/fallback |
| Agent limits | Typed controls | Allowed discount, refund request limit, permitted locations/actions |

### Voice and Channel Settings

| Field | Control | Behavior |
|---|---|---|
| Default language | Select | Must be in supported languages |
| Supported languages | Multi-select | Validate current provider capabilities |
| Detect/switch language | Toggles | Caller-led switching with an explicit fallback |
| Voice | Provider-supported picker + preview | Real sample using selected language; no invented voice characteristics |
| Speaking style | Select + optional guidance | Short natural turns; pronunciation dictionary for brand/product terms |
| Speed | Slider only if supported | Never expose an ineffective setting |
| Greeting/closing | Text + language variants | Runtime-owned call behavior, not a voice-schema field |
| Interruption | Provider-supported settings | Stop queued audio and listen without losing business state |
| Silence/unclear audio | Numeric limits + behavior | Clarify, then route/end; distinct from normal response latency |
| Maximum call duration | Numeric policy | Business-selected; production calls not forced into 30 seconds |
| Audio recording | Toggle per route | Explicit policy and provider support; transcripts configured independently |
| Inbound numbers | Channel mapping | Published agent version/branch/hours/fallback |
| WhatsApp routes | Channel mapping | Company account and message rules |

## 7. Sales Campaign Creator and Editor

Steps: Campaign -> Audience -> Goal & Questions -> Schedule & Retry -> Budget & Readiness -> Save/Launch. Editor tabs use the same fields and add Results.

| Group | Fields | Behavior |
|---|---|---|
| Campaign | Name, internal description, owner, objective type, product/offer selection | Keep the goal explicit: qualify, appointment, demo, order or callback |
| Agent | Agent and published version, caller number, permitted language override | Compatible role/channel and ready configuration; pinned version for reproducibility |
| Audience | Existing segment, uploaded import or selected customers, duplicate behavior, exclusions | Snapshot membership at launch; show callable/blocked/invalid counts |
| Personalization | Mapping of spreadsheet/custom fields to prompt variables | Preview a recipient's actual opening/context; no silent missing variables |
| Goal & script | Campaign instructions, opening context, qualification questions, offer/objection facts, completion/stop conditions | Override campaign context without overwriting company policies |
| Follow-up | Callback/appointment/CRM owner, WhatsApp information/template choice | Real actions and supported connections required |
| Schedule | Start now/later, timezone, date range, days, daily windows, holidays | DST/overnight windows handled; preview next eligible call |
| Capacity | Concurrency, calls/minute, reserved inbound capacity | Bound by company/provider limits |
| Retry | Attempts, delay/backoff, retryable states, callback window, frequency cap | Never retry completed/opted-out calls automatically; reconcile ambiguous attempts |
| Voicemail | Detect/skip/leave approved message where supported | Do not mark machine answer as qualified lead |
| Duration | Ringing timeout, business conversation cap | Separate fields and descriptions |
| Cost | Currency, per-call estimate/range, campaign/daily budget, alert threshold | Unknown tariff shown as unknown; committed spend reservations |
| Recording | Audio capture policy, transcript retention | Independent settings with actual provider enforcement |
| Launch | Immutable launch summary, readiness, permissions, scheduled version | Explicit launch; save/edit/opening a page never dials |

Pause stops new dispatches and offers separate handling for active conversations. Resume dispatches only eligible remaining recipients. Stop cancels future work and has a separate explicit option to terminate active calls. Editing a running campaign creates a controlled future change; it does not alter a live conversation's config.

### Spreadsheet Import

Use the existing asynchronous import backend, extending it where needed. Required sequence:

1. Upload CSV/XLS/XLSX; select worksheet/header row; choose phone country interpretation.
2. Map phone, name, email, company, language, timezone, source, tags and custom fields. Preserve phone strings and reject invalid normalization.
3. Show preview, valid/invalid/duplicate/opted-out rows; download row errors; pick skip/update/create behavior.
4. Confirm import; process in chunks; show progress and retry failed rows safely.
5. Select imported audience; preview personalization; save campaign. Import itself never calls people.

A phone is required for calling; missing name may become an unnamed contact. Consent/eligibility fields must be sourced, not defaulted to true because a row exists. An organization can use custom columns such as property preference, budget, product, prior inquiry and desired appointment date.

### Sales Results and Call Detail

Each recipient has attempt history, answered/not reached state, raw answers, normalized answers, inferred interest and its evidence, qualification rules, objections, next action, staff owner, confirmed booking/order/lead IDs and cost.

Call detail tabs: Overview, Answers, Transcript, Actions, Related Records, Costs, Diagnostics, Raw JSON. Audio player appears only when a recording exists and the viewer has permission. Transcript export remains available according to retention/access even if audio recording is disabled.

Separate technical completion from business success. A call can connect successfully but produce no interest. Interest can be unknown. A lead saying 'maybe' is not a completed sale. An appointment is successful only after the calendar operation returns a confirmed booking.

## 8. Customer Support Module

Support is required for the user's scenarios and should be reinstated as a real module. Pages: Live Inbox, Inbound Calls, Tickets, Routing & Policies. The agent editor can configure support tasks independently of sales.

| Configuration | Fields |
|---|---|
| Routing | Inbound number/WhatsApp account, branch, language, agent version, working hours, after-hours destination |
| Issue types | Category name, intent examples, required information, priority, queue |
| Resolution workflow | Identity steps, lookup action, allowed resolution, required confirmation, pending/error behavior |
| Escalation | Trigger, human queue, hours, urgency, wait limit, fallback, context handoff |
| Service levels | Response/resolution targets by priority, business-hours calendar, breach destination |
| Ticket form | Subject, description, customer, order/payment reference, category, priority, assignee, attachments, status |
| Feedback | Rating scale, question, comments, trigger and linkage to ticket/order/conversation |

Tickets: New -> Open -> Awaiting customer/external action -> Resolved -> Closed, with reopen. 'External action pending' is not 'resolved'. Store internal notes separately from customer messages.

Payment-refund workflow: verify customer -> retrieve order/payment -> check provider status -> explain confirmed status -> create eligible request/ticket -> return reference -> send updates on confirmed provider events. Never claim money has returned merely because a request was filed.

## 9. Catalog, Orders and Restaurant Template

| Record | Fields and operations |
|---|---|
| Catalog item | Name, SKU/external ID, category, description, images, variants, current price/currency, availability, location, source, active status |
| Pizza options | Size, crust, toppings, modifier price, availability, quantity, dietary/allergen facts and preparation estimate |
| Service area | Branch, delivery zones/postcodes, minimum basket, fee, hours and fulfillment options |
| Cart | Customer/session, items/variants/modifiers, quantities, branch, delivery/pickup, address, subtotal/tax/fees/discounts, currency, version |
| Order | Number, customer, confirmed cart snapshot, payment/fulfillment status, placed time, external references, policy version |
| Cancellation policy | Minutes after placement, disallowed fulfillment states, exceptions, confirmation, approval/refund handling |
| Payment | Provider reference, amount/currency, payment link, status, reconciliation events |

Actions: search catalog, get product/options, create/get cart, add/update/remove item, quote cart, set delivery address, validate cart, create checkout/order, get order, check cancellation eligibility, cancel order/request approval, get payment/refund status.

Pizza journey: caller asks menu -> agent retrieves catalog -> adds confirmed choices -> reads current cart -> caller removes/adds item -> server recalculates -> agent confirms address, price and fulfillment -> checkout/order operation -> confirmation/reference -> WhatsApp summary. On later call, verified customer identifies order -> server checks cancellation window and fulfillment state -> confirm cancellation -> apply action -> explain confirmed result.

The cancellation window uses server time and order timestamps, rechecked transactionally when committing cancellation. The AI cannot override it. Handle the race where preparation starts while the customer is deciding. If inventory/price changes, re-quote before confirmation.

For native small-business orders, Sonrat owns these records. For an integrated shop/POS, that system remains authoritative; Sonrat stores references and synchronized state. Payment confirmation comes from provider events, not an AI guess or a customer's statement. A cart or checkout link is not a paid order.

## 10. Property and Appointments Template

| Area | Fields |
|---|---|
| Property | Listing ID, title, type, location, images/brochure, price/currency, area/unit, bedrooms, amenities, availability, possession, approved factual disclosures, owner staff |
| Buyer needs | Location, budget/currency, property type, bedrooms, purchase/rent, timeframe, financing interest, preferred visit time |
| Appointment type | Name, duration, location/meeting type, eligible staff, working hours, buffers, lead time, cancellation/reschedule rules |
| Booking | Customer, property/service, staff, start/end, timezone, attendees, status, provider ID, confirmation history |

Actions: search property, retrieve facts, send brochure, check available slots, hold where supported, book, reschedule, cancel, create lead and hand off. Slot availability is checked before the final booking and protected against double-booking. No invented property promises or calendar times.

## 11. WhatsApp and Cross-channel Continuity

Use the WhatsApp Business Platform through direct Cloud API or a suitable connector. Each company connects its own business account/number or an explicitly provisioned account. Never share a loose first-match organization lookup.

Settings: business account ID, number ID/display name, authenticated connector, webhook health, routing agent/branch, languages, template catalog/status, media/catalog configuration, escalation queue and delivery failures. Staff-facing connection uses OAuth/embedded onboarding where available; credentials stay encrypted server-side.

The official [WhatsApp policy](https://whatsappbusiness.com/policy/) requires opt-in for proactive contact and approved templates for business-initiated messaging. Free-form responses are allowed within the customer-service window that opens with a user message. Therefore a phone call saying 'send me the menu' can establish messaging permission, but does not itself open that WhatsApp response window. Use an approved appropriate template or have the user initiate the WhatsApp thread before sending unsupported free-form interactive content.

Support text, images/documents, catalog references, supported interactive selections and Flows. Product/cart capabilities depend on the connected account/catalog; maintain the canonical cart server-side regardless of presentation. Treat submitted WhatsApp cart/order messages as requests for validation, not confirmed paid orders.

Cross-channel data: organization + verified customer identity + journey ID + channel thread/session IDs. Voice and WhatsApp can have separate sessions while sharing the same cart/ticket/booking. Phone/WhatsApp identity linkage must be verified for sensitive records; matching a number alone does not authorize cancellation/refunds.

Persist every inbound message and outgoing send/delivery result. Deduplicate provider events; queue processing; ACK webhook after durable ingestion. Optimistic locking prevents simultaneous call and WhatsApp updates losing cart changes. Human takeover assigns ownership and pauses AI replies for that thread until released.

## 12. Conversation Engine and Action Architecture

Keep the TypeScript monorepo and useful existing services. Extend the domain boundaries instead of rewriting functioning infrastructure wholesale.

| Layer | Responsibility |
|---|---|
| Web console | Canonical forms, listings, inbox, results and server permissions |
| API/domain services | Tenant isolation, catalog/customer/order/ticket/booking state, validation and policies |
| Channel adapters | Exotel/other phone protocol, WhatsApp events/sends and channel identity |
| Conversation orchestrator | Task, known slots, missing questions, current workflow, confirmed actions and handoff |
| Knowledge service | Parse/index/retrieve scoped company facts and source references |
| Action executor | Shared typed schemas, permissions, identity, confirmation, policy, idempotency and external adapters |
| Voice runtime | Streaming audio, interruption, model session lifecycle, tool responses and turn capture |
| Workers | Imports/indexing, campaign dispatch, reconciliation, analysis and notifications |
| Durable event/outbox layer | Reliable updates and replay without duplicate business actions |

The agent receives compact company identity, current task, relevant facts and allowed actions. It does not receive every company document in every turn. State includes answered questions, customer identity/verification, active cart/ticket/order/booking, version references and action statuses.

Use flexible conversation for discovery/FAQ. Use explicit workflows for transactional steps such as confirming an order or cancelling it. A company template defines task states and action policies; the model can rephrase questions and interpret corrections, but cannot bypass server prerequisites.

Proposed action contract: name, version, input/output schema, company connector, read/write classification, permission, identity requirement, confirmation requirement, timeout, idempotency behavior and result mapping. A successful result carries an actual record/reference; a pending result stays pending. For external writes that time out, reconcile before retrying because the operation may already have succeeded.

Do not offer an action unless the same versioned definition is executable server-side. Enforce the enabled allowlist at the server as well as model declaration time. Use scoped conversation/customer context for both phone and WhatsApp, rather than requiring every action to belong to a telephone call.

## 13. Data Model and API Plan

Extend existing Organization, User, Membership, Agent, AgentVersion, Campaign, Contact, Call, Conversation, Message, Lead, Appointment, ToolExecution, Usage, Audit and Outbox models.

New/expanded entities: BusinessProfile, Branch, ChannelConnection, ProviderConnection, SecretReference, KnowledgeCollection/Source/SourceVersion/Chunk, CatalogItem/Variant/Modifier/Media, WorkflowDefinition/Version/Run, QuestionDefinition/Answer, CustomerIdentity/Verification, Journey, Cart/CartItem, Order/OrderItem, Payment/RefundRequest, Ticket/TicketEvent, CalendarResource/Booking, MessageDelivery, Consent/OptOut, AnalysisSchema/Result, CostLedger/RateCard/BudgetReservation, Role/Permission/Invite.

Every business record carries organization scope; use tenant-safe relations, unique constraints, indexes and authorization checks. Optional PostgreSQL row-level security can add a defense layer, but does not replace application checks, worker scoping or integration routing tests.

| API family | Required operations |
|---|---|
| Company | Get/update profile; branches/hours/policies; invitations/membership |
| Agent | Create draft; atomic full-config save with expected revision; validate; test; publish; compare/rollback; clone/archive |
| Knowledge | Upload/register source; process/status; preview; retrieve-test; reindex/remove |
| Actions | List supported definitions; configure connection; dry-run/test; execute with business context |
| Audience | Upload; worksheet/column map; validate; confirm; job progress; errors; segments |
| Campaign | Draft update; version/audience snapshot; preflight; launch; pause/resume/stop; results |
| Support | Inbox/detail; assign/takeover/release; ticket CRUD/events; resolution |
| Commerce | Catalog; cart mutations/quote; order commit/lookup; eligibility/cancel/refund request |
| Booking | Availability; book; confirm status; reschedule/cancel |
| Conversation | Timeline; messages; answers/actions; transcript/JSON export; access-controlled recording |
| Usage | Estimates; actual ledger; provider reconciliation; budget/alerts |

Write operations require idempotency for financial/order/booking/campaign dispatch actions, bounded external calls and auditable actor/context. A config save is atomic; competing editors receive a conflict rather than overwriting each other's changes.

## 14. Conversation Capture and Sales Analysis

Preserve three separate representations: raw customer/agent turns, typed answers, and analysis. The company can inspect/export all permitted representations.

Recommended JSON shape:

```json
{
  "schemaVersion": 1,
  "conversationId": "...",
  "customerId": "...",
  "agentVersionId": "...",
  "campaignId": "...",
  "technicalResult": "completed",
  "businessOutcome": "appointment_booked",
  "turns": [
    { "id": "turn-8", "role": "customer", "text": "My budget is around fifty thousand", "language": "en", "sequence": 8 }
  ],
  "answers": {
    "budget": { "value": 50000, "currency": "INR", "rawText": "My budget is around fifty thousand", "evidenceTurnIds": ["turn-8"], "status": "answered" }
  },
  "analysis": {
    "interest": "interested",
    "evidenceTurnIds": ["turn-12"],
    "qualification": "qualified",
    "objections": [],
    "nextAction": "attend_appointment",
    "reviewRequired": false
  },
  "confirmedActions": [
    { "name": "book_appointment", "status": "completed", "bookingId": "..." }
  ]
}
```

Analysis runs after the complete durable transcript is available, validates against a versioned extraction schema and stores model/schema versions. Unsupported or contradictory classifications get reviewRequired/unknown states. Do not invent missing answers or merge sentiment with willingness to buy. Staff corrections are retained alongside the generated result and audit history.

Metrics needed by companies: eligible audience, attempts, reach/answer rate, qualified leads, appointments, verified orders/sales, revenue from actual order/CRM events, cost per reached/qualified/converted customer, opt-outs, objections, unanswered questions and follow-up backlog. Support additionally needs resolution, escalation, reopen rate, waiting time, SLA and feedback.

## 15. Latency, Reliability and Costs

### Latency

Competitor documentation recommends measuring the real pipeline before attributing delays, reducing unnecessary context and checking model, speech and network stages. See [Retell latency troubleshooting](https://docs.retellai.com/reliability/troubleshoot-latency) and [actual latency reporting](https://docs.retellai.com/reliability/check-actual-latency).

Proposed initial Sonrat targets, to benchmark rather than promise: ordinary turn speech-end to first playable agent audio p50 <= 1 second, p95 <= 2 seconds; long external actions acknowledge promptly and expose pending state. Measure separately by language, network, action and concurrency. A 2-4 millisecond full telephone AI response is not a credible target for this distributed pipeline.

Instrument speech end, VAD turn completion, model first audio, runtime queue, socket send/playback mark, retrieval/tool timing and disconnect reason. Preserve provider metrics where available. Remove unbounded tool waits from audio processing; keep audio queues bounded; pace negotiated frames; clear interrupted audio; keep the configured language and supported voice controls effective.

Deploy the voice runtime on a stable nearby endpoint instead of relying on a laptop tunnel for production. Match actual provider encoding/rate; do not assume every stream uses the same codec. Test ordinary eight-minute conversations and provider session expiry/reconnect paths. Google's [Live API guide](https://ai.google.dev/gemini-api/docs/live-api/capabilities) documents session limits and management capabilities; validate them for the exact deployed model rather than blindly switching models during rollout.

### Telephony and Cost

[Exotel's AgentStream guide](https://docs.exotel.com/exotel-agentstream/agentstream-what-to-use-when) distinguishes simple outbound AI calls, flow-controlled calls and programmable leg control. The Voicebot applet can route audio to Sonrat's own AI; its name does not mean Exotel must supply the conversational agent. Provider-supported handoff/control requirements determine which call path is appropriate.

Keep streaming for live conversation where required by the chosen architecture. Savings come from the contracted rate, correct call topology, avoiding duplicate attempts/unwanted recordings, ending failed sessions, and eliminating needless time spent waiting. A different control path or SIP transport must be quoted and verified; it is not inherently guaranteed cheaper.

Per-call cost model: actual billable telephony units by leg + applicable streaming fee + AI usage + requested recording/storage + follow-up message costs + infrastructure allocation. Billing increments, credits-to-currency, region and taxes must be specified by the provider. Reconcile estimates with the provider's ledger.

Implement unique dial-attempt keys, check campaign state immediately before provider dispatch, reconcile ambiguous API timeouts, forbid automatic re-dial after stream reconnect, and release AI resources at call termination. If the AI cannot connect, perform supported provider hangup instead of leaving a silent paid call.

Budget controls apply to new dispatch and can reserve expected spend for concurrent calls; show warnings and a deliberate company policy for active calls. Do not silently cap all legitimate sales conversations to 30 seconds. Before an eight-minute paid test, inspect the rate card and billing records; estimate the test cost using known rates, then reconcile all legs after it.

An observed 150-credit deduction is not enough to diagnose which fee caused it. Keep that uncertainty visible until correlated provider evidence exists.

## 16. Admin, Permissions and Company Isolation

Replace the browser-local demo admin service with actual membership/invitation/role APIs and real audit events. Keep the reference admin UI while changing its persistence and authorization.

Permissions cover resource and action: read, create, edit, archive, publish, launch, pause/stop, takeover, export, recording access, refund approval, integration management, billing and staff management. Suggested starting roles: Owner, Admin, Agent Manager, Sales Operator, Support Operator, Analyst and Billing. Map them to server-enforced actions; hide/disable UI actions consistently.

Credentials and raw recordings have separate access rules. Customer lookup and action execution must resolve company scope from authenticated context/channel mappings, not model-supplied organization IDs. Provider events, imports, exports, queues, caches, retrieval and object storage all retain company scope.

For the required WhatsApp outreach behavior, implement opt-in/template-window and opt-out handling from the [official policy](https://whatsappbusiness.com/policy/). Broader calling/legal requirements depend on launch region and account; research those specifically during channel onboarding rather than inventing a universal calling rule.

## 17. Acceptance Scenarios

| Scenario | Required proof |
|---|---|
| Agent save/edit | Every exposed field survives save/reload; schema errors stay visible; published calls use selected version |
| Pizza order | Live menu/options, add/remove, accurate quote, confirmation, persisted order, WhatsApp summary |
| Cancellation | Correct verified order; time/state rule; boundary/race tests; duplicate request cannot cancel/refund twice |
| Property inquiry | Only scoped approved listing facts; send brochure; real slot; persisted booking |
| Refund complaint | Verified status, recorded ticket/request, honest pending state and confirmed updates |
| Sales qualification | Uploaded custom fields, natural questions, raw transcript, typed answers, evidence for interest, next action |
| Channel switch | Voice cart/ticket/booking continues on WhatsApp with authorized identity and consistent state |
| Human takeover | Real handoff state, transcript/context to staff, AI pauses, failed route fallback |
| Multi-company | A cannot read/search/export/retrieve/execute actions on B; missing channel mapping fails closed |
| Import | Multiple sheets, missing/invalid phones, duplicates, custom columns, large files, row errors and progress |
| Costs | Duplicate webhooks/retries produce one dial/transaction; estimate and actual cost visible; recording policy enforced |
| Voice performance | Multiple user turns, interruption, language switching, ordinary eight-minute session and measured percentiles |
| Infrastructure failure | Tool timeout, AI failure, stream close and provider timeout reconcile without false success or paid silence |
| UI parity | Lists, hover, row edit, create/edit footers, clone/delete, pagination and permissions match reference behavior |

Start with mocked business adapters and local audio replay/browser tests. Browser/model testing may have AI costs, but does not require PSTN call credits. Use real provider calls deliberately after transport/config readiness; no research/test page should automatically initiate one.

## 18. Build Sequence for a Solo Founder

1. Repair the current agent/save/tool/transcript/analysis contracts and connect real admin persistence. This directly addresses the existing agent failures.
2. Finish the sales workflow end to end: scalable import, configurable questions, pinned version, reliable dispatch/reconciliation, measurable latency and cost/results.
3. Build inbound support: exact number routing, shared conversation/customer context, ticket creation, status lookup and real escalation.
4. Add WhatsApp shared state, approved templates, media/interactions, inbox ownership and delivery tracking.
5. Deliver a complete restaurant template with native catalog/cart/order/cancellation and a property template with real booking.
6. Add external commerce/helpdesk/CRM connectors through the same action contracts; then operational hardening and additional industry templates.

Each milestone must pass the relevant end-to-end scenarios before release. Supporting any company means configurable domains and integrations, not claiming arbitrary transactions work without their business-system connection.

## 19. Context.dev Setup and Research Status

Context.dev is a web-data/scraping service that can assist website knowledge ingestion and research; it is not the missing commerce/support runtime. Its [documentation](https://docs.context.dev/introduction) and [MCP setup](https://docs.context.dev/install-mcp) were reviewed.

The local Codex MCP entry named `context` was added with `https://mcp.context.dev/mcp`, and `codex mcp get context` confirmed its transport and enabled configuration. Browser OAuth completed with `Successfully logged in`. The current conversation's exposed tool catalog did not refresh to include the new server, so no Context.dev API research result was obtained in this pass. A fresh tool-loading session is needed to verify an actual Context.dev operation. This research used the available web tools and local source/browser inspection.

Do not crawl a company's website on every live call turn. If used for Sonrat onboarding, crawl selected approved sources in bounded background jobs, preview the facts, index them per company and refresh deliberately. Existing integrations remain the authority for private/live business records.
