# Sonrat implementation instructions and acceptance ledger

## Reusable implementation prompt

Implement the Sonrat platform described in SONRAT_PLATFORM_BLUEPRINT.md. Read the current implementation and reference dashboard before modifying a module. Preserve company isolation, permissions and existing customer records. Work in repeated inspect -> implement -> verify -> repair cycles. Use the same configuration contract for create, edit, publish and runtime. Every visible control must call a real implementation and expose failure accurately. Match the reference dashboard's listing and right-side panel conventions. Do not claim a capability is complete until its acceptance scenario passes. Record incomplete work and external prerequisites here. Never initiate paid calls, launch campaigns or send customer messages as part of automated verification.

For each workflow verify initial creation, reload, editing, cloning/archive where applicable, empty/error states, permission denial, cross-company rejection, duplicate delivery and recovery. Verify business writes against server policies and source-of-truth systems; an AI utterance is not proof of transaction completion. Separate saving from publishing and launching. Use provider mocks for automated testing, record the checks actually run and retain a reproducible deployment path.

## Acceptance ledger

All items start pending. Update only with implementation and verification evidence.

- [ ] Canonical agent configuration: atomic create/edit, conflict handling, draft/live version, clone/archive.
- [ ] Complete agent forms: company, knowledge, products, questions, support, actions, voice, languages, policies.
- [ ] Typed answers and evidence-based post-call analysis; full transcript and JSON results.
- [ ] Unified tool registry, scoped execution, bounded tools, reliable audio/transcript lifecycle.
- [ ] Knowledge parsing, scoped retrieval, refresh and deletion.
- [ ] Sales import/mapping/validation, scheduling, explicit launch, retry and reconciliation.
- [ ] Company onboarding/profile and real admin membership/role APIs.
- [ ] Support inbox, tickets, routing, ownership and escalation.
- [ ] Native catalog/cart/order/payment status/cancellation policies.
- [ ] Properties, calendar availability and confirmed appointment actions.
- [ ] Shared customer journey across voice and WhatsApp.
- [ ] Signed/deduplicated WhatsApp ingestion, message queue, templates/media/delivery.
- [ ] Authorized external commerce/helpdesk/CRM/calendar/payment integrations.
- [ ] Per-call cost evidence, recording policy, budgets and latency telemetry.
- [ ] Server pagination/filtering, reference UI parity and responsive browser verification.
- [ ] Deployment, migrations, tenant isolation, recovery and scenario acceptance tests.

## Launch criteria

An unchecked item is not launch-ready. Provider credentials, verified numbers, WhatsApp templates, external business-system credentials and account rate cards require real account configuration. Local mocked verification cannot certify live telephony latency, provider billing or external transaction success.
