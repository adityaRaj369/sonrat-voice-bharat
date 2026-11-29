import { describe, expect, it, vi } from "vitest";
import { db } from "@sonrat/database";
import { AuthorizationError } from "@sonrat/shared";
import {
  emailDomain,
  orgAllowsEmail,
  permissionsForMembership,
} from "../services/access-control.service.js";

vi.mock("@sonrat/database", () => ({
  CallStatus: {
    QUEUED: "QUEUED",
    INITIATING: "INITIATING",
    RINGING: "RINGING",
    CONNECTED: "CONNECTED",
    AI_ACTIVE: "AI_ACTIVE",
    HUMAN_HANDOFF: "HUMAN_HANDOFF",
    RETRY_SCHEDULED: "RETRY_SCHEDULED",
  },
  CampaignStatus: {
    SCHEDULED: "SCHEDULED",
    RUNNING: "RUNNING",
    PAUSED: "PAUSED",
  },
  db: {
    organizationRole: {
      count: vi.fn().mockResolvedValue(1),
      findMany: vi.fn().mockResolvedValue([
        {
          key: "ADMIN",
          permissions: [
            { permissionKey: "agents.read", allowed: true },
            { permissionKey: "campaigns.start", allowed: true },
          ],
        },
      ]),
    },
    organizationEntitlement: {
      count: vi.fn().mockResolvedValue(1),
      findMany: vi.fn().mockResolvedValue([{ permissionKey: "agents.read" }]),
    },
    $transaction: vi.fn(async (fn) => fn({
      organizationEntitlement: { createMany: vi.fn() },
      organizationRole: {
        findMany: vi.fn().mockResolvedValue([{ id: "role-admin", key: "ADMIN" }]),
      },
      organizationRolePermission: { createMany: vi.fn() },
      organizationMember: { findMany: vi.fn().mockResolvedValue([]) },
    })),
  },
}));

describe("access control helpers", () => {
  it("extracts normalized email domains", () => {
    expect(emailDomain("USER@Example.COM")).toBe("example.com");
  });

  it("allows only configured organization domains when present", () => {
    const org = {
      primaryEmailDomain: "company.com",
      allowedEmailDomains: ["team.company.com"],
    };

    expect(orgAllowsEmail(org, "owner@company.com")).toBe(true);
    expect(orgAllowsEmail(org, "agent@team.company.com")).toBe(true);
    expect(orgAllowsEmail(org, "external@gmail.com")).toBe(false);
  });

  it("keeps legacy organizations open when no domain restriction exists", () => {
    expect(orgAllowsEmail({ primaryEmailDomain: null, allowedEmailDomains: [] }, "user@gmail.com")).toBe(true);
  });

  it("intersects role permissions with platform-enabled company entitlements", async () => {
    await expect(
      permissionsForMembership({
        organizationId: "00000000-0000-4000-8000-000000000001",
        role: "ADMIN",
        roleIds: ["ADMIN"],
      }),
    ).resolves.toEqual(["agents.read"]);
  });

  it("combines permissions from every assigned role", async () => {
    vi.mocked(db.organizationEntitlement.findMany).mockResolvedValueOnce([
      { permissionKey: "agents.read" },
      { permissionKey: "campaigns.start" },
    ] as never);
    vi.mocked(db.organizationRole.findMany).mockResolvedValueOnce([
      {
        key: "ADMIN",
        permissions: [{ permissionKey: "agents.read", allowed: true }],
      },
      {
        key: "MANAGER",
        permissions: [{ permissionKey: "campaigns.start", allowed: true }],
      },
    ] as never);

    await expect(
      permissionsForMembership({
        organizationId: "00000000-0000-4000-8000-000000000001",
        role: "ADMIN",
        roleIds: ["ADMIN", "MANAGER"],
      }),
    ).resolves.toEqual(expect.arrayContaining(["agents.read", "campaigns.start"]));
  });
});
