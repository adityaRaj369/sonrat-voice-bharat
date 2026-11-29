import type { Context, Next } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { getConfig } from "@sonrat/config";
import { db } from "@sonrat/database";
import {
  AuthenticationError,
  AuthorizationError,
  PERMISSIONS,
  type Permission,
} from "@sonrat/shared";
import type { AppVariables } from "../lib/crypto.js";
import { hashToken } from "../lib/crypto.js";
import { verifySignedSessionToken } from "../lib/session-token.js";
import { permissionsForMembership } from "../services/access-control.service.js";

type AppEnv = { Variables: AppVariables };

type SessionCacheEntry = {
  session: any;
  membership: any;
  roleIds: string[];
  permissions: Permission[];
  cachedAt: number;
};

const sessionCache = new Map<string, SessionCacheEntry>();
const SESSION_CACHE_TTL_MS = 45_000; // 45 seconds fast-path cache

export function invalidateSessionCache(tokenHash?: string) {
  if (tokenHash) sessionCache.delete(tokenHash);
  else sessionCache.clear();
}

export async function authMiddleware(c: Context<AppEnv>, next: Next) {
  const config = getConfig();
  const token = getCookie(c, config.AUTH_COOKIE_NAME);
  if (!token) {
    throw new AuthenticationError();
  }

  const verified = await verifySignedSessionToken(token);
  if (!verified) {
    deleteCookie(c, config.AUTH_COOKIE_NAME);
    throw new AuthenticationError("Invalid session token");
  }

  const tokenHash = hashToken(verified.rawSecret);
  const now = Date.now();
  const cached = sessionCache.get(tokenHash);

  let session = cached?.session;
  let membership = cached?.membership;
  let roleIds: string[] | undefined = cached?.roleIds;
  let permissions: Permission[] | undefined = cached?.permissions;

  if (!cached || now - cached.cachedAt > SESSION_CACHE_TTL_MS) {
    session = await db.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            memberships: { include: { organization: true } },
          },
        },
      },
    });

    if (!session || session.expiresAt < new Date() || session.user.deletedAt) {
      sessionCache.delete(tokenHash);
      deleteCookie(c, config.AUTH_COOKIE_NAME);
      throw new AuthenticationError("Session expired");
    }

    if (!session.organizationId) {
      throw new AuthenticationError("No active organization");
    }

    membership = session.user.memberships.find(
      (m: (typeof session.user.memberships)[number]) =>
        m.organizationId === session.organizationId,
    );
    if (!membership) {
      throw new AuthorizationError("Not a member of active organization");
    }
    if (membership.isBlocked) {
      throw new AuthorizationError("User is blocked in active organization");
    }
    if (membership.organization.bannedAt) {
      throw new AuthorizationError("This organization has been suspended by the platform administrator");
    }
    if (!membership.isApproved) {
      throw new AuthorizationError("Your organization administrator has not approved your access yet");
    }

    roleIds = membership.roleIds?.length ? membership.roleIds : [membership.role];
    const resolvedPermissions = await permissionsForMembership({
      organizationId: session.organizationId,
      role: membership.role,
      roleIds,
      platformRole: session.user.platformRole,
    });
    permissions = resolvedPermissions.filter((permission): permission is Permission =>
      (PERMISSIONS as readonly string[]).includes(permission),
    );

    sessionCache.set(tokenHash, {
      session,
      membership,
      roleIds: roleIds!,
      permissions: permissions!,
      cachedAt: now,
    });
  }

  c.set("userId", session.userId);
  c.set("sessionId", session.id);
  c.set("organizationId", session.organizationId);
  c.set("role", membership.role);
  c.set("roleIds", roleIds!);
  c.set("permissions", permissions!);
  c.set("platformRole", session.user.platformRole);
  c.set("email", session.user.email);
  c.set("name", session.user.name);

  await next();
}

export function requirePerm(permission: Permission) {
  return async (c: Context<AppEnv>, next: Next) => {
    const permissions = c.get("permissions");
    if (!permissions?.includes(permission)) {
      throw new AuthorizationError(`Missing permission: ${permission}`);
    }
    await next();
  };
}

export function requirePlatformAdmin() {
  return async (c: Context<AppEnv>, next: Next) => {
    if (c.get("platformRole") !== "SUPER_ADMIN") {
      throw new AuthorizationError("Platform admin access required");
    }
    await next();
  };
}

export function setSessionCookie(c: Context, token: string, expiresAt: Date) {
  const config = getConfig();
  setCookie(c, config.AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    // Production sessions must never be issued over a plain-HTTP downgrade,
    // even if a reverse proxy omits X-Forwarded-Proto.
    secure: config.NODE_ENV === "production",
    sameSite: "Lax",
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(c: Context) {
  const config = getConfig();
  deleteCookie(c, config.AUTH_COOKIE_NAME, { path: "/" });
}

/** Optional auth — populates context when cookie present, otherwise continues. */
export async function optionalAuthMiddleware(c: Context<AppEnv>, next: Next) {
  const config = getConfig();
  const token = getCookie(c, config.AUTH_COOKIE_NAME);
  if (!token) {
    await next();
    return;
  }
  try {
    await authMiddleware(c, next);
  } catch {
    await next();
  }
}
