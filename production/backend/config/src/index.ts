import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";

function tryLoadEnv(): void {
  // Local test runners may provide a fully isolated environment (for example,
  // a local Redis instance) and must not be overwritten by .env.local.
  if (process.env.SONRAT_SKIP_ENV_FILE === "1") return;
  if (typeof process.loadEnvFile !== "function") return;
  try {
    let dir = process.cwd();
    for (let i = 0; i < 5; i++) {
      const local = join(dir, ".env.local");
      const p =
        process.env.NODE_ENV !== "production" && existsSync(local)
          ? local
          : join(dir, ".env");
      if (existsSync(p)) {
        process.loadEnvFile(p);
        // Local provider credentials stay in a gitignored file. Production
        // receives the same variables from GCP Secret Manager instead.
        const localProviderEnv = join(dir, ".env.voicelink.local");
        if (
          process.env.NODE_ENV !== "production" &&
          existsSync(localProviderEnv)
        )
          process.loadEnvFile(localProviderEnv);
        break;
      }
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  } catch {
    // Ignore error if already loaded or unavailable
  }
}

const booleanish = z.union([z.boolean(), z.string()]).transform((v) => {
  if (typeof v === "boolean") return v;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
});

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DEPLOY_ENV: z
    .enum(["development", "qa", "production"])
    .default("development"),
  DATABASE_URL: z.string().min(1),
  DATABASE_CONNECTION_LIMIT: z.coerce
    .number()
    .int()
    .min(1)
    .max(200)
    .default(20),
  DATABASE_POOL_TIMEOUT_SECONDS: z.coerce
    .number()
    .int()
    .min(1)
    .max(120)
    .default(15),
  REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
  QUEUE_MODE: z.enum(["pubsub", "bullmq"]).default("pubsub"),
  GCP_PROJECT_ID: z.string().optional(),
  PUBSUB_JOBS_TOPIC: z.string().default("sonrat-jobs"),
  PUBSUB_WORKER_SUBSCRIPTION: z.string().default("sonrat-worker"),
  // Redis is required for production live-call ownership. QA/local may opt
  // into an in-process registry explicitly when no shared Redis is available.
  VOICE_SESSION_REGISTRY_MODE: z.enum(["redis", "noop"]).default("redis"),

  AUTH_SECRET: z.string().min(32),
  // Separate service-to-service credential. Never reuse the session-signing key.
  INTERNAL_SERVICE_TOKEN: z.string().min(32).optional(),
  AUTH_COOKIE_NAME: z.string().default("sonrat_session"),
  AUTH_SESSION_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(60 * 60 * 24 * 7),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_OAUTH_REDIRECT_URL: z.string().url().optional(),
  EMAIL_PROVIDER: z.enum(["none", "resend"]).default("none"),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  AUTH_REQUIRE_EMAIL_VERIFICATION: booleanish.default(false),

  PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  API_BASE_URL: z.string().url().default("http://localhost:4000"),
  // Server-to-server traffic must never leave through the public tunnel.
  // The public API URL is reserved for browser/provider callbacks.
  API_INTERNAL_BASE_URL: z.string().url().default("http://127.0.0.1:4000"),
  VOICE_RUNTIME_URL: z.string().url().default("http://localhost:4100"),
  // Cloud Run may need a few seconds to wake the voice runtime before its
  // health endpoint responds. Keep this bounded, but do not fail a campaign
  // preflight because of an overly aggressive cold-start timeout.
  VOICE_RUNTIME_READY_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(2000)
    .max(15000)
    .default(7000),
  API_PORT: z.coerce.number().int().default(4000),
  VOICE_RUNTIME_PORT: z.coerce.number().int().default(4100),
  VOICE_RUNTIME_INSTANCE_ID: z.string().min(1).optional(),
  VOICE_SESSION_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(15)
    .max(300)
    .default(45),
  VOICE_SESSION_HEARTBEAT_SECONDS: z.coerce
    .number()
    .int()
    .min(5)
    .max(120)
    .default(15),

  AI_PROVIDER: z.enum(["gemini", "mock"]).default("mock"),
  TELEPHONY_PROVIDER: z.enum(["voicelink", "mock"]).default("mock"),
  DEFAULT_ORG_TELEPHONY_PROVIDER: z
    .enum(["voicelink", "mock"])
    .default("voicelink"),
  STORAGE_PROVIDER: z.enum(["gcs", "s3", "local", "mock"]).default("local"),

  MOCK_TELEPHONY: booleanish.default(true),
  VOICELINK_ENABLED: booleanish.default(false),
  VOICELINK_CALLING_ENABLED: booleanish.default(false),
  VOICELINK_USERNAME: z.string().min(1).optional(),
  VOICELINK_PASSWORD: z.string().min(1).optional(),
  VOICELINK_CALLBACK_SECRET: z.string().min(32).optional(),
  VOICELINK_PUBLIC_VOICE_URL: z.string().url().optional(),
  VOICELINK_PUBLIC_API_URL: z.string().url().optional(),
  VOICELINK_API_BASE_URL: z
    .string()
    .url()
    .default("https://app.voicelink.co.in/api/v1"),
  VOICELINK_CALL_RECORDING: booleanish.default(true),
  VOICELINK_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(60000)
    .default(15000),
  // Commercial capacity changes are disabled by default. Enabling automatic
  // purchases requires both a channel limit and a rupee cap, preventing a
  // transient subscription event from creating unbounded provider spend.
  VOICELINK_AUTO_PURCHASE_CHANNELS: booleanish.default(false),
  VOICELINK_AUTO_PURCHASE_MAX_CHANNELS: z.coerce
    .number()
    .int()
    .min(0)
    .max(10_000)
    .default(0),
  VOICELINK_AUTO_PURCHASE_MAX_INR: z.coerce
    .number()
    .min(0)
    .max(10_000_000)
    .default(0),
  VOICELINK_CHANNEL_PURCHASE_MONTHS: z.coerce
    .number()
    .int()
    .min(1)
    .max(36)
    .default(1),
  VOICELINK_WARM_CHANNEL_BUFFER: z.coerce
    .number()
    .int()
    .min(0)
    .max(10_000)
    .default(2),
  VOICELINK_AUTO_REPAIR_CAPACITY_DRIFT: booleanish.default(false),
  // VoiceLink keeps the media socket open while Sonrat resolves the tenant,
  // call, agent version, prompt, and live session configuration. This must be
  // longer than a cold Neon/API request, but remain below the carrier's
  // 45-second media-start deadline.
  VOICE_BOOTSTRAP_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(5000)
    .max(40000)
    .default(30000),
  VOICE_TOOL_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(8000)
    .max(30000)
    .default(20000),
  MOCK_AI: booleanish.default(true),
  DEMO_MODE: booleanish.default(true),

  GEMINI_API_KEY: z.string().optional(),
  // Gemini 3.8 Live is the current stable native-audio Live API model.
  // Do not use the non-existent `*-native-audio-latest` alias here.
  GEMINI_LIVE_MODEL: z.string().default("gemini-3.8-live"),
  // Live quotas are model-specific. If the preferred model rejects a new
  // session because its quota/capacity is exhausted, try these supported live
  // models before failing the carrier call.
  GEMINI_LIVE_FALLBACK_MODELS: z
    .string()
    .default("gemini-3.1-flash-live-preview"),
  // Keep the default on a currently supported low-latency text model. Deployments
  // may override this explicitly, and the WhatsApp worker also has a bounded
  // compatibility fallback for an older configured model.
  GEMINI_TEXT_MODEL: z.string().default("gemini-3.8-flash"),
  // 3.8 is kept as the preferred model, but provider capacity can return a
  // transient 503. Keep fast, supported fallbacks so customer messages do
  // not fall through to a misleading generic reply.
  GEMINI_TEXT_FALLBACK_MODELS: z
    .string()
    .default("gemini-3.5-flash-lite,gemini-3.1-flash-lite"),
  GEMINI_TEXT_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(2000)
    .max(30000)
    .default(7500),

  OBJECT_STORAGE_BUCKET: z.string().optional(),
  GCS_PROJECT_ID: z.string().optional(),
  OBJECT_STORAGE_REGION: z.string().optional(),
  OBJECT_STORAGE_ACCESS_KEY: z.string().optional(),
  OBJECT_STORAGE_SECRET_KEY: z.string().optional(),
  OBJECT_STORAGE_ENDPOINT: z.string().optional(),
  LOCAL_STORAGE_PATH: z.string().default("./uploads"),

  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),

  WHATSAPP_APP_SECRET: z.string().min(16).optional(),
  WHATSAPP_GRAPH_API_VERSION: z
    .string()
    .regex(/^v\d+\.\d+$/)
    .default("v22.0"),
  WHATSAPP_ORDER_UPDATE_TEMPLATE: z.string().max(100).optional(),
  WHATSAPP_TICKET_UPDATE_TEMPLATE: z.string().max(100).optional(),
  WHATSAPP_GENERIC_TEMPLATE: z.string().max(100).optional(),

  CASHFREE_APP_ID: z.string().trim().min(1).optional(),
  CASHFREE_SECRET_KEY: z.string().trim().min(1).optional(),
  CASHFREE_API_VERSION: z.string().trim().default("2025-01-01"),
  CASHFREE_ENV: z.enum(["sandbox", "production"]).default("sandbox"),
  CASHFREE_RETURN_URL: z.string().url().optional(),
  CASHFREE_AUTH_AMOUNT_INR: z.coerce.number().min(1).max(100).default(1),
  // During production sandbox validation, enforce payment-first onboarding
  // only for explicitly listed test organisations. Empty means no production
  // tenant is gated until live rollout is approved.
  CASHFREE_ONBOARDING_ORGANIZATION_IDS: z.string().default(""),

  MAX_UPLOAD_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(10 * 1024 * 1024),
  MAX_IMPORT_ROWS: z.coerce.number().int().positive().default(100_000),
  DEFAULT_ORG_MAX_CONCURRENT_CALLS: z.coerce
    .number()
    .int()
    .positive()
    .default(10),
  // Worker replicas can scale horizontally; keep this per-process knob
  // separate from each organisation's live-call admission limit.
  CALL_WORKER_CONCURRENCY: z.coerce
    .number()
    .int()
    .positive()
    .max(500)
    .default(10),
  WHATSAPP_WORKER_CONCURRENCY: z.coerce
    .number()
    .int()
    .positive()
    .max(500)
    .default(50),
  // Keep the transactional-outbox safety net inexpensive when the queue is
  // idle. High-frequency polling is not needed because enqueue paths already
  // create jobs immediately; this interval only covers recovery after a
  // restart or a missed enqueue.
  OUTBOX_POLL_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(30_000)
    .default(30_000),
});

export type AppConfig = z.infer<typeof envSchema>;

let cached: AppConfig | null = null;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  if (cached && process.env.NODE_ENV !== "test") return cached;

  if (
    env === process.env &&
    (process.env.NODE_ENV !== "production" || !process.env.DATABASE_URL)
  ) {
    tryLoadEnv();
  }

  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid configuration:\n${formatted}`);
  }

  const config = parsed.data;

  if (
    config.TELEPHONY_PROVIDER === "voicelink" &&
    !config.VOICELINK_CALLING_ENABLED
  )
    throw new Error(
      "TELEPHONY_PROVIDER=voicelink requires VOICELINK_CALLING_ENABLED=true",
    );
  if (config.VOICELINK_CALLING_ENABLED && config.MOCK_TELEPHONY)
    throw new Error(
      "VoiceLink live calling cannot be enabled with MOCK_TELEPHONY",
    );

  if (
    config.VOICELINK_CALLING_ENABLED &&
    (!config.VOICELINK_ENABLED ||
      !config.VOICELINK_CALLBACK_SECRET ||
      !config.VOICELINK_PUBLIC_VOICE_URL?.startsWith("https://") ||
      !config.VOICELINK_PUBLIC_API_URL?.startsWith("https://"))
  ) {
    throw new Error(
      "VoiceLink calling requires enabled integration, a callback secret and public HTTPS voice/API URLs",
    );
  }

  if (
    config.VOICELINK_ENABLED &&
    (!config.VOICELINK_USERNAME || !config.VOICELINK_PASSWORD)
  ) {
    throw new Error(
      "VoiceLink requires the Sonrat reseller username and password",
    );
  }

  if (config.NODE_ENV === "production") {
    if (config.MOCK_AI || config.MOCK_TELEPHONY || config.DEMO_MODE) {
      throw new Error(
        "Production cannot run with MOCK_AI, MOCK_TELEPHONY, or DEMO_MODE enabled",
      );
    }
    if (config.AI_PROVIDER === "gemini" && !config.GEMINI_API_KEY) {
      throw new Error("GEMINI_API_KEY is required when AI_PROVIDER=gemini");
    }
    if (!config.INTERNAL_SERVICE_TOKEN) {
      throw new Error("INTERNAL_SERVICE_TOKEN is required in production");
    }
    if (
      config.VOICELINK_CALLING_ENABLED &&
      /localhost|127\.0\.0\.1/.test(config.REDIS_URL)
    ) {
      throw new Error(
        "Live production calling requires a managed/shared Redis URL, not localhost",
      );
    }
    if (
      config.VOICELINK_CALLING_ENABLED &&
      config.VOICE_SESSION_REGISTRY_MODE !== "redis"
    ) {
      throw new Error(
        "Production live calling requires VOICE_SESSION_REGISTRY_MODE=redis",
      );
    }
    if (
      config.STORAGE_PROVIDER === "gcs" &&
      (!config.OBJECT_STORAGE_BUCKET || !config.GCS_PROJECT_ID)
    ) {
      throw new Error(
        "GCS production storage requires OBJECT_STORAGE_BUCKET and GCS_PROJECT_ID",
      );
    }
    const corsOrigins = config.CORS_ORIGINS.split(",")
      .map((origin) => origin.trim())
      .filter(Boolean);
    if (
      corsOrigins.includes("*") ||
      corsOrigins.some((origin) => !origin.startsWith("https://"))
    ) {
      throw new Error(
        "Production CORS_ORIGINS must contain only explicit HTTPS origins",
      );
    }
    if (
      config.AUTH_REQUIRE_EMAIL_VERIFICATION &&
      (!config.RESEND_API_KEY ||
        !config.EMAIL_FROM ||
        config.EMAIL_PROVIDER !== "resend")
    ) {
      throw new Error(
        "Email verification requires EMAIL_PROVIDER=resend, RESEND_API_KEY, and EMAIL_FROM",
      );
    }
  }

  cached = config;
  return config;
}

export function resetConfigCache(): void {
  cached = null;
}

export function getConfig(): AppConfig {
  return loadConfig();
}
