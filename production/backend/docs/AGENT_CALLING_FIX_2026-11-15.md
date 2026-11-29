# Agent and calling release — 15 November 2026

Status: local implementation and regression checks complete for the changes below; NOT deployed. The caller-reported current production silence remains unverified and unresolved until live GCP access is restored. Do not label this release production verified.

## Evidence and implemented changes

- Last authenticated production DB inspection: sales snapshot `41ff3710-6ee9-457d-8d57-aaa71c6f499b` allowed only `en,hi`, despite the six-language greeting. Prompt generation now normalizes legacy snapshots consistently with the bootstrap response. Explicit language names include native forms of all six languages. The runtime stores caller preference, and message persistence carries that preference for reconnection. No synthetic complete user turns are injected to force a language change.
- Published drafts remain published during draft edits (both full saves and section updates). The active immutable version changes only on publish. Bound numbers and live calls prevent archiving.
- Multiple capabilities combine allowed tools while respecting explicit toggles. Mixed service/sales capabilities support both call directions. Routing uses published agents from an explicit same-organisation allowlist, keeps the existing AI/audio session, updates the call's active version with an optimistic guard, records routing history, bounds handoffs and retains the root directory on reconnection. Successful routing changes business identity but preserves platform safety and language.
- Agent text preview now makes a real Gemini text request. It declares that no live actions execute in preview. Provider errors fail visibly rather than returning a fabricated acknowledgement.
- Tickets retain call/customer links and idempotency. The prompt collects the caller's issue, relevant reference, timing, impact and requested resolution, preserving unknowns rather than inventing missing facts. Order confirmation/cancellation now claim the current state transactionally before changing stock, preventing duplicate stock changes from concurrent requests. Checkout confirmation and required customer details remain enforced.
- Sales guidance distinguishes explicit interest, rejection, callback and confirmed appointments from language selection or a generic yes. Existing tool and summary regression tests cover disposition behavior.
- Redis admission uses expiring individual sorted-set leases rather than a counter that can survive expired tokens. Separate v2 keys avoid interpreting existing counters as sorted sets. Organisation settings accept up to 1000, but existing limits are not automatically raised. Deployment helper supports an explicit 1–125 voice max-instances setting with concurrency 8; default remains 10 pending verified capacity.
- Read-only `/api/v1/voicelink/capacity` reports only the authenticated tenant's organisation limit and provider `channel_count` when supplied. It never provisions or purchases channels. Provisioning currently requests one channel; that is a code finding, not proof of today's live carrier allocation.
- Frontend changes: multi-capability selector, published specialist selection, Bhojpuri option, combined tool choices/review, correct nested purpose labels/filter/sort, complete list pagination, organisation-scoped list keys, consistent list invalidation, and saving unsaved configuration before document mutations. The sibling frontend is read-only in this session; its exact patch is saved at `deploy/frontend-agents-fix/agents-ui.patch` and applied to a writable source copy for verification.

## Verification

- API: 86 tests passed across 16 files.
- Shared: 36 tests passed across 7 files.
- Voice runtime: 42 tests passed across 10 files, including 100 simultaneously created isolated MOCK AI sessions and independent teardown. This is not a carrier, Gemini quota or audio load benchmark.
- Worker: 29 tests passed across 5 files.
- Shared/API/worker/voice TypeScript checks and production deployment configuration guard passed.
- Changed frontend module and its dependency graph pass TypeScript checking. The full frontend typecheck exceeded the available Node heap; a full Next production build and browser flow checks remain required.
- Frontend patch applies cleanly to the current sibling source.
- Actual Redis integration could not run: the sandbox rejects binding the test Unix socket. Lease regression tests use simulated expiry. Production Lua and Redis compatibility still require staging verification.

## Production access blocker and remaining release gates

The local CLI account is available from an isolated writable configuration, but token refresh fails resolving `oauth2.googleapis.com`. Native browser control was removed from the active tools. Therefore no new revision, secret change, carrier allocation change, restart or traffic promotion has occurred in this implementation turn. A paused local edit does not itself modify a running Cloud Run revision; the current production failure needs logs.

1. Restore authorised GCP network or browser access. Run `python3 scripts/diagnose-production-calling.py` to inspect exact serving revisions, secret binding names and recent sanitized voice failures. Never print secret contents.
2. Diagnose today's silent call against the actual serving runtime/provider logs. Inspect Gemini authentication/model/quota errors, Redis ownership, VoiceLink media callbacks and carrier allocation. `/capacity` becomes available only after the new API deploys. Existing known limits were organisation=10 and voice=8 streams × 10 max instances; neither proves real call capacity.
3. Build backend from source with `deploy/cloudbuild-calling-verified.yaml` in `sonrat-qa`. Build the frontend using its patched source plus matching `shared/src` and `cloudbuild.agents-verified.yaml` with the canonical production API proxy. Do not use the frontend's old default QA proxy.
4. Stage exact digest revisions with `scripts/deploy-calling-release.py`. Use its tagged URL for probes; preserve serving traffic. Verify the staged API/runtime pair both use matching new code before exercising routing. Re-run `scripts/verify-calling-tools.py` using its isolated test organisation.
5. Verify two overlapping carrier calls on the same DID, six-language multi-turn speech, language retention on agent changes, complete ticket creation, catalog/cart/consent/checkout, and sales report outcomes. Verify every changed agent UI control with real API responses. Do not send customer campaigns or buy carrier channels as a diagnostic shortcut.
6. Configure published inbound agents with both support and orders capabilities (or eligible published specialists) when the organisation wants both workflows; support-only agents intentionally cannot place orders. Verify organisation feature permissions and inventory. Do not silently overwrite tenant configuration.
7. Scale only after provider channel allocation, Gemini concurrency quota, GCP regional quota, database connections and sustained real audio load are verified. Channel upgrades may require the owner to complete a paid provider action. No 100/1000-call capacity claim is justified by mock sessions.
8. Promote exact tested digests explicitly, verify serving traffic and first audio, retain rollback revisions and monitoring. Reconcile source control once repository write access is available.
