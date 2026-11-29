# Production calling repair — 2026-11-14

## Verified result

- The real VoiceLink outbound demo call `ec26c3ce-5ece-4986-ba50-9d7f7d899ce9` completed with no failure, duration 157 seconds, and a saved recording. Its campaign contact completed after one attempt.
- Production WebSocket tests returned non-silent Gemini audio for inbound, reversed caller/DID inbound, and outbound sales sessions. Each test received 15 frames / 2,400 bytes.
- API readiness verified database and Redis connectivity. Worker logs verified completed Pub/Sub jobs.
- Signed callback ping returned pong; an unsigned callback was rejected with 401.
- A recording upload through the staged API was verified in `gs://sonrat-prod-assets` before promotion.

## Confirmed causes and changes

1. The old gateway discarded one phone-number endpoint and could submit the customer number as both inbound DID candidates. Preserve both carrier endpoints and resolve the external caller against the assigned number, including reconnects.
2. Updating the service template image did not change the immutable revision receiving traffic. Inspecting that revision showed the old digest. New named revisions were created, tested through tagged URLs, and explicitly promoted.
3. The background Pub/Sub worker was deployed with request-based CPU and could scale to zero. Configure continuous CPU and a minimum warm instance.
4. The worker lacked API/voice URL bindings. Restore the bindings and prefer the internal API base URL in worker code.
5. Prisma connection errors contain an `Invalid ... invocation` prefix and were classified as permanent validation failures. Recognize transient connection/timeout/contention errors before the generic validation pattern.
6. The sole demo contact was stranded in INITIATING with an old completed call. After checking callability, ownership of the test number, claim age, and absence of active calls, recover the claim and enqueue the existing campaign. The resulting real call completed successfully.
7. Provider ping callbacks were not accepted. Handle authenticated pings without requiring a call ID or database work.
8. Production storage secrets pointed to QA, while the API lacked storage bindings and therefore defaulted to ephemeral local storage. Point the production secrets to the existing production bucket/project and bind the storage settings. Existing bucket IAM already granted the runtime object access; no new IAM grant was needed.
9. Opaque non-UUID provider IDs could cause PostgreSQL UUID conversion errors. Only compare valid local UUIDs against Call.id; always retain provider-ID lookup.

## Serving revisions (100% traffic each)

| Service | Revision | Image digest |
| --- | --- | --- |
| API | sonrat-api-callfix-20261114-1615 | sha256:2e432b527407109f1bfcaff24b970e98f7e1ef7607380e882db3c5a44d782804 |
| Voice | sonrat-voice-runtime-inboundfix-20261114-1525 | sha256:12d2a8c2a78909fc0499ae5ad779e5ee014febde10cf2792b43e7b593338e0e6 |
| Worker | sonrat-worker-callfix-20261114-1615 | sha256:0aef789b06d5260095401cdf1b53993cdea9ab71833ce3cbda3865cdca893c3f |

Cloud Build IDs: voice `2f77c741-0680-4d57-9fd6-bf5b4b0438c5`; API/worker `c30d1c30-bdb1-4780-87c4-d5e4838c529e`.

The emergency images overlay the tested compiled calling files onto the existing immutable deployed images. Production manifests now pin the verified digests. Source changes remain in the working tree and must be included in the next normal Git/CI release to avoid restoring the old implementation.

## Scope and remaining limitation

Reviewed calling-critical service revisions, traffic, image contents, secret bindings and flags, internal URLs, service accounts, VPC egress/connector settings, worker CPU/scaling, database/Redis readiness, Pub/Sub processing, carrier route repair, authenticated WebSockets, Gemini audio, callback authentication, and recording storage.

Local API, voice-runtime, and worker suites passed (68 + 24 + 18 tests); TypeScript builds and diff checks passed. These checks do not constitute an exhaustive audit of every GCP resource or every product feature.

Live human transfer is not implemented by the current VoiceLink handoff adapter. A real call requested this action and received the existing explicit unsupported-operation error; this remains a separate limitation. No transfer destination or carrier transfer capability was invented or enabled.

A physical PSTN inbound call was not completed as part of this verification; the deployed inbound media path was tested directly using the production assigned number and signed WebSocket endpoint.

## Follow-up: immediate opening and deployment safety

- VoiceLink media starts now play a bundled, verified language-choice recording before any API, Redis, database or Gemini connection. Six recordings cover English, Hindi, Bhojpuri, Kannada, Tamil and Bengali. Initial silence is trimmed; the runtime fails startup if the required assets are missing.
- Dashboard inbound defaults are cached through an authenticated internal endpoint; outbound leads carry their published language. Unsupported prepared languages retain the normal live opening.
- The exact spoken question is seeded as assistant history with turnComplete=false, so Gemini waits for the caller rather than repeating the introduction. The greeting is retained in the transcript and recording.
- Caller language choices override defaults for the call. Transcript script, English product names and acknowledgements no longer trigger automatic language changes.
- Sales disposition is explicit and validated. A bare yes or a missing status cannot become an interested lead; merely mentioning a meeting cannot become an appointment booking.
- Delayed Pub/Sub jobs remain unacknowledged until durable republishing succeeds; shutdown or publish failure leaves the original delivery available for retry.
- Source manifests use Skaffold artifact aliases, while releases use immutable digests. Build tags expand for manual builds too. Docker builds exclude incremental metadata so verification output cannot cause missing compiled files in fresh images. Worker tests are included in CI.
- Production revision checks must inspect the actual serving revision imageDigest. Stage on a verification tag and explicitly promote the tested named revision.

The earlier confirmed real call answered at 16:24:37.181 UTC, opened media at 16:24:37.207, connected Gemini at 16:24:39.889, and first returned audio at 16:24:41.149. This establishes about four seconds of application startup on that call, not proof of the full reported twelve-second delay. The prepared opening removes that startup from first speech; actual handset pickup latency remains a carrier-level measurement.

## Final production verification

All production traffic now serves the fresh source builds recorded in `PRODUCTION_CALLING_RELEASE_2026-11-14.json` (API/worker build `34c67de7-8a9e-4c10-b105-d7eb9c07c5a8`, final voice build `f23c2c0c-2a65-4a4c-a328-c00138fb9eae`). Actual serving revision digests, warm minimums and continuous CPU were verified.

Canonical production media tests: inbound 67ms, reversed inbound 68ms, outbound campaign context 75ms to first audible speech from media start. All reached active Gemini sessions and had one opening question. Spoken English and Hindi follow-up tests each produced one opening question and one live response; the runtime retained the chosen language. Six language recordings and all supported carrier codecs passed asset tests. CI passed 175 tests.

Real tool calls against an isolated, unassigned tenant in the production database verified ticket creation and idempotency, rejection of an order without consent, order confirmation, cancellation with stock restoration, and persisted interested/not-interested/callback outcomes. The tenant had no carrier or WhatsApp account; fixtures were soft-hidden and orders cancelled. Production GCS recording objects were verified (454722 and 338406 bytes), and the newly deployed worker completed actual Pub/Sub jobs. Signed provider ping and internal session authentication passed.

Cloud Monitoring policy `9114085854507124723` is enabled for slow openings and startup/unexpected AI closure failures. It opens incidents in the console; no external notification channels were added. Source definitions are under `deploy/monitoring`.

Future source deployments explicitly move traffic to the latest revision and retain Skaffold image aliases. `scripts/verify-calling-deploy-config.mjs` now guards warm instances, continuous CPU, required Secret Manager bindings and traffic/image substitution in CI. Manual releases use `scripts/deploy-calling-release.py` to stage and verify immutable named revisions before promotion.

Repository synchronization remains outstanding: the connected GitHub app returns 404 for `Sonrat-Ai/sonrat-backend`, and this workspace exposes `.git` as read-only. The updated local source has not been committed or pushed. Commit these changes before starting a deployment from the old GitHub branch. Physical handset pickup timing still requires a PSTN call test; reported media timings do not claim to measure the handset itself.
