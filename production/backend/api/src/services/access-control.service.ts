const ensuredOrgs = new Set<string>();
import bcrypt from "bcryptjs";
import { CallStatus, CampaignStatus, db } from "@sonrat/database";
import {
  AuthorizationError,
  ConflictError,
  NotFoundError,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  ValidationError,
  permissionsForRole,
  type Permission,
  type Role,
} from "@sonrat/shared";
import { hashToken, generateToken } from "../lib/crypto.js";
import { AuditService } from "./audit.service.js";
import { VoiceLinkCapacityService } from "./voicelink-capacity.service.js";
import { CreditService } from "./credit.service.js";
import { slugify } from "../lib/pagination.js";

const SYSTEM_ROLE_ORDER: Role[] = [
  "OWNER",
  "ADMIN",
  "MANAGER",
  "AGENT_MANAGER",
  "ANALYST",
  "MEMBER",
];

const PLATFORM_PERMISSION_PREFIX = "platform.";
const ACTIVE_CALL_STATUSES = [
  CallStatus.QUEUED,
  CallStatus.INITIATING,
  CallStatus.RINGING,
  CallStatus.CONNECTED,
  CallStatus.AI_ACTIVE,
  CallStatus.HUMAN_HANDOFF,
  CallStatus.RETRY_SCHEDULED,
];
const ACTIVE_CAMPAIGN_STATUSES = [
  CampaignStatus.SCHEDULED,
  CampaignStatus.RUNNING,
  CampaignStatus.PAUSED,
];

export function emailDomain(email: string): string {
  return email.trim().toLowerCase().split("@")[1] ?? "";
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function orgAllowsEmail(
  org: { primaryEmailDomain?: string | null; allowedEmailDomains?: string[] | null },
  email: string,
): boolean {
  const domain = emailDomain(email);
  if (!domain) return false;
  const allowed = new Set(
    [org.primaryEmailDomain, ...(org.allowedEmailDomains ?? [])]
      .filter(Boolean)
      .map((d) => String(d).toLowerCase().replace(/^@/, "")),
  );
  return allowed.size === 0 || allowed.has(domain);
}

export async function ensureOrganizationAccessDefaults(organizationId: string) {
  if (ensuredOrgs.has(organizationId)) return;
  ensuredOrgs.add(organizationId);
  await db.$transaction(async (tx) => {
    // Organizations can outlive the permission catalog. Add newly introduced
    // entitlements and role grants without changing existing admin choices.
    await tx.organizationEntitlement.createMany({
      data: PERMISSIONS.filter((p) => !p.startsWith(PLATFORM_PERMISSION_PREFIX)).map(
        (permissionKey) => ({
          organizationId,
          permissionKey,
          enabled: true,
        }),
      ),
      skipDuplicates: true,
    });

    const existingRoles = await tx.organizationRole.findMany({
      where: { organizationId },
      select: { id: true, key: true },
    });

    if (!existingRoles.length) {
      for (const role of SYSTEM_ROLE_ORDER) {
        const created = await tx.organizationRole.create({
          data: {
            organizationId,
            key: role,
            name: role,
            description: `${role.replaceAll("_", " ")} access`,
            isSystem: true,
            isAssignable: role !== "OWNER",
          },
        });
        const permissions = permissionsForRole(role);
        if (permissions.length) {
          await tx.organizationRolePermission.createMany({
            data: permissions
              .filter(
                (permissionKey) => !permissionKey.startsWith(PLATFORM_PERMISSION_PREFIX),
              )
              .map((permissionKey) => ({
                organizationId,
                roleId: created.id,
                permissionKey,
                allowed: true,
              })),
            skipDuplicates: true,
          });
        }
      }
    } else {
      for (const role of existingRoles) {
        if (!SYSTEM_ROLE_ORDER.includes(role.key as Role)) continue;
        const permissionKeys = permissionsForRole(role.key as Role).filter(
          (permissionKey) => !permissionKey.startsWith(PLATFORM_PERMISSION_PREFIX),
        );
        await tx.organizationRolePermission.createMany({
          data: permissionKeys.map((permissionKey) => ({
            organizationId,
            roleId: role.id,
            permissionKey,
            allowed: true,
          })),
          skipDuplicates: true,
        });
      }
    }

    const members = await tx.organizationMember.findMany({
      where: { organizationId, roleIds: { isEmpty: true } },
    });
    for (const member of members) {
      await tx.organizationMember.update({
        where: { id: member.id },
        data: { roleIds: [member.role] },
      });
    }
  }, { timeout: 30000, maxWait: 10000 });
}

export async function permissionsForMembership(input: {
  organizationId: string;
  role: string;
  roleIds?: string[];
  platformRole?: string | null;
}) {
  if (input.platformRole === "SUPER_ADMIN") {
    return [...PERMISSIONS];
  }

  await ensureOrganizationAccessDefaults(input.organizationId);

  const entitlementRows = await db.organizationEntitlement.findMany({
    where: { organizationId: input.organizationId, enabled: true },
    select: { permissionKey: true },
  });
  const entitled = new Set(entitlementRows.map((row) => row.permissionKey));
  const requestedRoleKeys = input.roleIds?.length ? input.roleIds : [input.role];

  const roleRows = await db.organizationRole.findMany({
    where: {
      organizationId: input.organizationId,
      key: { in: requestedRoleKeys },
    },
    include: { permissions: true },
  });

  const permissions = new Set<string>();
  for (const role of roleRows) {
    for (const permission of role.permissions) {
      if (permission.allowed && entitled.has(permission.permissionKey)) {
        permissions.add(permission.permissionKey);
      }
    }
  }

  const rowsByKey = new Map(roleRows.map((role) => [role.key, role]));
  for (const roleKey of requestedRoleKeys) {
    const role = rowsByKey.get(roleKey);
    const hasExplicitGrant = role?.permissions.some((permission) => permission.allowed) ?? false;
    if (!hasExplicitGrant && SYSTEM_ROLE_ORDER.includes(roleKey as Role)) {
      for (const permission of ROLE_PERMISSIONS[roleKey as Role] ?? []) {
        if (entitled.has(permission)) permissions.add(permission);
      }
    }
  }

  return [...permissions];
}

type OrganizationOperationalSummary = {
  users: number;
  blockedUsers: number;
  agents: number;
  publishedAgents: number;
  campaigns: number;
  activeCampaigns: number;
  contacts: number;
  leads: number;
  phoneNumbers: number;
  callsTotal: number;
  callsLast30Days: number;
  activeCalls: number;
  openTickets: number;
  totalTickets: number;
  products: number;
  activeProducts: number;
  orders: number;
  openOrders: number;
  revenueMinor: number;
  lastActivityAt: Date | null;
};

export class AccessControlService {
  constructor(private readonly audit = new AuditService()) {}

  async createOrganization(
    actorUserId: string,
    input: {
      name: string;
      slug?: string;
      primaryEmailDomain: string;
      allowedEmailDomains?: string[];
      adminName: string;
      adminEmail: string;
      adminPassword?: string;
      permissionKeys?: string[];
    },
  ) {
    await this.assertPlatformAdmin(actorUserId);
    const primaryDomain = input.primaryEmailDomain.trim().toLowerCase().replace(/^@/, "");
    if (!primaryDomain)
      throw new ValidationError("Primary company email domain is required");
    const allowedDomains = [
      ...new Set(
        [primaryDomain, ...(input.allowedEmailDomains ?? [])]
          .map((domain) => domain.trim().toLowerCase().replace(/^@/, ""))
          .filter(Boolean),
      ),
    ];
    const adminEmail = normalizeEmail(input.adminEmail);
    if (!allowedDomains.includes(emailDomain(adminEmail))) {
      throw new ValidationError(
        "Company admin email must belong to an allowed company domain",
      );
    }

    const slugBase = slugify(input.slug || input.name) || "company";
    let slug = slugBase;
    let suffix = 1;
    while (await db.organization.findUnique({ where: { slug } })) {
      slug = `${slugBase}-${suffix++}`;
    }
    const adminPasswordHash = input.adminPassword
      ? await bcrypt.hash(input.adminPassword, 12)
      : null;
    const entitlementSet = new Set(
      (input.permissionKeys?.length ? input.permissionKeys : PERMISSIONS)
        .filter((p): p is Permission => (PERMISSIONS as readonly string[]).includes(p))
        .filter((p) => !p.startsWith(PLATFORM_PERMISSION_PREFIX)),
    );

    const result = await db.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: input.name.trim(),
          slug,
          primaryEmailDomain: primaryDomain,
          allowedEmailDomains: allowedDomains,
        },
      });
      const user = await tx.user.upsert({
        where: { email: adminEmail },
        update: {
          name: input.adminName.trim(),
          ...(adminPasswordHash ? { passwordHash: adminPasswordHash } : {}),
          emailVerifiedAt: new Date(),
        },
        create: {
          email: adminEmail,
          name: input.adminName.trim(),
          passwordHash: adminPasswordHash,
          emailVerifiedAt: new Date(),
        },
      });
      await tx.userIdentity.upsert({
        where: {
          provider_providerUserId: {
            provider: "PASSWORD",
            providerUserId: adminEmail,
          },
        },
        update: {
          userId: user.id,
          email: adminEmail,
          emailVerified: true,
        },
        create: {
          userId: user.id,
          provider: "PASSWORD",
          providerUserId: adminEmail,
          email: adminEmail,
          emailVerified: true,
        },
      });
      await tx.organizationMember.create({
        data: {
          organizationId: org.id,
          userId: user.id,
          role: "OWNER",
          roleIds: ["OWNER"],
        },
      });
      return { org, user };
    });

    await ensureOrganizationAccessDefaults(result.org.id);
    await this.setEntitlements(actorUserId, result.org.id, [...entitlementSet]);
    await this.audit.log({
      organizationId: result.org.id,
      actorUserId,
      action: "platform.organization.create",
      resource: "organization",
      resourceId: result.org.id,
    });
    return { success: true, organization: result.org, admin: result.user };
  }

  async assertPlatformAdmin(userId: string) {
    const user = await db.user.findUnique({ where: { id: userId } });
    if (user?.platformRole !== "SUPER_ADMIN") {
      throw new AuthorizationError("Platform admin access required");
    }
    return user;
  }

  async listOrganizations(userId: string) {
    await this.assertPlatformAdmin(userId);
    const organizations = await db.organization.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        _count: {
          select: {
            members: true,
            roles: true,
            entitlements: true,
            agents: true,
            campaigns: true,
            calls: true,
          },
        },
      },
    });
    await Promise.all(
      organizations.map((org) => ensureOrganizationAccessDefaults(org.id)),
    );
    const summaries = await Promise.all(
      organizations.map((org) => this.organizationOperationalSummary(org.id)),
    );
    return organizations.map((organization, index) => ({
      ...organization,
      operationalSummary: summaries[index],
    }));
  }

  async setOrganizationBan(
    actorUserId: string,
    organizationId: string,
    banned: boolean,
    reason?: string,
  ) {
    await this.assertPlatformAdmin(actorUserId);
    const organization = await db.organization.findUnique({ where: { id: organizationId } });
    if (!organization) throw new NotFoundError("Organization");
    if (organization.slug === "sonrat-platform") {
      throw new ValidationError("The platform organization cannot be suspended");
    }
    const updated = await db.$transaction(async (tx) => {
      const next = await tx.organization.update({
        where: { id: organizationId },
        data: {
          bannedAt: banned ? new Date() : null,
          banReason: banned ? reason?.trim() || "Suspended by platform administrator" : null,
        },
      });
      if (banned) {
        await tx.session.deleteMany({ where: { organizationId } });
      }
      return next;
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: banned ? "platform.organization.ban" : "platform.organization.unban",
      resource: "organization",
      resourceId: organizationId,
      before: { bannedAt: organization.bannedAt, banReason: organization.banReason },
      after: { bannedAt: updated.bannedAt, banReason: updated.banReason },
    });
    return updated;
  }

  async getOrganizationAccess(userId: string, organizationId: string) {
    await this.assertCanAdministerOrg(userId, organizationId);
    await ensureOrganizationAccessDefaults(organizationId);
    const [organization, roles, entitlements, members, operationalSummary] =
      await Promise.all([
        db.organization.findUnique({ where: { id: organizationId } }),
        db.organizationRole.findMany({
          where: { organizationId },
          orderBy: [{ isSystem: "desc" }, { name: "asc" }],
          include: { permissions: true },
        }),
        db.organizationEntitlement.findMany({
          where: { organizationId },
          orderBy: { permissionKey: "asc" },
        }),
        db.organizationMember.findMany({
          where: { organizationId },
          include: { user: true },
          orderBy: { createdAt: "desc" },
        }),
        this.organizationOperationalSummary(organizationId),
      ]);
    if (!organization) throw new NotFoundError("Organization");
    return { organization, roles, entitlements, members, operationalSummary };
  }

  async assertCanAdministerOrg(userId: string, organizationId: string) {
    const user = await db.user.findUnique({
      where: { id: userId },
      include: { memberships: true },
    });
    if (!user) throw new NotFoundError("User");
    if (user.platformRole === "SUPER_ADMIN") return user;
    const membership = user.memberships.find((m) => m.organizationId === organizationId);
    if (!membership || membership.isBlocked) {
      throw new AuthorizationError("Organization admin access required");
    }
    const permissions = await permissionsForMembership({
      organizationId,
      role: membership.role,
      roleIds: membership.roleIds,
      platformRole: user.platformRole,
    });
    if (!permissions.includes("user.administer_roles_permissions")) {
      throw new AuthorizationError("Role administration permission required");
    }
    return user;
  }

  async listUsers(
    organizationId: string,
    query: { page?: number; limit?: number; name?: string; email?: string },
  ) {
    await ensureOrganizationAccessDefaults(organizationId);
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 10));
    const where = {
      organizationId,
      user: {
        deletedAt: null,
        ...(query.name
          ? { name: { contains: query.name, mode: "insensitive" as const } }
          : {}),
        ...(query.email
          ? { email: { contains: query.email, mode: "insensitive" as const } }
          : {}),
      },
    };
    const [total, rows] = await Promise.all([
      db.organizationMember.count({ where }),
      db.organizationMember.findMany({
        where,
        include: { user: true },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    return {
      success: true,
      data: rows.map((row) => ({
        uid: row.userId,
        username: row.user.name,
        useremail: row.user.email,
        role_ids: row.roleIds.length ? row.roleIds : [row.role],
        is_approved: row.isApproved,
        is_blocked: row.isBlocked,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasPrev: page > 1,
        hasNext: page < totalPages,
      },
    };
  }

  async createUser(
    organizationId: string,
    actorUserId: string,
    input: {
      username: string;
      useremail: string;
      password?: string;
      role_ids?: string[];
      is_approved?: boolean;
    },
  ) {
    await ensureOrganizationAccessDefaults(organizationId);
    const org = await db.organization.findUnique({ where: { id: organizationId } });
    if (!org) throw new NotFoundError("Organization");
    const email = normalizeEmail(input.useremail);
    if (!orgAllowsEmail(org, email)) {
      throw new ValidationError(
        `User email must belong to ${org.allowedEmailDomains.join(", ") || org.primaryEmailDomain || "the company domain"}`,
      );
    }
    const allowedRoleIds = await this.assignableRoleKeys(organizationId);
    const roleIds = this.normalizeAssignableRoles(input.role_ids, allowedRoleIds);
    const passwordHash = input.password ? await bcrypt.hash(input.password, 12) : null;

    const result = await db.$transaction(async (tx) => {
      const user = await tx.user.upsert({
        where: { email },
        update: {
          name: input.username,
          ...(passwordHash ? { passwordHash } : {}),
          emailVerifiedAt: new Date(),
        },
        create: {
          email,
          name: input.username,
          passwordHash,
          emailVerifiedAt: new Date(),
        },
      });
      const membership = await tx.organizationMember.upsert({
        where: { organizationId_userId: { organizationId, userId: user.id } },
        update: {
          role: this.primaryEnumRole(roleIds),
          roleIds,
          isApproved: input.is_approved ?? true,
          isBlocked: false,
        },
        create: {
          organizationId,
          userId: user.id,
          role: this.primaryEnumRole(roleIds),
          roleIds,
          isApproved: input.is_approved ?? true,
        },
      });
      return { user, membership };
    });

    await this.audit.log({
      organizationId,
      actorUserId,
      action: "access.user.create",
      resource: "user",
      resourceId: result.user.id,
    });

    return { success: true, data: result };
  }

  async updateUser(
    organizationId: string,
    actorUserId: string,
    userId: string,
    input: {
      username?: string;
      useremail?: string;
      is_approved?: boolean;
      is_blocked?: boolean;
      role_ids?: string[];
      password?: string;
    },
  ) {
    await ensureOrganizationAccessDefaults(organizationId);
    const membership = await db.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      include: { user: true, organization: true },
    });
    if (!membership) throw new NotFoundError("Organization membership");
    if (membership.role === "OWNER" && (input.is_approved === false || input.is_blocked === true)) {
      throw new ValidationError("The organization owner cannot be blocked or have approval revoked");
    }

    const updateUser: Record<string, unknown> = {};
    if (input.username !== undefined) updateUser.name = input.username;
    if (input.useremail !== undefined) {
      const email = normalizeEmail(input.useremail);
      if (!orgAllowsEmail(membership.organization, email)) {
        throw new ValidationError("User email must belong to the company domain");
      }
      updateUser.email = email;
    }
    if (input.password) updateUser.passwordHash = await bcrypt.hash(input.password, 12);

    const memberUpdate: Record<string, unknown> = {};
    if (input.is_approved !== undefined) memberUpdate.isApproved = input.is_approved;
    if (input.is_blocked !== undefined) memberUpdate.isBlocked = input.is_blocked;
    if (input.role_ids !== undefined) {
      const allowedRoleIds = await this.assignableRoleKeys(organizationId);
      const roleIds = this.normalizeAssignableRoles(
        input.role_ids,
        allowedRoleIds,
        membership.roleIds.length ? membership.roleIds : [membership.role],
      );
      memberUpdate.roleIds = roleIds;
      memberUpdate.role = this.primaryEnumRole(roleIds);
    }

    await db.$transaction([
      Object.keys(updateUser).length
        ? db.user.update({ where: { id: userId }, data: updateUser })
        : db.user.findUniqueOrThrow({ where: { id: userId } }),
      Object.keys(memberUpdate).length
        ? db.organizationMember.update({
            where: { id: membership.id },
            data: memberUpdate,
          })
        : db.organizationMember.findUniqueOrThrow({ where: { id: membership.id } }),
    ]);

    await this.audit.log({
      organizationId,
      actorUserId,
      action: "access.user.update",
      resource: "user",
      resourceId: userId,
    });

    return { success: true };
  }

  async updateUserRoles(
    organizationId: string,
    actorUserId: string,
    userId: string,
    requestedRoleIds: string[],
  ) {
    await ensureOrganizationAccessDefaults(organizationId);
    const membership = await db.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
    });
    if (!membership) throw new NotFoundError("Organization membership");

    const allowedRoleIds = await this.assignableRoleKeys(organizationId);
    const roleIds = this.normalizeAssignableRoles(
      requestedRoleIds,
      allowedRoleIds,
      membership.roleIds.length ? membership.roleIds : [membership.role],
    );
    const role = this.primaryEnumRole(roleIds);

    await db.organizationMember.update({
      where: { id: membership.id },
      data: { roleIds, role },
    });

    const permissions = await permissionsForMembership({
      organizationId,
      role,
      roleIds,
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "access.user.roles.update",
      resource: "user",
      resourceId: userId,
      metadata: { roleIds },
    });

    return { success: true, data: { role_ids: roleIds, permissions } };
  }

  async deleteUser(organizationId: string, actorUserId: string, userId: string) {
    if (actorUserId === userId)
      throw new ValidationError("You cannot remove your own organization membership");
    const membership = await db.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
    });
    if (!membership) throw new NotFoundError("Organization membership");
    if (membership.role === "OWNER")
      throw new ValidationError("Owner cannot be removed from organization");
    await db.organizationMember.delete({ where: { id: membership.id } });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "access.user.remove",
      resource: "user",
      resourceId: userId,
    });
    return { success: true };
  }

  async listRoles(organizationId: string) {
    await ensureOrganizationAccessDefaults(organizationId);
    const [roles, members] = await Promise.all([
      db.organizationRole.findMany({
        where: { organizationId },
        orderBy: [{ isSystem: "desc" }, { name: "asc" }],
      }),
      db.organizationMember.findMany({
        where: { organizationId },
        include: { user: true },
      }),
    ]);
    const assignments: Record<
      string,
      {
        count: number;
        users: Array<{ id: string; name: string; email: string; disabled: boolean }>;
      }
    > = {};
    for (const role of roles) assignments[role.key] = { count: 0, users: [] };
    for (const member of members) {
      for (const roleId of member.roleIds.length ? member.roleIds : [member.role]) {
        if (!assignments[roleId]) assignments[roleId] = { count: 0, users: [] };
        assignments[roleId].users.push({
          id: member.userId,
          name: member.user.name,
          email: member.user.email,
          disabled: member.isBlocked,
        });
      }
    }
    Object.values(assignments).forEach((a) => {
      a.count = a.users.length;
    });
    return {
      success: true,
      data: roles.map((role) => ({
        role_id: role.key,
        role_name: role.name,
        description: role.description,
        is_system: role.isSystem,
        is_assignable: role.isAssignable,
      })),
      assignments,
    };
  }

  async createRole(
    organizationId: string,
    actorUserId: string,
    input: { roleName?: string; name?: string; description?: string },
  ) {
    const key = this.roleKey(input.roleName || input.name || "");
    if (!key) throw new ValidationError("Role name required");
    await ensureOrganizationAccessDefaults(organizationId);
    const entitlement = await db.organizationEntitlement.count({
      where: { organizationId, enabled: true },
    });
    if (!entitlement) throw new ValidationError("Company has no enabled modules");
    await db.organizationRole
      .create({
        data: {
          organizationId,
          key,
          name: input.name || input.roleName || key,
          description: input.description || "",
          isSystem: false,
          isAssignable: true,
        },
      })
      .catch((error) => {
        if (String(error?.code) === "P2002")
          throw new ConflictError("Role already exists");
        throw error;
      });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "access.role.create",
      resource: "role",
      resourceId: key,
    });
    return { success: true };
  }

  async updateRole(
    organizationId: string,
    actorUserId: string,
    roleKey: string,
    input: { role_name?: string; description?: string },
  ) {
    await ensureOrganizationAccessDefaults(organizationId);
    const role = await db.organizationRole.findUnique({
      where: { organizationId_key: { organizationId, key: roleKey } },
    });
    if (!role) throw new NotFoundError("Role");
    if (role.isSystem && input.role_name && input.role_name !== role.name) {
      throw new ValidationError("System role names cannot be changed");
    }
    await db.organizationRole.update({
      where: { id: role.id },
      data: {
        ...(input.role_name && !role.isSystem ? { name: input.role_name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
      },
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "access.role.update",
      resource: "role",
      resourceId: role.id,
    });
    return { success: true };
  }

  async deleteRole(organizationId: string, actorUserId: string, roleKey: string) {
    const role = await db.organizationRole.findUnique({
      where: { organizationId_key: { organizationId, key: roleKey } },
    });
    if (!role) throw new NotFoundError("Role");
    if (role.isSystem) throw new ValidationError("System roles cannot be deleted");
    const assigned = await db.organizationMember.count({
      where: { organizationId, roleIds: { has: roleKey } },
    });
    if (assigned)
      throw new ConflictError(
        `Role is assigned to ${assigned} user${assigned === 1 ? "" : "s"}; reassign them before deleting it`,
      );
    await db.$transaction(async (tx) => {
      await tx.organizationRole.delete({ where: { id: role.id } });
      const members = await tx.organizationMember.findMany({ where: { organizationId } });
      for (const member of members) {
        const roleIds = member.roleIds.filter((id) => id !== roleKey);
        await tx.organizationMember.update({
          where: { id: member.id },
          data: {
            roleIds,
            role: this.primaryEnumRole(roleIds),
          },
        });
      }
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "access.role.delete",
      resource: "role",
      resourceId: role.id,
    });
    return { success: true };
  }

  async getMatrix(organizationId: string) {
    await ensureOrganizationAccessDefaults(organizationId);
    const [roles, rolePermissions, entitlements] = await Promise.all([
      db.organizationRole.findMany({
        where: { organizationId },
        orderBy: { name: "asc" },
      }),
      db.organizationRolePermission.findMany({ where: { organizationId } }),
      db.organizationEntitlement.findMany({ where: { organizationId, enabled: true } }),
    ]);
    const enabled = new Set(entitlements.map((e) => e.permissionKey));
    const allowedMap = new Map(
      rolePermissions.map((rp) => [`${rp.roleId}::${rp.permissionKey}`, rp.allowed]),
    );
    const permissions = PERMISSIONS.filter(
      (p) => !p.startsWith(PLATFORM_PERMISSION_PREFIX),
    ).map((permission) => {
      const allowed: Record<string, boolean> = {};
      roles.forEach((role) => {
        allowed[role.key] =
          enabled.has(permission) && !!allowedMap.get(`${role.id}::${permission}`);
      });
      return {
        key: permission,
        page: permission.split(".")[0],
        allowed,
        enabled: enabled.has(permission),
      };
    });
    return { roles, permissions };
  }

  async saveMatrix(
    organizationId: string,
    actorUserId: string,
    changes: Array<{ role_id?: string; permission_key?: string; allowed?: boolean }>,
  ) {
    await ensureOrganizationAccessDefaults(organizationId);
    const entitlements = await db.organizationEntitlement.findMany({
      where: { organizationId, enabled: true },
    });
    const enabled = new Set(entitlements.map((e) => e.permissionKey));
    for (const change of changes) {
      if (!change.role_id || !change.permission_key) continue;
      if (!enabled.has(change.permission_key)) {
        throw new AuthorizationError(
          `Company is not entitled to ${change.permission_key}`,
        );
      }
      const role = await db.organizationRole.findUnique({
        where: { organizationId_key: { organizationId, key: change.role_id } },
      });
      if (!role) throw new NotFoundError("Role");
      await db.organizationRolePermission.upsert({
        where: {
          roleId_permissionKey: { roleId: role.id, permissionKey: change.permission_key },
        },
        update: { allowed: !!change.allowed },
        create: {
          organizationId,
          roleId: role.id,
          permissionKey: change.permission_key,
          allowed: !!change.allowed,
        },
      });
    }
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "access.permissions.update",
      resource: "role_permission",
    });
    return { success: true };
  }

  async setEntitlements(
    actorUserId: string,
    organizationId: string,
    permissionKeys: string[],
  ) {
    await this.assertPlatformAdmin(actorUserId);
    await ensureOrganizationAccessDefaults(organizationId);
    const allowed = new Set(
      permissionKeys.filter(
        (p): p is Permission =>
          (PERMISSIONS as readonly string[]).includes(p) &&
          !p.startsWith(PLATFORM_PERMISSION_PREFIX),
      ),
    );
    await db.$transaction(async (tx) => {
      for (const permissionKey of PERMISSIONS.filter(
        (p) => !p.startsWith(PLATFORM_PERMISSION_PREFIX),
      )) {
        await tx.organizationEntitlement.upsert({
          where: { organizationId_permissionKey: { organizationId, permissionKey } },
          update: { enabled: allowed.has(permissionKey) },
          create: { organizationId, permissionKey, enabled: allowed.has(permissionKey) },
        });
        if (!allowed.has(permissionKey)) {
          await tx.organizationRolePermission.updateMany({
            where: { organizationId, permissionKey },
            data: { allowed: false },
          });
        }
      }
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "platform.entitlements.update",
      resource: "organization",
      resourceId: organizationId,
    });
    return { success: true };
  }

  async updateOrganizationSecurity(
    actorUserId: string,
    organizationId: string,
    input: { primaryEmailDomain?: string | null; allowedEmailDomains?: string[] },
  ) {
    await this.assertPlatformAdmin(actorUserId);
    const normalizeDomain = (domain: string) =>
      domain.trim().toLowerCase().replace(/^@/, "");
    const primaryEmailDomain =
      input.primaryEmailDomain === null || input.primaryEmailDomain === undefined
        ? input.primaryEmailDomain
        : normalizeDomain(input.primaryEmailDomain);
    const allowedEmailDomains = input.allowedEmailDomains
      ? [...new Set(input.allowedEmailDomains.map(normalizeDomain).filter(Boolean))]
      : undefined;
    await db.organization.update({
      where: { id: organizationId },
      data: {
        ...(primaryEmailDomain !== undefined ? { primaryEmailDomain } : {}),
        ...(allowedEmailDomains !== undefined ? { allowedEmailDomains } : {}),
      },
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "platform.organization_security.update",
      resource: "organization",
      resourceId: organizationId,
    });
    return { success: true };
  }

  async getOrganizationOperations(actorUserId: string, organizationId: string) {
    await this.assertPlatformAdmin(actorUserId);
    const [organization, account, charges, pendingProviderEvents, recentAudit] =
      await Promise.all([
        db.organization.findUnique({
          where: { id: organizationId },
          select: {
            id: true,
            name: true,
            callingPlan: true,
            maxConcurrentCalls: true,
            reservedInboundCalls: true,
            maxOutboundCps: true,
            retentionDays: true,
            telephonyProvider: true,
          },
        }),
        db.voiceLinkAccount.findUnique({ where: { organizationId } }),
        db.voiceLinkCharge.aggregate({
          where: { organizationId },
          _sum: { amount: true, talkSeconds: true },
          _count: { _all: true },
        }),
        db.webhookEvent.count({
          where: { organizationId, provider: "voicelink", processedAt: null },
        }),
        db.auditLog.findMany({
          where: { organizationId },
          orderBy: { createdAt: "desc" },
          take: 10,
          select: {
            id: true,
            action: true,
            resource: true,
            resourceId: true,
            createdAt: true,
          },
        }),
      ]);
    if (!organization) throw new NotFoundError("Organization");
    return {
      organization,
      provider: account
        ? {
            state: account.state,
            providerClientId: account.providerClientId,
            kycComplete: account.kycComplete,
            allocatedChannels: account.allocatedChannels,
            desiredChannels: account.desiredChannels,
            allocatedCps: account.allocatedCps,
            capacitySyncedAt: account.capacitySyncedAt,
            provisioningStatus: account.provisioningStatus,
            provisioningError: account.provisioningError,
            provisionedAt: account.provisionedAt,
            balance: account.balance?.toString() ?? null,
            currency: account.currency,
            suspendedAt: account.suspendedAt,
            suspendedReason: account.suspendedReason,
          }
        : null,
      usage: {
        finalizedCalls: charges._count._all,
        talkSeconds: charges._sum.talkSeconds ?? 0,
        providerCost: charges._sum.amount?.toString() ?? "0",
        pendingProviderEvents,
      },
      recentAudit,
    };
  }

  async updateOrganizationCallingPolicy(
    actorUserId: string,
    organizationId: string,
    input: {
      callingPlan?: string;
      maxConcurrentCalls?: number;
      reservedInboundCalls?: number;
      maxOutboundCps?: number;
      retentionDays?: number;
    },
  ) {
    await this.assertPlatformAdmin(actorUserId);
    const current = await db.organization.findUnique({ where: { id: organizationId } });
    if (!current) throw new NotFoundError("Organization");
    const maxConcurrentCalls = input.maxConcurrentCalls ?? current.maxConcurrentCalls;
    const reservedInboundCalls = input.reservedInboundCalls ?? current.reservedInboundCalls;
    if (reservedInboundCalls > maxConcurrentCalls)
      throw new ValidationError("Reserved inbound calls cannot exceed maximum concurrent calls");
    const updated = await db.organization.update({
      where: { id: organizationId },
      data: {
        ...(input.callingPlan !== undefined
          ? { callingPlan: input.callingPlan.trim().toUpperCase() }
          : {}),
        ...(input.maxConcurrentCalls !== undefined ? { maxConcurrentCalls } : {}),
        ...(input.reservedInboundCalls !== undefined ? { reservedInboundCalls } : {}),
        ...(input.maxOutboundCps !== undefined
          ? { maxOutboundCps: input.maxOutboundCps }
          : {}),
        ...(input.retentionDays !== undefined ? { retentionDays: input.retentionDays } : {}),
      },
      select: {
        id: true,
        callingPlan: true,
        maxConcurrentCalls: true,
        reservedInboundCalls: true,
        maxOutboundCps: true,
        retentionDays: true,
      },
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "platform.calling_policy.update",
      resource: "organization",
      resourceId: organizationId,
      metadata: { before: {
        callingPlan: current.callingPlan,
        maxConcurrentCalls: current.maxConcurrentCalls,
        reservedInboundCalls: current.reservedInboundCalls,
        maxOutboundCps: current.maxOutboundCps,
        retentionDays: current.retentionDays,
      }, after: updated },
    });
    return updated;
  }

  async getOrganizationBilling(actorUserId: string, organizationId: string) {
    await this.assertPlatformAdmin(actorUserId);
    const organization = await db.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true },
    });
    if (!organization) throw new NotFoundError("Organization");
    const [subscription, payments, paidTotals, credits] = await Promise.all([
      db.organizationSubscription.findUnique({ where: { organizationId } }),
      db.platformPayment.findMany({
        where: { organizationId },
        orderBy: { createdAt: "desc" },
        take: 50,
        include: { recordedBy: { select: { id: true, name: true, email: true } } },
      }),
      db.platformPayment.aggregate({
        where: { organizationId, status: "PAID" },
        _sum: { amountMinor: true },
        _count: { _all: true },
      }),
      new CreditService().summary(organizationId),
    ]);
    return {
      organization,
      subscription,
      credits,
      payments,
      totals: {
        paidAmountMinor: paidTotals._sum.amountMinor ?? 0,
        paidPayments: paidTotals._count._all,
      },
    };
  }

  async grantOrganizationCredits(
    actorUserId: string,
    organizationId: string,
    input: {
      credits: string;
      operationKey: string;
      description: string;
      expiresAt?: string | null;
      enforce?: boolean;
    },
  ) {
    await this.assertPlatformAdmin(actorUserId);
    const amount = BigInt(input.credits);
    if (amount <= 0n || amount > 100_000_000n)
      throw new ValidationError("Credit grant must be between 1 and 100,000,000");
    const result = await new CreditService().grant({
      organizationId,
      credits: amount,
      source: "PLATFORM_ADMIN",
      sourceReference: input.operationKey,
      idempotencyKey: `admin:grant:${input.operationKey}`,
      actorUserId,
      description: input.description,
      expiresAt: input.expiresAt ? new Date(input.expiresAt) : undefined,
      enforcementMode: input.enforce === false ? "MONITOR" : "ENFORCE",
      metadata: { grantedWithoutPayment: true },
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "platform.credits.grant",
      resource: "credit_account",
      metadata: { credits: input.credits, operationKey: input.operationKey, description: input.description },
    });
    return result;
  }

  async updateOrganizationSubscription(
    actorUserId: string,
    organizationId: string,
    input: {
      planKey: string;
      status: string;
      currency: string;
      monthlyPriceMinor: number;
      channelEntitlement: number;
      providerPlanId?: string | null;
      currentPeriodStart?: string | null;
      currentPeriodEnd?: string | null;
      cancelAtPeriodEnd?: boolean;
    },
  ) {
    await this.assertPlatformAdmin(actorUserId);
    const organization = await db.organization.findUnique({
      where: { id: organizationId },
      select: { id: true },
    });
    if (!organization) throw new NotFoundError("Organization");
    const before = await db.organizationSubscription.findUnique({
      where: { organizationId },
    });
    const data = {
      planKey: input.planKey.trim().toUpperCase(),
      status: input.status.trim().toUpperCase(),
      currency: input.currency.trim().toUpperCase(),
      monthlyPriceMinor: input.monthlyPriceMinor,
      channelEntitlement: VoiceLinkCapacityService.validateEntitlement(
        input.channelEntitlement,
      ),
      provisioningStatus: "PENDING" as const,
      provisioningError: null,
      provider: input.providerPlanId?.trim() ? "cashfree" : null,
      providerPlanId: input.providerPlanId?.trim() || null,
      currentPeriodStart: input.currentPeriodStart
        ? new Date(input.currentPeriodStart)
        : null,
      currentPeriodEnd: input.currentPeriodEnd ? new Date(input.currentPeriodEnd) : null,
      cancelAtPeriodEnd: input.cancelAtPeriodEnd ?? false,
    };
    const subscription = await db.organizationSubscription.upsert({
      where: { organizationId },
      create: { organizationId, ...data },
      update: data,
    });
    await db.organization.update({
      where: { id: organizationId },
      data: {
        callingPlan: data.planKey,
        maxConcurrentCalls: data.channelEntitlement,
      },
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "platform.subscription.update",
      resource: "organization_subscription",
      resourceId: subscription.id,
      metadata: { before, after: subscription },
    });
    try {
      await new VoiceLinkCapacityService().provision(organizationId, {
        reason: before ? "SUBSCRIPTION_CHANGED" : "SUBSCRIPTION_ACTIVATED",
        actorUserId,
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message.slice(0, 500)
          : "Telephony provisioning requires administrator review";
      await db.organizationSubscription.update({
        where: { id: subscription.id },
        data: {
          provisioningStatus: "ACTION_REQUIRED",
          provisioningError: message,
        },
      });
    }
    return db.organizationSubscription.findUniqueOrThrow({
      where: { id: subscription.id },
    });
  }

  async recordPlatformPayment(
    actorUserId: string,
    organizationId: string,
    input: {
      amountMinor: number;
      currency: string;
      status: string;
      method: string;
      externalReference?: string;
      description?: string;
    },
  ) {
    await this.assertPlatformAdmin(actorUserId);
    const organization = await db.organization.findUnique({
      where: { id: organizationId },
      select: { id: true },
    });
    if (!organization) throw new NotFoundError("Organization");
    const status = input.status.trim().toUpperCase();
    const payment = await db.platformPayment.create({
      data: {
        organizationId,
        amountMinor: input.amountMinor,
        currency: input.currency.trim().toUpperCase(),
        status,
        method: input.method.trim().toUpperCase(),
        externalReference: input.externalReference?.trim() || null,
        description: input.description?.trim() || null,
        paidAt: status === "PAID" ? new Date() : null,
        recordedById: actorUserId,
      },
      include: { recordedBy: { select: { id: true, name: true, email: true } } },
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "platform.payment.record",
      resource: "platform_payment",
      resourceId: payment.id,
      metadata: {
        amountMinor: payment.amountMinor,
        currency: payment.currency,
        status: payment.status,
        method: payment.method,
        externalReference: payment.externalReference,
        description: payment.description,
        paidAt: payment.paidAt,
      },
    });
    return payment;
  }

  async updatePlatformPaymentStatus(
    actorUserId: string,
    organizationId: string,
    paymentId: string,
    statusInput: string,
  ) {
    await this.assertPlatformAdmin(actorUserId);
    const existing = await db.platformPayment.findFirst({
      where: { id: paymentId, organizationId },
    });
    if (!existing) throw new NotFoundError("Payment");
    const status = statusInput.trim().toUpperCase();
    const payment = await db.platformPayment.update({
      where: { id: paymentId },
      data: { status, paidAt: status === "PAID" ? existing.paidAt ?? new Date() : null },
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "platform.payment_status.update",
      resource: "platform_payment",
      resourceId: paymentId,
      before: { status: existing.status, paidAt: existing.paidAt },
      after: { status: payment.status, paidAt: payment.paidAt },
    });
    return payment;
  }

  async createInvitation(
    organizationId: string,
    actorUserId: string,
    input: { email: string; role_ids?: string[]; expiresInDays?: number },
  ) {
    await ensureOrganizationAccessDefaults(organizationId);
    const org = await db.organization.findUnique({ where: { id: organizationId } });
    if (!org) throw new NotFoundError("Organization");
    const email = normalizeEmail(input.email);
    if (!orgAllowsEmail(org, email))
      throw new ValidationError("Invited email must belong to the company domain");
    const allowedRoleIds = await this.assignableRoleKeys(organizationId);
    const roleIds = this.normalizeAssignableRoles(input.role_ids, allowedRoleIds);
    const token = generateToken(32);
    const tokenHash = hashToken(token);
    const expiresAt = new Date(
      Date.now() + (input.expiresInDays ?? 7) * 24 * 60 * 60 * 1000,
    );
    await db.organizationInvitation.create({
      data: {
        organizationId,
        email,
        roleIds,
        tokenHash,
        expiresAt,
        invitedById: actorUserId,
      },
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "access.invitation.create",
      resource: "invitation",
    });
    return { token, expiresAt };
  }

  async listAuditLogs(
    organizationId: string | null,
    query: {
      page?: number;
      limit?: number;
      name?: string;
      email?: string;
      module?: string | string[];
      action?: string | string[];
      dateFrom?: string;
      dateTo?: string;
    },
  ) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const list = (value?: string | string[]) =>
      (Array.isArray(value) ? value : String(value || "").split(","))
        .map((item) => item.trim())
        .filter(Boolean);
    const actions = list(query.action);
    const modules = list(query.module);
    const createdAt: { gte?: Date; lte?: Date } = {};
    if (query.dateFrom) createdAt.gte = new Date(`${query.dateFrom}T00:00:00.000Z`);
    if (query.dateTo) createdAt.lte = new Date(`${query.dateTo}T23:59:59.999Z`);
    const mutationActionFilter = organizationId
      ? {
          actorUserId: { not: null },
          OR: [
            { action: { contains: ".create", mode: "insensitive" as const } },
            { action: { contains: ".update", mode: "insensitive" as const } },
            { action: { contains: ".delete", mode: "insensitive" as const } },
            { action: { contains: ".clone", mode: "insensitive" as const } },
            { action: { contains: ".patch_section", mode: "insensitive" as const } },
            { action: { contains: ".save_draft", mode: "insensitive" as const } },
          ],
        }
      : {
          OR: [
            { action: { equals: "platform.payment.record" } },
            { action: { equals: "platform.payment_status.update" } },
          ],
        };
    const filterClauses = [
      mutationActionFilter,
      ...(actions.length
        ? [
            {
              OR: actions.map((action) => ({
                action: { contains: action, mode: "insensitive" as const },
              })),
            },
          ]
        : []),
      ...(modules.length
        ? [
            {
              OR: modules.flatMap((module) => [
                { action: { contains: module, mode: "insensitive" as const } },
                { resource: { contains: module, mode: "insensitive" as const } },
              ]),
            },
          ]
        : []),
    ];

    const where = {
      ...(organizationId ? { organizationId } : {}),
      ...(Object.keys(createdAt).length ? { createdAt } : {}),
      ...(filterClauses.length ? { AND: filterClauses } : {}),
      ...(query.name || query.email
        ? {
            actor: {
              ...(query.name
                ? { name: { contains: query.name, mode: "insensitive" as const } }
                : {}),
              ...(query.email
                ? { email: { contains: query.email, mode: "insensitive" as const } }
                : {}),
            },
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      db.auditLog.count({ where }),
      db.auditLog.findMany({
        where,
        include: {
          actor: { select: { name: true, email: true } },
          organization: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    return {
      items: rows.map((row) => {
        const metadata = row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
          ? row.metadata as Record<string, unknown>
          : {};
        const rawAction = row.action.toLowerCase();
        const action = rawAction.includes("clone")
          ? "Clone"
          : rawAction.includes("delete")
            ? "Delete"
            : rawAction.includes("create") || rawAction.includes("payment.record")
              ? "Create"
              : "Edit";
        return {
        id: row.id,
        timestamp: row.createdAt.toISOString(),
        timestampUtc: row.createdAt.toISOString(),
        timestampRaw: row.createdAt.toISOString(),
        user: row.actor?.name || "System",
        userEmail: row.actor?.email || "",
        scope: row.organizationId ? "Organization" : "Platform",
        organization: row.organization?.name ?? null,
        action,
        rawAction: row.action,
        details: row.resourceId ? `${row.resource} ${row.resourceId}` : row.resource,
        record: row.resourceId || row.resource,
        pagePath: row.resource,
        module: row.action.split(".")[0] || row.resource,
        before: metadata.before ?? (action === "Delete" ? metadata : null),
        after: metadata.after ?? (action === "Create" || action === "Clone" ? metadata : null),
        createdData: action === "Create" ? metadata.after ?? metadata : null,
        clonedData: action === "Clone" ? metadata.after ?? metadata : null,
        deletedData: action === "Delete" ? metadata.before ?? metadata : null,
        paymentDetails: row.action.startsWith("platform.payment") ? metadata : null,
      };
      }),
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasPrev: page > 1,
        hasNext: page < totalPages,
      },
    };
  }

  async listTaxonomyCatalogs(organizationId: string) {
    const taxonomyOrganizationId = await this.globalTaxonomyOrganizationId();
    const rows = await db.taxonomyCatalog.findMany({
      where: { organizationId: taxonomyOrganizationId },
      orderBy: [{ title: "asc" }],
    });
    return rows.map((row) => this.presentTaxonomyCatalog(row));
  }

  async createTaxonomyCatalog(
    organizationId: string,
    actorUserId: string,
    input: { title: string; description?: string; catalogKey?: string },
  ) {
    const taxonomyOrganizationId = await this.globalTaxonomyOrganizationId();
    const catalogKey = this.roleKey(input.catalogKey || input.title);
    if (!catalogKey) throw new ValidationError("Module key is required");
    const catalog = await db.taxonomyCatalog
      .create({
        data: {
          organizationId: taxonomyOrganizationId,
          title: input.title.trim(),
          description: input.description?.trim() || "",
          catalogKey,
          internalId: catalogKey,
        },
      })
      .catch((error) => {
        if (String(error?.code) === "P2002")
          throw new ConflictError("Module already exists");
        throw error;
      });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "taxonomy.catalog.create",
      resource: "taxonomy_catalog",
      resourceId: catalog.id,
    });
    return this.presentTaxonomyCatalog(catalog);
  }

  async updateTaxonomyCatalog(
    organizationId: string,
    actorUserId: string,
    catalogId: string,
    input: { title?: string; description?: string; catalogKey?: string },
  ) {
    const existing = await this.findTaxonomyCatalog(organizationId, catalogId);
    const catalogKey = input.catalogKey ? this.roleKey(input.catalogKey) : undefined;
    const updated = await db.taxonomyCatalog.update({
      where: { id: existing.id },
      data: {
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.description !== undefined
          ? { description: input.description.trim() }
          : {}),
        ...(catalogKey ? { catalogKey, internalId: catalogKey } : {}),
      },
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "taxonomy.catalog.update",
      resource: "taxonomy_catalog",
      resourceId: updated.id,
    });
    return this.presentTaxonomyCatalog(updated);
  }

  async deleteTaxonomyCatalog(
    organizationId: string,
    actorUserId: string,
    catalogId: string,
  ) {
    const existing = await this.findTaxonomyCatalog(organizationId, catalogId);
    await db.taxonomyCatalog.delete({ where: { id: existing.id } });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "taxonomy.catalog.delete",
      resource: "taxonomy_catalog",
      resourceId: existing.id,
    });
    return { success: true };
  }

  async listTaxonomyTerms(organizationId: string, catalogId: string) {
    const catalog = await this.findTaxonomyCatalog(organizationId, catalogId);
    const rows = await db.taxonomyTerm.findMany({
      where: { organizationId: catalog.organizationId, catalogId: catalog.id },
      orderBy: [{ label: "asc" }],
    });
    return rows.map((row) => this.presentTaxonomyTerm(row));
  }

  async createTaxonomyTerm(
    organizationId: string,
    actorUserId: string,
    catalogId: string,
    input: { label: string; description?: string; key?: string; pairs?: unknown },
  ) {
    const catalog = await this.findTaxonomyCatalog(organizationId, catalogId);
    const key = this.roleKey(input.key || input.label);
    const term = await db.taxonomyTerm
      .create({
        data: {
          organizationId: catalog.organizationId,
          catalogId: catalog.id,
          label: input.label.trim(),
          description: input.description?.trim() || "",
          key,
          pairs: this.safePairs(input.pairs),
        },
      })
      .catch((error) => {
        if (String(error?.code) === "P2002")
          throw new ConflictError("Field already exists in this module");
        throw error;
      });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "taxonomy.term.create",
      resource: "taxonomy_term",
      resourceId: term.id,
    });
    return this.presentTaxonomyTerm(term);
  }

  async updateTaxonomyTerm(
    organizationId: string,
    actorUserId: string,
    catalogId: string,
    termId: string,
    input: { label?: string; description?: string; key?: string; pairs?: unknown },
  ) {
    const catalog = await this.findTaxonomyCatalog(organizationId, catalogId);
    const existing = await db.taxonomyTerm.findFirst({
      where: {
        organizationId: catalog.organizationId,
        catalogId: catalog.id,
        OR: [{ id: termId }, { key: termId }],
      },
    });
    if (!existing) throw new NotFoundError("Taxonomy field");
    const updated = await db.taxonomyTerm.update({
      where: { id: existing.id },
      data: {
        ...(input.label !== undefined ? { label: input.label.trim() } : {}),
        ...(input.description !== undefined
          ? { description: input.description.trim() }
          : {}),
        ...(input.key !== undefined ? { key: this.roleKey(input.key) } : {}),
        ...(input.pairs !== undefined ? { pairs: this.safePairs(input.pairs) } : {}),
      },
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "taxonomy.term.update",
      resource: "taxonomy_term",
      resourceId: updated.id,
    });
    return this.presentTaxonomyTerm(updated);
  }

  async deleteTaxonomyTerm(
    organizationId: string,
    actorUserId: string,
    catalogId: string,
    termId: string,
  ) {
    const catalog = await this.findTaxonomyCatalog(organizationId, catalogId);
    const existing = await db.taxonomyTerm.findFirst({
      where: {
        organizationId: catalog.organizationId,
        catalogId: catalog.id,
        OR: [{ id: termId }, { key: termId }],
      },
    });
    if (!existing) throw new NotFoundError("Taxonomy field");
    await db.taxonomyTerm.delete({ where: { id: existing.id } });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "taxonomy.term.delete",
      resource: "taxonomy_term",
      resourceId: existing.id,
    });
    return { success: true };
  }

  private async organizationOperationalSummary(
    organizationId: string,
  ): Promise<OrganizationOperationalSummary> {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [
      users,
      blockedUsers,
      agents,
      publishedAgents,
      campaigns,
      activeCampaigns,
      contacts,
      leads,
      phoneNumbers,
      callsTotal,
      callsLast30Days,
      activeCalls,
      openTickets,
      totalTickets,
      products,
      activeProducts,
      orders,
      openOrders,
      orderRevenue,
      latestAgent,
      latestCampaign,
      latestCall,
      latestTicket,
      latestOrder,
    ] = await Promise.all([
      db.organizationMember.count({ where: { organizationId } }),
      db.organizationMember.count({ where: { organizationId, isBlocked: true } }),
      db.agent.count({ where: { organizationId, deletedAt: null } }),
      db.agent.count({ where: { organizationId, deletedAt: null, status: "PUBLISHED" } }),
      db.campaign.count({ where: { organizationId, deletedAt: null } }),
      db.campaign.count({
        where: {
          organizationId,
          deletedAt: null,
          status: { in: ACTIVE_CAMPAIGN_STATUSES },
        },
      }),
      db.contact.count({ where: { organizationId, deletedAt: null } }),
      db.lead.count({ where: { organizationId } }),
      db.phoneNumber.count({ where: { organizationId, isActive: true } }),
      db.call.count({ where: { organizationId } }),
      db.call.count({ where: { organizationId, createdAt: { gte: thirtyDaysAgo } } }),
      db.call.count({ where: { organizationId, status: { in: ACTIVE_CALL_STATUSES } } }),
      db.supportTicket.count({
        where: {
          organizationId,
          status: { in: ["open", "in_progress", "pending", "waiting"] },
        },
      }),
      db.supportTicket.count({ where: { organizationId } }),
      db.companyProduct.count({ where: { organizationId } }),
      db.companyProduct.count({ where: { organizationId, isActive: true } }),
      db.companyOrder.count({ where: { organizationId } }),
      db.companyOrder.count({
        where: {
          organizationId,
          status: { in: ["cart", "pending", "confirmed", "processing"] },
        },
      }),
      db.companyOrder.aggregate({
        where: {
          organizationId,
          status: { in: ["confirmed", "paid", "completed", "delivered"] },
        },
        _sum: { totalMinor: true },
      }),
      db.agent.findFirst({
        where: { organizationId, deletedAt: null },
        select: { updatedAt: true },
        orderBy: { updatedAt: "desc" },
      }),
      db.campaign.findFirst({
        where: { organizationId, deletedAt: null },
        select: { updatedAt: true },
        orderBy: { updatedAt: "desc" },
      }),
      db.call.findFirst({
        where: { organizationId },
        select: { updatedAt: true },
        orderBy: { updatedAt: "desc" },
      }),
      db.supportTicket.findFirst({
        where: { organizationId },
        select: { updatedAt: true },
        orderBy: { updatedAt: "desc" },
      }),
      db.companyOrder.findFirst({
        where: { organizationId },
        select: { updatedAt: true },
        orderBy: { updatedAt: "desc" },
      }),
    ]);

    const activityDates = [
      latestAgent?.updatedAt,
      latestCampaign?.updatedAt,
      latestCall?.updatedAt,
      latestTicket?.updatedAt,
      latestOrder?.updatedAt,
    ].filter((date): date is Date => Boolean(date));

    return {
      users,
      blockedUsers,
      agents,
      publishedAgents,
      campaigns,
      activeCampaigns,
      contacts,
      leads,
      phoneNumbers,
      callsTotal,
      callsLast30Days,
      activeCalls,
      openTickets,
      totalTickets,
      products,
      activeProducts,
      orders,
      openOrders,
      revenueMinor: orderRevenue._sum.totalMinor ?? 0,
      lastActivityAt: activityDates.length
        ? new Date(Math.max(...activityDates.map((date) => date.getTime())))
        : null,
    };
  }

  private async assignableRoleKeys(organizationId: string) {
    const roles = await db.organizationRole.findMany({
      where: { organizationId, isAssignable: true },
      select: { key: true },
    });
    return new Set(roles.map((role) => role.key));
  }

  private normalizeAssignableRoles(
    roleIds: string[] | undefined,
    allowed: Set<string>,
    existingRoleIds: string[] = [],
  ) {
    const cleaned = [
      ...new Set(
        (roleIds?.length ? roleIds : ["MEMBER"]).map((role) => this.roleKey(role)),
      ),
    ];
    const protectedExisting = new Set(
      existingRoleIds.map((role) => this.roleKey(role)).filter((role) => !allowed.has(role)),
    );
    const removedProtected = [...protectedExisting].filter((role) => !cleaned.includes(role));
    if (removedProtected.length) {
      throw new ValidationError(
        `Protected role cannot be removed here: ${removedProtected.join(", ")}`,
      );
    }
    const invalid = cleaned.filter(
      (role) => !allowed.has(role) && !protectedExisting.has(role),
    );
    if (invalid.length)
      throw new AuthorizationError(
        `Role is not assignable in this company: ${invalid.join(", ")}`,
      );
    return cleaned.length ? cleaned : ["MEMBER"];
  }

  private roleKey(role: string) {
    return String(role || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_+|_+$/g, "");
  }

  private async findTaxonomyCatalog(organizationId: string, catalogId: string) {
    const taxonomyOrganizationId = await this.globalTaxonomyOrganizationId();
    const catalog = await db.taxonomyCatalog.findFirst({
      where: {
        organizationId: taxonomyOrganizationId,
        OR: [{ id: catalogId }, { catalogKey: catalogId }, { internalId: catalogId }],
      },
    });
    if (!catalog) throw new NotFoundError("Taxonomy module");
    return catalog;
  }

  private async globalTaxonomyOrganizationId() {
    const platformOrganization = await db.organization.findFirst({
      where: { slug: "sonrat-platform" },
      select: { id: true },
    });
    if (!platformOrganization) {
      throw new NotFoundError("Platform taxonomy organization");
    }
    return platformOrganization.id;
  }

  private safePairs(input: unknown) {
    return Array.isArray(input) ? input : [];
  }

  private presentTaxonomyCatalog(row: {
    id: string;
    title: string;
    description: string;
    catalogKey: string;
    internalId: string;
  }) {
    return {
      _id: row.id,
      id: row.id,
      title: row.title,
      description: row.description,
      catalogKey: row.catalogKey,
      internalId: row.internalId,
    };
  }

  private presentTaxonomyTerm(row: {
    id: string;
    label: string;
    description: string;
    key: string | null;
    pairs: unknown;
  }) {
    return {
      _id: row.id,
      id: row.id,
      label: row.label,
      description: row.description,
      key: row.key ?? undefined,
      pairs: Array.isArray(row.pairs) ? row.pairs : [],
    };
  }

  private primaryEnumRole(roleIds: string[]) {
    const firstKnown = roleIds.find((role): role is Role =>
      SYSTEM_ROLE_ORDER.includes(role as Role),
    );
    return firstKnown ?? "MEMBER";
  }
}
