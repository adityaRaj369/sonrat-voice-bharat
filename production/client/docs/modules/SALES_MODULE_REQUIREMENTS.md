# Sales Module — Requirement and Current-Behavior Document

Reviewed: 16 November 2026. Frontend snapshot: `5d6b5c7`; backend snapshot: `23f7196`, including the locally available source at review time.

This document follows the requested module structure. **Intended purpose** is inferred from field labels, schemas and workflow code; an original product brief was not supplied. **Current behavior** means verified source-code wiring, not proof of deployed configuration, successful live calls or AI response quality. Differences and unverified behavior are explicitly recorded. No application or backend code was changed for this review.

## Sales

- **Purpose:** Let sales operators configure outbound voice campaigns, choose leads and an AI voice agent, control dialing, inspect call evidence and evaluate lead outcomes. Sales managers use it to plan outreach; operators run campaigns; reviewers and analysts inspect results; administrators manage access and calling dependencies.
- **Contents:** Sales campaign list; create and edit drawers; audience imports and selection; calling rules; readiness checks; start/pause actions; clone/archive confirmations; bookmarks; outbound call list and detail drawer; campaign reports and spreadsheet export.
- **Displayed Information:** Campaign setup and state, assigned agent, calling schedule and capacity, outbound call status, customer identity, conversation evidence, extracted responses, lead outcomes, follow-up recommendations and report statistics. Operational status and sales outcome are different concepts.

### Displayed Information

| Information | Meaning / source | Who uses it |
|---|---|---|
| Campaign name and description | Human-readable campaign identification and strategy notes | Sales operators and managers |
| Campaign status | Draft, running, paused, completed or cancelled lifecycle state | Operators managing the dialer |
| Assigned agent | Agent selected for the campaign; execution uses a published agent version | Operators and voice runtime |
| Primary sales objective | Goal saved on the campaign and shown in campaign/report views | Operators; intended to guide the agent, with a mapping gap recorded below |
| Calling hours and timezone | Allowed daily dialing window in the campaign timezone | Operators and scheduling/admission workers |
| Concurrency and priority | Campaign simultaneous-call limit and queue-priority value | Operators and workers |
| Lead/contact | Customer record selected for outreach | Operators and runtime context assembly |
| Call status | Telephony/runtime progress, such as queued, ringing, AI active, completed or failed | Operators and support reviewers |
| Call outcome | Business disposition, such as interested, callback requested or not interested | Sales reviewers and follow-up teams |
| Duration and timestamps | Recorded call timing; table labels use UTC formatting | Reviewers and analysts |
| Summary, sentiment, interest and next action | Stored outcome-record fields; may be absent or heuristic-derived | Human reviewers; not automatically verified facts |
| Recording and transcript | Available audio and captured conversational text | Quality assurance and dispute review |
| Captured answers | Structured answers against questions configured in the assigned agent | Qualification and follow-up teams |
| Evidence and confidence | Stored supporting text and classifier/tool metadata | Reviewers checking dispositions |
| Report totals and percentages | Calculations from campaign contacts and call/outcome counts | Managers; denominator and completeness gaps apply |

### Forms and Fields

#### Campaign configuration

Purpose: save campaign identity, select execution dependencies, specify the outreach goal and define dialing controls. The same fields are used across Create and Edit unless noted.

| Field | Type | Select Options | Purpose / Information Displayed |
|---|---|---|---|
| Sale Campaign Name | Required text | — | Identifies the campaign. Create starts empty. Backend permits 1–200 characters. |
| Description / Strategy Notes | Multiline text | — | Human campaign description and planning context. Optional; backend maximum 2,000 characters. Direct voice-prompt use was not found. |
| Agent search | Text search | Loaded agents searched by name, default language or status | Helps humans locate an agent; this search text is not an AI instruction. |
| Assigned AI Voice Agent | Required radio selection | Loaded agents whose draft purpose passes the outbound capability policy | Selects agent identity, knowledge, voice, behavior and tools. Policy currently accepts `sales`, `lead_qualification` and legacy `hybrid`. Backend launch also requires or creates a valid published version. |
| Outbound Caller ID (Telecom Trunk) | Dropdown | Default/blank option and loaded organization phone numbers | Selects the originating number. Create auto-selects the first loaded number when empty. Preflight requires an active VoiceLink number; the blank/default label is not proof that fallback routing works. |
| Primary Sales Objective | Required multiline text | — | Campaign-specific desired outcome, such as qualifying interest or booking a demo. Saved and displayed; explicit prompt injection is not present in the reviewed live-call path. |
| Custom Script Guidelines / Objection Handling | Multiline text | — | Campaign-specific wording, offer constraints and objection guidance. Saved as `salesInstructions` and appended to runtime business rules. |
| Campaign-Level Instructions | Multiline text | — | Campaign-specific operational guidance and restrictions. Saved as `campaignInstructions` and appended to runtime business rules. |
| Callback Behavior | Text, Edit only | — | Human instructions about how callbacks should be handled. Create submits the hidden default `Offer a callback during business hours`. Stored usage is verified; runtime consumption of this field is not. |
| Window Start | Time | Daily time value; Create default `09:00` | Earliest allowed dialing time, interpreted with campaign timezone. |
| Window End | Time | Daily time value; Create default `18:00` | Latest allowed dialing time. Behavior for invalid or overnight windows must be defined consistently. |
| Timezone | Dropdown | `Asia/Kolkata`, `America/New_York`, `America/Chicago`, `America/Denver`, `America/Los_Angeles`, `Europe/London`, `Europe/Paris`, `Asia/Dubai`, `Asia/Singapore`, `UTC`, plus the current browser/stored timezone | Determines when the daily window applies. Create starts with the browser timezone, falling back to `Asia/Kolkata`; Edit preserves the stored value, falling back to `UTC`. |
| Concurrency Limit (Simultaneous lines) | Integer | UI 1–10; Create default 1 | Limits simultaneous calls for this campaign, also constrained by organization capacity. Backend schema permits 1–100 and defaults to 5 if omitted. |
| Max Attempts Per Contact | Integer | UI 1–5; Create default 1 | Maximum calling attempts before the lead is exhausted. Backend schema permits 1–10. |
| Retry Delay (minutes) | Integer | 1–1,440; Create default 60 | Delay before eligible failed/busy/unanswered calls are retried. It is not the same as a customer-requested callback appointment. |
| Max Call Duration (sec) | Integer | 30–600; Create default 600 | UI presents a maximum conversation duration. Backend names this `callTimeoutSeconds`; reviewed usage is a provider timeout in the mock dialing branch. VoiceLink enforcement is not established. Backend default, if omitted, is 60. |
| Priority (1–10) | Integer | 1–10; Create default 5 | Passed to the campaign scheduling queue. The UI does not explain which end of the scale has greater urgency; do not describe 10 as highest without confirming queue semantics. |

**Validation and defaults:** Create validates name and agent at the first step, objective at the objective step, and name/agent/objective/at least one selected contact before creation. Edit validates name, agent and objective; launch readiness separately requires callable contacts. Numeric bounds appear on inputs and are also constrained by the backend schema. Input attributes alone do not establish complete save-time validation.

**Not exposed as fields:** API/schema properties `startAt` and `endAt` exist, but the reviewed Sales create/edit UI has no campaign start/end date picker. The daily calling window must not be documented as a scheduled launch date. Campaign status is changed through actions, not an editable status dropdown in the configuration form.

#### Audience selection and import

Purpose: choose which customer records belong to the campaign. Uploading also creates persistent contacts; it is not only a temporary file preview.

| Field | Type | Select Options | Purpose / Information Displayed |
|---|---|---|---|
| Upload File | File chooser | `.csv`, `.txt`, `.xls`, `.xlsx` | Parses lead data in the browser and calls the batch contact-create API. Excel parsing uses the first worksheet. |
| Name column | Imported text | Recognized name aliases; fallback column detection | Customer display name. Blank names can receive generated `Contact N` labels. |
| Phone column | Imported text | Recognized phone/mobile aliases; fallback column detection | Destination phone number for dialing; backend contact validation remains authoritative. |
| Email column | Optional imported text | Recognized email aliases | Customer information for human follow-up. Direct inclusion in the reviewed voice-prompt context was not found. |
| Company column | Optional imported text | Recognized company/organization aliases | Customer business context; included in the reviewed voice-prompt context. |
| Notes column | Optional imported text | Recognized notes/remarks aliases | Customer-specific context; included in the reviewed voice-prompt context. |
| Contact search | Text search | Loaded contacts matched by name, normalized/raw phone or company | Narrows the locally loaded directory. Does not establish a search over all organization contacts. |
| Contact selection | Multiple checkboxes | Loaded and newly imported contacts | Builds campaign `contactIds`; displays the selected count. |
| Selection helpers | Buttons | Select all filtered, clear selection; Edit also includes assigned-selection helpers | Changes the local selection; scope is the loaded/filtered directory. |

CSV/text parsing recognizes comma, semicolon, tab and pipe delimiters and common column aliases. Headerless data falls back to name/phone columns. These parsing heuristics are not a guarantee that every selected file contains valid dialable leads.

#### Human operational controls

| Field / control | Type | Select Options | Purpose / Information Displayed |
|---|---|---|---|
| Create/Edit step navigation | Step buttons | Create: Basics & Agent; Target Audience; Objective & Rules; Review & Save. Edit: Campaign & Agent; Target Audience; Objective & Script; Schedule & Rules; Readiness & Launch | Organizes campaign setup; not an AI conversation flow editor. |
| Summary | Read-only card / mobile expansion | Campaign, agent, leads, daily window and saved/running state | Helps humans review configuration while navigating. |
| Readiness checks | Read-only check rows | Published agent, caller number, callable contacts, telephony provider, AI voice connection | Shows backend preflight results before launch. “Published agent” can report a valid draft that will auto-publish on launch. |
| Save / Save & Close | Action buttons | Create or update | Persists configuration. Creating a draft does not itself start dialing. Create “Save” opens the new campaign for editing; the close option returns to the list. |
| Launch / Resume / Pause Dialer | Action button | Determined by campaign state | Starts/resumes or pauses scheduling, subject to server permissions and readiness. Edit blocks launching unsaved changes. |
| Clone confirmation | Confirmation modal | Confirm / Cancel | Creates a new draft named `Copy of …`; copies selected configuration fields. No custom clone-name field is shown. |
| Archive confirmation | Confirmation modal | Confirm / Cancel | Soft-deletes a non-running campaign. Modal text overstates automatic dialer shutdown; see gaps. |
| Bookmark | Toggle | Saved / not saved | Human workspace shortcut; not an agent instruction or campaign-status change. |

### AI Agent Usage

- **Does an AI agent use this module?** Yes, indirectly. The campaign-selected outbound voice agent—normally Sales or Lead Qualification, with compatible legacy Hybrid configurations—uses persisted agent configuration and call context. The runtime is connected through Gemini Live. It does not operate the Sales tables or fill the Sales form as a human user would.
- **What information should it use, and why?** The selected published agent configuration supplies identity, company facts, language/voice, safety rules, questions and tools. Campaign objective and campaign-specific guidance should determine the outreach goal. Customer context should personalize the conversation and avoid repeating known information. Dialing limits should be enforced by the calling system.
- **What does it currently use?** The reviewed session route passes the campaign name, appends `salesInstructions` and `campaignInstructions`, and constructs customer context from company, notes, lead status and custom fields. `buildPromptFromDraft` maps the published agent's `sales.primaryObjective`, qualification/discovery questions, offers and objection handling into prompt layers. A configured published flow can provide additional instructions. The stored contact name is deliberately not revealed automatically: absent an explicit session-provided name, the runtime uses `Customer`.
- **Why was this information originally made available?** The observable design separates reusable agent knowledge from campaign-specific guidance and customer-specific context. That rationale is supported by the current data and prompt structure; historical product intent beyond that is unverified. This is runtime context assembly, not evidence of model training.
- **What do users provide for the agent?** Agent selection; campaign goal, script and operational instructions; selected leads and imported context; and, in the separate Agents module, the voice, company knowledge, qualification questions, safety settings and enabled actions. Caller ID, retry limits, priority and concurrency are operational settings for workers, not instructions for the model to enforce itself.
- **What should the agent do with the information?** Introduce the company, establish the reason for calling, ask relevant questions, use verified business facts, record actual answers, handle objections truthfully, respect do-not-call requests and record a supported final outcome. Appointment, lead, handoff or messaging success must be based on tool results, not verbal promises alone.
- **Does current usage match intended purpose?** Partially. Campaign script/instructions and customer context are wired into the reviewed prompt path. The campaign `objective` and `callbackBehavior` are stored but not explicitly mapped into that path; the agent-level objective is used instead. These are material alignment gaps. A configured callback action records an appointment; that alone does not prove an automatic future call was placed.
- **Who uses the remaining information?** Humans review campaign configuration, evidence and reports. Workers enforce dialing rules. No reviewed path gives the voice agent the Reports screen, report percentages or workspace bookmarks as automatic learning inputs.

#### AI input and output traceability

| Information | Intended use | Verified current use |
|---|---|---|
| Campaign `name` | Identify outreach context | Passed as `campaignName` |
| Campaign `objective` | Override/refine the goal for this campaign | Saved and reported; explicit prompt mapping not found |
| `salesInstructions` | Campaign script and objections | Appended to runtime business rules |
| `campaignInstructions` | Campaign-specific instructions | Appended to runtime business rules |
| Campaign `description` | Human planning context | Saved/displayed; direct prompt use not found |
| Campaign `callbackBehavior` | Campaign-specific callback policy | Saved; prompt or scheduling consumption not found |
| Contact company/notes/lead status/custom fields | Customer context | Included by session bootstrap unless explicit customer context is supplied |
| Contact name | Personalization after appropriate confirmation | Generic `Customer` default in the reviewed bootstrap path |
| Contact phone | Dial destination / tool identity | Used by calling and tool services; not a free-text sales instruction |
| Contact email | Human follow-up / customer record | Saved/imported; automatic inclusion in this prompt context not found |
| Published agent questions and knowledge | Consistent qualification and factual answers | Mapped into prompt layers and available tool contracts |
| Live customer speech | Answer questions and classify disposition | Captured in conversation messages; tool/evidence and completion processing use it |
| Outcomes, summaries and answers | Human follow-up and reporting | Persisted by runtime tools and completion workers; not necessarily generated by a separate LLM analyst |

### Subpages

#### 1. Sales Campaigns — `/sales`

- **Purpose:** Create and manage outbound sales campaigns. `/campaigns` and `/sales-new` are accepted route aliases into the module; only `/sales/calls` and `/sales/reports` select the other two tab views in the reviewed container.
- **Contents:** Search/filter toolbar; campaign table; bookmarks; hover summaries and row actions; pagination; create/edit drawers; clone/archive confirmations.
- **Displayed information:** Status; Sale Campaign; Assigned Agent; Sales Objective; Calling Hours with timezone; Concurrency with priority; Updated (UTC). Hover summaries add record context and IDs.

**Forms and Fields**

| Field | Type | Select Options | Purpose / Information Displayed |
|---|---|---|---|
| Search sales campaigns | Text | — | Backend search over campaign name/objective. |
| Assigned agent filter | Dropdown | All Assigned Agents; loaded agent names/IDs | Refines loaded campaigns by assigned agent. |
| Campaign status | Dropdown | All Status; Running / Active (`RUNNING`); Draft; Paused; Completed; Cancelled | Filters campaign state. Taxonomy can replace fallback options. |
| Rows per page | Dropdown | 10, 20, 50; Sales starts at 20 | Controls local display pagination, not total dataset retrieval. |
| Campaign Create/Edit | Multi-step forms | See campaign configuration and audience tables above | Captures every persisted campaign field exposed by these drawers. |

**Create drawer sections**

| Section | Purpose / contents | Fields and actions |
|---|---|---|
| Basics & Agent | Identify the campaign and execution agent | Name; description; agent search/radio; caller ID |
| Target Audience | Choose lead records | File upload; contact search; multi-selection and selection helpers |
| Objective & Rules | Define goal, guidance and dialing policy | Objective; script; campaign instructions; daily window; timezone; concurrency; attempts; retry delay; call timeout; priority |
| Review & Save | Review the intended configuration before persistence | Read-only identity/agent/audience/rule summaries; edit-step links; Save; Save & Close |

**Edit drawer sections**

| Section | Purpose / contents | Fields and actions |
|---|---|---|
| Campaign & Agent | Maintain identity and routing | Name; description; agent selector; caller ID |
| Target Audience | Maintain campaign membership | Upload; search; assigned/available contact selection; selection helpers |
| Objective & Script | Maintain model-facing sales guidance | Objective; script; campaign instructions; callback behavior |
| Schedule & Rules | Maintain operational dialing limits | Daily start/end time; timezone; concurrency; attempts; retry delay; timeout; priority |
| Readiness & Launch | Check whether the saved campaign can run | Backend check results; recheck action; dialer launch/pause control |

**Human / AI Usage**

Humans configure, review, save and launch. The voice agent consumes the verified subset of saved context described above. Scheduler and admission workers consume calling hours, concurrency, attempts, retry delay and priority. Creating a campaign stores a draft; it is not proof of a callable audience or a connected AI session.

**Current action behavior**

- Create uploads immediately batch-create organization contacts and add them to local selection. Cancelling the campaign drawer does not automatically roll those contacts back.
- Edit uploads also attempt to attach newly created contacts to the existing campaign immediately. Remaining field and selection edits are saved through separate requests.
- Editing saves campaign fields first, then adds/removes campaign contacts. These requests are not one atomic transaction; an error can follow a partially successful save.
- Clone copies identity text, agent/caller selection, objective, script/instructions, daily schedule, retry/concurrency/timeout and priority. It does not pass contact IDs or callback behavior in the current clone request.
- Launch checks readiness and can auto-publish a valid draft agent. Pause changes campaign state. In-flight-call behavior must not be inferred from the button label.
- Archive uses soft deletion. The backend rejects a running campaign until it has been paused or cancelled.

**Backend**

`campaignsApi.list/get/create/update/start/pause/remove`; `CampaignService.preflight`; `agentsApi.list`; phone-number lookup; `contactsApi.list/batchCreate`; campaign membership add/remove; workspace bookmarks; taxonomy lookup. See the consolidated API table for endpoints and short purposes.

#### 2. Outbound Calls — `/sales/calls`

- **Purpose:** Monitor and inspect outbound attempts and their evidence, separate from campaign configuration.
- **Contents:** Outbound-only call list; filters; refresh/reset; bookmarks; sortable columns; pagination; call inspection drawer.
- **Displayed information:** Status; Contact; Phone Number; Assigned Agent; Sale Campaign; Outcome; Duration; Started (UTC). This is a call-attempt list, not a distinct-lead list. Multiple calls can belong to the same contact.

**Forms and Fields**

| Field | Type | Select Options | Purpose / Information Displayed |
|---|---|---|---|
| Search by contact, phone or agent | Text | — | UI also refines loaded rows by call ID/outcome. Backend search currently covers contact name/raw/normalized phone, creating a mismatch for advertised agent/ID/outcome search. |
| Assigned agent | Dropdown | All Assigned Agents; loaded agents | Backend agent-ID filter. |
| Call status | Dropdown | All Status; Completed; Active / In Call (`AI_ACTIVE`); Ringing; Queued; No Answer; Busy Line; Failed | Operational status filter; taxonomy can replace fallback choices. |
| Rows per page | Dropdown | 10, 20, 50; starts at 20 | Locally paginates the loaded result window. |
| Reset / Refresh | Buttons | — | Clear applied filters or reload calls. |

**Human / AI Usage**

Humans use the list for operations and quality review. The AI creates conversation activity and tool outputs during calls; it does not use this list as an input or edit these filters. Call status comes from telephony/runtime lifecycle, while outcomes can originate from AI tool calls or completion-time inference.

**Call inspection sections**

| Section | Purpose | Displayed information / fields / actions | Human / AI usage | Backend |
|---|---|---|---|---|
| Overview & Intelligence | Understand the result | Status, outcome, duration, agent/contact, sentiment/interest where present, executive summary, raw customer turns, configured questions/answers, next action, objections and customer questions | Human review of persisted runtime outputs; no manual outcome-edit form | `CallService.get`; serialized answers; transcript query |
| Audio Recording | Inspect saved evidence | Audio player and native playback controls; availability/error state | Human listening; not a live human takeover or verified dual-channel monitor | `getRecording`; `streamRecording` |
| Conversation Transcript | Inspect conversation text | Speaker turns, language/time where supplied; transcript search text; copy transcript | Human search/copy; AI speech is captured as turns | `CallService.transcript` |
| Telephony & Technical Log | Inspect routing and timing | From/to number, direction, carrier label, provider call ID where present, start/end, duration and call ID | Human diagnostics; IDs are not user-editable | Call detail/events |
| Raw JSON Payload | Inspect data returned to this drawer | JSON view/copy of call, transcript, captured answers and customer responses | Human debugging; not a model configuration form | Existing detail/transcript responses; no separate raw-payload endpoint |

**Backend**

`GET /api/v1/calls?direction=OUTBOUND`; call detail/events; transcript; recording metadata; recording stream. Server endpoints require `calls.read`. The drawer currently requests transcript and recording metadata as soon as a call ID is present, rather than only when the corresponding section is opened.

#### 3. Reports — `/sales/reports`

- **Purpose:** Review campaign lead results and decide follow-up actions; export a spreadsheet of report data.
- **Contents:** Campaign selector table with the Sales filters; report drawer; lead/outcome search; summary cards; evidence links; performance ratios; export controls.
- **Displayed information:** Campaign status/name/agent/objective/calling window/update time. Within a campaign: contact identity, company/notes/source, latest call outcome, attempt count, duration, summary, evidence, recording/transcript availability and next action.

**Forms and Fields**

| Field | Type | Select Options | Purpose / Information Displayed |
|---|---|---|---|
| Campaign search, assigned agent, status | Search / dropdowns | Same fallback options as Sales Campaigns | Finds a campaign whose report should be opened. |
| Search lead, phone, company | Text | — | Searches campaign contacts through the report API; changing it also changes the current fetch callback. |
| Lead outcome | Dropdown | All leads; Interested; Not interested; Callback; Converted; Unreachable; Hung up | Selects report dispositions; taxonomy can replace defaults. Exact definitions appear below. |
| Report rows per page | Dropdown | Shared pagination choices 10, 20, 50; starts at 20 | Requests cursor-based report pages. |
| Transcript search in linked call | Text | — | Uses the shared call-inspection drawer to find text in that call. |
| Download Excel | Button | Current outcome/search criteria | Makes one request for up to 1,000 report rows. Current UI does not disclose a partial export or iterate all cursors. |

**Report drawer sections**

| Section | Purpose / contents | Fields / human actions | AI usage | Backend |
|---|---|---|---|---|
| Leads & Outcomes | Review latest disposition per campaign contact | Total Leads, Interested, Not Interested, Unreachable; lead search/outcome filter; lead table; previous/next page; Refresh; linked call evidence; Excel download | Displays recorded outputs; no automatic report-reading AI is established | `CampaignService.report`; shared call-detail APIs |
| Performance Metrics | Summarize apparent campaign performance | Contactability Rate, Positive Conversion, Disinterest Rate; calling window/timezone and parameters | Human interpretation only | Report aggregate counts plus campaign settings |
| Export & Audit | Download and inspect report context | Export description, campaign/report context, permission-gated Excel download | Human record keeping; not a separate complete audit-event log | Same report/export request, not an independent audit endpoint |

**Outcome filter meanings currently implemented**

| Option | Current match |
|---|---|
| All leads | No outcome restriction |
| Interested | `INTERESTED`, `CALLBACK_REQUESTED`, `APPOINTMENT_BOOKED`, `CONVERTED` |
| Not interested | `NOT_INTERESTED` |
| Callback | `CALLBACK_REQUESTED` |
| Converted | `CONVERTED` |
| Unreachable | Latest status `NO_ANSWER`, `BUSY`, `FAILED`, `CANCELLED`, or outcome `NO_ANSWER`, `BUSY`, `WRONG_NUMBER`, `FAILED` |
| Hung up | `COMPLETED` with no recorded outcome; not verified customer-initiated hang-up detection |

**Metric meanings currently implemented**

| Display | Formula / source | Interpretation limit |
|---|---|---|
| Total Leads | Count of campaign-contact memberships | Distinct campaign leads, not call attempts |
| Interested | Sum of all campaign call outcomes Interested + Callback Requested + Appointment Booked + Converted | An engagement bucket, not strictly completed sales; retries can count the same lead more than once |
| Not Interested | All call outcomes `NOT_INTERESTED` | Call-outcome count, not necessarily distinct leads |
| Unreachable card | All call statuses `NO_ANSWER` + `BUSY` + `FAILED` | Definition differs from the Unreachable filter and includes repeated attempts |
| Contactability Rate | `round((totalLeads - unreachableCallCount) / totalLeads * 100)`; zero if no leads | Not a verified distinct-contact connection rate |
| Positive Conversion | `round(interestedOutcomeCount / totalLeads * 100)`; zero if no leads | Includes interest, callbacks and appointments; not verified revenue conversion |
| Disinterest Rate | `round(notInterestedOutcomeCount / totalLeads * 100)`; zero if no leads | Numerator/denominator have different units when leads have multiple attempts |

**Spreadsheet columns:** Campaign; Lead name; Phone; Email; Company; Call status; Outcome; Interested level; Lead status; Sentiment; Summary; Evidence; Confidence; Next action; Attempts; Duration; Recording; Transcript; Last call; Notes. Rows describe the report's latest-call view, not a complete per-attempt ledger.

**Human / AI Usage**

Sales managers and reviewers inspect dispositions, determine follow-up and export records. The live AI/runtime tools create some source data; the report itself is human-facing. `generateCallSummary` currently also supplies a transcript-derived summary and keyword-based fallback sales classification. Therefore the label “AI Summary,” a confidence score, or an appointment-related outcome is not proof that a separate analyst model verified the result or that an actual booking succeeded.

**Backend**

`GET /api/v1/campaigns`; `GET /api/v1/campaigns/:id/report`; call detail/evidence APIs; browser-side XLSX generation. The frontend checks `campaigns.reports.export`; the report endpoint itself requires `campaigns.read` and does not distinguish a browser export request from report viewing.

### Backend

#### APIs

API names below are relative to the application host. Purposes are intentionally brief.

| API / Backend Function | Purpose |
|---|---|
| `GET /api/v1/campaigns` | Campaign list; search; status; cursor |
| `POST /api/v1/campaigns` | Draft creation; lead assignment |
| `GET /api/v1/campaigns/:id` | Campaign detail |
| `PATCH /api/v1/campaigns/:id` | Campaign settings |
| `GET /api/v1/campaigns/:id/preflight` | Launch readiness |
| `POST /api/v1/campaigns/:id/start` | Start/resume; agent version; scheduling |
| `POST /api/v1/campaigns/:id/pause` | Pause campaign |
| `POST /api/v1/campaigns/:id/cancel` | Cancel campaign; API capability, no dedicated Sales cancel control verified |
| `DELETE /api/v1/campaigns/:id` | Soft archive; running-state guard |
| `GET /api/v1/campaigns/:id/contacts` | Campaign audience; cursor |
| `POST /api/v1/campaigns/:id/contacts` | Add audience members |
| `DELETE /api/v1/campaigns/:id/contacts/:contactId` | Remove audience member |
| `GET /api/v1/campaigns/:id/report` | Latest-call lead report; aggregates; cursor |
| `GET /api/v1/calls` | Outbound attempt list; filters; cursor |
| `GET /api/v1/calls/:id` | Call detail; events; answers |
| `GET /api/v1/calls/:id/events` | Lifecycle events; separate API available |
| `GET /api/v1/calls/:id/transcript` | Conversation turns |
| `GET /api/v1/calls/:id/recording` | Recording metadata |
| `GET /api/v1/calls/:id/recording/stream` | Recording playback |
| `GET /api/v1/agents` | Agent selection |
| `GET /api/v1/phone-numbers` | Caller-ID choices |
| `GET /api/v1/contacts` | Existing contact directory |
| `POST /api/v1/contacts/batch` | Browser-parsed lead import |
| Taxonomy catalog/term lookup under `/api/v1/access-control/org/taxonomy` | Dynamic filter labels/options |
| Workspace bookmark/recent-state services | Human navigation shortcuts |
| `POST /internal/voice/voicelink/dial` | Internal carrier dialing |
| `POST /internal/voice/calls/:callId/session` | Runtime bootstrap; published configuration; prompt context |
| `POST /internal/voice/calls/:callId/tools/:toolName` | Authorized runtime actions |

`campaignsApi.calls()` declares `/api/v1/campaigns/:id/calls` in the client, but that route is not registered in the reviewed campaign router. The reviewed Sales screens use `/api/v1/calls` instead; the declared helper must not be listed as a verified implemented route.

#### Backend functions and AI actions

| API / Backend Function | Purpose |
|---|---|
| `CampaignService.list/get/create/update` | Tenant campaign records |
| `CampaignService.preflight` | Agent; caller; audience; provider; runtime checks |
| `CampaignService.start/pause/cancel/remove` | Lifecycle control; soft archive |
| `CampaignService.addContacts/removeContact/listContacts` | Audience membership |
| `CampaignService.report` | Latest-call joins; filters; aggregates |
| `CallService.list/get/events/transcript` | Attempt/evidence retrieval |
| `CallService.getRecording/streamRecording` | Audio access |
| `scheduleCampaign` | Bounded campaign dispatch; retry continuation |
| `createOutboundCall` | Callability; window; capacity; carrier dialing |
| `assertCallingWindow` | Daily-window admission |
| `retryFailedCall` | Attempt budget; delayed retry |
| `processCallCompletion` | Final status; follow-up jobs; DNC propagation |
| `generateCallSummary` / `inferSalesOutcome` | Transcript summary; fallback disposition |
| `processRecording` | Recording processing |
| `calculateCampaignMetrics` | Campaign metric aggregation |
| `configToPromptLayers` / `buildPromptFromDraft` | Configuration-to-runtime prompt |
| `resolveFlowInstructions` | Published flow instructions |
| `assembleSystemPrompt` / `salesWorkflow` | Prompt assembly; sales rules |
| `ToolService.execute` | Tool validation and dispatch |
| `record_answer` | Structured customer answers; evidence |
| `schedule_callback` | Future appointment record |
| `transfer_to_human` | Human handoff request |
| `end_call` | End conversation; final disposition |
| `mark_do_not_call` | Suppress future calls |

Available tools remain subject to the published agent's effective capability/tool configuration. A name in this table is not a promise that every campaign agent can use it.

### Access Requirements

| Activity | Verified access requirement |
|---|---|
| Open Sales module | Frontend `campaigns.show_menu` |
| Read campaigns, audience or reports | Backend `campaigns.read` |
| Show Create action | Frontend accepts `campaigns.create` or `campaigns.write` |
| Create/update/archive campaigns or edit audience | Backend `campaigns.write` |
| Start/resume campaign | Backend `campaigns.start` |
| Pause campaign | Backend `campaigns.pause` |
| Read calls, transcript or recordings | Backend `calls.read` |
| Show spreadsheet export controls | Frontend `campaigns.reports.export` |

Supporting agent/contact/phone-number requests have their own service permissions. Successful module entry does not guarantee authorization for every action. All backend campaign/call routes also apply authentication and organization/tenant scoping.

### Requirement Alignment and Open Decisions

These are review findings, not changes applied to the application.

| ID | Intended requirement | Verified current difference | Required decision / acceptance condition |
|---|---|---|---|
| SALES-01 | The campaign objective guides this campaign's agent | Runtime maps the agent-level objective, while campaign objective is only saved/displayed in the reviewed path | Define precedence and explicitly include campaign objective; verify prompt content for two campaigns using one agent |
| SALES-02 | Callback Behavior affects callbacks | Field is stored; consumption not found | Wire it to a defined prompt/scheduler behavior or label/remove it as an unused planning note |
| SALES-03 | Max Call Duration reliably limits real calls | Campaign timeout is referenced in the mock provider branch; VoiceLink enforcement not established | Define ring timeout versus conversation duration; verify the real carrier/runtime limit |
| SALES-04 | Lists reach every matching campaign/call | Campaign hook loads 100 rows; call hook loads a bounded window and locally slices; next cursors are not followed | Implement full cursor navigation and accurately scope row counts |
| SALES-05 | Search matches advertised fields | Outbound UI advertises agent and refines IDs/outcomes, while server search first narrows by contact/phone only | Align search predicates and labels across client/server |
| SALES-06 | Report outcome filters search the complete matching audience | Backend fetches a limited contact window before filtering outcomes | Filter before pagination, or continue scanning while preserving correct cursors |
| SALES-07 | Excel export is complete or honestly partial | One request asks for 1,000 rows; UI says it includes all leads; no cursor loop or partial label | Export all pages or explicitly label the subset and disclose remaining rows |
| SALES-08 | Rates compare consistent units | Current rates divide attempt/outcome counts by unique campaign leads | Define unique-lead versus attempt metrics; ensure retry scenarios cannot produce misleading percentages |
| SALES-09 | “Positive Conversion” means the intended business result | Current bucket includes interest, callbacks and appointments, not only completed sales | Rename the metric or define a strict conversion measure |
| SALES-10 | Archive behavior matches confirmation | Modal promises active dialer shutdown; backend rejects running campaigns and only soft-deletes allowed records | Require pause first in UI or implement an explicit stop-and-archive action |
| SALES-11 | Clone behavior matches “all rules copied” | Current clone omits audience and callback behavior | Specify a configuration-only clone or include the omitted fields intentionally |
| SALES-12 | Audience editing is clear and recoverable | Imports create contacts immediately; Edit can attach them before Save; later membership updates may partially fail | Disclose immediate effects and make retries preserve confirmed work |
| SALES-13 | Draft saves have consistent audience rules | Create blocks zero contacts; Edit can save without them; preflight still requires callable contacts | Decide whether empty-audience drafts are allowed and apply it consistently |
| SALES-14 | Input limits/defaults match supported behavior | UI/backend differ for concurrency, attempts, timezone and timeout defaults | Establish one product contract and document any deliberate UI restriction |
| SALES-15 | Users see actionable controls they are allowed to execute | UI Create/start/pause gates differ from endpoint permission requirements | Align action visibility/disabled reasons with server permissions |
| SALES-16 | Export authorization is server-enforced if it is a data-access boundary | Export UI has a separate permission; report API requires read only | Decide whether export is merely a UI entitlement or needs server enforcement |
| SALES-17 | “AI Summary” and confidence are trustworthy descriptions | Completion worker can generate a transcript excerpt and keyword fallback with fixed confidence values | Identify evidence/provenance; avoid presenting heuristic results as verified AI analysis |
| SALES-18 | Status labels have precise meanings | “Hung up” matches completed calls without an outcome; summary card/filter unreachable definitions differ | Adopt shared disposition definitions and test missing-outcome/retry cases |
| SALES-19 | Evidence is requested appropriately | Transcript polling starts when a drawer has a call ID and continues every 2.5 seconds, including completed calls; all tab views remain mounted | Define refresh scope and load evidence only when needed |
| SALES-20 | Technical labels describe actual evidence | Audio/telephony subtitles claim dual-channel playback/carrier-specific detail without channel verification; Raw JSON is a constructed subset | Use metadata-backed labels and describe payload scope accurately |

### Review Acceptance Checklist

- A reviewer can explain each field as human planning data, model context, worker control or generated output.
- Create, Edit, Clone, Archive, Start and Pause have documented persistence and permission semantics.
- A campaign cannot be described as ready solely because its form is complete; backend readiness must pass.
- Per-campaign prompt precedence is explicit, and published-agent-version behavior is testable.
- Calling hours, retry timing, concurrency and duration have distinct definitions.
- Call status, sales disposition, interest, actual appointment creation and actual sale conversion remain distinct.
- Missing recordings/transcripts/answers remain “unavailable” or “not captured”; no evidence is fabricated.
- Lead counts, call-attempt counts, filters, percentages and exports state their actual scope.
- Product decisions above are resolved before this document is treated as a fully approved future-state specification.

### Source References

Paths are relative to their respective repositories. Function names and anchor lines identify the reviewed evidence; line numbers may move as code changes.

| Source | Evidence |
|---|---|
| Client `web/src/components/workspace/ModuleRouter.tsx`; `web/src/views/sales/SalesModuleView.tsx` | Module routes, aliases and persistent subviews |
| Client `web/src/views/sales/components/SalesNewCreateDrawer.tsx` | Create steps, fields, defaults, validation and save/import actions |
| Client `web/src/views/sales/components/SalesNewEditDrawer.tsx` | Edit steps, callback field, immediate import attachment, preflight and membership save |
| Client `web/src/views/sales/components/SalesCampaignStepper.tsx` | Form navigation and summary |
| Client `web/src/views/sales/components/SalesNewFilter.tsx`; `OutboundCallsFilter.tsx` | Filter defaults and fallback select options |
| Client `web/src/views/sales/components/SalesNewTable.tsx`; `OutboundCallsTable.tsx` | Columns, row/hover actions and display labels |
| Client `web/src/views/sales/hooks/useSalesNewData.ts:40`; `useOutboundCallsData.ts:43` | Loaded-window pagination, local filters, clone and lifecycle actions |
| Client `web/src/views/sales/SalesReportsPage.tsx:438` | Report fetch, export, metrics, lead table and drawer sections |
| Client `web/src/views/sales/components/OutboundCallDetailDrawer.tsx:44`; `web/src/hooks/use-calls.ts:52` | Evidence sections, payload scope and eager transcript/recording requests |
| Client `web/src/lib/csv.ts`; `web/src/hooks/use-taxonomy-options.ts` | Import parsing and dynamic option behavior |
| Client `web/src/services/api/campaigns.ts`; `calls.ts`; `contacts.ts`; `settings.ts` | Declared API contracts |
| Backend `api/src/routes/v1/campaigns.ts`; `api/src/routes/v1/calls.ts` | Registered endpoints, permission checks and serialization |
| Backend `api/src/services/campaign.service.ts:163`; `:669`; `:862` | Readiness, report pagination/counts and archive guard |
| Backend `shared/src/schemas/index.ts:304`; `shared/src/schemas/agent-capabilities.ts` | Server field constraints and agent compatibility |
| Backend `api/src/routes/internal/voice.ts:638` | Campaign instructions and customer-context assembly |
| Backend `api/src/integrations/ai/gemini/prompt-builder.ts:36` | Agent objective, questions, published flows and prompt-layer mapping |
| Backend `shared/src/prompt/modules/sales-workflow.ts`; `shared/src/prompt/assembly/assemble-system-prompt.ts` | Intended sales conversation and outcome rules |
| Backend `worker/src/jobs/schedule-campaign.ts`; `create-outbound-call.ts`; `retry-failed-call.ts` | Dispatch, caller eligibility, time/capacity controls and retries |
| Backend `worker/src/jobs/process-call-completion.ts`; `generate-call-summary.ts` | Terminal state, evidence processing and heuristic summary/outcome fallback |
| Backend `api/src/services/tool.service.ts:1006`; `:1346` | Callback appointment and structured-answer actions |
| Backend `voice-runtime/src/sessions/call-session.ts` | Gemini Live session integration |
