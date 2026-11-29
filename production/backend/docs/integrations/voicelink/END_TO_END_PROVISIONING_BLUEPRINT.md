# Sonrat and VoiceLink end-to-end provisioning blueprint

Status: implementation source of truth  
Scope: organisation onboarding, VoiceLink KYC, DID provisioning, subscription-based channel allocation, routing, balance, lifecycle management, and platform administration.

The confirmed VoiceLink endpoint and field reference is stored beside this document in `LLM_API_CONTEXT.md`. Implementations must not invent provider endpoints or assume that a successful Sonrat database write means provider provisioning succeeded.

## 1. Operating model

- Sonrat owns and securely operates the VoiceLink reseller account.
- Each Sonrat organisation maps to exactly one isolated VoiceLink client unless an explicit migration creates a replacement.
- Each organisation owns its business identity, KYC state, DID assignments, wallet allocation, channel entitlement, agents, calls, usage, and billing records.
- Customers interact only with Sonrat. Provider credentials, reseller balances, other clients, internal provider IDs, raw provider errors, and infrastructure URLs are never exposed to organisation users.
- Sonrat purchases provider capacity and allocates it to organisations according to paid Sonrat subscriptions.
- Production provisions real customers. QA uses dedicated test clients, test numbers, test callbacks, and capped capacity; QA must never modify production provider resources.
- Every provider mutation is idempotent, auditable, retryable where safe, and reconciled against provider state.

## 2. Subscription and channel model

Every sellable Sonrat plan defines versioned telephony entitlements:

- included concurrent channels;
- maximum channels permitted for the plan;
- outbound calling/CPS policy where supported;
- included wallet credit, if any;
- overage and top-up rules;
- number allowance and number type;
- upgrade, downgrade, cancellation, grace-period, and suspension behavior.

`channels` mean simultaneous provider calls. They are not Cloud Run instances and are not CPS. Sonrat must maintain a warm reseller pool so normal upgrades can be fulfilled immediately.

### Subscription activation

1. Payment becomes authoritative and active.
2. A provisioning operation is created with an idempotency key.
3. The entitlement engine resolves the exact plan version.
4. The capacity controller reads current provider allocation and free reseller capacity.
5. It creates or updates the organisation's VoiceLink client with the entitled `channel_count`.
6. It verifies the provider response by reading the client again.
7. It records the allocation source and purchase order relationship.
8. Subscription provisioning becomes `ACTIVE` only after verification.

### Upgrade

1. Calculate the positive channel delta.
2. Reserve channels from Sonrat's free pool.
3. If the pool is insufficient, create a controlled capacity-purchase request.
4. Automatically purchase only when a platform spending policy and cap explicitly allow it; otherwise require platform-admin approval.
5. Increase the organisation client allocation.
6. Verify and activate the upgraded entitlement.

### Downgrade

1. Record the future entitlement at the billing boundary unless an immediate downgrade is contractually required.
2. Ensure active calls are not terminated unexpectedly.
3. Reduce the client's `channel_count`, or unassign allocation from the relevant provider purchase as supported.
4. Return capacity to Sonrat's free pool.
5. Do not release the underlying reseller purchase merely because one client downgraded.

### Cancellation or suspension

- Stop new outbound jobs and new call admission.
- Preserve history, KYC evidence, usage, invoices, and audit records.
- Unassign client capacity only according to cancellation/grace policy.
- Disable or detach routing without reassigning the DID to another tenant accidentally.
- Releasing reseller capacity is a separate platform-level commercial action.

### Reseller capacity management

- Use the VoiceLink client create/update APIs for routine client allocation changes.
- Use channel unassignment to return a client's allocation to the reseller pool.
- Buying additional channels is a billable provider purchase and must have budget controls.
- Provider release applies to a complete purchase order, not an arbitrary partial quantity.
- Prefer scheduled release at a safe billing boundary.
- Maintain minimum absolute headroom plus a percentage buffer.
- Alert before exhaustion; never silently oversell provider channels.

### Production policy switches

All provider spending and automatic repair are disabled by default:

- `VOICELINK_AUTO_PURCHASE_CHANNELS=false`
- `VOICELINK_AUTO_PURCHASE_MAX_CHANNELS=0`
- `VOICELINK_AUTO_PURCHASE_MAX_INR=0`
- `VOICELINK_CHANNEL_PURCHASE_MONTHS=1`
- `VOICELINK_WARM_CHANNEL_BUFFER=2`
- `VOICELINK_AUTO_REPAIR_CAPACITY_DRIFT=false`

Enable automatic purchasing only after Finance sets both channel and INR caps.
Enabling drift repair permits the 15-minute reconciliation worker to apply the
paid entitlement; it still cannot exceed the purchase caps above.

## 3. Organisation onboarding state machine

Use one durable workflow rather than unrelated boolean flags:

1. `ORGANISATION_CREATED`
2. `TERMS_ACCEPTED`
3. `CLIENT_PROVISIONING`
4. `CLIENT_READY`
5. `KYC_IN_PROGRESS`
6. `KYC_SUBMITTED`
7. `KYC_UNDER_REVIEW`
8. `KYC_VERIFIED`
9. `SUBSCRIPTION_REQUIRED`
10. `CAPACITY_PROVISIONING`
11. `NUMBER_SELECTION`
12. `NUMBER_PURCHASING`
13. `NUMBER_MAPPING`
14. `ROUTING_CONFIGURING`
15. `READINESS_VERIFYING`
16. `READY`

Every state stores timestamps, attempt count, last safe error, provider reference, and next permitted action. Failed steps enter an explicit recoverable failure state. The UI must never claim completion based only on a submitted request.

## 4. KYC inside Sonrat

The Calls onboarding flow is the customer-facing KYC experience. It must use the confirmed VoiceLink reseller/client KYC APIs and show provider-authoritative status.

### Steps

1. Collect organisation type and registered business details.
2. Register KYC details against the correct VoiceLink client.
3. Verify PAN.
4. Initiate and complete Aadhaar/DigiLocker where applicable.
5. Verify GST for business accounts where required.
6. Upload only documented provider-supported evidence.
7. Obtain required declarations and Sonrat calling terms acceptance.
8. Invoke final submission only when VoiceLink provides a tenant-scoped contract
   that identifies the target client. The supplied contract currently documents
   a final-submit operation without a safe `client_id`; Sonrat must therefore
   stop at `ACTION_REQUIRED` instead of submitting against an ambiguous account.
9. Poll/sync provider KYC status until verified, rejected, or more information is required.
10. Present precise remediation without leaking sensitive identifiers.

### Security

- Never store raw Aadhaar, full PAN, documents, provider access tokens, or secrets in browser storage or ordinary application logs.
- Encrypt necessary references and redact provider responses.
- Organisation users see only their own KYC.
- Platform admins see status, timestamps, failure category, and approved operational actions—not unnecessary raw identity data.
- Webhook/callback state must be correlated to the originating organisation and protected against replay.

## 5. DID purchase and number provisioning

After verified KYC and an active subscription:

1. Read available DID types and runtime restrictions from VoiceLink.
2. Show eligible inventory and real pricing.
3. Lock the selected DID using an idempotent operation.
4. Build and display the final commercial summary.
5. Confirm the customer charge/authorization in Sonrat.
6. Confirm the provider purchase.
7. Map the purchased DID only to that organisation's VoiceLink client.
8. Persist provider DID, client, purchase, and mapping references.
9. Verify ownership and mapping by reading provider state.

If provider purchase succeeds but later routing fails, preserve ownership and enter `ROUTING_CONFIGURATION_FAILED`. Never buy a replacement automatically or mark the number ready.

## 6. Agent and routing readiness

Number ownership and AI readiness are separate.

- A customer may complete KYC, subscribe, and obtain a number before publishing an agent.
- Until a compatible agent is published, show `Number acquired — agent setup required`.
- When an agent is selected/published, create or update the organisation-specific provider bot and DID route.
- Generate stable production webhook and WebSocket endpoints from environment configuration.
- Authenticate callbacks with organisation-scoped, rotatable credentials.
- Deployments must not require manually editing every customer callback. Stable domains and backward-compatible keys prevent fleet-wide reconfiguration.
- A reconciliation job detects callback, bot, DID, or routing drift and repairs only the affected organisation.

Readiness requires all of the following:

- KYC verified;
- subscription active;
- sufficient channels allocated;
- DID purchased and mapped;
- compatible agent published;
- bot and route active;
- public API webhook reachable;
- voice WebSocket reachable and authenticated;
- a controlled synthetic preflight succeeds.

## 7. Concurrency and surge behavior

- Enforce per-organisation channel entitlement and global reseller capacity.
- Cloud Run compute scales independently from VoiceLink channel capacity.
- Outbound campaigns must reserve capacity and throttle starts according to channels and confirmed CPS limits.
- Do not promise an inbound FIFO caller queue unless VoiceLink supplies and Sonrat verifies a supported queue/hold contract. A WebSocket application queue cannot hold a carrier call that VoiceLink never connected.
- When capacity is unavailable, use a provider-supported busy/overflow behavior, callback workflow, or overflow number—not silence.
- Enterprise customers can receive reserved capacity and separate alert thresholds.

## 8. Wallet, balance, usage, and billing

Maintain separate ledgers for:

- Sonrat customer billing;
- VoiceLink reseller wallet;
- VoiceLink client wallet allocations;
- provider call charges;
- Sonrat credits, adjustments, refunds, and promotional amounts.

Never mutate a balance directly. Every change creates an immutable ledger entry with actor, reason, reference, idempotency key, previous balance, delta, resulting balance, and timestamp.

Reconciliation compares Sonrat records against provider client balance, reseller balance, allocations, purchases, DIDs, and call usage. Mismatches create incidents rather than silently overwriting history.

## 9. Platform Admin: Telephony Operations subpage

Add a dedicated Platform Admin subpage named **Telephony Operations**. It is platform-only and cross-organisation.

### Overview cards

- reseller wallet balance;
- purchased, allocated, available, grace, and expiring channels;
- active VoiceLink clients;
- KYC pending/rejected/verified counts;
- active and suspended DIDs;
- organisations not ready;
- reconciliation failures;
- projected renewal cost and next renewal dates.

### Client table

One row per organisation with:

- organisation name and Sonrat ID;
- VoiceLink client ID/username as restricted operational metadata;
- subscription and plan version;
- subscription status and renewal date;
- entitled, allocated, and currently used channels;
- client wallet balance;
- KYC status and last synchronization time;
- assigned DID count and primary number;
- bot/routing/readiness status;
- last call and recent failure indicator;
- provider drift and reconciliation status.

Filters include organisation, subscription, KYC state, readiness, low balance, channel exhaustion, suspension, provider drift, and renewal window.

### Client detail drawer/page

- onboarding timeline and failed step;
- subscription entitlement compared with provider allocation;
- channel allocation history and purchase-source references;
- wallet ledger and usage summary;
- KYC status timeline with safe remediation actions;
- DIDs, mappings, bots, routes, callbacks, and readiness checks;
- recent provider operations and sanitized errors;
- call capacity/usage trends;
- audit history for every administrative mutation.

### Permitted actions

- retry a failed idempotent provisioning step;
- resynchronize provider state;
- allocate or reclaim channels within policy;
- create a reviewed wallet credit/debit adjustment;
- suspend/resume an organisation's telephony;
- remap or repair routing with confirmation;
- trigger readiness checks;
- approve a capacity purchase when automatic spending is not allowed;
- schedule eligible purchase release;
- export operational and reconciliation reports.

High-risk actions require reason, confirmation, role permission, audit entry, and where configured two-person approval. Raw reseller credentials, passwords, access tokens, callback secrets, full identity documents, and other tenants' private data are never displayed.

## 10. Organisation Admin experience

Organisation administrators see only their organisation:

- onboarding progress;
- KYC submission and status;
- subscription and included channels;
- allocated channels and current concurrency usage;
- owned numbers and readiness;
- wallet/credit balance, usage, invoices, and top-up flow;
- agent selection and routing readiness;
- clear upgrade, remediation, and support actions.

They cannot edit provider IDs, internal routes, reseller purchases, callbacks, secrets, or raw channel assignments.

## 11. Backend components

- **Entitlement engine:** resolves plan version into number, channel, wallet, and feature entitlements.
- **Provisioning orchestrator:** durable onboarding state machine and compensating actions.
- **VoiceLink adapter:** typed implementation of documented provider contracts only.
- **Capacity controller:** reserves, assigns, reclaims, purchases, and reconciles channels.
- **KYC service:** provider-backed KYC flow and status synchronization.
- **Number service:** inventory, lock, purchase, ownership, and mapping.
- **Routing service:** bot, DID route, callbacks, agent linkage, and drift repair.
- **Wallet ledger:** immutable financial operations and reconciliation.
- **Readiness service:** deterministic checks used by UI and campaign preflight.
- **Reconciliation workers:** compare provider and Sonrat state and create repair tasks.
- **Platform Admin APIs:** paginated, permission-scoped operational controls.

## 12. Data and isolation requirements

Every tenant-owned record contains `organization_id`. Provider identifiers are unique where required and cannot be reassigned without a recorded transition. Database constraints prevent a DID, provider client, bot, route, or active allocation from belonging to multiple organisations.

Required durable records include:

- provider client linkage;
- KYC case and safe status history;
- subscription entitlement snapshot;
- channel allocation and source purchase;
- DID purchase and mapping;
- bot and route linkage;
- provisioning operation and step attempts;
- wallet ledger;
- provider reconciliation result;
- admin action/audit record.

## 13. Reliability controls

- Idempotency keys on purchases, allocations, mapping, wallet operations, and retries.
- Distributed lock per organisation plus a global capacity lock for channel purchases.
- Transactional outbox for provider work and notifications.
- Bounded retries only for safe transient failures; no blind retries of commercial mutations.
- Read-after-write verification for every provider mutation.
- Circuit breakers and rate limiting around VoiceLink.
- Dead-letter processing with platform-admin recovery actions.
- Metrics and alerts for pool headroom, KYC age, provisioning latency, callback failures, routing drift, wallet threshold, and reconciliation mismatch.
- Environment guards that prevent QA from addressing production provider resources.

## 14. Implementation sequence

### Phase 0 — Contract and current-state audit

- Map current schema, routes, services, UI, background jobs, secrets, and deployed provider resources.
- Compare every used VoiceLink request with `LLM_API_CONTEXT.md`.
- Produce a data migration and backward-compatibility plan.

### Phase 1 — Domain model and state machines

- Add entitlement snapshots, provisioning operations, channel allocations, purchase sources, KYC history, readiness checks, wallet ledger, and reconciliation records.
- Add tenant-isolation constraints and indexes.

### Phase 2 — Provider adapter and reconciliation

- Implement typed VoiceLink clients for confirmed KYC, client, wallet, DID, purchase, channel, bot, routing, and reporting APIs.
- Add sanitized errors, idempotency, verification reads, and reconciliation.

### Phase 3 — Subscription-driven provisioning

- Connect payment/subscription lifecycle events to entitlement and channel provisioning.
- Implement upgrade, downgrade, cancellation, grace, capacity reservation, and controlled purchase policies.

### Phase 4 — Customer Calls onboarding

- Build the guided KYC, subscription, number, and readiness workflow.
- Make provider status authoritative and recovery explicit.

### Phase 5 — Platform Admin Telephony Operations

- Build overview, client table, detail views, controlled actions, balance ledger, channel management, KYC monitoring, routing repair, and audit history.

### Phase 6 — Reliability and scale verification

- Unit-test state transitions and entitlement calculations.
- Contract-test the provider adapter with recorded sanitized fixtures.
- Integration-test two or more organisations for strict isolation.
- Test upgrade/downgrade, insufficient pool, duplicate events, provider timeouts, purchase success plus routing failure, and reconciliation repair.
- Load-test call admission and workers without generating uncontrolled provider charges.

### Phase 7 — Controlled release

- Deploy database additions first.
- Release behind flags to QA with capped provider capacity.
- Complete one real end-to-end test client.
- Verify KYC, subscription, allocation, DID, routing, inbound/outbound calls, billing, and admin controls.
- Promote the same verified artifact to production with production-only configuration.
- Monitor reconciliation and capacity before enabling broader onboarding.

## 15. Definition of done

The work is complete only when:

- a new organisation can finish supported KYC entirely through Sonrat;
- provider status and Sonrat status remain synchronized;
- an active subscription automatically creates the client and allocates correct channels;
- upgrades, downgrades, cancellation, grace, and insufficient capacity behave deterministically;
- a verified customer can acquire and map a number without VoiceLink portal access;
- routing is organisation-specific and deployment-stable;
- inbound and outbound readiness is proven, not assumed;
- tenant data and provider resources cannot cross organisations;
- platform admins can monitor and safely manage clients, KYC, subscriptions, balances, channels, numbers, routing, and failures;
- organisation admins see only safe, relevant self-service controls;
- all financial/provider mutations are idempotent, auditable, reconciled, and recoverable;
- QA and production cannot operate on one another's resources.

