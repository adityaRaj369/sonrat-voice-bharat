# Sonrat deployment handoff

The original backend Cloud Deploy profile listed three Cloud Run manifests in one target. Cloud Deploy Cloud Run targets render one service per rollout, so that configuration failed with `expected singular node for cloud run manifest but was 3`.

Deployment units are now separated:

- `deploy/skaffold.yaml` — API only
- `deploy/skaffold-worker.yaml` — worker only
- `deploy/skaffold-voice-runtime.yaml` — voice runtime only

Each unit has its own QA and production profile and must be connected to its own Cloud Deploy pipeline/targets. The existing application manifests and runtime behavior are unchanged.

Required Cloud Deploy topology:

| Unit | QA target | Production target |
|---|---|---|
| API | `sonrat-backend-qa` | `sonrat-backend-production` |
| Worker | `sonrat-worker-qa` | `sonrat-worker-production` |
| Voice runtime | `sonrat-voice-runtime-qa` | `sonrat-voice-runtime-production` |

Use immutable image digests and require approval before QA rollout. Promote the same tested release to production only after QA verification.
