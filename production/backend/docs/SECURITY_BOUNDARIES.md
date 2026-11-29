# Security boundaries

The dashboard is presentation code only. Authentication, organization membership, RBAC, provider calls, tenant-scoped queries, billing, order/ticket mutations, and audit records belong to the backend.

The client-side permission gates improve navigation and user experience; they are not authorization. The API re-checks the session, active organization, and permission on every protected route.

The API and voice runtime use `INTERNAL_SERVICE_TOKEN` for service-to-service calls. `AUTH_SECRET` is reserved for signing browser sessions. In development the old secret is accepted as a compatibility fallback; production requires the dedicated token.

Production must use explicit HTTPS CORS origins, authenticated provider callbacks, non-mock providers, managed secrets, and tenant-scoped database queries.
