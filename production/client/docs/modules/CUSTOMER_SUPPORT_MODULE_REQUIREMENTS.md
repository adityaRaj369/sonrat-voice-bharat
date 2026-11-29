# Customer Support Module Requirements

**Source review date:** 16 November 2026  
**Scope:** Current frontend and paired backend source, reviewed read-only. No backend code changed.

## Customer Support Module

- **Purpose:** Give support teams a controlled inbox for customer issue tickets, including tickets created by an AI support agent during inbound calls and tickets manually created by staff.
- **Contents:** Ticket list, search/filtering, periodic refresh, ticket detail workspace, summary/evidence, customer/contact details, ticket status/priority/category/assignee controls, resolution information, customer notification action, timeline/audit log, manual creation, and deletion.
- **Displayed Information:** Ticket number/subject, customer, contact details, category, priority, status, assignee, SLA/due time, linked call reference, issue description, resolution, timeline events, and AI/call evidence where captured.

### Forms and Fields

| Field | Type | Select Options | Purpose / Information Displayed |
|---|---|---|---|
| Search | Text | — | Searches tickets. |
| Status filter / status | Dropdown | Open; Pending; Resolved; Closed | Filters or moves ticket through its lifecycle. Resolve/close has an additional permission. |
| Category filter / category | Dropdown/text taxonomy | Current category options | Classifies the support issue for queue/reporting. |
| Subject * | Text | — | Short issue title. |
| Description * | Text area | — | Customer issue details and support context. |
| Customer | Searchable selector | Organisation contacts, when contact-read permission exists | Links ticket to customer/contact. |
| Priority | Dropdown | Low; Normal; High; Urgent | Triage priority. |
| Assignee | Dropdown | Organisation members plus Unassigned | Responsible support team member; requires assign permission. |
| Resolution | Text area | — | Recorded resolution/next-step information. |
| Internal comment | Text area/action payload | — | Adds context when updating/informing the customer. |
| Inform customer / resolution call | Action | — | Requests an outbound resolution notification for linked contact; requires resolve permission. |
| Delete ticket | Confirmation action | — | Permanently removes a ticket through the support delete API. |

### AI Agent Usage

- **Does an AI agent use this module?** Yes, indirectly and operationally. Support-purpose agents can use the `create_ticket` capability to log caller complaints/requests; the module is the human follow-up workspace for those records.
- **What information should the agent use?** Caller issue details, customer/contact context, category, and permitted support workflow/knowledge. It should create a ticket when a matter needs tracked human follow-up rather than inventing resolution.
- **What does it currently use it for?** The UI explicitly states that AI-created tickets appear after inbound support calls. Backend support APIs create and persist tickets; the Company/Agent configuration exposes support tools such as ticket creation and lookup.
- **Why was this information created?** To retain customer issue context, enable assignment/SLA tracking, and provide an auditable handoff from conversation automation to people.
- **What should users provide?** Accurate subject, issue description, customer link, category, priority, resolution, assignment, and comments. Do not add credentials or unnecessary sensitive information.
- **Does current usage match intended purpose?** Yes for ticket creation and human triage. The “inform customer” UI requests follow-up via backend service; live outbound delivery/result should be separately verified.
- **Human purpose:** Support staff triage, assign, resolve, document, and communicate about customer issues.

## Subpages

### Support Ticket List (`/support`)

- **Purpose:** Find and prioritise the organisation's support queue.
- **Contents:** Search/filter controls, refresh/polling, paginated ticket table, call/AI-created ticket cues, ticket open action, and delete action for authorised users.
- **Forms and Fields:** Search; status/category filters; row actions. Table exposes ticket identity, customer, category, priority, status, assignee and call/evidence information.
- **Human / AI Usage:** Humans browse work. AI does not use the visual table; it writes/reads support records through permitted tools/APIs.
- **Backend:** `support.list`, **keywords:** queue, cursor pagination, search, status/category filter.

### Ticket Details

- **Purpose:** Resolve one customer issue with relevant identity, call evidence, ownership, and lifecycle context.
- **Contents:** Section navigation for summary/evidence, issue details, ticket lifecycle/assignment/resolution, and timeline/audit log; linked customer and call references.
- **Forms and Fields:** Subject, description, priority, category, status, assignee, resolution, comment, inform-customer action.
- **Human / AI Usage:** Humans update, assign, resolve, and inspect context. The support AI should create/use ticket context for handoff; it should not treat resolution fields as permission to make unsupported claims.
- **Backend:** `support.get`, `support.update`, `support.informCustomer`; **keywords:** ticket detail, revision, assignment, resolution, event log, notification request.

### Create Support Ticket

- **Purpose:** Allow staff to record a customer issue that was not automatically created from an AI support call.
- **Contents:** Ticket information and customer/triage fields with client validation.
- **Forms and Fields:** Subject*; description*; customer selector; category; priority. Defaults are category `general` and priority `normal` in the UI.
- **Human / AI Usage:** Human-created fallback for phone, email, or operational issues; AI-created tickets use the same underlying support record type.
- **Backend:** `support.create`; **keywords:** idempotent create, contact link, audit.

## Backend

| API / Backend Function | Purpose |
|---|---|
| `GET /api/v1/support/tickets` (`support.tickets.read`) | List tickets; cursor/search/status/category filter. |
| `GET /api/v1/support/tickets/:id` (`support.tickets.read`) | Read ticket, relationships, and events. |
| `POST /api/v1/support/tickets` (`support.tickets.write`) | Create ticket; idempotent. |
| `PATCH /api/v1/support/tickets/:id` (`support.tickets.write`) | Update ticket details/lifecycle. |
| `DELETE /api/v1/support/tickets/:id` (`support.tickets.delete`) | Delete ticket. |
| `POST /api/v1/support/tickets/:id/inform` (`support.tickets.resolve`) | Record/request resolution customer notification. |
| `SupportService.list/get/create/update/remove` | Ticket persistence, lookup, lifecycle, audit. |
| `SupportService.informCustomer` | Resolution communication workflow. |
| Agent `create_ticket`/`get_ticket` tools | AI support ticket creation/lookup capability. |

## Requirement Alignment Gaps and Decisions

| ID | Observation / decision needed |
|---|---|
| SUPPORT-01 | The UI calls `inform` an automated outbound resolution call request. Verify dispatch, delivery, retry, consent, and audit outcome before promising that a customer was notified. |
| SUPPORT-02 | Define SLA policy: due date is displayed, but required computation/escalation and ownership rules need a product-level specification. |
| SUPPORT-03 | Define whether deletion is permitted for tickets with regulated/customer-service retention requirements; unlike agent deletion this is not a soft archive endpoint. |
| SUPPORT-04 | Establish category taxonomy, mandatory fields, and AI confidence/human-review policy for AI-created tickets. |
| SUPPORT-05 | Clarify ticket concurrency/revision conflict behaviour in the UI when multiple support members edit the same ticket. |

## Source Inventory

- Client: `web/src/views/support/SupportPage.tsx`, `web/src/services/api/support.ts`.
- Backend reviewed read-only: `api/src/routes/v1/support.ts`, `api/src/services/support.service.ts`, agent/tool service integration.

## Current Behavior and Evidence Detail

### Ticket lifecycle and validation

| Area | Verified current behavior | Actual limitation / risk |
|---|---|---|
| Ticket creation | Validates subject/description and optional contact/call. If a call is supplied, it must belong to the organisation and match the supplied contact. Creates an initial `created` event and audit record. | “AI-created” in the UI means a ticket record from the workflow; it does not prove the AI diagnosis is correct. |
| Idempotency | Create upserts by organisation plus idempotency key. | Clients/workflows must supply stable keys to avoid duplicate issue records during retries. |
| Status transitions | Allowed: Open → Pending/Resolved; Pending → Open/Resolved; Resolved → Open/Pending/Closed; Closed → Open. | UI must prevent or clearly explain invalid choices; direct backend validation rejects invalid transitions. |
| Resolution | Resolution is required before moving to Resolved or Closed. | A non-empty resolution text is not independent proof the issue is fixed. |
| Concurrent editing | Update requires `expectedRevision`; backend increments revision and rejects stale writes. | UI fetches latest before update, but users can still receive conflicts after another user changes the ticket; clear recovery UX is important. |
| Assignment | Assignee must be an organisation member; route separately checks `support.tickets.assign`. | Selecting an assignee does not define workload capacity, queue ownership, or escalation service levels. |
| Events and audit | A ticket event records created/status/assigned/updated/customer-informed context; audit records capture action/before/after. | Timeline is an operational history, not a complete omnichannel transcript unless that evidence is linked separately. |
| Deletion | `DELETE` removes the database ticket and writes an audit entry. | It is destructive, unlike the Agent archive route; retention and restoration requirements need a decision. |

### Customer notification / callback path

1. The user needs `support.tickets.resolve`, the ticket must have a linked contact with a normalised callable phone, and the ticket must have a resolution.
2. The service chooses the ticket call's agent/version when present. Otherwise it finds a recently updated published support/customer-service/WhatsApp/hybrid agent with an active version.
3. It invokes `CallService.initiateSupportCallback` using an idempotency key based on ticket ID and revision.
4. It stores the resolution, moves a non-closed ticket to Pending, and writes a `customer_inform_call_started` event including the callback ID.

**Actual problem to document:** this is evidence that a callback was started/requested, not evidence that it connected, completed, delivered the resolution, or satisfied the customer. UI text should not state “customer informed” until the corresponding call outcome proves it.

### Ticket notification and AI traceability

| Information | Intended use | Verified current use | Limitation |
|---|---|---|---|
| Subject, description, category, priority | Triage and instruct the human/AI support workflow | Stored in ticket; ticket creation may follow an AI support call. | Categorisation/priority quality depends on creator; no confidence/review field was found. |
| Contact/call relation | Preserve caller context and enable follow-up | Backend validates relations at create; detail includes contact/call/events. | No link means inform-customer cannot place a voice callback. |
| Resolution | Explain fix to customer and allow resolve/close | Required for resolved/closed; used by inform-customer precondition. | Text alone is not proof of resolution or delivery. |
| Status/assignee | Human queue ownership | Used for permission-checked lifecycle and assignment. | The AI does not own or self-assign tickets in inspected code. |
| WhatsApp notification | Notify customer of ticket state | Create and status/resolution updates call `whatsappService.notifyTicket`. | It is not awaited as a delivery confirmation in all workflow meanings; verify provider delivery reporting separately. |
| Ticket timeline | Human traceability | Shows support-ticket events. | Not automatically a full call transcript or raw AI reasoning record. |
