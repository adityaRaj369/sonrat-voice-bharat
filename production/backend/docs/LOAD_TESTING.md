# Sonrat load testing

The repository now includes a safe HTTP harness at `scripts/load-test.mjs`.
It does not place real calls or send WhatsApp messages by default.

## Start safely

```bash
pnpm load:test
```

This tests the local API health endpoint with two concurrent workers for ten
seconds. Increase gradually:

```bash
pnpm load:test -- --concurrency 10 --duration 30
pnpm load:test -- --concurrency 100 --duration 60
```

The output includes request rate, error rate, and p50/p95/p99 latency.

## Controlled staging API test

Use a non-production environment and an isolated test organization:

```bash
LOAD_TEST_ALLOW_REMOTE=1 \
LOAD_TEST_URL=https://staging-api.example.com \
LOAD_TEST_PATH=/health \
pnpm load:test -- --concurrency 25 --duration 60
```

The harness refuses production Sonrat hostnames and refuses remote targets
unless `LOAD_TEST_ALLOW_REMOTE=1` is explicitly set.

## Required test sequence

1. Health endpoint: 2, 10, 100 concurrent requests.
2. Authenticated read-only API endpoints with synthetic organization data.
3. Queue/worker tests with synthetic call jobs.
4. Voice WebSocket tests using a provider simulator, never real customer DIDs.
5. WhatsApp webhook replay tests using captured, redacted Meta payloads.
6. Only after those pass, controlled staging call tests with a test DID.

Do not use a real customer number, production token, production database, or
production WhatsApp connection in a load test.
