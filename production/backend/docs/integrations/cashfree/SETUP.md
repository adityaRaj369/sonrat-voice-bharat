# Cashfree sandbox subscription onboarding

Sonrat requires a verified Cashfree subscription authorization before telecom
KYC starts. The refundable authorization is not treated as the first paid
subscription charge. Browser checkout results never activate service.

## Sandbox configuration

Set these in the QA/local environment only:

- `CASHFREE_APP_ID`
- `CASHFREE_SECRET_KEY`
- `CASHFREE_API_VERSION=2025-01-01`
- `CASHFREE_ENV=sandbox`
- `CASHFREE_RETURN_URL=http://localhost:3000/calls?payment=return` for local testing
- `CASHFREE_AUTH_AMOUNT_INR=1`
- `CASHFREE_ONBOARDING_ORGANIZATION_IDS=<test-organization-uuid>`

For sandbox validation on a production deployment, keep `CASHFREE_ENV=sandbox`
and allowlist only the dedicated test organisation. Existing production
organisations are never payment-gated by an empty or unrelated allowlist.

Webhook URL:

`https://<qa-api-host>/webhooks/cashfree`

Subscribe to subscription authorization/status and subscription payment events.
The handler verifies `x-webhook-timestamp` and `x-webhook-signature` against the
raw body, and records a deterministic event ID to reject duplicates.

## State order

`PAYMENT_REQUIRED -> PAYMENT_PENDING -> PAYMENT_AUTHORIZED -> KYC -> ACTIVE`

Cashfree authorization unlocks KYC. A successful recurring `CHARGE` event marks
the subscription active and triggers capacity reconciliation. Production must
use separate live credentials and an HTTPS production return URL.
