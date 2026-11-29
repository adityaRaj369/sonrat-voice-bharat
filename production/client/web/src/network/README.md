# Client network boundary

All dashboard API calls must go through `services/api/http.ts`, which is the
single transport boundary for the client. Feature API modules under
`services/api/` may define typed endpoints, but UI components must not call
`fetch`, database clients, or provider APIs directly.

This boundary owns credentials, request IDs, idempotency keys, no-store policy,
response parsing, and user-safe API errors. Future timeout, retry, tracing, and
authentication-refresh behavior belongs here rather than inside feature modules.
