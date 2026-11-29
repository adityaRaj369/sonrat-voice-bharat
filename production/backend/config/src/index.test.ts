import { describe, expect, it } from "vitest";
import { loadConfig, resetConfigCache } from "./index.js";

describe("loadConfig", () => {
  it("requires complete live callback configuration and rejects mixed mock/live calling", () => {
    const env = { NODE_ENV: "test", DATABASE_URL: "postgresql://localhost/test", AUTH_SECRET: "x".repeat(32),
      VOICELINK_ENABLED: "true", VOICELINK_USERNAME: "reseller", VOICELINK_PASSWORD: "secret", VOICELINK_CALLING_ENABLED: "true" };
    expect(() => loadConfig(env)).toThrow("MOCK_TELEPHONY");
    expect(() => loadConfig({ ...env, MOCK_TELEPHONY: "false" })).toThrow("public HTTPS");
    const config = loadConfig({ ...env, MOCK_TELEPHONY: "false", TELEPHONY_PROVIDER: "voicelink", VOICELINK_CALLBACK_SECRET: "s".repeat(32),
      VOICELINK_PUBLIC_VOICE_URL: "https://voice.example.com", VOICELINK_PUBLIC_API_URL: "https://api.example.com" });
    expect(config.TELEPHONY_PROVIDER).toBe("voicelink");
    expect(config.VOICELINK_ENABLED).toBe(true);
  });
  it("keeps VoiceLink disabled unless explicitly enabled", () => {
    const env = { NODE_ENV: "test", DATABASE_URL: "postgresql://localhost/test", AUTH_SECRET: "x".repeat(32) };
    expect(loadConfig(env).VOICELINK_ENABLED).toBe(false);
    expect(() => loadConfig({ ...env, VOICELINK_ENABLED: "true" })).toThrow("username and password");
    expect(loadConfig({ ...env, VOICELINK_ENABLED: "true", VOICELINK_USERNAME: "reseller", VOICELINK_PASSWORD: "secret" }).VOICELINK_ENABLED).toBe(true);
  });
  it("loads valid development config", () => {
    resetConfigCache();
    const config = loadConfig({
      NODE_ENV: "development",
      DATABASE_URL: "postgresql://user:pass@localhost:5432/sonrat",
      AUTH_SECRET: "x".repeat(32),
      MOCK_AI: "true",
      MOCK_TELEPHONY: "true",
    });
    expect(config.AI_PROVIDER).toBe("mock");
    expect(config.DEMO_MODE).toBe(true);
  });

  it("rejects production with mock modes", () => {
    resetConfigCache();
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@localhost:5432/sonrat",
        AUTH_SECRET: "x".repeat(32),
        MOCK_AI: "true",
        MOCK_TELEPHONY: "false",
        DEMO_MODE: "false",
        AI_PROVIDER: "gemini",
        TELEPHONY_PROVIDER: "mock",
        GEMINI_API_KEY: "key",
      }),
    ).toThrow(/Production cannot run/);
  });

  it("rejects production GCS without an explicit bucket and project", () => {
    resetConfigCache();
    const base = {
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://user:pass@localhost:5432/sonrat",
      AUTH_SECRET: "x".repeat(32),
      MOCK_AI: "false",
      MOCK_TELEPHONY: "false",
      DEMO_MODE: "false",
      AI_PROVIDER: "gemini",
      TELEPHONY_PROVIDER: "mock",
      GEMINI_API_KEY: "key",
      INTERNAL_SERVICE_TOKEN: "x".repeat(32),
      STORAGE_PROVIDER: "gcs",
    };
    expect(() => loadConfig(base)).toThrow(/GCS production storage/);
  });
});
