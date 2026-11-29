# Backend contracts

The backend is the source of truth for API and event contracts. Public API
routes should be documented here with OpenAPI, and internal worker/runtime
events should use versioned schemas. The frontend consumes generated or
explicitly reviewed client-safe types; it does not import backend services or
database models.
