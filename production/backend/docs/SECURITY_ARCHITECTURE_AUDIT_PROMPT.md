# Sonrat production architecture and security audit prompt

Audit this system as a senior production engineer responsible for a multi-tenant SaaS platform.

## Non-negotiable boundaries

1. The browser is an untrusted client. It may render state and request actions, but must not own authorization, tenant isolation, provider credentials, billing decisions, telephony routing, order/ticket mutation rules, or secret material.
2. The backend must derive the active organization only from the authenticated server session or a verified provider callback. Never trust an organization ID supplied by a browser for authorization.
3. Every tenant-owned read and write must scope the database query by the authenticated organization ID. Platform-admin routes must be explicit and separately authorized.
4. Every mutating operation must validate input, enforce permission, be idempotent where retries are possible, write an audit event, and return canonical server state.
5. Voice-runtime service calls must use a dedicated service credential, never the user-session signing secret. Provider webhooks must be authenticated and replay-safe.
6. Production configuration must reject mock providers, wildcard CORS, missing callback secrets, missing service credentials, and unsafe public endpoints.

## Audit procedure

For every UI control and API route, trace: UI request → authentication → organization resolution → permission check → validation → transaction/mutation → audit event → canonical response → UI refresh. Report exact file, function, route, database query, and reproduction steps for every gap.

## Required checks

- Authentication, session rotation, cookie flags, logout and expiry
- Organization discovery, registration, invitations, approval and switching
- RBAC enforcement on both UI and API; UI gates are never security boundaries
- Cross-organization read/write tests for every identifier-based route
- Platform-admin isolation from organization-admin access
- Provider credential handling, webhook signatures, callback replay protection
- Idempotency and retry behavior for calls, provisioning, orders, tickets and billing
- Input limits, upload validation, rate limits, error redaction and request correlation
- No secrets, direct database access, provider calls or critical business decisions in browser code
- No stale optimistic UI state replacing newer server state
- Health/readiness checks and graceful shutdown
- Production build, migration, rollback and observability checks

Do not claim production readiness from compilation alone. Provide evidence from tests and controlled workflows, and preserve all existing behavior unless a change is required to enforce one of the boundaries above.
