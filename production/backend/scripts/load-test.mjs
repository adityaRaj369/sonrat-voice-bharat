#!/usr/bin/env node

/**
 * Safe HTTP load harness for local/staging Sonrat services.
 *
 * This intentionally does not create calls, send WhatsApp messages, or open
 * carrier sessions by default. Use an explicit path and LOAD_TEST_ALLOW_REMOTE=1
 * only against a controlled staging environment.
 */

const args = new Map();
for (let i = 2; i < process.argv.length; i += 1) {
  const value = process.argv[i];
  if (!value.startsWith("--")) continue;
  const [key, inline] = value.slice(2).split("=", 2);
  const next = inline ?? process.argv[i + 1];
  if (inline == null && next && !next.startsWith("--")) i += 1;
  args.set(key, next ?? "true");
}

const target = new URL(args.get("url") ?? process.env.LOAD_TEST_URL ?? "http://127.0.0.1:4000");
const path = args.get("path") ?? process.env.LOAD_TEST_PATH ?? "/health";
const concurrency = positiveInt(args.get("concurrency") ?? process.env.LOAD_TEST_CONCURRENCY, 2);
const durationSeconds = positiveInt(args.get("duration") ?? process.env.LOAD_TEST_DURATION_SECONDS, 10);
const rps = positiveInt(args.get("rps") ?? process.env.LOAD_TEST_RPS, 0);
const bearer = args.get("bearer") ?? process.env.LOAD_TEST_BEARER_TOKEN;
const cookie = args.get("cookie") ?? process.env.LOAD_TEST_COOKIE;
const organizationId = args.get("organization") ?? process.env.LOAD_TEST_ORGANIZATION_ID;
const allowRemote = process.env.LOAD_TEST_ALLOW_REMOTE === "1";

function positiveInt(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

if (!allowRemote && !["localhost", "127.0.0.1", "::1"].includes(target.hostname)) {
  throw new Error("Refusing remote load test. Set LOAD_TEST_ALLOW_REMOTE=1 for controlled staging only.");
}
if (target.hostname.includes("app.sonrat.com") || target.hostname.includes("sonrat.com")) {
  throw new Error("Refusing to load-test a production Sonrat hostname.");
}

const url = new URL(path, target);
const headers = { accept: "application/json" };
if (bearer) headers.authorization = `Bearer ${bearer}`;
if (cookie) headers.cookie = cookie;
if (organizationId) headers["x-organization-id"] = organizationId;

const endAt = Date.now() + durationSeconds * 1000;
const samples = [];
const failures = [];
let completed = 0;
let started = 0;
let failureStreak = 0;
let aborted = false;
const maxFailures = positiveInt(process.env.LOAD_TEST_MAX_FAILURES, 50);

async function oneRequest() {
  if (aborted) return;
  const startedAt = performance.now();
  started += 1;
  try {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
    const elapsed = performance.now() - startedAt;
    samples.push(elapsed);
    completed += 1;
    if (!response.ok) {
      failures.push({ status: response.status, elapsed });
      failureStreak += 1;
    } else {
      failureStreak = 0;
    }
  } catch (error) {
    failures.push({ error: error instanceof Error ? error.message : String(error) });
    failureStreak += 1;
  }
  if (failureStreak >= maxFailures) aborted = true;
}

async function worker() {
  while (!aborted && Date.now() < endAt) {
    await oneRequest();
    if (rps > 0) await new Promise((resolve) => setTimeout(resolve, Math.ceil(1000 / rps)));
  }
}

console.log(JSON.stringify({ target: url.toString(), concurrency, durationSeconds, rps: rps || "unlimited" }));
await Promise.all(Array.from({ length: concurrency }, () => worker()));

samples.sort((a, b) => a - b);
const percentile = (p) => samples.length ? samples[Math.min(samples.length - 1, Math.floor(samples.length * p))] : null;
const report = {
  started,
  completed,
  failed: failures.length,
  aborted,
  errorRate: started ? Number((failures.length / started).toFixed(4)) : 0,
  requestsPerSecond: Number((completed / durationSeconds).toFixed(2)),
  latencyMs: {
    p50: round(percentile(0.5)),
    p95: round(percentile(0.95)),
    p99: round(percentile(0.99)),
    max: round(samples.at(-1) ?? null),
  },
  failureExamples: failures.slice(0, 10),
};
console.log(JSON.stringify(report, null, 2));

if (failures.length > 0) process.exitCode = 1;

function round(value) {
  return value == null ? null : Number(value.toFixed(2));
}
