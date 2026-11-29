import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Role } from "@sonrat/shared";

export type AppVariables = {
  requestId: string;
  userId?: string;
  organizationId?: string;
  role?: Role | string;
  roleIds?: string[];
  permissions?: string[];
  platformRole?: "NONE" | "SUPPORT" | "SUPER_ADMIN";
  sessionId?: string;
  email?: string;
  name?: string;
  idempotencyReplay?: boolean;
};

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function hashRequestBody(body: unknown): string {
  return createHash("sha256").update(JSON.stringify(body ?? null)).digest("hex");
}

export function safeJsonParse<T = unknown>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

const OAUTH_STATE_TTL_SECONDS = 10 * 60;

/**
 * Bind the OAuth callback to the browser that initiated it. The redirect path
 * is carried inside a signed, short-lived state value; it is never trusted
 * directly from Google's callback query string.
 */
export function createOAuthState(nextPath: string, secret: string): string {
  const safePath = nextPath.startsWith("/") && !nextPath.startsWith("//")
    ? nextPath
    : "/dashboard";
  const payload = Buffer.from(JSON.stringify({
    next: safePath,
    exp: Math.floor(Date.now() / 1000) + OAUTH_STATE_TTL_SECONDS,
    nonce: randomBytes(16).toString("base64url"),
  })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyOAuthState(state: string, secret: string): string | null {
  const [payload, signature] = state.split(".");
  if (!payload || !signature) return null;
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const actualBytes = Buffer.from(signature);
  const expectedBytes = Buffer.from(expected);
  if (actualBytes.length !== expectedBytes.length || !timingSafeEqual(actualBytes, expectedBytes)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { next?: unknown; exp?: unknown };
    if (typeof parsed.exp !== "number" || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (typeof parsed.next !== "string" || !parsed.next.startsWith("/") || parsed.next.startsWith("//")) return null;
    return parsed.next;
  } catch {
    return null;
  }
}
