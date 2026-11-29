# Sonrat Client

## Mobile application

The authenticated client is now an installable mobile-first PWA that preserves the existing forms, permissions, and API layer. See [docs/MOBILE_APP.md](docs/MOBILE_APP.md) for installation, coverage, architecture, and verification details.

This folder is the independent Sonrat web client.

It contains the Next.js dashboard and frontend-safe shared contracts/UI packages.
It does not contain database access, provider credentials, backend services, or server secrets.

The client communicates with Sonrat through the configured HTTPS API base URL.
