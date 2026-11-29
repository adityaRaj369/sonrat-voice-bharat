import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";
import { getConfig } from "@sonrat/config";
import { db, Prisma } from "@sonrat/database";
import {
  AuthenticationError,
  AuthorizationError,
  ConflictError,
  ConfigurationError,
  NotFoundError,
  ValidationError,
  registerSchema,
  loginSchema,
  type Role,
} from "@sonrat/shared";
import { createOAuthState, hashToken } from "../lib/crypto.js";
import { createSignedSessionToken } from "../lib/session-token.js";
import { slugify } from "../lib/pagination.js";
import { AuditService } from "./audit.service.js";
import {
  emailDomain,
  ensureOrganizationAccessDefaults,
  normalizeEmail,
  orgAllowsEmail,
  permissionsForMembership,
} from "./access-control.service.js";

const BCRYPT_ROUNDS = 12;
const LEGAL_VERSION = "2026-11-16";
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const SYSTEM_ROLES = new Set<Role>(["OWNER", "ADMIN", "MANAGER", "AGENT_MANAGER", "ANALYST", "MEMBER"]);
const CONSUMER_EMAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "outlook.com",
  "hotmail.com", "live.com", "icloud.com", "proton.me", "protonmail.com",
  "mail.com", "aol.com", "rediffmail.com",
]);

function assertCompanyEmail(email: string, companyDomain: string) {
  const domain = emailDomain(email);
  if (!domain || CONSUMER_EMAIL_DOMAINS.has(domain)) {
    throw new ValidationError("Use a company email address, not a personal email provider");
  }
  if (domain !== companyDomain) {
    throw new ValidationError("Email must belong to the company domain");
  }
}

export class AuthService {
  constructor(private readonly audit = new AuditService()) {}

  private generateOtp() {
    return String(randomInt(100000, 1000000));
  }

  async recordLegalAcceptances(
    userId: string,
    meta?: { ip?: string; userAgent?: string },
  ) {
    await db.userLegalAcceptance.createMany({
      data: ["TERMS_OF_SERVICE", "PRIVACY_POLICY"].map((document) => ({
        userId,
        document,
        version: LEGAL_VERSION,
        ipAddress: meta?.ip,
        userAgent: meta?.userAgent,
      })),
      skipDuplicates: true,
    });
  }

  async register(input: unknown, meta?: { ip?: string; userAgent?: string }) {
    const data = registerSchema.parse(input);
    const email = normalizeEmail(data.email);
    const companyDomain = data.companyDomain.trim().toLowerCase().replace(/^@/, "");
    assertCompanyEmail(email, companyDomain);
    const existing = await db.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictError("Email already registered");
    }

    const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
    let baseSlug = slugify(data.organizationName) || "org";
    let slug = baseSlug;
    let n = 1;
    while (await db.organization.findUnique({ where: { slug } })) {
      slug = `${baseSlug}-${n++}`;
    }

    const config = getConfig();
    const requiresVerification = config.AUTH_REQUIRE_EMAIL_VERIFICATION;
    const verificationToken = requiresVerification ? this.generateOtp() : null;
    // The organisation is resolved inside the transaction below. Generate a
    // candidate token up front; it is persisted only for a newly-created org.
    const sessionToken = requiresVerification ? null : await createSignedSessionToken();
    const tokenHash = sessionToken ? hashToken(sessionToken.rawSecret) : null;
    const expiresAt = sessionToken
      ? new Date(Date.now() + config.AUTH_SESSION_TTL_SECONDS * 1000)
      : null;

    const result = await db.$transaction(async (tx) => {
      // The email domain is the tenant identity. Serialise registrations for
      // the same domain so two first-time registrants cannot create two orgs.
      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${companyDomain}))`);

      const existingOrganization = await tx.organization.findFirst({
        where: {
          deletedAt: null,
          OR: [
            { primaryEmailDomain: companyDomain },
            { allowedEmailDomains: { has: companyDomain } },
          ],
        },
      });
      const invitation = data.invitationToken
        ? await tx.organizationInvitation.findFirst({
            where: {
              tokenHash: hashToken(data.invitationToken),
              email,
              acceptedAt: null,
              expiresAt: { gt: new Date() },
            },
            include: { organization: true },
          })
        : null;
      if (data.invitationToken && !invitation) {
        throw new ValidationError("This invitation is invalid or has expired");
      }
      if (invitation && !orgAllowsEmail(invitation.organization, email)) {
        throw new ValidationError("Invited email is not allowed for this organization");
      }
      const invitedRole = invitation?.roleIds.find((role): role is Role => SYSTEM_ROLES.has(role as Role)) ?? "MEMBER";
      const invitedRoleIds = invitation?.roleIds.length ? invitation.roleIds : [invitedRole];
      const targetOrganization = invitation?.organization ?? existingOrganization;
      const isNewOrganization = !targetOrganization;

      const user = await tx.user.create({
        data: {
          email,
          username: data.username,
          name: data.name,
          passwordHash,
          emailVerifiedAt: requiresVerification ? null : new Date(),
        },
      });

      const org = targetOrganization ?? await tx.organization.create({
        data: {
          name: data.organizationName,
          slug,
          website: data.website || null,
          primaryEmailDomain: companyDomain,
          allowedEmailDomains: [companyDomain],
          maxConcurrentCalls: config.DEFAULT_ORG_MAX_CONCURRENT_CALLS,
          telephonyProvider: config.DEFAULT_ORG_TELEPHONY_PROVIDER,
        },
      });

      await tx.organizationMember.create({
        data: {
          organizationId: org.id,
          userId: user.id,
          role: isNewOrganization ? "OWNER" : invitedRole,
          roleIds: isNewOrganization ? ["OWNER"] : invitedRoleIds,
          isApproved: isNewOrganization || Boolean(invitation),
        },
      });

      if (invitation) {
        await tx.organizationInvitation.update({
          where: { id: invitation.id },
          data: { acceptedAt: new Date() },
        });
      }

      await tx.userIdentity.create({
        data: {
          userId: user.id,
          provider: "PASSWORD",
          providerUserId: user.email,
          email: user.email,
          emailVerified: !requiresVerification,
        },
      });

      if (sessionToken && tokenHash && expiresAt) {
        await tx.session.create({
          data: {
            userId: user.id,
            organizationId: org.id,
            tokenHash,
            expiresAt,
            ipAddress: meta?.ip,
            userAgent: meta?.userAgent,
          },
        });
      }

      if (requiresVerification) {
        await tx.authToken.create({
          data: {
            userId: user.id,
            type: "EMAIL_VERIFICATION",
            tokenHash: hashToken(`${user.id}:${verificationToken!}`),
            expiresAt: new Date(Date.now() + OTP_TTL_MS),
          },
        });
      }

      return { user, org, isNewOrganization };
    });

    await ensureOrganizationAccessDefaults(result.org.id);
    await this.recordLegalAcceptances(result.user.id, meta);

    // Create only the local onboarding record here. Provider client creation
    // requires an explicit, auditable acceptance of calling/compliance terms
    // and is completed by the organisation's authorised user in Calling Setup.
    if (result.isNewOrganization && config.DEFAULT_ORG_TELEPHONY_PROVIDER === "voicelink") {
      await db.voiceLinkAccount.upsert({
        where: { organizationId: result.org.id },
        create: { organizationId: result.org.id, state: "NOT_STARTED" },
        update: {},
      });
    }

    await this.audit.log({
      organizationId: result.org.id,
      actorUserId: result.user.id,
      action: "auth.register",
      resource: "user",
      resourceId: result.user.id,
      ipAddress: meta?.ip,
      userAgent: meta?.userAgent,
    });

    if (requiresVerification) {
      await this.sendAuthEmail(
        email,
        "Your Sonrat verification code",
        `Your verification code is ${verificationToken}. It expires in 10 minutes.`,
        `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:28px"><h2>Verify your Sonrat account</h2><p>Use this one-time code to verify your email:</p><div style="font-size:32px;letter-spacing:8px;font-weight:700;padding:18px;background:#f4f4f5;border-radius:12px;text-align:center">${verificationToken}</div><p style="color:#71717a">This code expires in 10 minutes. If you did not create this account, ignore this email.</p></div>`,
      );
    }

    return {
      token: sessionToken?.token,
      expiresAt: expiresAt ?? undefined,
      verificationRequired: requiresVerification,
      pendingApproval: !result.isNewOrganization,
      user: {
        id: result.user.id,
        email: result.user.email,
        name: result.user.name,
      },
      organization: {
        id: result.org.id,
        name: result.org.name,
        slug: result.org.slug,
        role: result.isNewOrganization ? "OWNER" : "MEMBER",
      },
      role: result.isNewOrganization ? "OWNER" : "MEMBER",
    };
  }

  async login(input: unknown, meta?: { ip?: string; userAgent?: string }) {
    const data = loginSchema.parse(input);
    const email = normalizeEmail(data.email);
    const user = await db.user.findUnique({
      where: { email },
      include: { memberships: { include: { organization: true } } },
    });

    if (!user || user.deletedAt || !user.passwordHash) {
      throw new AuthenticationError("Invalid email or password");
    }

    const ok = await bcrypt.compare(data.password, user.passwordHash);
    if (!ok) {
      throw new AuthenticationError("Invalid email or password");
    }
    if (getConfig().AUTH_REQUIRE_EMAIL_VERIFICATION && !user.emailVerifiedAt) {
      throw new AuthorizationError("Verify your email address before signing in");
    }

    const eligibleMemberships = user.memberships.filter((m) => !m.isBlocked);
    // Super admins need a normal company workspace as their default session so
    // the dashboard shows tenant data; the platform console remains available
    // through the separate /platform-admin route.
    const membership = user.platformRole === "SUPER_ADMIN"
      ? eligibleMemberships.find((m) => m.organization.slug === "sonrat-org")
        ?? eligibleMemberships.find((m) => m.organization.slug !== "sonrat-platform")
        ?? eligibleMemberships[0]
      : eligibleMemberships[0] ?? user.memberships[0];
    if (!membership) {
      throw new ValidationError("User has no organization membership");
    }
    if (membership.isBlocked) {
      throw new AuthorizationError("User is blocked in this organization");
    }
    if (!membership.isApproved) {
      throw new AuthorizationError("Your organization administrator has not approved your access yet");
    }
    if (!orgAllowsEmail(membership.organization, user.email)) {
      throw new AuthorizationError("Email domain is not allowed for this organization");
    }
    if (membership.organization.bannedAt) {
      throw new AuthorizationError("This organization has been suspended by the platform administrator");
    }

    await this.recordLegalAcceptances(user.id, meta);

    const config = getConfig();
    const { token, rawSecret } = await createSignedSessionToken();
    const tokenHash = hashToken(rawSecret);
    const expiresAt = new Date(Date.now() + config.AUTH_SESSION_TTL_SECONDS * 1000);

    await db.$transaction([
      db.session.create({
        data: {
          userId: user.id,
          organizationId: membership.organizationId,
          tokenHash,
          expiresAt,
          ipAddress: meta?.ip,
          userAgent: meta?.userAgent,
        },
      }),
      db.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      }),
    ]);

    await this.audit.log({
      organizationId: membership.organizationId,
      actorUserId: user.id,
      action: "auth.login",
      resource: "session",
      ipAddress: meta?.ip,
      userAgent: meta?.userAgent,
    });

    return {
      token,
      expiresAt,
      user: { id: user.id, email: user.email, name: user.name },
      organization: {
        id: membership.organization.id,
        name: membership.organization.name,
        slug: membership.organization.slug,
        role: membership.role,
      },
      role: membership.role,
      roleIds: membership.roleIds.length ? membership.roleIds : [membership.role],
      platformRole: user.platformRole,
      permissions: await permissionsForMembership({
        organizationId: membership.organizationId,
        role: membership.role,
        roleIds: membership.roleIds,
        platformRole: user.platformRole,
      }),
      organizations: user.memberships.map((m) => ({
        id: m.organization.id,
        name: m.organization.name,
        slug: m.organization.slug,
        role: m.role,
      })),
    };
  }

  async logout(sessionId: string) {
    await db.session.delete({ where: { id: sessionId } }).catch(() => undefined);
  }

  private async sendAuthEmail(to: string, subject: string, text: string, html?: string) {
    const config = getConfig();
    if (config.EMAIL_PROVIDER !== "resend" || !config.RESEND_API_KEY || !config.EMAIL_FROM) {
      throw new ConfigurationError("Email delivery is not configured. Set EMAIL_PROVIDER=resend, RESEND_API_KEY, and EMAIL_FROM");
    }
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: config.EMAIL_FROM, to: [to], subject, text, ...(html ? { html } : {}) }),
    });
    if (!response.ok) throw new ConfigurationError("Email delivery failed");
  }

  async verifyEmail(rawToken: string) {
    const token = await db.authToken.findUnique({ where: { tokenHash: hashToken(rawToken) }, include: { user: true } });
    if (!token || token.type !== "EMAIL_VERIFICATION" || token.consumedAt || token.expiresAt < new Date()) {
      throw new AuthenticationError("Verification link is invalid or expired");
    }
    await db.$transaction([
      db.authToken.update({ where: { id: token.id }, data: { consumedAt: new Date() } }),
      db.user.update({ where: { id: token.userId }, data: { emailVerifiedAt: new Date() } }),
      db.userIdentity.updateMany({ where: { userId: token.userId, provider: "PASSWORD" }, data: { emailVerified: true } }),
    ]);
    return { ok: true, email: token.user.email };
  }

  async verifyEmailOtp(emailInput: string, otp: string) {
    const email = normalizeEmail(emailInput);
    const user = await db.user.findUnique({ where: { email } });
    if (!user || user.deletedAt) throw new AuthenticationError("Verification code is invalid or expired");
    const token = await db.authToken.findFirst({
      where: {
        userId: user.id,
        type: "EMAIL_VERIFICATION",
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });
    if (!token || token.attempts >= MAX_OTP_ATTEMPTS || token.tokenHash !== hashToken(`${user.id}:${otp}`)) {
      if (token) await db.authToken.update({ where: { id: token.id }, data: { attempts: { increment: 1 } } });
      throw new AuthenticationError("Verification code is invalid or expired");
    }
    await db.$transaction([
      db.authToken.update({ where: { id: token.id }, data: { consumedAt: new Date() } }),
      db.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } }),
      db.userIdentity.updateMany({ where: { userId: user.id, provider: "PASSWORD" }, data: { emailVerified: true } }),
    ]);
    return { ok: true, email };
  }

  async requestPasswordReset(emailInput: string) {
    const email = normalizeEmail(emailInput);
    const user = await db.user.findUnique({ where: { email } });
    if (!user || user.deletedAt) return { ok: true };
    const rawToken = this.generateOtp();
    await db.authToken.deleteMany({ where: { userId: user.id, type: "PASSWORD_RESET" } });
    await db.authToken.create({ data: { userId: user.id, type: "PASSWORD_RESET", tokenHash: hashToken(`${user.id}:${rawToken}`), expiresAt: new Date(Date.now() + OTP_TTL_MS) } });
    await this.sendAuthEmail(
      email,
      "Your Sonrat password reset code",
      `Your password reset code is ${rawToken}. It expires in 10 minutes.`,
      `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:28px"><h2>Reset your Sonrat password</h2><p>Use this one-time code to continue:</p><div style="font-size:32px;letter-spacing:8px;font-weight:700;padding:18px;background:#f4f4f5;border-radius:12px;text-align:center">${rawToken}</div><p style="color:#71717a">This code expires in 10 minutes. If you did not request a reset, secure your account.</p></div>`,
    );
    return { ok: true };
  }

  async resetPasswordWithOtp(emailInput: string, otp: string, password: string) {
    const email = normalizeEmail(emailInput);
    const user = await db.user.findUnique({ where: { email } });
    if (!user || user.deletedAt) throw new AuthenticationError("Password reset code is invalid or expired");
    const token = await db.authToken.findFirst({
      where: { userId: user.id, type: "PASSWORD_RESET", consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    });
    if (!token || token.attempts >= MAX_OTP_ATTEMPTS || token.tokenHash !== hashToken(`${user.id}:${otp}`)) {
      if (token) await db.authToken.update({ where: { id: token.id }, data: { attempts: { increment: 1 } } });
      throw new AuthenticationError("Password reset code is invalid or expired");
    }
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    await db.$transaction([
      db.authToken.update({ where: { id: token.id }, data: { consumedAt: new Date() } }),
      db.user.update({ where: { id: user.id }, data: { passwordHash } }),
      db.session.deleteMany({ where: { userId: user.id } }),
    ]);
    return { ok: true };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await db.user.findUnique({ where: { id: userId } });
    if (!user?.passwordHash || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw new AuthenticationError("Current password is incorrect");
    }
    if (await bcrypt.compare(newPassword, user.passwordHash)) {
      throw new ValidationError("New password must be different from the current password");
    }
    await db.$transaction([
      db.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(newPassword, BCRYPT_ROUNDS) } }),
      db.session.deleteMany({ where: { userId } }),
    ]);
    return { ok: true };
  }

  async resetPassword(rawToken: string, password: string) {
    const token = await db.authToken.findUnique({ where: { tokenHash: hashToken(rawToken) } });
    if (!token || token.type !== "PASSWORD_RESET" || token.consumedAt || token.expiresAt < new Date()) {
      throw new AuthenticationError("Password reset link is invalid or expired");
    }
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    await db.$transaction([
      db.authToken.update({ where: { id: token.id }, data: { consumedAt: new Date() } }),
      db.user.update({ where: { id: token.userId }, data: { passwordHash } }),
      db.session.deleteMany({ where: { userId: token.userId } }),
    ]);
    return { ok: true };
  }

  async me(userId: string, organizationId: string) {
    const user = await db.user.findUnique({
      where: { id: userId },
      include: {
        memberships: { include: { organization: true } },
      },
    });
    if (!user) throw new NotFoundError("User");

    const membership = user.memberships.find((m) => m.organizationId === organizationId);
    if (!membership) throw new AuthenticationError("No active organization");

    const permissions = await permissionsForMembership({
      organizationId,
      role: membership.role,
      roleIds: membership.roleIds,
      platformRole: user.platformRole,
    });

    return {
      user: { id: user.id, email: user.email, name: user.name },
      organization: {
        id: membership.organization.id,
        name: membership.organization.name,
        slug: membership.organization.slug,
        timezone: membership.organization.timezone,
        role: membership.role,
      },
      role: membership.role,
      roleIds: membership.roleIds.length ? membership.roleIds : [membership.role],
      platformRole: user.platformRole,
      permissions,
      organizations: user.memberships.map((m) => ({
        id: m.organization.id,
        name: m.organization.name,
        slug: m.organization.slug,
        role: m.role,
      })),
    };
  }

  async switchOrg(userId: string, sessionId: string, organizationId: string) {
    const membership = await db.organizationMember.findUnique({
      where: {
        organizationId_userId: { organizationId, userId },
      },
      include: { organization: true },
    });
    if (!membership) {
      throw new NotFoundError("Organization membership");
    }
    if (!membership.isApproved) {
      throw new AuthorizationError("Your organization administrator has not approved your access yet");
    }

    await db.session.update({
      where: { id: sessionId },
      data: { organizationId },
    });

    await this.audit.log({
      organizationId,
      actorUserId: userId,
      action: "auth.switch_org",
      resource: "session",
      resourceId: sessionId,
    });

    return {
      organization: {
        id: membership.organization.id,
        name: membership.organization.name,
        slug: membership.organization.slug,
        role: membership.role,
      },
      role: membership.role,
    };
  }

  googleLoginUrl(state = "") {
    const config = getConfig();
    if (!config.GOOGLE_CLIENT_ID) throw new ConfigurationError("GOOGLE_CLIENT_ID is not configured");
    const redirect = config.GOOGLE_OAUTH_REDIRECT_URL ?? `${config.API_BASE_URL}/api/v1/auth/google/callback`;
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", config.GOOGLE_CLIENT_ID);
    url.searchParams.set("redirect_uri", redirect);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "select_account");
    if (state) url.searchParams.set("state", state);
    return url.toString();
  }

  googleOAuthState(nextPath: string) {
    return createOAuthState(nextPath, getConfig().AUTH_SECRET);
  }

  async loginWithGoogleCode(code: string, meta?: { ip?: string; userAgent?: string }) {
    const config = getConfig();
    if (!config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET) {
      throw new ConfigurationError("Google OAuth is not configured");
    }
    const redirect = config.GOOGLE_OAUTH_REDIRECT_URL ?? `${config.API_BASE_URL}/api/v1/auth/google/callback`;
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: config.GOOGLE_CLIENT_ID,
        client_secret: config.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirect,
        grant_type: "authorization_code",
        code,
      }),
    });
    const tokenJson = await tokenResponse.json() as { id_token?: string; error_description?: string };
    if (!tokenResponse.ok || !tokenJson.id_token) {
      throw new AuthenticationError(tokenJson.error_description || "Google login failed");
    }

    const profileResponse = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokenJson.id_token)}`,
    );
    const profile = await profileResponse.json() as {
      sub?: string;
      email?: string;
      email_verified?: "true" | "false" | boolean;
      name?: string;
    };
    if (!profileResponse.ok || !profile.sub || !profile.email) {
      throw new AuthenticationError("Google profile could not be verified");
    }
    if (!(profile.email_verified === true || profile.email_verified === "true")) {
      throw new AuthenticationError("Google email is not verified");
    }

    const email = normalizeEmail(profile.email);
    const user = await db.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { email },
        include: { memberships: { include: { organization: true } } },
      });
      if (!existing) {
        throw new AuthorizationError("Your Google email is not invited to any organization");
      }
      await tx.userIdentity.upsert({
        where: {
          provider_providerUserId: {
            provider: "GOOGLE",
            providerUserId: profile.sub!,
          },
        },
        update: {
          userId: existing.id,
          email,
          emailVerified: true,
          profile,
        },
        create: {
          userId: existing.id,
          provider: "GOOGLE",
          providerUserId: profile.sub!,
          email,
          emailVerified: true,
          profile,
        },
      });
      await tx.user.update({
        where: { id: existing.id },
        data: {
          name: existing.name || profile.name || email,
          emailVerifiedAt: existing.emailVerifiedAt ?? new Date(),
          lastLoginAt: new Date(),
        },
      });
      return existing;
    });

    const eligibleMemberships = user.memberships.filter(
      (m) => !m.isBlocked && m.isApproved && orgAllowsEmail(m.organization, email),
    );
    const membership = user.platformRole === "SUPER_ADMIN"
      ? eligibleMemberships.find((m) => m.organization.slug === "sonrat-org")
        ?? eligibleMemberships.find((m) => m.organization.slug !== "sonrat-platform")
        ?? eligibleMemberships[0]
      : eligibleMemberships[0];
    if (!membership) {
      const pendingMembership = user.memberships.find(
        (m) => !m.isBlocked && !m.isApproved && orgAllowsEmail(m.organization, email),
      );
      if (pendingMembership) {
        throw new AuthorizationError("Your organization administrator has not approved your access yet");
      }
      throw new AuthorizationError("No allowed organization for this Google account");
    }

    const { token, rawSecret } = await createSignedSessionToken();
    const tokenHash = hashToken(rawSecret);
    const expiresAt = new Date(Date.now() + config.AUTH_SESSION_TTL_SECONDS * 1000);
    await db.session.create({
      data: {
        userId: user.id,
        organizationId: membership.organizationId,
        tokenHash,
        expiresAt,
        ipAddress: meta?.ip,
        userAgent: meta?.userAgent,
      },
    });

    await this.audit.log({
      organizationId: membership.organizationId,
      actorUserId: user.id,
      action: "auth.google_login",
      resource: "session",
      ipAddress: meta?.ip,
      userAgent: meta?.userAgent,
    });

    return {
      token,
      expiresAt,
      user: { id: user.id, email: user.email, name: user.name },
      organization: {
        id: membership.organization.id,
        name: membership.organization.name,
        slug: membership.organization.slug,
        role: membership.role,
      },
      role: membership.role,
      roleIds: membership.roleIds.length ? membership.roleIds : [membership.role],
      platformRole: user.platformRole,
      permissions: await permissionsForMembership({
        organizationId: membership.organizationId,
        role: membership.role,
        roleIds: membership.roleIds,
        platformRole: user.platformRole,
      }),
    };
  }
}
