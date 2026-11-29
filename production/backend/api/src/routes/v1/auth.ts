import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { AuthorizationError, registerSchema, loginSchema } from "@sonrat/shared";
import { getConfig } from "@sonrat/config";
import { verifyOAuthState } from "../../lib/crypto.js";
import type { AppVariables } from "../../lib/crypto.js";
import {
  authMiddleware,
  clearSessionCookie,
  invalidateSessionCache,
  setSessionCookie,
} from "../../middleware/auth.js";
import { authRateLimit } from "../../middleware/rate-limit.js";
import { AuthService } from "../../services/auth.service.js";

const auth = new Hono<{ Variables: AppVariables }>();
const service = new AuthService();

auth.post("/register", authRateLimit, zValidator("json", registerSchema), async (c) => {
  const result = await service.register(c.req.valid("json"), {
    ip: c.req.header("x-forwarded-for") ?? undefined,
    userAgent: c.req.header("user-agent") ?? undefined,
  });
  if (result.token && result.expiresAt) setSessionCookie(c, result.token, result.expiresAt);
  const { token: _t, ...body } = result;
  return c.json(body, 201);
});

auth.get("/verify-email", async (c) => {
  const token = c.req.query("token");
  if (!token) return c.json({ error: "Verification token is required" }, 400);
  return c.json(await service.verifyEmail(token));
});

auth.post(
  "/verify-email-otp",
  authRateLimit,
  zValidator("json", z.object({ email: z.string().email(), otp: z.string().regex(/^\d{6}$/) })),
  async (c) => {
    const body = c.req.valid("json");
    return c.json(await service.verifyEmailOtp(body.email, body.otp));
  },
);

auth.post(
  "/forgot-password",
  authRateLimit,
  zValidator("json", z.object({ email: z.string().email() })),
  async (c) => c.json(await service.requestPasswordReset(c.req.valid("json").email)),
);

auth.post(
  "/reset-password",
  authRateLimit,
  zValidator("json", z.object({ token: z.string().min(20), password: z.string().min(8).max(128) })),
  async (c) => {
    const body = c.req.valid("json");
    return c.json(await service.resetPassword(body.token, body.password));
  },
);

auth.post(
  "/reset-password-otp",
  authRateLimit,
  zValidator("json", z.object({
    email: z.string().email(),
    otp: z.string().regex(/^\d{6}$/),
    password: z.string().min(8).max(128),
  })),
  async (c) => {
    const body = c.req.valid("json");
    return c.json(await service.resetPasswordWithOtp(body.email, body.otp, body.password));
  },
);

auth.post(
  "/change-password",
  authMiddleware,
  zValidator("json", z.object({
    currentPassword: z.string().min(8).max(128),
    newPassword: z.string().min(8).max(128),
  })),
  async (c) => {
    const body = c.req.valid("json");
    const result = await service.changePassword(c.get("userId")!, body.currentPassword, body.newPassword);
    invalidateSessionCache();
    clearSessionCookie(c);
    return c.json(result);
  },
);

auth.post("/login", authRateLimit, zValidator("json", loginSchema), async (c) => {
  const result = await service.login(c.req.valid("json"), {
    ip: c.req.header("x-forwarded-for") ?? undefined,
    userAgent: c.req.header("user-agent") ?? undefined,
  });
  setSessionCookie(c, result.token, result.expiresAt);
  const { token: _t, ...body } = result;
  return c.json(body);
});

auth.get("/google/start", authRateLimit, async (c) => {
  if (c.req.query("acceptTerms") !== "true" || c.req.query("acceptPrivacy") !== "true") {
    return c.redirect("/login?error=legal_acceptance_required");
  }
  const next = c.req.query("next") || "/dashboard";
  const state = service.googleOAuthState(next);
  const config = getConfig();
  setCookie(c, "sonrat_oauth_state", state, {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "Lax",
    path: "/api/v1/auth/google",
    maxAge: 600,
  });
  setCookie(c, "sonrat_oauth_legal", "accepted", {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "Lax",
    path: "/api/v1/auth/google",
    maxAge: 600,
  });
  return c.redirect(service.googleLoginUrl(state));
});

auth.get("/google/callback", authRateLimit, async (c) => {
  const code = c.req.query("code");
  const state = c.req.query("state");
  const cookieState = getCookie(c, "sonrat_oauth_state");
  const legalAccepted = getCookie(c, "sonrat_oauth_legal") === "accepted";
  const config = getConfig();
  const verifiedState = state && cookieState && state === cookieState
    ? verifyOAuthState(state, config.AUTH_SECRET)
    : null;
  deleteCookie(c, "sonrat_oauth_state", { path: "/api/v1/auth/google" });
  deleteCookie(c, "sonrat_oauth_legal", { path: "/api/v1/auth/google" });
  if (!verifiedState) return c.redirect("/login?error=google_state");
  if (!legalAccepted) return c.redirect("/login?error=legal_acceptance_required");
  if (!code) return c.redirect(`/login?error=google`);
  let result: Awaited<ReturnType<AuthService["loginWithGoogleCode"]>>;
  try {
    result = await service.loginWithGoogleCode(code, {
      ip: c.req.header("x-forwarded-for") ?? undefined,
      userAgent: c.req.header("user-agent") ?? undefined,
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      const reason = error.message === "Your Google email is not invited to any organization"
        ? "unregistered"
        : "organization";
      return c.redirect(`/access-denied?reason=${reason}`);
    }
    throw error;
  }
  await service.recordLegalAcceptances(result.user.id, {
    ip: c.req.header("x-forwarded-for") ?? undefined,
    userAgent: c.req.header("user-agent") ?? undefined,
  });
  setSessionCookie(c, result.token, result.expiresAt);
  const safeState = verifiedState;
  const destination =
    result.platformRole === "SUPER_ADMIN" && safeState === "/dashboard"
      ? "/platform-admin"
      : safeState;
  return c.redirect(destination);
});

auth.post("/logout", authMiddleware, async (c) => {
  const sessionId = c.get("sessionId");
  if (sessionId) await service.logout(sessionId);
  invalidateSessionCache();
  clearSessionCookie(c);
  return c.json({ ok: true });
});

auth.get("/me", authMiddleware, async (c) => {
  const data = await service.me(c.get("userId")!, c.get("organizationId")!);
  return c.json(data);
});

auth.post(
  "/switch-org",
  authMiddleware,
  zValidator("json", z.object({ organizationId: z.string().uuid() })),
  async (c) => {
    const { organizationId } = c.req.valid("json");
    const data = await service.switchOrg(
      c.get("userId")!,
      c.get("sessionId")!,
      organizationId,
    );
    invalidateSessionCache();
    return c.json(data);
  },
);

export default auth;
