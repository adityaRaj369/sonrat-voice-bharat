import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

// These requirements prevent the deployment regressions observed on 2026-11-14.
for (const service of ['api', 'worker', 'voice-runtime']) {
  const yaml = readFileSync(new URL(`../deploy/cloudrun/production/${service}.yaml`, import.meta.url), 'utf8');
  const expectedMin = service === 'api' ? '0' : '1';
  const minInstancePattern = service === 'worker'
    ? new RegExp(`metadata:\\s*\\n\\s*name: sonrat-worker\\s*\\n\\s*annotations:\\s*\\n\\s*run\\.googleapis\\.com/minScale:\\s*"${expectedMin}"`)
    : new RegExp(`autoscaling\\.knative\\.dev/minScale:\\s*"${expectedMin}"`);
  assert.match(yaml, minInstancePattern, `${service}: enforce the cost policy minimum`);
  if (service === 'worker') {
    assert.doesNotMatch(yaml, /autoscaling\.knative\.dev\/minScale/, 'worker: do not keep retired revisions warm');
  }
  if (service === 'api') {
    assert.doesNotMatch(yaml, /run\.googleapis\.com\/cpu-throttling:\s*"false"/, 'api: use request-based billing');
  } else {
    assert.match(yaml, /run\.googleapis\.com\/cpu-throttling:\s*"false"/, `${service}: background work needs continuous CPU`);
  }
  assert.match(yaml, new RegExp(`image: asia-south1-docker\\.pkg\\.dev/sonrat-qa/sonrat-qa/sonrat-${service}\\s*\\n`), `${service}: retain the Skaffold artifact alias so future releases replace the image`);
  assert.match(yaml, /traffic:\s*\n\s*- latestRevision:\s*true\s*\n\s*percent:\s*100/, `${service}: declarative releases must move traffic to the new revision`);
  const required = service === 'api'
    ? ['VOICE_RUNTIME_URL', 'STORAGE_PROVIDER', 'GCS_PROJECT_ID', 'OBJECT_STORAGE_BUCKET']
    : service === 'worker' ? ['VOICE_RUNTIME_URL', 'API_INTERNAL_BASE_URL', 'API_BASE_URL']
    : ['GEMINI_LIVE_MODEL', 'API_INTERNAL_BASE_URL'];
  for (const variable of required) {
    assert.match(yaml, new RegExp(`- name: ${variable}\\s*\\n\\s*valueFrom: \\{secretKeyRef: \\{name: ${variable}, key: latest\\}\\}`), `${service}: bind ${variable} from this project's Secret Manager`);
  }
}
console.log('Production calling deployment requirements passed');
