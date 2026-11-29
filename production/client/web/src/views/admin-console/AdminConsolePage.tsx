"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import { PERMISSIONS } from "@sonrat/shared";
import {
  Shield,
  Users,
  CheckCircle2,
  Settings,
  UserCheck,
  ChevronDown,
  Bot,
  Megaphone,
  Layers,
  History,
  Printer,
  Download,
  Save,
  NotebookText,
  Building2,
  Phone,
  BarChart3,
  ContactRound,
  Headphones,
  Store,
  Database,
} from "lucide-react";
import PermissionMatrix from "./components/PermissionMatrix";
import MultiRoleAssignment from "./components/MultiRoleAssignment";
import GameCatalogTaxonomy from "./components/Taxonomy";
import AuditLogs from "./components/AuditLogs";
import UserModal from "./components/UserModal";
import RoleBreakdown from "./components/RoleBreakdown";
import RoleManager from "./components/RoleManager";
import RolePermissionPanel from "./components/RolePermissionPanel";
import OrganizationGovernance from "./components/OrganizationGovernance";
import Portal from "@/components/ui/portal";
import { useAuth } from "./hooks";
import {
  userService,
  roleService,
  permissionService,
} from "@/services/adminConsole/user-role-permission";
import {
  platformAccessService,
  type PlatformOrganization,
} from "@/services/adminConsole/platform-access";
import {
  listCatalogs,
  createCatalog,
  updateCatalog,
  deleteCatalog,
  type TaxonomyCatalog,
} from "@/services/adminConsole/taxonomy.service";
import { readAuditEntries, exportAuditLogs } from "@/services/adminConsole/auditLogger";

type LucideIcon = React.ComponentType<{ size?: number; className?: string }>;

type ScreenDef = {
  id: string;
  name: string;
  icon: LucideIcon;
  category: string;
};

type RoleOption = {
  id: string;
  rawId: string;
  name: string;
  description: string;
  assignment?: { count: number; users: Array<{ id: string; name: string; email: string; disabled: boolean }> };
  color?: string;
  text?: string;
  bg?: string;
  border?: string;
  is_assignable?: boolean;
};

type AdminUser = {
  id: string;
  name: string;
  email: string;
  roleIds: string[];
  disabled: boolean;
  approved: boolean;
  avatar: string;
};

type AdminApiUser = {
  uid: string;
  username: string;
  useremail: string;
  role_ids?: string[];
  is_blocked?: boolean;
  is_approved?: boolean;
  avatar?: string;
};

type PermissionAction = { label: string; actionType: string; permissionKey: string };
type PermissionGroup = {
  group: string;
  icon?: LucideIcon;
  togglePermissionKey?: string;
  description?: string;
  actions: PermissionAction[];
};

function formatInrMinor(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format((value || 0) / 100);
}

function formatActivity(value?: string | null) {
  if (!value) return "No activity";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function permissionModuleLabel(key: string) {
  const [module] = key.split(".");
  return (module || "other")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const SCREENS: ScreenDef[] = [
  { id: "agents", name: "Agents", icon: Bot, category: "Roles Management" },
  { id: "campaigns", name: "Sales", icon: Megaphone, category: "Roles Management" },
  { id: "support", name: "Customer Support", icon: Headphones, category: "Roles Management" },
  { id: "company-agent", name: "Company Agent", icon: Store, category: "Roles Management" },
  { id: "contacts", name: "Contacts", icon: ContactRound, category: "Roles Management" },
  { id: "calls", name: "Calls", icon: Phone, category: "Roles Management" },
  { id: "analytics", name: "Analytics", icon: BarChart3, category: "Roles Management" },
  { id: "settings", name: "Settings", icon: Settings, category: "Roles Management" },
  { id: "admin-console", name: "Admin Console", icon: Shield, category: "Roles Management" },
  { id: "user-assignments", name: "Role & User Management", icon: UserCheck, category: "Dashboard User Management" },
  { id: "role-manager", name: "Manage Role", icon: Users, category: "Dashboard User Management" },
  { id: "modules", name: "Taxonomy", icon: Layers, category: "Platform" },
  { id: "audit-logs", name: "Audit Logs", icon: History, category: "System" },
  { id: "organization-governance", name: "Organization Settings", icon: Building2, category: "Organization" },
  { id: "platform-companies", name: "Companies", icon: Building2, category: "Platform" },
  { id: "platform-organization-data", name: "Organization Data", icon: Database, category: "Platform" },
  { id: "platform-telephony", name: "Telephony Operations", icon: Phone, category: "Platform" },
];

const ADMIN_SCREEN_IDS = new Set([
  "agents",
  "campaigns",
  "support",
  "company-agent",
  "contacts",
  "calls",
  "analytics",
  "settings",
  "admin-console",
  "user-assignments",
  "role-manager",
  "modules",
  "audit-logs",
  "organization-governance",
  "platform-companies",
  "platform-organization-data",
  "platform-telephony",
]);

const ACTIVE_SCREENS = SCREENS.filter((screen) => ADMIN_SCREEN_IDS.has(screen.id));
const ROLE_MANAGEMENT_SCREEN_IDS = ACTIVE_SCREENS.filter(
  (screen) => screen.category === "Roles Management",
).map((screen) => screen.id);

const ADMIN_CONSOLE_TOGGLE_KEY = "adminconsole.show_menu";
const ADMIN_CONSOLE_LINKED_PERMISSION_KEYS = ["user.administer_roles_permissions"];
const USER_ADMIN_TOGGLE_KEY = "user.administer_users";
const TAXONOMY_TOGGLE_KEY = "taxonomy.show_menu";

const LEGACY_PERMISSION_LAYOUT: Record<string, PermissionGroup[]> = {
  agents: [
    {
      group: "Agents Page",
      icon: Bot,
      togglePermissionKey: "agents.show_menu",
      actions: [],
    },
    {
      group: "Agents",
      togglePermissionKey: "agents.read",
      actions: [
        { label: "Create", actionType: "create", permissionKey: "agents.create" },
        { label: "Edit", actionType: "edit", permissionKey: "agents.edit" },
        { label: "Delete", actionType: "delete", permissionKey: "agents.delete" },
        { label: "Write", actionType: "write", permissionKey: "agents.write" },
        { label: "Publish", actionType: "publish", permissionKey: "agents.publish" },
      ],
    },
  ],
  campaigns: [
    {
      group: "Campaigns Page",
      icon: Megaphone,
      togglePermissionKey: "campaigns.show_menu",
      actions: [],
    },
    {
      group: "Campaigns",
      togglePermissionKey: "campaigns.read",
      actions: [
        { label: "Create", actionType: "create", permissionKey: "campaigns.create" },
        { label: "Edit", actionType: "edit", permissionKey: "campaigns.edit" },
        { label: "Delete", actionType: "delete", permissionKey: "campaigns.delete" },
        { label: "Write", actionType: "write", permissionKey: "campaigns.write" },
        { label: "Start", actionType: "start", permissionKey: "campaigns.start" },
        { label: "Pause", actionType: "pause", permissionKey: "campaigns.pause" },
      ],
    },
    {
      group: "Sales Reports",
      togglePermissionKey: "campaigns.reports.read",
      actions: [
        { label: "Export", actionType: "export", permissionKey: "campaigns.reports.export" },
      ],
    },
  ],
  support: [
    {
      group: "Customer Support Page",
      icon: Headphones,
      togglePermissionKey: "support.show_menu",
      actions: [],
    },
    {
      group: "Support Tickets",
      togglePermissionKey: "support.tickets.read",
      actions: [
        { label: "Write", actionType: "write", permissionKey: "support.tickets.write" },
        { label: "Assign", actionType: "assign", permissionKey: "support.tickets.assign" },
        { label: "Resolve", actionType: "resolve", permissionKey: "support.tickets.resolve" },
      ],
    },
  ],
  "company-agent": [
    {
      group: "Company Agent Page",
      icon: Store,
      togglePermissionKey: "company_agent.show_menu",
      actions: [],
    },
    {
      group: "Products",
      togglePermissionKey: "company_agent.products.read",
      actions: [
        { label: "Write", actionType: "write", permissionKey: "company_agent.products.write" },
      ],
    },
    {
      group: "Orders",
      togglePermissionKey: "company_agent.orders.read",
      actions: [
        { label: "Write", actionType: "write", permissionKey: "company_agent.orders.write" },
      ],
    },
  ],
  contacts: [
    {
      group: "Contacts Page",
      icon: ContactRound,
      togglePermissionKey: "contacts.show_menu",
      actions: [],
    },
    {
      group: "Contacts",
      togglePermissionKey: "contacts.read",
      actions: [
        { label: "Write", actionType: "write", permissionKey: "contacts.write" },
        { label: "Create", actionType: "create", permissionKey: "contacts.create" },
        { label: "Edit", actionType: "edit", permissionKey: "contacts.edit" },
        { label: "Delete", actionType: "delete", permissionKey: "contacts.delete" },
      ],
    },
  ],
  calls: [
    {
      group: "Calls Page",
      icon: Phone,
      togglePermissionKey: "calls.show_menu",
      actions: [],
    },
    {
      group: "Calls",
      togglePermissionKey: "calls.read",
      actions: [],
    },
  ],
  analytics: [
    {
      group: "Analytics Page",
      icon: BarChart3,
      togglePermissionKey: "analytics.show_menu",
      actions: [],
    },
    {
      group: "Analytics",
      togglePermissionKey: "analytics.read",
      actions: [],
    },
  ],
  settings: [
    {
      group: "Settings Page",
      icon: Settings,
      togglePermissionKey: "settings.show_menu",
      actions: [],
    },
    {
      group: "Settings",
      togglePermissionKey: "settings.write",
      actions: [],
    },
    {
      group: "Phone Numbers",
      togglePermissionKey: "phone_numbers.read",
      actions: [
        { label: "Write", actionType: "write", permissionKey: "phone_numbers.write" },
      ],
    },
    {
      group: "Billing",
      togglePermissionKey: "billing.read",
      actions: [],
    },
  ],
  "admin-console": [
    {
      group: "Admin Console Access",
      icon: Settings,
      togglePermissionKey: ADMIN_CONSOLE_TOGGLE_KEY,
      description: "Enables admin console navigation (requires user.administer_roles_permissions)",
      actions: [],
    },
    {
      group: "Access User Management tab",
      icon: Users,
      togglePermissionKey: USER_ADMIN_TOGGLE_KEY,
      description: "Modify, manage, assign roles, or block users (user.administer_users)",
      actions: [],
    },
    {
      group: "Access Taxonomy",
      icon: Layers,
      togglePermissionKey: TAXONOMY_TOGGLE_KEY,
      description: "Enable modules / taxonomy editor (taxonomy.show_menu)",
      actions: [],
    },
  ],
};

// The administration experience intentionally exposes only the four controls
// customers asked for. Legacy granular permissions remain an internal API
// compatibility detail and are never presented as extra switches.
const PERMISSION_LAYOUT: Record<string, PermissionGroup[]> = Object.fromEntries(
  Object.entries(LEGACY_PERMISSION_LAYOUT).map(([screenId, groups]) => {
    const permissions = groups.flatMap((group) => [
      ...(group.togglePermissionKey ? [group.togglePermissionKey] : []),
      ...group.actions.map((action) => action.permissionKey),
    ]);
    const find = (suffix: string) => permissions.find((key) => key.endsWith(suffix));
    const visibility = find(".show_menu") || groups[0]?.togglePermissionKey;
    const view = find(".read") || groups.find((group) => group !== groups[0])?.togglePermissionKey;
    const create = find(".create") || find(".write");
    const edit = find(".edit") || find(".write");
    return [screenId, [{
      group: `${SCREENS.find((screen) => screen.id === screenId)?.name || screenId} permissions`,
      icon: SCREENS.find((screen) => screen.id === screenId)?.icon,
      togglePermissionKey: visibility,
      actions: [
        view ? { label: "View", actionType: "read", permissionKey: view } : null,
        create ? { label: "Create", actionType: "create", permissionKey: create } : null,
        edit ? { label: "Edit", actionType: "edit", permissionKey: edit } : null,
      ].filter(Boolean),
    }]];
  }),
) as Record<string, PermissionGroup[]>;

export default function AdminConsolePage({
  mode = "organization",
}: {
  mode?: "organization" | "platform";
}) {
  const { can, data: auth } = useAuth();

  const [searchName, setSearchName] = useState("");
  const [searchEmail, setSearchEmail] = useState("");
  const [userFilters, setUserFilters] = useState({ name: "", email: "" });
  const [usersPage, setUsersPage] = useState(1);
  const [usersPageSize, setUsersPageSize] = useState(10);
  const [usersPagination, setUsersPagination] = useState<{
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasPrev: boolean;
    hasNext: boolean;
  } | null>(null);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [roleSavingUserIds, setRoleSavingUserIds] = useState<Set<string>>(new Set());
  const [userMutationError, setUserMutationError] = useState<string | null>(null);
  const [userMutationSaving, setUserMutationSaving] = useState(false);

  const [roleOptions, setRoleOptions] = useState<RoleOption[]>([]);
  const [roleAssignments, setRoleAssignments] = useState<
    Record<string, { count: number; users: Array<{ id: string; name: string; email: string; disabled: boolean }> }>
  >({});
  const [selectedRole, setSelectedRole] = useState<RoleOption | null>({
    id: "",
    rawId: "",
    name: "Select Role",
    description: "",
  });
  const [activeScreenId, setActiveScreenId] = useState("user-assignments");
  const [isRoleDropdownOpen, setIsRoleDropdownOpen] = useState(false);
  const [userList, setUserList] = useState<AdminUser[]>([]);
  const [gameCatalog, setGameCatalog] = useState<any[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogSaving, setCatalogSaving] = useState(false);
  const [catalogDeleting, setCatalogDeleting] = useState(false);
  const [moduleModal, setModuleModal] = useState<{
    open: boolean;
    mode: "create" | "edit" | null;
    game: any;
  }>({ open: false, mode: null, game: null });
  const [moduleForm, setModuleForm] = useState({ title: "", description: "", catalogKey: "" });
  const [auditEntries, setAuditEntries] = useState<any[]>([]);
  const [auditFilters, setAuditFilters] = useState<Record<string, any>>({
    name: "",
    email: "",
    module: "",
    action: [],
    dateFrom: "",
    dateTo: "",
  });
  const [auditPendingFilters, setAuditPendingFilters] = useState(auditFilters);
  const [auditPagination, setAuditPagination] = useState<any>(null);
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(20);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [activeUserRoleSelector, setActiveUserRoleSelector] = useState<string | null>(null);
  const [isSummaryOpen, setIsSummaryOpen] = useState(false);
  const [permissionPanelOpen, setPermissionPanelOpen] = useState(false);
  const [permissionPanelRole, setPermissionPanelRole] = useState<RoleOption | null>(null);
  const [permissionPanelScreenId, setPermissionPanelScreenId] = useState<string | null>(null);
  const [moduleDeleteConfirm, setModuleDeleteConfirm] = useState<{ open: boolean; game: any }>({
    open: false,
    game: null,
  });
  const [modalConfig, setModalConfig] = useState<{ type: string | null; userId: string | null }>({
    type: null,
    userId: null,
  });
  const [formData, setFormData] = useState({ name: "", email: "", password: "", confirm: "" });
  const [inviteLink, setInviteLink] = useState<string | null>(null);

  const currentRoleId = selectedRole?.rawId || selectedRole?.id || null;
  const [rolePermissions, setRolePermissions] = useState<Record<string, boolean>>({});
  const [layoutByScreen, setLayoutByScreen] = useState(PERMISSION_LAYOUT);
  const [pendingChanges, setPendingChanges] = useState<Record<string, any>>({});
  const [matrixLoading, setMatrixLoading] = useState(true);
  const [matrixError, setMatrixError] = useState<string | null>(null);
  const [savingMatrix, setSavingMatrix] = useState(false);
  const [platformOrganizations, setPlatformOrganizations] = useState<PlatformOrganization[]>([]);
  const [selectedPlatformOrgId, setSelectedPlatformOrgId] = useState<string | null>(null);
  const [platformAccess, setPlatformAccess] = useState<Awaited<ReturnType<typeof platformAccessService.getOrganizationAccess>> | null>(null);
  const [platformOperations, setPlatformOperations] = useState<Awaited<ReturnType<typeof platformAccessService.getOrganizationOperations>> | null>(null);
  const [platformBilling, setPlatformBilling] = useState<Awaited<ReturnType<typeof platformAccessService.getOrganizationBilling>> | null>(null);
  const [callingPolicyDraft, setCallingPolicyDraft] = useState({
    callingPlan: "STARTER",
    maxConcurrentCalls: 1,
    reservedInboundCalls: 0,
    maxOutboundCps: 1,
    retentionDays: 365,
  });
  const [subscriptionDraft, setSubscriptionDraft] = useState({
    planKey: "STARTER",
    status: "TRIAL" as "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED",
    monthlyPrice: 0,
    channelEntitlement: 1,
    currentPeriodEnd: "",
    cancelAtPeriodEnd: false,
  });
  const [paymentDraft, setPaymentDraft] = useState({
    amount: 0,
    status: "PAID" as "PENDING" | "PAID" | "FAILED" | "REFUNDED",
    method: "BANK_TRANSFER" as "BANK_TRANSFER" | "UPI" | "CARD" | "CASH" | "OTHER",
    externalReference: "",
    description: "",
  });
  const [creditGrantDraft, setCreditGrantDraft] = useState({ credits: 0, description: "Launch credit grant" });
  const [entitlementDraft, setEntitlementDraft] = useState<Record<string, boolean>>({});
  const [domainDraft, setDomainDraft] = useState({ primaryEmailDomain: "", allowedEmailDomains: "" });
  const [companyCreateOpen, setCompanyCreateOpen] = useState(false);
  const [companyCreateForm, setCompanyCreateForm] = useState({
    name: "",
    slug: "",
    primaryEmailDomain: "",
    allowedEmailDomains: "",
    adminName: "",
    adminEmail: "",
    adminPassword: "",
  });
  const [companyCreateSaving, setCompanyCreateSaving] = useState(false);
  const [platformLoading, setPlatformLoading] = useState(false);
  const [platformAccessLoading, setPlatformAccessLoading] = useState(false);
  const [platformSaving, setPlatformSaving] = useState(false);
  const [platformError, setPlatformError] = useState<string | null>(null);
  const [telephonyOverview, setTelephonyOverview] = useState<Awaited<ReturnType<typeof platformAccessService.getTelephonyOverview>> | null>(null);
  const [telephonyClients, setTelephonyClients] = useState<Awaited<ReturnType<typeof platformAccessService.listTelephonyClients>> | null>(null);
  const [telephonyLoading, setTelephonyLoading] = useState(false);
  const [telephonySearch, setTelephonySearch] = useState("");

  const isPlatformAdmin = mode === "platform" && auth?.platformRole === "SUPER_ADMIN";
  const companyPermissionGroups = useMemo(() => {
    const groups = new Map<string, string[]>();
    PERMISSIONS.filter((key) => !key.startsWith("platform.")).forEach((key) => {
      const label = permissionModuleLabel(key);
      groups.set(label, [...(groups.get(label) || []), key]);
    });
    return [...groups.entries()];
  }, []);

  useEffect(() => {
    if (
      isPlatformAdmin &&
      !["platform-companies", "platform-organization-data", "platform-telephony", "audit-logs"].includes(activeScreenId)
    ) {
      setActiveScreenId("platform-companies");
    }
  }, [activeScreenId, isPlatformAdmin]);

  const refreshPlatformOrganizations = useCallback(async () => {
    if (!isPlatformAdmin) return;
    setPlatformLoading(true);
    setPlatformError(null);
    try {
      setPlatformOrganizations(await platformAccessService.listOrganizations());
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to load companies");
      setPlatformOrganizations([]);
    } finally {
      setPlatformLoading(false);
    }
  }, [isPlatformAdmin]);

  useEffect(() => {
    refreshPlatformOrganizations();
  }, [refreshPlatformOrganizations]);

  const refreshTelephonyOperations = useCallback(async () => {
    if (!isPlatformAdmin) return;
    setTelephonyLoading(true);
    setPlatformError(null);
    try {
      const [overview, clients] = await Promise.all([
        platformAccessService.getTelephonyOverview(),
        platformAccessService.listTelephonyClients({
          limit: 100,
          search: telephonySearch || undefined,
        }),
      ]);
      setTelephonyOverview(overview);
      setTelephonyClients(clients);
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to load telephony operations");
    } finally {
      setTelephonyLoading(false);
    }
  }, [isPlatformAdmin, telephonySearch]);

  useEffect(() => {
    if (activeScreenId === "platform-telephony") void refreshTelephonyOperations();
  }, [activeScreenId, refreshTelephonyOperations]);

  const openPlatformAccess = useCallback(async (organizationId: string) => {
    setSelectedPlatformOrgId(organizationId);
    setPlatformAccessLoading(true);
    setPlatformError(null);
    try {
      const [access, operations, billing] = await Promise.all([
        platformAccessService.getOrganizationAccess(organizationId),
        platformAccessService.getOrganizationOperations(organizationId),
        platformAccessService.getOrganizationBilling(organizationId),
      ]);
      const enabled: Record<string, boolean> = {};
      access.entitlements.forEach((entry) => {
        enabled[entry.permissionKey] = !!entry.enabled;
      });
      setPlatformAccess(access);
      setPlatformOperations(operations);
      setPlatformBilling(billing);
      setCallingPolicyDraft({
        callingPlan: operations.organization.callingPlan,
        maxConcurrentCalls: operations.organization.maxConcurrentCalls,
        reservedInboundCalls: operations.organization.reservedInboundCalls,
        maxOutboundCps: operations.organization.maxOutboundCps,
        retentionDays: operations.organization.retentionDays,
      });
      setSubscriptionDraft({
        planKey: billing.subscription?.planKey || operations.organization.callingPlan,
        status: (billing.subscription?.status as "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED") || "TRIAL",
        monthlyPrice: (billing.subscription?.monthlyPriceMinor || 0) / 100,
        channelEntitlement:
          billing.subscription?.channelEntitlement ||
          operations.organization.maxConcurrentCalls ||
          1,
        currentPeriodEnd: billing.subscription?.currentPeriodEnd?.slice(0, 10) || "",
        cancelAtPeriodEnd: billing.subscription?.cancelAtPeriodEnd || false,
      });
      setEntitlementDraft(enabled);
      setDomainDraft({
        primaryEmailDomain: access.organization.primaryEmailDomain || "",
        allowedEmailDomains: (access.organization.allowedEmailDomains || []).join(", "),
      });
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to load company access");
      setPlatformAccess(null);
      setPlatformOperations(null);
      setPlatformBilling(null);
      setEntitlementDraft({});
    } finally {
      setPlatformAccessLoading(false);
    }
  }, []);

  const toggleOrganizationBan = useCallback(async (organization: PlatformOrganization) => {
    const banning = !organization.bannedAt;
    const reason = banning
      ? window.prompt("Reason for banning this company (shown only to platform administrators):", "Platform administrator action")
      : undefined;
    if (banning && reason === null) return;
    setPlatformSaving(true);
    setPlatformError(null);
    try {
      await platformAccessService.setOrganizationStatus(organization.id, {
        banned: banning,
        reason: reason || undefined,
      });
      await refreshPlatformOrganizations();
      if (selectedPlatformOrgId === organization.id) await openPlatformAccess(organization.id);
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to update company status");
    } finally {
      setPlatformSaving(false);
    }
  }, [openPlatformAccess, refreshPlatformOrganizations, selectedPlatformOrgId]);

  const saveSubscription = useCallback(async () => {
    if (!selectedPlatformOrgId) return;
    setPlatformSaving(true);
    setPlatformError(null);
    try {
      await platformAccessService.updateSubscription(selectedPlatformOrgId, {
        planKey: subscriptionDraft.planKey,
        status: subscriptionDraft.status,
        currency: "INR",
        monthlyPriceMinor: Math.round(subscriptionDraft.monthlyPrice * 100),
        channelEntitlement: subscriptionDraft.channelEntitlement,
        currentPeriodEnd: subscriptionDraft.currentPeriodEnd
          ? new Date(`${subscriptionDraft.currentPeriodEnd}T23:59:59.999Z`).toISOString()
          : null,
        cancelAtPeriodEnd: subscriptionDraft.cancelAtPeriodEnd,
      });
      await openPlatformAccess(selectedPlatformOrgId);
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to save subscription");
    } finally {
      setPlatformSaving(false);
    }
  }, [openPlatformAccess, selectedPlatformOrgId, subscriptionDraft]);

  const recordPayment = useCallback(async () => {
    if (!selectedPlatformOrgId || paymentDraft.amount <= 0) return;
    setPlatformSaving(true);
    setPlatformError(null);
    try {
      await platformAccessService.recordPayment(selectedPlatformOrgId, {
        amountMinor: Math.round(paymentDraft.amount * 100),
        currency: "INR",
        status: paymentDraft.status,
        method: paymentDraft.method,
        externalReference: paymentDraft.externalReference || undefined,
        description: paymentDraft.description || undefined,
      });
      setPaymentDraft((previous) => ({ ...previous, amount: 0, externalReference: "", description: "" }));
      await openPlatformAccess(selectedPlatformOrgId);
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to record payment");
    } finally {
      setPlatformSaving(false);
    }
  }, [openPlatformAccess, paymentDraft, selectedPlatformOrgId]);

  const grantCredits = useCallback(async () => {
    if (!selectedPlatformOrgId || creditGrantDraft.credits <= 0) return;
    setPlatformSaving(true);
    setPlatformError(null);
    try {
      await platformAccessService.grantCredits(selectedPlatformOrgId, {
        credits: String(Math.floor(creditGrantDraft.credits)),
        operationKey: crypto.randomUUID(),
        description: creditGrantDraft.description,
        enforce: true,
      });
      setCreditGrantDraft({ credits: 0, description: "Launch credit grant" });
      await openPlatformAccess(selectedPlatformOrgId);
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to grant credits");
    } finally {
      setPlatformSaving(false);
    }
  }, [creditGrantDraft, openPlatformAccess, selectedPlatformOrgId]);

  const saveCallingPolicy = useCallback(async () => {
    if (!selectedPlatformOrgId) return;
    setPlatformSaving(true);
    setPlatformError(null);
    try {
      await platformAccessService.updateCallingPolicy(
        selectedPlatformOrgId,
        callingPolicyDraft,
      );
      await openPlatformAccess(selectedPlatformOrgId);
      await refreshPlatformOrganizations();
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to save calling policy");
    } finally {
      setPlatformSaving(false);
    }
  }, [callingPolicyDraft, openPlatformAccess, refreshPlatformOrganizations, selectedPlatformOrgId]);

  const syncCallingCapacity = useCallback(async () => {
    if (!selectedPlatformOrgId) return;
    setPlatformSaving(true);
    setPlatformError(null);
    try {
      await platformAccessService.syncCallingCapacity(selectedPlatformOrgId);
      await openPlatformAccess(selectedPlatformOrgId);
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to synchronize VoiceLink capacity");
    } finally {
      setPlatformSaving(false);
    }
  }, [openPlatformAccess, selectedPlatformOrgId]);

  const provisionTelephonyClient = useCallback(async (organizationId: string) => {
    setPlatformSaving(true);
    setPlatformError(null);
    try {
      await platformAccessService.provisionTelephonyClient(
        organizationId,
        crypto.randomUUID(),
      );
      await refreshTelephonyOperations();
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to provision VoiceLink channels");
    } finally {
      setPlatformSaving(false);
    }
  }, [refreshTelephonyOperations]);

  const allocateTelephonyBalance = useCallback(async (organizationId: string) => {
    const amount = window.prompt("INR amount to add to this company's VoiceLink wallet:");
    if (amount === null) return;
    if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      setPlatformError("Enter a positive INR amount with at most two decimal places.");
      return;
    }
    const description = window.prompt(
      "Reason for this wallet allocation (saved in the audit ledger):",
      "Platform administrator wallet allocation",
    );
    if (description === null) return;
    if (description.trim().length < 3) {
      setPlatformError("Enter a reason of at least three characters.");
      return;
    }
    setPlatformSaving(true);
    setPlatformError(null);
    try {
      await platformAccessService.allocateTelephonyBalance(organizationId, {
        amount,
        description: description.trim(),
        operationKey: crypto.randomUUID(),
      });
      await refreshTelephonyOperations();
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to allocate wallet balance");
    } finally {
      setPlatformSaving(false);
    }
  }, [refreshTelephonyOperations]);

  const reconcileTelephonyClient = useCallback(async (organizationId: string) => {
    setPlatformSaving(true);
    setPlatformError(null);
    try {
      await platformAccessService.reconcileTelephonyClient(organizationId, true);
      await refreshTelephonyOperations();
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to reconcile VoiceLink state");
    } finally {
      setPlatformSaving(false);
    }
  }, [refreshTelephonyOperations]);

  const setPlatformUserBlocked = useCallback(async (userId: string, blocked: boolean) => {
    if (!selectedPlatformOrgId) return;
    setPlatformSaving(true);
    setPlatformError(null);
    try {
      await platformAccessService.updateOrganizationUser(selectedPlatformOrgId, userId, {
        is_blocked: blocked,
      });
      await openPlatformAccess(selectedPlatformOrgId);
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to update organization user");
    } finally {
      setPlatformSaving(false);
    }
  }, [openPlatformAccess, selectedPlatformOrgId]);

  const savePlatformEntitlements = useCallback(async () => {
    if (!selectedPlatformOrgId) return;
    setPlatformSaving(true);
    setPlatformError(null);
    try {
      const permissionKeys = Object.entries(entitlementDraft)
        .filter(([, enabled]) => enabled)
        .map(([key]) => key);
      await platformAccessService.updateEntitlements(selectedPlatformOrgId, permissionKeys);
      await openPlatformAccess(selectedPlatformOrgId);
      await refreshPlatformOrganizations();
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to save company modules");
    } finally {
      setPlatformSaving(false);
    }
  }, [entitlementDraft, openPlatformAccess, refreshPlatformOrganizations, selectedPlatformOrgId]);

  const savePlatformSecurity = useCallback(async () => {
    if (!selectedPlatformOrgId) return;
    setPlatformSaving(true);
    setPlatformError(null);
    try {
      await platformAccessService.updateSecurity(selectedPlatformOrgId, {
        primaryEmailDomain: domainDraft.primaryEmailDomain.trim() || null,
        allowedEmailDomains: domainDraft.allowedEmailDomains
          .split(",")
          .map((domain) => domain.trim())
          .filter(Boolean),
      });
      await openPlatformAccess(selectedPlatformOrgId);
      await refreshPlatformOrganizations();
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to save company security");
    } finally {
      setPlatformSaving(false);
    }
  }, [domainDraft, openPlatformAccess, refreshPlatformOrganizations, selectedPlatformOrgId]);

  const createPlatformCompanyRole = useCallback(async () => {
    if (!selectedPlatformOrgId) return;
    const roleName = window.prompt("Role name, uppercase only");
    if (!roleName) return;
    const description = window.prompt("Role description") || "";
    setPlatformSaving(true);
    setPlatformError(null);
    try {
      await platformAccessService.createRole(selectedPlatformOrgId, { roleName, description });
      await openPlatformAccess(selectedPlatformOrgId);
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to create role");
    } finally {
      setPlatformSaving(false);
    }
  }, [openPlatformAccess, selectedPlatformOrgId]);

  const deletePlatformCompanyRole = useCallback(async (roleKey: string) => {
    if (!selectedPlatformOrgId) return;
    if (!window.confirm(`Delete role ${roleKey}?`)) return;
    setPlatformSaving(true);
    setPlatformError(null);
    try {
      await platformAccessService.deleteRole(selectedPlatformOrgId, roleKey);
      await openPlatformAccess(selectedPlatformOrgId);
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to delete role");
    } finally {
      setPlatformSaving(false);
    }
  }, [openPlatformAccess, selectedPlatformOrgId]);

  const submitCreateCompany = useCallback(async () => {
    if (!companyCreateForm.name.trim() || !companyCreateForm.primaryEmailDomain.trim() || !companyCreateForm.adminEmail.trim() || !companyCreateForm.adminName.trim()) {
      setPlatformError("Company name, domain, admin name, and admin email are required");
      return;
    }
    setCompanyCreateSaving(true);
    setPlatformError(null);
    try {
      const enabledPermissions = PERMISSIONS.filter((key) => !key.startsWith("platform."));
      const created = await platformAccessService.createOrganization({
        name: companyCreateForm.name.trim(),
        slug: companyCreateForm.slug.trim() || undefined,
        primaryEmailDomain: companyCreateForm.primaryEmailDomain.trim(),
        allowedEmailDomains: companyCreateForm.allowedEmailDomains
          .split(",")
          .map((domain) => domain.trim())
          .filter(Boolean),
        adminName: companyCreateForm.adminName.trim(),
        adminEmail: companyCreateForm.adminEmail.trim(),
        adminPassword: companyCreateForm.adminPassword || undefined,
        permissionKeys: enabledPermissions,
      });
      setCompanyCreateOpen(false);
      setCompanyCreateForm({
        name: "",
        slug: "",
        primaryEmailDomain: "",
        allowedEmailDomains: "",
        adminName: "",
        adminEmail: "",
        adminPassword: "",
      });
      await refreshPlatformOrganizations();
      await openPlatformAccess(created.organization.id);
    } catch (err: any) {
      setPlatformError(err?.message || "Failed to create company");
    } finally {
      setCompanyCreateSaving(false);
    }
  }, [companyCreateForm, openPlatformAccess, refreshPlatformOrganizations]);

  const fetchUsers = useCallback(async () => {
    try {
      setUsersLoading(true);
      setUsersError(null);
      const payload: { page: number; limit: number; name?: string; email?: string } = {
        page: usersPage,
        limit: usersPageSize,
      };
      if (userFilters.name?.trim()) payload.name = userFilters.name.trim();
      if (userFilters.email?.trim()) payload.email = userFilters.email.trim();
      const response = await userService.getAllUsers(payload);
      if (response?.success) {
        const normalized = (response.data || []).map((u: AdminApiUser) => {
          const name = u.username || "";
          const email = u.useremail || "";
          const initials = name
            .split(" ")
            .map((n: string) => n[0])
            .join("")
            .toUpperCase()
            .slice(0, 2);
          return {
            id: u.uid || name,
            name,
            email,
            roleIds: u.role_ids?.length ? u.role_ids : [],
            disabled: !!u.is_blocked,
            approved: u.is_approved !== false,
            avatar: u.avatar || initials || "U",
          };
        });
        setUserList(normalized);
        setUsersPagination(response.pagination);
      } else {
        setUserList([]);
        setUsersPagination(null);
      }
    } catch (err: any) {
      console.error("Failed to fetch users", err);
      setUserList([]);
      setUsersPagination(null);
      setUsersError(err?.message || "Failed to fetch users");
    } finally {
      setUsersLoading(false);
    }
  }, [userFilters, usersPage, usersPageSize]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  useEffect(() => {
    const totalPages = usersPagination?.totalPages || 1;
    if (usersPage > totalPages) setUsersPage(totalPages);
  }, [usersPage, usersPagination]);

  const loadRoles = useCallback(async () => {
    try {
      const res = await roleService.getAllRoles();
      if (res?.success) {
        const dbRoles: RoleOption[] = (res.data || []).map((r) => ({
          id: r.role_id || r.role_name,
          rawId: r.role_id || r.role_name,
          name: r.role_name || r.role_id,
          description: r.description || "",
          is_assignable: r.is_assignable !== false,
          assignment: { count: 0, users: [] },
          color: "slate",
          text: "text-slate-700",
          bg: "bg-slate-50",
          border: "border-slate-200",
        }));
        setRoleOptions(dbRoles);
        setSelectedRole((prev) => dbRoles.find((role) => role.id === prev?.id) || dbRoles[0] || null);
        setRoleAssignments(res.assignments || {});
      }
    } catch (err) {
      console.error("Failed to load roles", err);
      setRoleOptions([]);
      setRoleAssignments({});
    }
  }, []);

  useEffect(() => {
    loadRoles();
  }, [loadRoles]);

  const refreshAuditEntries = useCallback(async () => {
    try {
      setAuditLoading(true);
      setAuditError(null);
      const { items, pagination } = await readAuditEntries({
        name: auditFilters.name,
        email: auditFilters.email,
        module: auditFilters.module,
        action: auditFilters.action,
        dateFrom: auditFilters.dateFrom,
        dateTo: auditFilters.dateTo,
        page: auditPage,
        limit: auditPageSize,
      }, isPlatformAdmin);
      setAuditEntries(Array.isArray(items) ? items : []);
      setAuditPagination(pagination || null);
    } catch (err: any) {
      console.warn("Failed to load audit entries", err);
      setAuditEntries([]);
      setAuditPagination(null);
      setAuditError(err?.message || "Failed to load audit entries");
    } finally {
      setAuditLoading(false);
    }
  }, [auditFilters, auditPage, auditPageSize, isPlatformAdmin]);

  useEffect(() => {
    refreshAuditEntries();
  }, [refreshAuditEntries]);

  const applyAuditFilters = useCallback(() => {
    setAuditFilters(auditPendingFilters);
    setAuditPage(1);
  }, [auditPendingFilters]);

  const combinedRoleAssignments = useMemo(() => {
    const base: Record<
      string,
      { count: number; users: Array<{ id: string; name: string; email: string; disabled: boolean }> }
    > = {};

    Object.entries(roleAssignments || {}).forEach(([roleId, data]) => {
      base[roleId] = {
        count: data?.count || (Array.isArray(data?.users) ? data.users.length : 0),
        users: Array.isArray(data?.users) ? [...data.users] : [],
      };
    });

    userList.forEach((user) => {
      (user.roleIds || []).forEach((roleId) => {
        if (!roleId) return;
        if (!base[roleId]) base[roleId] = { count: 0, users: [] };
        if (!base[roleId].users.some((u) => u.id === user.id)) {
          base[roleId].users.push({
            id: user.id,
            name: user.name,
            email: user.email,
            disabled: !!user.disabled,
          });
        }
      });
    });

    Object.values(base).forEach((entry) => {
      entry.users.sort((a, b) => a.name.localeCompare(b.name));
      entry.count = entry.users.length;
    });

    return base;
  }, [roleAssignments, userList]);

  const loadPermissionMatrix = useCallback(async () => {
    try {
      setMatrixLoading(true);
      setMatrixError(null);
      const data = await permissionService.getMatrix();
      const nextRolePermissions: Record<string, boolean> = {};
      const nextLayout: Record<string, PermissionGroup[]> = { ...PERMISSION_LAYOUT };
      const fetchedPermissionKeys = new Set<string>();

      (data?.permissions || []).forEach((perm: { key?: string; allowed?: Record<string, boolean>; page?: string }) => {
        const { key, allowed, page } = perm;
        if (!key) return;
        fetchedPermissionKeys.add(key);
        Object.entries(allowed || {}).forEach(([roleId, isAllowed]) => {
          nextRolePermissions[`${roleId}::${key}`] = Boolean(isAllowed);
        });

        const screenEntry = Object.entries(PERMISSION_LAYOUT).find(([, groups]) =>
          groups.some(
            (group) =>
              group.togglePermissionKey === key ||
              group.actions.some((action) => action.permissionKey === key),
          ),
        );

        if (!screenEntry && page) {
          const screenId = page.toLowerCase().replace(/\s+/g, "-");
          if (!nextLayout[screenId]) {
            nextLayout[screenId] = [
              {
                group: page,
                icon: undefined,
                togglePermissionKey: key,
                actions: [],
              },
            ];
          }
        }
      });

      const layoutPermissionKeys = new Set<string>();
      Object.values(nextLayout).forEach((groups) => {
        (groups || []).forEach((group) => {
          if (group?.togglePermissionKey) layoutPermissionKeys.add(group.togglePermissionKey);
          (group?.actions || []).forEach((action) => {
            if (action?.permissionKey) layoutPermissionKeys.add(action.permissionKey);
          });
        });
      });

      setRolePermissions((prev) => {
        const merged = { ...prev, ...nextRolePermissions };
        Object.keys(prev || {}).forEach((compoundKey) => {
          const separator = compoundKey.indexOf("::");
          if (separator < 0) return;
          const permissionKey = compoundKey.slice(separator + 2);
          if (!layoutPermissionKeys.has(permissionKey)) return;
          if (fetchedPermissionKeys.has(permissionKey)) return;
          merged[compoundKey] = Boolean(prev[compoundKey]);
        });
        return merged;
      });
      setLayoutByScreen(nextLayout);
    } catch (err: any) {
      console.error("Failed to load permission matrix", err);
      setMatrixError(err?.message || "Failed to load permissions");
    } finally {
      setMatrixLoading(false);
      setPendingChanges({});
    }
  }, []);

  useEffect(() => {
    loadPermissionMatrix();
  }, [loadPermissionMatrix]);

  const permissionScreens = useMemo(() => Object.keys(layoutByScreen || {}), [layoutByScreen]);
  const permissionNavScreens = useMemo(() => {
    const roleScreens = ROLE_MANAGEMENT_SCREEN_IDS.filter((id) => permissionScreens.includes(id));
    return roleScreens.length ? roleScreens : permissionScreens;
  }, [permissionScreens]);

  useEffect(() => {
    if (!permissionPanelScreenId && permissionNavScreens.length) {
      setPermissionPanelScreenId(permissionNavScreens[0] ?? null);
    }
  }, [permissionPanelScreenId, permissionNavScreens]);

  const getCatalogIdentifier = useCallback(
    (catalog: any) => catalog?._id || catalog?.id || catalog?.catalogKey || catalog?.internalId,
    [],
  );

  const refreshCatalogs = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const data = await listCatalogs();
      const normalized = (data || []).map((entry: TaxonomyCatalog) => ({
        ...entry,
        id: entry._id || entry.id || entry.catalogKey,
        internalId: entry.catalogKey || entry.internalId || entry._id,
      }));
      setGameCatalog(normalized);
    } catch (err: any) {
      setCatalogError(err?.message || "Failed to load catalogs");
      setGameCatalog([]);
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshCatalogs();
  }, [refreshCatalogs]);

  const closeModuleModal = useCallback(() => {
    setModuleModal({ open: false, mode: null, game: null });
    setModuleForm({ title: "", description: "", catalogKey: "" });
    setCatalogError(null);
  }, []);

  const openModuleModal = useCallback((mode: "create" | "edit", game: any = null) => {
    setModuleModal({ open: true, mode, game });
    setModuleForm({
      title: game?.title || "",
      description: game?.description || "",
      catalogKey: game?.catalogKey || game?.internalId || "",
    });
    setCatalogError(null);
  }, []);

  const handleAddModule = useCallback(() => openModuleModal("create"), [openModuleModal]);
  const handleEditModule = useCallback(
    (game: any) => {
      if (!game) return;
      openModuleModal("edit", game);
    },
    [openModuleModal],
  );
  const handleDeleteModule = useCallback((game: any) => {
    if (!game) return;
    setModuleDeleteConfirm({ open: true, game });
  }, []);

  const confirmDeleteModule = useCallback(async () => {
    const target = moduleDeleteConfirm.game;
    if (!target) return;
    const catalogId = getCatalogIdentifier(target);
    if (!catalogId) return;
    setCatalogDeleting(true);
    setCatalogError(null);
    try {
      await deleteCatalog(catalogId);
      setModuleDeleteConfirm({ open: false, game: null });
      refreshCatalogs();
    } catch (err: any) {
      setCatalogError(err?.message || "Failed to delete catalog");
      setModuleDeleteConfirm({ open: false, game: null });
    } finally {
      setCatalogDeleting(false);
    }
  }, [getCatalogIdentifier, moduleDeleteConfirm.game, refreshCatalogs]);

  const cancelDeleteModule = useCallback(() => {
    setModuleDeleteConfirm({ open: false, game: null });
  }, []);

  const handleSaveModule = useCallback(async () => {
    const title = moduleForm.title.trim();
    const description = moduleForm.description.trim();
    const catalogKey = (moduleForm.catalogKey || title)
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (!title || !catalogKey) return;

    setCatalogSaving(true);
    setCatalogError(null);
    try {
      if (moduleModal.mode === "edit" && moduleModal.game) {
        const catalogId = getCatalogIdentifier(moduleModal.game);
        await updateCatalog(catalogId, { title, description, catalogKey });
      } else {
        await createCatalog({ title, description, catalogKey });
      }
      closeModuleModal();
      refreshCatalogs();
    } catch (err: any) {
      setCatalogError(err?.message || "Failed to save catalog");
    } finally {
      setCatalogSaving(false);
    }
  }, [
    closeModuleModal,
    getCatalogIdentifier,
    moduleForm.catalogKey,
    moduleForm.description,
    moduleForm.title,
    moduleModal,
    refreshCatalogs,
  ]);

  const activeScreen = useMemo(
    () => ACTIVE_SCREENS.find((s) => s.id === activeScreenId),
    [activeScreenId],
  );
  const canAccessUserAdmin = Boolean(can?.(USER_ADMIN_TOGGLE_KEY));
  const isPermissionScreen = useMemo(
    () => activeScreen?.category === "Roles Management",
    [activeScreen],
  );
  const showPermissionContext = isPermissionScreen;
  const disallowedBreakdownCategories = useMemo(
    () => new Set(["Dashboard User Management", "Taxonomy", "System"]),
    [],
  );
  const canShowRoleBreakdown = activeScreen
    ? !disallowedBreakdownCategories.has(activeScreen.category)
    : true;

  useEffect(() => {
    if (!canShowRoleBreakdown && isSummaryOpen) setIsSummaryOpen(false);
  }, [canShowRoleBreakdown, isSummaryOpen]);

  const screenCategories = useMemo(
    () => {
      if (isPlatformAdmin) {
        return ["Platform", "System"];
      }
      const categories = Array.from(
        new Set(
          ACTIVE_SCREENS
            .filter((screen) => isPlatformAdmin || screen.category !== "Platform")
            .map((screen) => screen.category)
            .filter((category) => category !== "Roles Management"),
        ),
      );
      return categories;
    },
    [isPlatformAdmin],
  );
  const screensByCategory = useMemo(
    () =>
      screenCategories.reduce<Record<string, ScreenDef[]>>((acc, category) => {
        acc[category] = ACTIVE_SCREENS.filter(
          (screen) => screen.category === category && (isPlatformAdmin || screen.category !== "Platform"),
        );
        return acc;
      }, {}),
    [isPlatformAdmin, screenCategories],
  );
  const categoryDisplayName = useCallback((category: string) => {
    if (category === "System") return "Audit Logs";
    return category;
  }, []);
  const activeScreenCategory =
    activeScreen?.category && screenCategories.includes(activeScreen.category)
      ? activeScreen.category
      : screenCategories[0] || null;
  const screensInActiveCategory = useMemo(
    () => (activeScreenCategory ? screensByCategory[activeScreenCategory] || [] : []),
    [activeScreenCategory, screensByCategory],
  );

  const handleToggleRole = async (userId: string, roleId: string) => {
    if (roleSavingUserIds.has(userId)) return;
    const targetRole = roleOptions.find((r) => r.id === roleId || r.rawId === roleId);
    const roleValue = targetRole?.rawId || roleId;
    const targetUser = userList.find((u) => u.id === userId);
    if (!targetUser) return;

    const currentRoles = targetUser.roleIds || [];
    const updatedRoleIds = currentRoles.includes(roleValue)
      ? currentRoles.filter((id) => id !== roleValue)
      : [...currentRoles, roleValue];

    const requestedRoleIds = updatedRoleIds.length ? updatedRoleIds : ["MEMBER"];
    setUsersError(null);
    setRoleSavingUserIds((current) => new Set(current).add(userId));
    setUserList((prev) => prev.map((u) => (u.id === userId ? { ...u, roleIds: requestedRoleIds } : u)));

    try {
      const response = await userService.updateUserRoles(userId, requestedRoleIds);
      setUserList((prev) => prev.map((u) =>
        u.id === userId ? { ...u, roleIds: response.data.role_ids } : u,
      ));
      await fetchUsers();
    } catch (err: any) {
      console.error("Failed to update role stack", err);
      setUsersError(err?.message || "Role assignment could not be saved.");
      await fetchUsers();
      return;
    } finally {
      setRoleSavingUserIds((current) => {
        const next = new Set(current);
        next.delete(userId);
        return next;
      });
    }

    setPendingChanges((prev) => ({
      ...prev,
      [`role-stack::${userId}`]: {
        role_id: roleValue,
        user_id: userId,
        added: !currentRoles.includes(roleValue),
      },
    }));
  };

  const handleToggleDisable = async (userId: string) => {
    const target = userList.find((u) => u.id === userId);
    if (!target) return;
    const nextDisabled = !target.disabled;
    setUserList((prev) => prev.map((u) => (u.id === userId ? { ...u, disabled: nextDisabled } : u)));
    try {
      await userService.updateUser(userId, {
        username: target.name,
        useremail: target.email,
        is_blocked: nextDisabled,
        role_ids: target.roleIds,
      });
    } catch (err) {
      console.error("Failed to update block/activate", err);
      setUserList((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, disabled: !nextDisabled } : u)),
      );
    }
  };

  const handleToggleApproval = async (userId: string) => {
    const target = userList.find((u) => u.id === userId);
    if (!target) return;
    const approved = !target.approved;
    setUserList((prev) => prev.map((u) => (u.id === userId ? { ...u, approved } : u)));
    try {
      await userService.updateUser(userId, {
        username: target.name,
        useremail: target.email,
        is_approved: approved,
        is_blocked: target.disabled,
        role_ids: target.roleIds,
      });
      await fetchUsers();
    } catch {
      await fetchUsers();
    }
  };

  const handleDeleteUser = async (userId: string) => {
    try {
      const target = userList.find((u) => u.id === userId);
      if (target?.id) await userService.deleteUser(target.id);
      await fetchUsers();
    } catch (err) {
      console.error("Failed to delete user", err);
    }
  };

  const openModal = (type: string, user?: AdminUser | null) => {
    setModalConfig({ type, userId: user?.id || null });
    setFormData({ name: user?.name || "", email: user?.email || "", password: "", confirm: "" });
    setInviteLink(null);
    setUserMutationError(null);
  };

  const closeModal = () => {
    setModalConfig({ type: null, userId: null });
    setFormData({ name: "", email: "", password: "", confirm: "" });
    setInviteLink(null);
    setUserMutationError(null);
  };

  const handleApplyChanges = async () => {
    setUserMutationError(null);
    const type = modalConfig.type;
    if (!type) return;
    const name = formData.name.trim();
    const email = formData.email.trim().toLowerCase();
    if ((type === "create" && !name) || ((type === "create" || type === "invite" || type === "email") && !email)) {
      setUserMutationError(type === "create" ? "Name and company email are required." : "A company email is required.");
      return;
    }
    if ((type === "create" || type === "password") && formData.password.length < 8) {
      setUserMutationError("Password must be at least 8 characters.");
      return;
    }
    if (type === "create" && formData.confirm && formData.password !== formData.confirm) {
      setUserMutationError("Passwords do not match.");
      return;
    }
    setUserMutationSaving(true);
    try {
      if (modalConfig.type === "create") {
        const memberRole = roleOptions.find((role) => role.rawId === "MEMBER" || role.id === "MEMBER");
        const roleId = memberRole?.rawId || roleOptions[0]?.rawId || "MEMBER";
        await userService.createUser({
          username: name,
          useremail: email,
          password: formData.password,
          role_ids: [roleId],
        });
        await fetchUsers();
      } else if (modalConfig.type === "invite") {
        const result = await userService.createInvitation({
          email,
          role_ids: ["MEMBER"],
          expiresInDays: 7,
        });
        const link = `${window.location.origin}/register?invite=${encodeURIComponent(result.token)}`;
        setInviteLink(link);
        await navigator.clipboard?.writeText(link).catch(() => undefined);
        return;
      } else if (modalConfig.type === "email") {
        const target = userList.find((u) => u.id === modalConfig.userId);
        if (target) {
          await userService.updateUser(target.id, {
            username: target.name,
            useremail: formData.email,
            is_blocked: target.disabled,
            role_ids: target.roleIds,
          });
          await fetchUsers();
        }
      } else if (modalConfig.type === "password") {
        const target = userList.find((u) => u.id === modalConfig.userId);
        if (target) {
          await userService.updateUser(target.id, {
            username: target.name,
            useremail: target.email,
            is_blocked: target.disabled,
            role_ids: target.roleIds,
            password: formData.password,
            currentPassword: "",
          });
        }
      }
      if (modalConfig.type !== "invite") closeModal();
    } catch (err: any) {
      console.error("Failed to apply changes", err);
      setUserMutationError(err?.message || "The user change could not be saved. Check the email domain and your permissions.");
      setUsersError(err?.message || "The user change could not be saved.");
    } finally {
      setUserMutationSaving(false);
    }
  };

  const hasPermission = useCallback(
    (permissionKey: string, roleIdOverride: string | null = null) => {
      const roleId = roleIdOverride || currentRoleId;
      if (!roleId || !permissionKey) return false;
      return !!rolePermissions[`${roleId}::${permissionKey}`];
    },
    [currentRoleId, rolePermissions],
  );

  const queuePermissionChange = useCallback(
    (roleId: string, permissionKey: string, nextValue: boolean) => {
      if (!roleId || !permissionKey) return;
      const mapKey = `${roleId}::${permissionKey}`;
      setRolePermissions((prev) => ({ ...prev, [mapKey]: nextValue }));
      setPendingChanges((prev) => ({
        ...prev,
        [mapKey]: {
          role_id: roleId,
          permission_key: permissionKey,
          allowed: nextValue,
        },
      }));
    },
    [],
  );

  const updatePermissionValue = useCallback(
    (permissionKey: string, nextValue: boolean, roleIdOverride: string | null = null) => {
      const roleId = roleIdOverride || currentRoleId;
      if (!roleId || !permissionKey) return;
      queuePermissionChange(roleId, permissionKey, nextValue);
      if (permissionKey === ADMIN_CONSOLE_TOGGLE_KEY) {
        ADMIN_CONSOLE_LINKED_PERMISSION_KEYS.forEach((linkedKey) => {
          queuePermissionChange(roleId, linkedKey, nextValue);
        });
      }
    },
    [currentRoleId, queuePermissionChange],
  );

  const toggleGroupEnabled = useCallback(
    (group: PermissionGroup, roleIdOverride: string | null = null) => {
      if (!group?.togglePermissionKey) return;
      const nextValue = !hasPermission(group.togglePermissionKey, roleIdOverride);
      updatePermissionValue(group.togglePermissionKey, nextValue, roleIdOverride);
    },
    [hasPermission, updatePermissionValue],
  );

  const isGroupEnabled = useCallback(
    (group: PermissionGroup, roleIdOverride: string | null = null) => {
      if (!group?.togglePermissionKey) return true;
      return hasPermission(group.togglePermissionKey, roleIdOverride);
    },
    [hasPermission],
  );

  const togglePermission = useCallback(
    (group: PermissionGroup, action: PermissionAction, roleIdOverride: string | null = null) => {
      if (!action?.permissionKey) return;
      const nextValue = !hasPermission(action.permissionKey, roleIdOverride);
      updatePermissionValue(action.permissionKey, nextValue, roleIdOverride);
    },
    [hasPermission, updatePermissionValue],
  );

  const roleAuditSummary = useMemo(() => {
    const summary: Record<string, Record<string, string[]>> = {};
    if (!currentRoleId) return summary;
    Object.entries(layoutByScreen).forEach(([screenId, groups]) => {
      groups.forEach((group) => {
        const allowedActions: string[] = [];
        if (group.togglePermissionKey && hasPermission(group.togglePermissionKey)) {
          allowedActions.push("Access");
        }
        group.actions.forEach((action) => {
          if (hasPermission(action.permissionKey)) allowedActions.push(action.label);
        });
        if (allowedActions.length) {
          if (!summary[screenId]) summary[screenId] = {};
          summary[screenId][group.group] = allowedActions;
        }
      });
    });
    return summary;
  }, [currentRoleId, hasPermission, layoutByScreen]);

  const handleCreateRoleRecord = useCallback(
    async (input: string | { roleName?: string; name?: string; description?: string }) => {
      const payload =
        typeof input === "string"
          ? { roleName: input }
          : { roleName: input?.roleName || input?.name, description: input?.description };
      await roleService.createRole(payload);
      await loadRoles();
    },
    [loadRoles],
  );

  const handleUpdateRoleRecord = useCallback(
    async (role: RoleOption, payload: { roleName?: string; description?: string }) => {
      const roleId = role?.rawId || role?.id;
      if (!roleId) return;
      await roleService.updateRole(roleId, {
        role_name: payload?.roleName || role?.name,
        description: payload?.description ?? role?.description ?? "",
      });
      await loadRoles();
    },
    [loadRoles],
  );

  const handleDeleteRoleRecord = useCallback(
    async (role: RoleOption) => {
      const roleId = role.rawId || role.id;
      if (!roleId) return;
      await roleService.deleteRole(roleId);
      await loadRoles();
    },
    [loadRoles],
  );

  const handleSearchUsers = useCallback(() => {
    setUserFilters({ name: searchName, email: searchEmail });
    setUsersPage(1);
  }, [searchName, searchEmail]);

  const filteredUsers = userList;

  const selectedCount = useMemo(() => {
    if (!currentRoleId) return 0;
    return Object.entries(rolePermissions).reduce((count, [key, value]) => {
      if (key.startsWith(`${currentRoleId}::`) && value === true) return count + 1;
      return count;
    }, 0);
  }, [currentRoleId, rolePermissions]);

  const pendingChangesCount = Object.keys(pendingChanges).length;

  const getRoleAuditSummaryFor = useCallback(
    (role: RoleOption | null) => {
      if (!role) return {};
      const roleId = role.rawId || role.id;
      if (!roleId) return {};
      const summary: Record<string, Record<string, string[]>> = {};
      Object.entries(layoutByScreen).forEach(([screenId, groups]) => {
        groups.forEach((group) => {
          const allowedActions: string[] = [];
          if (group.togglePermissionKey && hasPermission(group.togglePermissionKey, roleId)) {
            allowedActions.push("Access");
          }
          group.actions.forEach((action) => {
            if (hasPermission(action.permissionKey, roleId)) allowedActions.push(action.label);
          });
          if (allowedActions.length) {
            if (!summary[screenId]) summary[screenId] = {};
            summary[screenId][group.group] = allowedActions;
          }
        });
      });
      return summary;
    },
    [layoutByScreen, hasPermission],
  );

  const openPermissionPanelForRole = useCallback(
    (role: RoleOption) => {
      if (!role) return;
      setSelectedRole(role);
      setPermissionPanelRole(role);
      const fallbackScreen = permissionPanelScreenId || permissionNavScreens[0] || null;
      setPermissionPanelScreenId(fallbackScreen);
      setPermissionPanelOpen(true);
    },
    [permissionPanelScreenId, permissionNavScreens],
  );

  const closePermissionPanel = useCallback(() => {
    if (savingMatrix) return;
    setPermissionPanelOpen(false);
    setPermissionPanelRole(null);
  }, [savingMatrix]);

  const handleSaveMatrix = useCallback(async () => {
    if (!pendingChangesCount) return;
    try {
      setSavingMatrix(true);
      await permissionService.saveMatrix(Object.values(pendingChanges));
      setPendingChanges({});
      await loadPermissionMatrix();
    } catch (err: any) {
      console.error("Failed to save permissions", err);
      setMatrixError(err?.message || "Failed to save permissions");
    } finally {
      setSavingMatrix(false);
    }
  }, [pendingChanges, pendingChangesCount, loadPermissionMatrix]);

  return (
    <>
      <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background text-foreground">
        <div className="border-b border-border bg-card px-4 py-3">
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
              {isPlatformAdmin ? <Building2 size={17} /> : <Shield size={17} />}
            </div>
            <div>
              <h1 className="text-base font-black tracking-tight text-slate-900">
                {isPlatformAdmin ? "Super Admin Console" : "Admin Console"}
              </h1>
              <p className="text-[11px] font-medium text-slate-500">
                {isPlatformAdmin
                  ? "Manage Sonrat organizations and platform access."
                  : "Manage your organization’s users, roles, and module access."}
              </p>
            </div>
          </div>
          <div className="flex min-h-11 max-w-full items-center overflow-x-auto rounded-xl border border-border bg-muted/40 p-0.5 sm:h-8 sm:min-h-0 sm:w-fit sm:rounded-lg">
            {screenCategories.map((category) => {
              const isActive = category === activeScreenCategory;
              const categoryScreens = screensByCategory[category] || [];
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => {
                    const firstScreen = categoryScreens[0];
                    if (firstScreen) setActiveScreenId(firstScreen.id);
                  }}
                  className={`flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[10.5px] font-bold uppercase tracking-wider transition-all sm:h-7 sm:rounded-md ${
                    isActive
                      ? "border border-border/50 bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {categoryDisplayName(category)}
                </button>
              );
            })}
          </div>

          {screensInActiveCategory.length > 1 ? (
            <div className="mt-2 flex min-h-11 max-w-full items-center overflow-x-auto rounded-xl border border-border bg-muted/40 p-0.5 sm:h-8 sm:min-h-0 sm:w-fit sm:rounded-lg">
              {screensInActiveCategory.map((screen) => {
                const isActive = screen.id === activeScreenId;
                const Icon = screen.icon;
                return (
                  <button
                    key={screen.id}
                    type="button"
                    onClick={() => setActiveScreenId(screen.id)}
                    className={`flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[10.5px] font-bold uppercase tracking-wider transition-all sm:h-7 sm:rounded-md ${
                      isActive
                        ? "border border-border/50 bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {Icon ? <Icon size={12} /> : null}
                    <span>{screen.name}</span>
                  </button>
                );
              })}
            </div>
          ) : null}

          {showPermissionContext ? (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-[0.15em] text-indigo-500">
                  Permission Context
                </span>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsRoleDropdownOpen((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-white px-3 py-1 text-[10px] font-bold text-indigo-700 hover:bg-indigo-50"
                  >
                    {selectedRole?.name || "Select Role"}
                    <ChevronDown size={12} className={isRoleDropdownOpen ? "rotate-180" : ""} />
                  </button>
                  {isRoleDropdownOpen && (
                    <div className="absolute left-0 top-full z-40 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
                      {roleOptions.map((role) => (
                        <button
                          key={role.id}
                          type="button"
                          onClick={() => {
                            setSelectedRole(role);
                            setIsRoleDropdownOpen(false);
                          }}
                          className={`w-full border-b border-slate-50 px-4 py-2 text-left text-[11px] last:border-0 ${
                            selectedRole?.id === role.id ? "bg-indigo-50" : "hover:bg-slate-50"
                          }`}
                        >
                          <p className="font-bold text-slate-800">{role.name}</p>
                          <p className="truncate text-[10px] text-slate-400">{role.description}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {canShowRoleBreakdown && (
                  <button
                    type="button"
                    onClick={() => setIsSummaryOpen((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[10px] font-semibold ${
                      isSummaryOpen
                        ? "border-indigo-200 bg-indigo-100 text-indigo-700"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <NotebookText size={12} />
                    Summary
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSaveMatrix}
                  disabled={!currentRoleId || !pendingChangesCount || savingMatrix}
                  className="inline-flex items-center gap-1.5 rounded-full border border-indigo-600 bg-indigo-600 px-3 py-1 text-[10px] font-bold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Save size={12} />
                  {savingMatrix ? "Publishing…" : "Publish"}
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <div
          className={`flex-1 bg-background p-3 sm:p-6 ${
            activeScreenId === "user-assignments" || activeScreenId === "audit-logs"
              ? "min-h-0 overflow-hidden"
              : "overflow-y-auto"
          }`}
          onClick={() => setActiveUserRoleSelector(null)}
        >
          <div
            className={`w-full max-w-none px-0 sm:px-2 ${
              activeScreenId === "user-assignments" || activeScreenId === "audit-logs"
                ? "flex h-full min-h-0 flex-col"
                : ""
            }`}
          >
            {activeScreenId === "user-assignments" && (
              <MultiRoleAssignment
                users={filteredUsers}
                roleOptions={roleOptions}
                searchName={searchName}
                searchEmail={searchEmail}
                onSearchNameChange={setSearchName}
                onSearchEmailChange={setSearchEmail}
                onSearchSubmit={handleSearchUsers}
                activeUserRoleSelector={activeUserRoleSelector}
                setActiveUserRoleSelector={setActiveUserRoleSelector}
                onToggleRole={handleToggleRole}
                savingUserIds={roleSavingUserIds}
                onToggleDisable={handleToggleDisable}
                onToggleApproval={handleToggleApproval}
                onDeleteUser={handleDeleteUser}
                openModal={openModal as any}
                loading={usersLoading}
                error={usersError}
                canManageUsers={canAccessUserAdmin || isPlatformAdmin}
                pagination={usersPagination}
                page={usersPage}
                pageSize={usersPageSize}
                onPageChange={setUsersPage}
                onPageSizeChange={(value) => {
                  setUsersPageSize(value);
                  setUsersPage(1);
                }}
              />
            )}

            {activeScreenId === "role-manager" &&
              (canAccessUserAdmin ? (
                <RoleManager
                  roles={roleOptions}
                  onCreateRole={handleCreateRoleRecord}
                  onUpdateRole={handleUpdateRoleRecord}
                  onDeleteRole={handleDeleteRoleRecord}
                  onEditPermissions={openPermissionPanelForRole}
                  canManageRoles={Boolean(isPlatformAdmin || can?.("user.administer_roles_permissions"))}
                  roleAssignments={combinedRoleAssignments}
                />
              ) : (
                <div className="h-full" aria-hidden />
              ))}

            {activeScreenId === "modules" &&
              (isPlatformAdmin ? (
                <GameCatalogTaxonomy
                  games={gameCatalog}
                  onAddGame={handleAddModule}
                  onEditGame={handleEditModule}
                  onDeleteGame={handleDeleteModule}
                  catalogLoading={catalogLoading}
                  catalogError={catalogError}
                  catalogSaving={catalogSaving}
                  catalogDeleting={catalogDeleting}
                />
              ) : (
                <div className="h-full" aria-hidden />
              ))}

            {activeScreenId === "audit-logs" && (
              <AuditLogs
                platformMode={isPlatformAdmin}
                entries={auditEntries}
                filters={auditPendingFilters}
                pagination={auditPagination}
                isLoading={auditLoading}
                error={auditError}
                pageSize={auditPageSize}
                pageSizeOptions={[10, 20, 50]}
                onFilterChange={(next) => setAuditPendingFilters(next)}
                onPageChange={(nextPage) => setAuditPage(nextPage)}
                onPageSizeChange={(nextSize) => {
                  setAuditPageSize(nextSize);
                  setAuditPage(1);
                }}
                onExport={async () => {
                  try {
                    const res = await exportAuditLogs({
                      name: auditFilters.name,
                      email: auditFilters.email,
                      module: auditFilters.module,
                      action: auditFilters.action,
                      dateFrom: auditFilters.dateFrom,
                      dateTo: auditFilters.dateTo,
                    }, isPlatformAdmin);
                    const blob = await res.blob();
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = "audit-logs.csv";
                    link.click();
                    URL.revokeObjectURL(url);
                  } catch (err) {
                    console.warn("Failed to export audit logs", err);
                  }
                }}
                onRefresh={() => refreshAuditEntries()}
                onApplyFilters={applyAuditFilters}
              />
            )}

            {activeScreenId === "organization-governance" && !isPlatformAdmin && (
              <OrganizationGovernance canWrite={Boolean(can?.("settings.write"))} />
            )}

            {activeScreenId === "platform-telephony" && isPlatformAdmin && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-border bg-card p-4">
                  <div>
                    <h2 className="text-sm font-black uppercase tracking-wide text-foreground">
                      Telephony Operations
                    </h2>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Provider-backed KYC, subscriptions, client balances, numbers, and channel provisioning across all companies.
                    </p>
                  </div>
                  <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                    <input
                      value={telephonySearch}
                      onChange={(event) => setTelephonySearch(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") void refreshTelephonyOperations();
                      }}
                      placeholder="Search companies"
                      className="h-11 w-full rounded border border-border bg-background px-3 text-base font-semibold text-foreground sm:h-9 sm:w-56 sm:text-xs"
                    />
                    <button
                      type="button"
                      onClick={refreshTelephonyOperations}
                      disabled={telephonyLoading}
                      className="h-11 w-full rounded bg-indigo-600 px-4 text-[11px] font-black uppercase tracking-wide text-white hover:bg-indigo-700 disabled:opacity-50 sm:h-9 sm:w-auto"
                    >
                      {telephonyLoading ? "Refreshing…" : "Refresh"}
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-7">
                  {[
                    ["Clients", telephonyOverview?.clients ?? 0],
                    ["KYC verified", telephonyOverview?.kyc.verified ?? 0],
                    ["KYC pending", telephonyOverview?.kyc.pending ?? 0],
                    ["Channels", `${telephonyOverview?.channels.allocated ?? 0}/${telephonyOverview?.channels.purchased ?? "—"}`],
                    ["Available", telephonyOverview?.channels.available ?? "—"],
                    ["Provider wallet", telephonyOverview?.providerBalance == null ? "—" : `${telephonyOverview.providerCurrency === "INR" ? "₹" : ""}${telephonyOverview.providerBalance}`],
                    ["Action required", telephonyOverview?.actionRequired ?? 0],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="rounded border border-border bg-card p-3">
                      <div className="text-[10px] font-black uppercase tracking-wide text-muted-foreground">{label}</div>
                      <div className="mt-2 text-xl font-black text-foreground">{String(value)}</div>
                    </div>
                  ))}
                </div>

                {platformError ? (
                  <div className="rounded border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-semibold text-red-400">
                    {platformError}
                  </div>
                ) : null}

                <div className="overflow-hidden rounded border border-border bg-card">
                  <div className="divide-y divide-border md:hidden">
                    {telephonyClients?.data.length ? telephonyClients.data.map((client) => {
                      const account = client.voiceLinkAccount;
                      const subscription = client.subscription;
                      return (
                        <article key={client.id} className="space-y-4 p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h3 className="truncate text-sm font-black text-foreground">{client.name}</h3>
                              <p className="mt-0.5 truncate text-xs text-muted-foreground">{client.slug}</p>
                            </div>
                            <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wide ${account?.kycComplete ? "bg-emerald-500/10 text-emerald-600" : "bg-amber-500/10 text-amber-600"}`}>
                              {account?.kycComplete ? "KYC verified" : "KYC pending"}
                            </span>
                          </div>
                          <dl className="grid grid-cols-2 gap-3 rounded-lg bg-muted/35 p-3">
                            <div><dt className="text-[10px] font-black uppercase tracking-wide text-muted-foreground">Subscription</dt><dd className="mt-1 text-xs font-bold text-foreground">{subscription?.planKey ?? client.callingPlan}</dd><dd className="text-[10px] text-muted-foreground">{subscription?.status ?? "Not configured"}</dd></div>
                            <div><dt className="text-[10px] font-black uppercase tracking-wide text-muted-foreground">Channels</dt><dd className="mt-1 text-xs font-bold text-foreground">{account?.allocatedChannels ?? 0}/{subscription?.channelEntitlement ?? account?.desiredChannels ?? 0}</dd></div>
                            <div><dt className="text-[10px] font-black uppercase tracking-wide text-muted-foreground">Balance</dt><dd className="mt-1 text-xs font-bold text-foreground">{account?.balance == null ? "—" : `₹${account.balance}`}</dd></div>
                            <div><dt className="text-[10px] font-black uppercase tracking-wide text-muted-foreground">Number</dt><dd className="mt-1 break-all text-xs font-bold text-foreground">{client.phoneNumbers[0]?.e164 ?? "Not assigned"}</dd></div>
                            <div className="col-span-2"><dt className="text-[10px] font-black uppercase tracking-wide text-muted-foreground">Provisioning</dt><dd className="mt-1 text-xs font-bold text-foreground">{account?.provisioningStatus ?? "NOT_REQUESTED"}</dd>{account?.provisioningError ? <dd className="mt-1 break-words text-[10px] text-red-400">{account.provisioningError}</dd> : null}</div>
                          </dl>
                          <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-3">
                            <button type="button" onClick={() => void allocateTelephonyBalance(client.id)} disabled={platformSaving || !account?.providerClientId} className="min-h-11 rounded border border-border bg-background px-3 text-[10px] font-black uppercase tracking-wide hover:bg-muted disabled:opacity-40">Add balance</button>
                            <button type="button" onClick={() => void reconcileTelephonyClient(client.id)} disabled={platformSaving || !account?.providerClientId} className="min-h-11 rounded border border-border bg-background px-3 text-[10px] font-black uppercase tracking-wide hover:bg-muted disabled:opacity-40">Reconcile</button>
                            <button type="button" onClick={() => void provisionTelephonyClient(client.id)} disabled={platformSaving || !account?.providerClientId || !subscription} className="min-h-11 rounded bg-indigo-600 px-3 text-[10px] font-black uppercase tracking-wide text-white hover:bg-indigo-700 disabled:opacity-40">Apply plan</button>
                          </div>
                        </article>
                      );
                    }) : <div className="px-4 py-12 text-center text-xs text-muted-foreground">{telephonyLoading ? "Loading telephony clients…" : "No telephony clients found."}</div>}
                  </div>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="min-w-full text-left text-xs">
                      <thead className="border-b border-border bg-muted/40 text-[10px] uppercase tracking-wide text-muted-foreground">
                        <tr>
                          <th className="px-3 py-3">Company</th>
                          <th className="px-3 py-3">Subscription</th>
                          <th className="px-3 py-3">KYC</th>
                          <th className="px-3 py-3">Channels</th>
                          <th className="px-3 py-3">Balance</th>
                          <th className="px-3 py-3">Number</th>
                          <th className="px-3 py-3">Provisioning</th>
                          <th className="px-3 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {telephonyClients?.data.length ? telephonyClients.data.map((client) => {
                          const account = client.voiceLinkAccount;
                          const subscription = client.subscription;
                          return (
                            <tr key={client.id} className="border-t border-border hover:bg-muted/30">
                              <td className="px-3 py-3">
                                <div className="font-bold text-foreground">{client.name}</div>
                                <div className="mt-0.5 text-[10px] text-muted-foreground">{client.slug}</div>
                              </td>
                              <td className="px-3 py-3">
                                <div className="font-bold">{subscription?.planKey ?? client.callingPlan}</div>
                                <div className="text-[10px] text-muted-foreground">{subscription?.status ?? "Not configured"}</div>
                              </td>
                              <td className="px-3 py-3 font-bold">
                                {account?.kycComplete ? "Verified" : "Pending"}
                              </td>
                              <td className="px-3 py-3 font-bold">
                                {account?.allocatedChannels ?? 0}/{subscription?.channelEntitlement ?? account?.desiredChannels ?? 0}
                              </td>
                              <td className="px-3 py-3 font-bold">
                                {account?.balance == null ? "—" : `₹${account.balance}`}
                              </td>
                              <td className="px-3 py-3">
                                {client.phoneNumbers[0]?.e164 ?? "Not assigned"}
                              </td>
                              <td className="max-w-56 px-3 py-3">
                                <div className="font-bold">{account?.provisioningStatus ?? "NOT_REQUESTED"}</div>
                                {account?.provisioningError ? (
                                  <div className="mt-1 truncate text-[10px] text-red-400" title={account.provisioningError}>
                                    {account.provisioningError}
                                  </div>
                                ) : null}
                              </td>
                              <td className="px-3 py-3">
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => void allocateTelephonyBalance(client.id)}
                                    disabled={platformSaving || !account?.providerClientId}
                                    className="h-8 rounded border border-border bg-background px-3 text-[10px] font-black uppercase tracking-wide hover:bg-muted disabled:opacity-40"
                                  >
                                    Add balance
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void reconcileTelephonyClient(client.id)}
                                    disabled={platformSaving || !account?.providerClientId}
                                    className="h-8 rounded border border-border bg-background px-3 text-[10px] font-black uppercase tracking-wide hover:bg-muted disabled:opacity-40"
                                  >
                                    Reconcile
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void provisionTelephonyClient(client.id)}
                                    disabled={platformSaving || !account?.providerClientId || !subscription}
                                    className="h-8 rounded bg-indigo-600 px-3 text-[10px] font-black uppercase tracking-wide text-white hover:bg-indigo-700 disabled:opacity-40"
                                  >
                                    Apply plan
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        }) : (
                          <tr>
                            <td colSpan={8} className="px-4 py-12 text-center text-xs text-muted-foreground">
                              {telephonyLoading ? "Loading telephony clients…" : "No telephony clients found."}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}

            {["platform-companies", "platform-organization-data"].includes(activeScreenId) && isPlatformAdmin && (
              <div className="flex h-full min-h-0 flex-col rounded-lg border border-slate-200 bg-white">
                <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <h2 className="text-sm font-black uppercase tracking-wide text-slate-900">
                      {activeScreenId === "platform-companies" ? "Companies" : "Organization Data"}
                    </h2>
                    <p className="mt-1 text-xs font-medium text-muted-foreground">
                      {activeScreenId === "platform-companies"
                        ? "Create, review, ban, and restore companies across the platform."
                        : "Search a company and manage its users, subscription, payments, access, and operations."}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                    <button
                      type="button"
                      onClick={refreshPlatformOrganizations}
                    className="min-h-11 rounded border border-slate-200 px-3 text-[11px] font-bold uppercase tracking-wide text-slate-600 hover:bg-slate-50 sm:min-h-8"
                    >
                      Refresh
                    </button>
                    {activeScreenId === "platform-companies" ? <button
                      type="button"
                      onClick={() => {
                        setCompanyCreateOpen((open) => !open);
                        setPlatformError(null);
                      }}
                      className="min-h-11 rounded bg-slate-900 px-3 text-[11px] font-bold uppercase tracking-wide text-white hover:bg-slate-800 sm:min-h-8"
                    >
                      New Company
                    </button> : null}
                  </div>
                </div>
                {platformError ? (
                  <div className="m-4 rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                    {platformError}
                  </div>
                ) : null}
                {companyCreateOpen && activeScreenId === "platform-companies" ? (
                  <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-5">
                    <div className="grid gap-3.5 md:grid-cols-4">
                      {[
                        ["name", "Company name", "Acme Real Estate"],
                        ["slug", "Slug", "acme-real-estate"],
                        ["primaryEmailDomain", "Primary domain", "acme.com"],
                        ["allowedEmailDomains", "Allowed domains", "acme.com, team.acme.com"],
                        ["adminName", "Admin name", "Priya Sharma"],
                        ["adminEmail", "Admin email", "priya@acme.com"],
                        ["adminPassword", "Admin password", "Set temporary password"],
                      ].map(([key, label, placeholder]) => {
                        const field = key as keyof typeof companyCreateForm;
                        return (
                        <label key={key} className="block">
                          <span className="text-[12px] font-medium text-foreground/85">
                            {label}
                          </span>
                          <input
                            type={field === "adminPassword" ? "password" : "text"}
                            value={companyCreateForm[field]}
                            onChange={(event) =>
                              setCompanyCreateForm((prev) => ({
                                ...prev,
                                [field]: event.target.value,
                              }))
                            }
                            placeholder={placeholder}
                            className="mt-1 h-10 w-full rounded-lg border border-border bg-card/60 px-3.5 text-sm text-foreground placeholder:text-muted-foreground outline-none transition focus:border-border focus:ring-1 focus:ring-primary/40"
                          />
                        </label>
                        );
                      })}
                      <div className="flex items-end gap-2.5">
                        <button
                          type="button"
                          onClick={submitCreateCompany}
                          disabled={companyCreateSaving}
                          className="h-10 rounded-lg bg-primary px-4 text-xs font-medium text-white shadow-xs hover:bg-primary/90 transition disabled:opacity-50"
                        >
                          {companyCreateSaving ? "Creating..." : "Create"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCompanyCreateOpen(false)}
                          className="h-10 rounded-lg border border-border bg-card/60 px-4 text-xs font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground transition cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}
                <div className="min-h-0 flex-1 overflow-auto">
                  <div className="divide-y divide-border md:hidden">
                    {platformLoading ? (
                      <div className="px-4 py-12 text-center text-xs font-bold text-slate-400">Loading companies...</div>
                    ) : platformOrganizations.length ? (
                      platformOrganizations.map((org) => (
                        <article
                          key={org.id}
                          className={`space-y-4 p-4 ${selectedPlatformOrgId === org.id ? "bg-muted/60" : ""}`}
                          onClick={() => activeScreenId === "platform-organization-data" && openPlatformAccess(org.id)}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h3 className="truncate text-sm font-black text-foreground">{org.name}</h3>
                              <p className="mt-0.5 truncate text-xs text-muted-foreground">{org.slug}</p>
                            </div>
                            <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black uppercase ${org.bannedAt ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"}`}>{org.bannedAt ? "Banned" : "Active"}</span>
                          </div>
                          <div>
                            <p className="text-[10px] font-black uppercase tracking-wide text-muted-foreground">Email domains</p>
                            <p className="mt-1 break-words text-xs font-semibold text-foreground">{[org.primaryEmailDomain, ...(org.allowedEmailDomains || [])].filter(Boolean).join(", ") || "Not restricted"}</p>
                          </div>
                          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg bg-muted/35 p-3 min-[390px]:grid-cols-4">
                            {[
                              ["Users", org.operationalSummary?.users ?? org._count?.members ?? 0],
                              ["Agents", `${org.operationalSummary?.publishedAgents ?? 0}/${org.operationalSummary?.agents ?? org._count?.agents ?? 0}`],
                              ["Campaigns", `${org.operationalSummary?.activeCampaigns ?? 0}/${org.operationalSummary?.campaigns ?? org._count?.campaigns ?? 0}`],
                              ["Calls", `${org.operationalSummary?.callsLast30Days ?? 0}/${org.operationalSummary?.callsTotal ?? org._count?.calls ?? 0}`],
                              ["Support", `${org.operationalSummary?.openTickets ?? 0}/${org.operationalSummary?.totalTickets ?? 0}`],
                              ["Orders", `${org.operationalSummary?.openOrders ?? 0}/${org.operationalSummary?.orders ?? 0}`],
                            ].map(([label, value]) => <div key={String(label)}><dt className="text-[9px] font-black uppercase tracking-wide text-muted-foreground">{label}</dt><dd className="mt-1 text-xs font-black text-foreground">{value}</dd></div>)}
                          </dl>
                          <button
                            type="button"
                            disabled={platformSaving || org.slug === "sonrat-platform"}
                            onClick={(event) => { event.stopPropagation(); void toggleOrganizationBan(org); }}
                            className={`min-h-11 w-full rounded-lg border px-3 text-[10.5px] font-bold uppercase tracking-wider transition-colors disabled:opacity-40 ${org.bannedAt ? "border-emerald-300 text-emerald-700 hover:bg-emerald-50" : "border-rose-300 text-rose-700 hover:bg-rose-50"}`}
                          >
                            {org.bannedAt ? "Restore company" : "Ban company"}
                          </button>
                        </article>
                      ))
                    ) : <div className="px-4 py-12 text-center text-xs font-bold text-slate-400">No companies found.</div>}
                  </div>
                  <table className="hidden min-w-full border-collapse text-left text-sm md:table">
                    <thead className="sticky top-0 z-10 bg-card text-[11px] uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="border-b border-border px-4 py-3 font-bold text-muted-foreground">Company</th>
                        <th className="border-b border-border px-4 py-3 font-bold text-muted-foreground">Email Domains</th>
                        <th className="border-b border-border px-4 py-3 font-bold text-muted-foreground">Users</th>
                        <th className="border-b border-border px-4 py-3 font-bold text-muted-foreground">Agents</th>
                        <th className="border-b border-border px-4 py-3 font-bold text-muted-foreground">Campaigns</th>
                        <th className="border-b border-border px-4 py-3 font-bold text-muted-foreground">Calls</th>
                        <th className="border-b border-border px-4 py-3 font-bold text-muted-foreground">Support</th>
                        <th className="border-b border-border px-4 py-3 font-bold text-muted-foreground">Orders</th>
                        <th className="border-b border-border px-4 py-3 font-bold text-muted-foreground">Status</th>
                        <th className="border-b border-border px-4 py-3 font-bold text-muted-foreground">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {platformLoading ? (
                        <tr>
                          <td colSpan={10} className="px-4 py-10 text-center text-xs font-bold text-slate-400">
                            Loading companies...
                          </td>
                        </tr>
                      ) : platformOrganizations.length ? (
                        platformOrganizations.map((org) => (
                          <tr
                            key={org.id}
                            className={`cursor-pointer border-b border-border hover:bg-muted/40 transition-colors ${
                              selectedPlatformOrgId === org.id ? "bg-muted/60" : ""
                            }`}
                            onClick={() => activeScreenId === "platform-organization-data" && openPlatformAccess(org.id)}
                          >
                            <td className="px-4 py-3">
                              <div className="font-bold text-foreground">{org.name}</div>
                              <div className="text-xs text-muted-foreground">{org.slug}</div>
                            </td>
                            <td className="px-4 py-3 text-xs font-semibold text-muted-foreground">
                              {[org.primaryEmailDomain, ...(org.allowedEmailDomains || [])]
                                .filter(Boolean)
                                .join(", ") || "Not restricted"}
                            </td>
                            <td className="px-4 py-3 font-bold text-foreground">
                              {org.operationalSummary?.users ?? org._count?.members ?? 0}
                            </td>
                            <td className="px-4 py-3 text-xs font-bold text-foreground">
                              {org.operationalSummary?.publishedAgents ?? 0}/{org.operationalSummary?.agents ?? org._count?.agents ?? 0}
                            </td>
                            <td className="px-4 py-3 text-xs font-bold text-foreground">
                              {org.operationalSummary?.activeCampaigns ?? 0}/{org.operationalSummary?.campaigns ?? org._count?.campaigns ?? 0}
                            </td>
                            <td className="px-4 py-3 text-xs font-bold text-foreground">
                              {org.operationalSummary?.callsLast30Days ?? 0} / {org.operationalSummary?.callsTotal ?? org._count?.calls ?? 0}
                            </td>
                            <td className="px-4 py-3 text-xs font-bold text-foreground">
                              {org.operationalSummary?.openTickets ?? 0}/{org.operationalSummary?.totalTickets ?? 0}
                            </td>
                            <td className="px-4 py-3 text-xs font-bold text-foreground">
                              {org.operationalSummary?.openOrders ?? 0}/{org.operationalSummary?.orders ?? 0}
                            </td>
                            <td className="px-4 py-3">
                              <span className={`rounded-full px-2 py-1 text-[10px] font-black uppercase ${org.bannedAt ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"}`}>
                                {org.bannedAt ? "Banned" : "Active"}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                disabled={platformSaving || org.slug === "sonrat-platform"}
                                onClick={(event) => { event.stopPropagation(); void toggleOrganizationBan(org); }}
                                className={`h-8 rounded-lg border px-3 text-[10.5px] font-bold uppercase tracking-wider transition-colors disabled:opacity-40 ${org.bannedAt ? "border-emerald-300 text-emerald-700 hover:bg-emerald-50" : "border-rose-300 text-rose-700 hover:bg-rose-50"}`}
                              >
                                {org.bannedAt ? "Restore" : "Ban"}
                              </button>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={10} className="px-4 py-10 text-center text-xs font-bold text-slate-400">
                            No companies found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {activeScreenId === "platform-organization-data" && selectedPlatformOrgId ? (
                  <div className="border-t border-border bg-card p-4">
                    {platformAccess?.operationalSummary ? (
                      <div className="mb-4 rounded border border-border bg-card p-3">
                        <div className="mb-3 flex items-start justify-between gap-3">
                          <div>
                            <h3 className="text-xs font-black uppercase tracking-wide text-foreground">
                              Company Operations
                            </h3>
                            <p className="mt-1 text-xs font-medium text-muted-foreground">
                              Live operational picture for {platformAccess.organization.name}. Last activity:{" "}
                              {formatActivity(platformAccess.operationalSummary.lastActivityAt)}
                            </p>
                          </div>
                          <div className="rounded border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-black uppercase tracking-wide text-emerald-400">
                            {formatInrMinor(platformAccess.operationalSummary.revenueMinor)}
                          </div>
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                          {[
                            ["Users", platformAccess.operationalSummary.users, `${platformAccess.operationalSummary.blockedUsers} blocked`],
                            ["Agents", platformAccess.operationalSummary.agents, `${platformAccess.operationalSummary.publishedAgents} published`],
                            ["Sales Campaigns", platformAccess.operationalSummary.campaigns, `${platformAccess.operationalSummary.activeCampaigns} active`],
                            ["Calls", platformAccess.operationalSummary.callsTotal, `${platformAccess.operationalSummary.callsLast30Days} in 30 days`],
                            ["Support Tickets", platformAccess.operationalSummary.totalTickets, `${platformAccess.operationalSummary.openTickets} open`],
                            ["Products", platformAccess.operationalSummary.products, `${platformAccess.operationalSummary.activeProducts} active`],
                            ["Orders", platformAccess.operationalSummary.orders, `${platformAccess.operationalSummary.openOrders} open`],
                            ["Leads", platformAccess.operationalSummary.leads, `${platformAccess.operationalSummary.contacts} contacts`],
                          ].map(([label, value, hint]) => (
                            <div key={String(label)} className="rounded border border-border bg-muted/30 px-3 py-2">
                              <div className="text-[10px] font-black uppercase tracking-wide text-muted-foreground">
                                {label}
                              </div>
                              <div className="mt-1 text-lg font-black text-foreground">{value}</div>
                              <div className="text-[11px] font-semibold text-slate-500">{hint}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    <div className="mb-4 rounded border border-border bg-card p-3">
                      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="text-xs font-black uppercase tracking-wide text-foreground">
                            Calling Capacity & Provider Control
                          </h3>
                          <p className="mt-1 text-xs font-medium text-muted-foreground">
                            Sonrat automatically applies the paid channel entitlement to this company&apos;s isolated VoiceLink client. Provider capacity remains the hard safety limit.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={syncCallingCapacity}
                          disabled={platformSaving || platformAccessLoading || !platformOperations?.provider?.providerClientId}
                          className="h-8 rounded border border-border bg-card px-3 text-[11px] font-bold uppercase tracking-wide text-foreground hover:bg-muted/50 disabled:opacity-50"
                        >
                          Sync VoiceLink
                        </button>
                      </div>

                      <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                        {[
                          ["Provider state", platformOperations?.provider?.state ?? "Not provisioned"],
                          ["KYC", platformOperations?.provider?.kycComplete ? "Approved" : "Pending"],
                          ["Channels", platformOperations?.provider?.allocatedChannels ?? 0],
                          ["Provider CPS", platformOperations?.provider?.allocatedCps ?? 0],
                          ["Pending events", platformOperations?.usage.pendingProviderEvents ?? 0],
                        ].map(([label, value]) => (
                          <div key={String(label)} className="rounded border border-border bg-muted/30 px-3 py-2">
                            <div className="text-[10px] font-black uppercase tracking-wide text-muted-foreground">{label}</div>
                            <div className="mt-1 text-sm font-black text-foreground">{String(value)}</div>
                          </div>
                        ))}
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                        {([
                          { key: "callingPlan", label: "Plan", type: "text" },
                          { key: "maxConcurrentCalls", label: "App concurrency", type: "number" },
                          { key: "reservedInboundCalls", label: "Inbound reserve", type: "number" },
                          { key: "maxOutboundCps", label: "Outbound CPS", type: "number" },
                          { key: "retentionDays", label: "Retention days", type: "number" },
                        ] as const).map(({ key, label, type }) => (
                          <label key={key} className="block">
                            <span className="text-[11px] font-semibold text-muted-foreground">{label}</span>
                            <input
                              type={type}
                              min={type === "number" ? (key === "reservedInboundCalls" ? 0 : 1) : undefined}
                              value={callingPolicyDraft[key as keyof typeof callingPolicyDraft]}
                              onChange={(event) =>
                                setCallingPolicyDraft((previous) => ({
                                  ...previous,
                                  [key]: type === "number" ? Number(event.target.value) : event.target.value,
                                }))
                              }
                              className="mt-1 h-9 w-full rounded border border-border bg-background px-2.5 text-xs font-semibold text-foreground outline-none focus:ring-1 focus:ring-primary/40"
                            />
                          </label>
                        ))}
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                        <p className="text-[11px] text-muted-foreground">
                          Finalized calls: {platformOperations?.usage.finalizedCalls ?? 0} · Talk time: {Math.round((platformOperations?.usage.talkSeconds ?? 0) / 60)} min · Provider cost: ₹{platformOperations?.usage.providerCost ?? "0"}
                        </p>
                        <button
                          type="button"
                          onClick={saveCallingPolicy}
                          disabled={platformSaving || platformAccessLoading}
                          className="h-8 rounded bg-indigo-600 px-3 text-[11px] font-bold uppercase tracking-wide text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          Save Policy
                        </button>
                      </div>
                    </div>

                    <div className="mb-4 rounded border border-border bg-card p-3">
                      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="text-xs font-black uppercase tracking-wide text-foreground">
                            Subscription & Payments
                          </h3>
                          <p className="mt-1 text-xs font-medium text-muted-foreground">
                            Manage the company plan and record verified offline payments. Payment entries are audited and do not charge a card automatically.
                          </p>
                        </div>
                        <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-black uppercase tracking-wide text-emerald-500">
                          Paid {formatInrMinor(platformBilling?.totals.paidAmountMinor || 0)}
                        </span>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                        <label className="block">
                          <span className="text-[11px] font-semibold text-muted-foreground">Plan</span>
                          <input value={subscriptionDraft.planKey} onChange={(event) => setSubscriptionDraft((previous) => ({ ...previous, planKey: event.target.value }))} className="mt-1 h-9 w-full rounded border border-border bg-background px-2.5 text-xs font-semibold text-foreground" />
                        </label>
                        <label className="block">
                          <span className="text-[11px] font-semibold text-muted-foreground">Status</span>
                          <select value={subscriptionDraft.status} onChange={(event) => setSubscriptionDraft((previous) => ({ ...previous, status: event.target.value as typeof previous.status }))} className="mt-1 h-9 w-full rounded border border-border bg-background px-2.5 text-xs font-semibold text-foreground">
                            {(["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED", "CANCELLED"] as const).map((status) => <option key={status}>{status}</option>)}
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-[11px] font-semibold text-muted-foreground">Monthly price (₹)</span>
                          <input type="number" min="0" step="0.01" value={subscriptionDraft.monthlyPrice} onChange={(event) => setSubscriptionDraft((previous) => ({ ...previous, monthlyPrice: Number(event.target.value) }))} className="mt-1 h-9 w-full rounded border border-border bg-background px-2.5 text-xs font-semibold text-foreground" />
                        </label>
                        <label className="block">
                          <span className="text-[11px] font-semibold text-muted-foreground">Concurrent channels</span>
                          <input type="number" min="1" max="10000" value={subscriptionDraft.channelEntitlement} onChange={(event) => setSubscriptionDraft((previous) => ({ ...previous, channelEntitlement: Number(event.target.value) }))} className="mt-1 h-9 w-full rounded border border-border bg-background px-2.5 text-xs font-semibold text-foreground" />
                        </label>
                        <label className="block">
                          <span className="text-[11px] font-semibold text-muted-foreground">Period end</span>
                          <input type="date" value={subscriptionDraft.currentPeriodEnd} onChange={(event) => setSubscriptionDraft((previous) => ({ ...previous, currentPeriodEnd: event.target.value }))} className="mt-1 h-9 w-full rounded border border-border bg-background px-2.5 text-xs font-semibold text-foreground" />
                        </label>
                        <div className="flex items-end gap-3">
                          <label className="mb-2 flex items-center gap-2 text-[11px] font-semibold text-muted-foreground">
                            <input type="checkbox" checked={subscriptionDraft.cancelAtPeriodEnd} onChange={(event) => setSubscriptionDraft((previous) => ({ ...previous, cancelAtPeriodEnd: event.target.checked }))} />
                            Cancel at period end
                          </label>
                          <button type="button" onClick={saveSubscription} disabled={platformSaving} className="mb-0 h-9 rounded bg-indigo-600 px-3 text-[11px] font-bold uppercase tracking-wide text-white disabled:opacity-50">Save</button>
                        </div>
                      </div>

                      <div className="mt-4 grid gap-3 rounded border border-primary/20 bg-primary/5 p-3 sm:grid-cols-4">
                        <div>
                          <div className="text-[10px] font-black uppercase tracking-wide text-muted-foreground">Available credits</div>
                          <div className="mt-1 text-lg font-black text-foreground">{Number(platformBilling?.credits.account?.availableCredits || 0).toLocaleString("en-IN")}</div>
                          <div className="text-[10px] text-muted-foreground">{Number(platformBilling?.credits.account?.reservedCredits || 0).toLocaleString("en-IN")} reserved in live calls</div>
                        </div>
                        <label className="block"><span className="text-[11px] font-semibold text-muted-foreground">Free/admin credit grant</span><input type="number" min="1" step="1" value={creditGrantDraft.credits} onChange={(event) => setCreditGrantDraft((previous) => ({ ...previous, credits: Number(event.target.value) }))} className="mt-1 h-9 w-full rounded border border-border bg-background px-2.5 text-xs font-semibold text-foreground" /></label>
                        <label className="block"><span className="text-[11px] font-semibold text-muted-foreground">Audited reason</span><input value={creditGrantDraft.description} onChange={(event) => setCreditGrantDraft((previous) => ({ ...previous, description: event.target.value }))} className="mt-1 h-9 w-full rounded border border-border bg-background px-2.5 text-xs font-semibold text-foreground" /></label>
                        <div className="flex items-end"><button type="button" onClick={grantCredits} disabled={platformSaving || creditGrantDraft.credits <= 0 || creditGrantDraft.description.trim().length < 3} className="h-9 rounded bg-primary px-3 text-[11px] font-bold uppercase tracking-wide text-primary-foreground disabled:opacity-50">Grant credits</button></div>
                      </div>

                      <div className="mt-4 border-t border-border pt-4">
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                          <label className="block"><span className="text-[11px] font-semibold text-muted-foreground">Amount (₹)</span><input type="number" min="0.01" step="0.01" value={paymentDraft.amount} onChange={(event) => setPaymentDraft((previous) => ({ ...previous, amount: Number(event.target.value) }))} className="mt-1 h-9 w-full rounded border border-border bg-background px-2.5 text-xs font-semibold text-foreground" /></label>
                          <label className="block"><span className="text-[11px] font-semibold text-muted-foreground">Method</span><select value={paymentDraft.method} onChange={(event) => setPaymentDraft((previous) => ({ ...previous, method: event.target.value as typeof previous.method }))} className="mt-1 h-9 w-full rounded border border-border bg-background px-2.5 text-xs font-semibold text-foreground">{(["BANK_TRANSFER", "UPI", "CARD", "CASH", "OTHER"] as const).map((method) => <option key={method}>{method}</option>)}</select></label>
                          <label className="block"><span className="text-[11px] font-semibold text-muted-foreground">Status</span><select value={paymentDraft.status} onChange={(event) => setPaymentDraft((previous) => ({ ...previous, status: event.target.value as typeof previous.status }))} className="mt-1 h-9 w-full rounded border border-border bg-background px-2.5 text-xs font-semibold text-foreground">{(["PENDING", "PAID", "FAILED", "REFUNDED"] as const).map((status) => <option key={status}>{status}</option>)}</select></label>
                          <label className="block"><span className="text-[11px] font-semibold text-muted-foreground">Reference</span><input value={paymentDraft.externalReference} onChange={(event) => setPaymentDraft((previous) => ({ ...previous, externalReference: event.target.value }))} className="mt-1 h-9 w-full rounded border border-border bg-background px-2.5 text-xs font-semibold text-foreground" /></label>
                          <div className="flex items-end"><button type="button" onClick={recordPayment} disabled={platformSaving || paymentDraft.amount <= 0} className="h-9 rounded bg-emerald-600 px-3 text-[11px] font-bold uppercase tracking-wide text-white disabled:opacity-50">Record payment</button></div>
                        </div>
                        <label className="mt-3 block"><span className="text-[11px] font-semibold text-muted-foreground">Description</span><input value={paymentDraft.description} onChange={(event) => setPaymentDraft((previous) => ({ ...previous, description: event.target.value }))} className="mt-1 h-9 w-full rounded border border-border bg-background px-2.5 text-xs font-semibold text-foreground" /></label>

                        <div className="mt-3 overflow-hidden rounded border border-border">
                          <div className="divide-y divide-border md:hidden">
                            {platformBilling?.payments.length ? platformBilling.payments.slice(0, 10).map((payment) => (
                              <article key={payment.id} className="space-y-3 p-3">
                                <div className="flex items-start justify-between gap-3">
                                  <div><p className="text-[10px] font-black uppercase tracking-wide text-muted-foreground">Amount</p><p className="mt-1 text-sm font-black text-foreground">{formatInrMinor(payment.amountMinor)}</p></div>
                                  <span className="rounded-full bg-muted px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-foreground">{payment.status}</span>
                                </div>
                                <dl className="grid grid-cols-2 gap-3 text-xs">
                                  <div><dt className="text-[10px] font-black uppercase text-muted-foreground">Date</dt><dd className="mt-1 font-semibold text-foreground">{new Date(payment.createdAt).toLocaleDateString()}</dd></div>
                                  <div><dt className="text-[10px] font-black uppercase text-muted-foreground">Method</dt><dd className="mt-1 font-semibold text-foreground">{payment.method}</dd></div>
                                  <div className="col-span-2"><dt className="text-[10px] font-black uppercase text-muted-foreground">Reference</dt><dd className="mt-1 break-all font-semibold text-foreground">{payment.externalReference || "—"}</dd></div>
                                </dl>
                              </article>
                            )) : <div className="px-3 py-8 text-center text-xs text-muted-foreground">No payments recorded.</div>}
                          </div>
                          <table className="hidden min-w-full text-left text-xs md:table">
                            <thead className="border-b border-border bg-muted/40 uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Amount</th><th className="px-3 py-2">Method</th><th className="px-3 py-2">Reference</th><th className="px-3 py-2">Status</th></tr></thead>
                            <tbody>{platformBilling?.payments.length ? platformBilling.payments.slice(0, 10).map((payment) => <tr key={payment.id} className="border-t border-border"><td className="px-3 py-2">{new Date(payment.createdAt).toLocaleDateString()}</td><td className="px-3 py-2 font-bold">{formatInrMinor(payment.amountMinor)}</td><td className="px-3 py-2">{payment.method}</td><td className="px-3 py-2">{payment.externalReference || "—"}</td><td className="px-3 py-2 font-bold">{payment.status}</td></tr>) : <tr><td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">No payments recorded.</td></tr>}</tbody>
                          </table>
                        </div>
                      </div>
                    </div>

                    <div className="mb-4 rounded border border-slate-200 bg-white p-3">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <div>
                          <h3 className="text-xs font-black uppercase tracking-wide text-slate-800">
                            Company Users & Managers
                          </h3>
                          <p className="mt-1 text-xs font-medium text-muted-foreground">
                            People inside {platformAccess?.organization.name || "this company"} and the roles they can use.
                          </p>
                        </div>
                        <span className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-500">
                          {platformAccess?.members?.length || 0} users
                        </span>
                      </div>
                      <div className="overflow-hidden rounded border border-border">
                        <div className="divide-y divide-border md:hidden">
                          {platformAccess?.members?.length ? platformAccess.members.map((member) => (
                            <article key={member.id} className="space-y-3 p-3">
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0"><h4 className="truncate text-sm font-black text-foreground">{member.user.name || "Unnamed user"}</h4><p className="mt-0.5 break-all text-xs font-semibold text-muted-foreground">{member.user.email}</p></div>
                                <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-black uppercase tracking-wide ${member.isBlocked ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>{member.isBlocked ? "Blocked" : "Active"}</span>
                              </div>
                              <div className="flex flex-wrap gap-1">{(member.roleIds?.length ? member.roleIds : [member.role]).map((role) => <span key={role} className="rounded-full border border-border bg-muted/60 px-2 py-1 text-[10px] font-black uppercase tracking-wide text-muted-foreground">{role}</span>)}</div>
                              <button type="button" disabled={platformSaving || member.role === "OWNER"} onClick={() => void setPlatformUserBlocked(member.user.id, !member.isBlocked)} className="min-h-11 w-full rounded border border-border px-3 text-[10px] font-bold uppercase tracking-wide text-foreground hover:bg-muted disabled:opacity-40">{member.isBlocked ? "Unblock user" : "Block user"}</button>
                            </article>
                          )) : <div className="px-3 py-8 text-center text-xs text-muted-foreground">No company users found.</div>}
                        </div>
                        <table className="hidden min-w-full text-left text-xs md:table">
                          <thead className="bg-card uppercase tracking-wide text-muted-foreground border-b border-border">
                            <tr>
                              <th className="px-3 py-2 font-black">User</th>
                              <th className="px-3 py-2 font-black">Email</th>
                              <th className="px-3 py-2 font-black">Roles</th>
                              <th className="px-3 py-2 font-black">Status</th>
                              <th className="px-3 py-2 text-end font-black">Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {platformAccess?.members?.length ? (
                              platformAccess.members.map((member) => (
                                <tr key={member.id} className="border-t border-border hover:bg-muted/40 transition-colors">
                                  <td className="px-3 py-2 font-bold text-foreground">
                                    {member.user.name || "Unnamed user"}
                                  </td>
                                  <td className="px-3 py-2 font-semibold text-muted-foreground">
                                    {member.user.email}
                                  </td>
                                  <td className="px-3 py-2">
                                    <div className="flex flex-wrap gap-1">
                                      {(member.roleIds?.length ? member.roleIds : [member.role]).map((role) => (
                                        <span
                                          key={role}
                                          className="rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-muted-foreground"
                                        >
                                          {role}
                                        </span>
                                      ))}
                                    </div>
                                  </td>
                                  <td className="px-3 py-2">
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wide ${
                                        member.isBlocked
                                          ? "bg-rose-50 text-rose-700"
                                          : "bg-emerald-50 text-emerald-700"
                                      }`}
                                    >
                                      {member.isBlocked ? "Blocked" : "Active"}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2 text-end">
                                    <button
                                      type="button"
                                      disabled={platformSaving || member.role === "OWNER"}
                                      onClick={() => void setPlatformUserBlocked(member.user.id, !member.isBlocked)}
                                      className="min-h-8 rounded border border-border px-2.5 text-[10px] font-bold uppercase tracking-wide text-foreground hover:bg-muted disabled:opacity-40"
                                    >
                                      {member.isBlocked ? "Unblock" : "Block"}
                                    </button>
                                  </td>
                                </tr>
                              ))
                            ) : (
                              <tr>
                                <td colSpan={5} className="px-3 py-6 text-center font-semibold text-slate-400">
                                  Select a company to view users.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="mb-4 rounded border border-border bg-card p-3">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <div>
                          <h3 className="text-xs font-black uppercase tracking-wide text-slate-800">
                            Company Security
                          </h3>
                          <p className="mt-1 text-xs font-medium text-muted-foreground">
                            Only employees from these company email domains can be created or linked by Google login.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={savePlatformSecurity}
                          disabled={platformSaving || platformAccessLoading}
                          className="h-8 rounded border border-border bg-card px-3 text-[11px] font-bold uppercase tracking-wide text-foreground hover:bg-muted/50 disabled:opacity-50 cursor-pointer transition-colors"
                        >
                          Save Security
                        </button>
                      </div>
                      <div className="grid gap-3 md:grid-cols-2">
                        <label className="block">
                          <span className="text-[12px] font-medium text-foreground/85">
                            Primary email domain
                          </span>
                          <input
                            value={domainDraft.primaryEmailDomain}
                            onChange={(event) =>
                              setDomainDraft((prev) => ({
                                ...prev,
                                primaryEmailDomain: event.target.value,
                              }))
                            }
                            placeholder="company.com"
                            className="mt-1.5 h-10 w-full rounded-lg border border-border bg-card/60 px-3.5 text-sm text-foreground placeholder:text-muted-foreground outline-none transition focus:border-border focus:ring-1 focus:ring-primary/40"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[12px] font-medium text-foreground/85">
                            Allowed domains
                          </span>
                          <input
                            value={domainDraft.allowedEmailDomains}
                            onChange={(event) =>
                              setDomainDraft((prev) => ({
                                ...prev,
                                allowedEmailDomains: event.target.value,
                              }))
                            }
                            placeholder="company.com, team.company.com"
                            className="mt-1.5 h-10 w-full rounded-lg border border-border bg-card/60 px-3.5 text-sm text-foreground placeholder:text-muted-foreground outline-none transition focus:border-border focus:ring-1 focus:ring-primary/40"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="mb-4 rounded border border-slate-200 bg-white p-3">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <div>
                          <h3 className="text-xs font-black uppercase tracking-wide text-slate-800">
                            Platform-Approved Roles
                          </h3>
                          <p className="mt-1 text-xs font-medium text-muted-foreground">
                            Company admins can assign only these roles to their organization users.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={createPlatformCompanyRole}
                          disabled={platformSaving || platformAccessLoading}
                          className="h-8 rounded border border-slate-300 bg-white px-3 text-[11px] font-bold uppercase tracking-wide text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                        >
                          Add Role
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {(platformAccess?.roles || []).map((role) => (
                          <div
                            key={role.id}
                            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700"
                          >
                            <span>{role.key}</span>
                            <button
                              type="button"
                              onClick={() => deletePlatformCompanyRole(role.key)}
                              disabled={platformSaving || role.key === "OWNER"}
                              className="text-slate-400 hover:text-rose-600 disabled:opacity-30"
                              title={role.key === "OWNER" ? "Owner role cannot be removed" : "Delete role"}
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mb-3 flex items-center justify-between gap-4">
                      <div>
                        <h3 className="text-xs font-black uppercase tracking-wide text-slate-800">
                          Company Module Entitlements
                        </h3>
                        <p className="mt-1 text-xs font-medium text-muted-foreground">
                          Company admins can only grant roles and permissions that remain enabled here.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={savePlatformEntitlements}
                        disabled={platformSaving || platformAccessLoading}
                        className="h-8 rounded bg-indigo-600 px-3 text-[11px] font-bold uppercase tracking-wide text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        {platformSaving ? "Saving..." : "Save Modules"}
                      </button>
                    </div>
                    {platformAccessLoading ? (
                      <div className="py-6 text-center text-xs font-bold text-slate-400">
                        Loading company access...
                      </div>
                    ) : (
                      <div className="grid max-h-80 grid-cols-1 gap-3 overflow-auto lg:grid-cols-2">
                        {companyPermissionGroups.map(([moduleName, keys]) => {
                          const enabledCount = keys.filter((key) => entitlementDraft[key]).length;
                          return (
                            <div
                              key={moduleName}
                              className="rounded border border-slate-200 bg-slate-50 p-3"
                            >
                              <div className="mb-2 flex items-center justify-between gap-3">
                                <div>
                                  <div className="text-[10px] font-black uppercase tracking-wide text-slate-500">
                                    {moduleName}
                                  </div>
                                  <div className="text-[11px] font-semibold text-slate-400">
                                    {enabledCount}/{keys.length} permissions enabled
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEntitlementDraft((prev) => {
                                      const allEnabled = keys.every((key) => prev[key]);
                                      const next = { ...prev };
                                      keys.forEach((key) => {
                                        next[key] = !allEnabled;
                                      });
                                      return next;
                                    })
                                  }
                                  className="h-7 rounded border border-slate-200 bg-white px-2 text-[10px] font-black uppercase tracking-wide text-slate-500 hover:bg-slate-100"
                                >
                                  {enabledCount === keys.length ? "Disable" : "Enable"}
                                </button>
                              </div>
                              <div className="space-y-1.5">
                                {keys.map((key) => (
                                  <label
                                    key={key}
                                    className="flex items-center gap-2 rounded bg-white px-2 py-1.5 text-xs font-semibold text-slate-700"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={!!entitlementDraft[key]}
                                      onChange={(event) =>
                                        setEntitlementDraft((prev) => ({
                                          ...prev,
                                          [key]: event.target.checked,
                                        }))
                                      }
                                      className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                                    />
                                    <span>{key}</span>
                                  </label>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            )}

            {activeScreenId === "permission-audit" && (
              <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                <div className="mb-8 flex items-end justify-between">
                  <div>
                    <h2 className="flex items-center gap-2 text-xl font-black uppercase tracking-tight text-slate-800">
                      Role Audit Summary
                    </h2>
                    <p className="mt-1 font-medium italic text-slate-500">
                      Verify assigned access tokens for the{" "}
                      <strong>{selectedRole?.name}</strong> profile.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 font-bold text-slate-600 shadow-sm hover:bg-slate-50">
                      <Printer size={14} /> Print
                    </button>
                    <button className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 font-bold text-slate-600 shadow-sm hover:bg-slate-50">
                      <Download size={14} /> CSV
                    </button>
                  </div>
                </div>
                {Object.keys(roleAuditSummary).length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-20 text-center">
                    <Shield size={40} className="mb-4 text-slate-200" />
                    <h3 className="font-bold text-slate-500">No Permissions Configured</h3>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-6">
                    {Object.entries(roleAuditSummary).map(([screenId, groups]) => {
                      const screenObj = ACTIVE_SCREENS.find((s) => s.id === screenId);
                      return (
                        <div
                          key={screenId}
                          className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                        >
                          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-6 py-4">
                            <div className="flex items-center gap-3">
                              <div className="rounded-lg border border-slate-200 bg-white p-2 text-indigo-500 shadow-sm">
                                {screenObj?.icon && <screenObj.icon size={18} />}
                              </div>
                              <h4 className="text-[13px] font-black uppercase tracking-tight text-slate-800">
                                {screenObj?.name || screenId}
                              </h4>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 gap-x-8 gap-y-6 p-6 md:grid-cols-2">
                            {Object.entries(groups).map(([groupName, actions]) => (
                              <div key={groupName}>
                                <h5 className="mb-2 flex items-center gap-2 text-[9px] font-black uppercase tracking-widest text-slate-400">
                                  <div className="h-1.5 w-1.5 rounded-full bg-indigo-400" /> {groupName}
                                </h5>
                                <div className="flex flex-wrap gap-2">
                                  {actions.map((action) => (
                                    <div
                                      key={action}
                                      className="flex items-center gap-1.5 rounded-md border border-slate-100 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 shadow-sm"
                                    >
                                      <CheckCircle2 size={10} className="text-emerald-500" /> {action}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {isPermissionScreen && activeScreenId !== "permission-audit" && (
              <PermissionMatrix
                activeScreenId={activeScreenId}
                activeScreen={activeScreen}
                layout={layoutByScreen}
                isGroupEnabled={isGroupEnabled}
                toggleGroupEnabled={toggleGroupEnabled}
                hasPermission={hasPermission}
                togglePermission={togglePermission}
                loading={matrixLoading}
                error={matrixError}
              />
            )}
          </div>
        </div>
      </div>

      {moduleModal.open && (
        <Portal>
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/40 px-4 backdrop-blur-xs">
            <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
              <div className="mb-4 border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {moduleModal.mode === "edit" ? "Update Module" : "Add New Module"}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {moduleModal.mode === "edit" ? "Modify module title and details" : "Create a new permission module"}
                </p>
              </div>
              <div className="space-y-4">
                <div>
                  <label className="block text-[13px] font-medium text-foreground/85">
                    Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={moduleForm.title}
                    onChange={(e) => setModuleForm((prev) => ({ ...prev, title: e.target.value }))}
                    className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                    placeholder="Enter module name"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-foreground/85">
                    Description
                  </label>
                  <textarea
                    value={moduleForm.description}
                    onChange={(e) =>
                      setModuleForm((prev) => ({ ...prev, description: e.target.value }))
                    }
                    rows={3}
                    className="mt-1.5 min-h-[96px] w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                    placeholder="Add module context..."
                  />
                </div>
              </div>
              <div className="mt-6 flex justify-end gap-3 border-t border-slate-100 dark:border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={closeModuleModal}
                  className="h-10 rounded-lg border border-slate-200 dark:border-slate-700 px-4 text-sm font-medium text-foreground/85 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveModule}
                  className="h-10 rounded-lg bg-primary px-5 text-sm font-medium text-white shadow-xs hover:bg-primary/90 transition disabled:opacity-50"
                  disabled={!moduleForm.title.trim()}
                >
                  {moduleModal.mode === "edit" ? "Save Changes" : "Create Module"}
                </button>
              </div>
            </div>
          </div>
        </Portal>
      )}

      {moduleDeleteConfirm.open && (
        <Portal>
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/40 px-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4">
                <p className="text-[10px] font-black uppercase tracking-[0.3em] text-rose-400">
                  Delete Module
                </p>
                <h3 className="text-xl font-black text-slate-900">Remove module?</h3>
                <p className="mt-2 text-sm text-slate-500">
                  This will remove &quot;
                  {moduleDeleteConfirm.game?.title || moduleDeleteConfirm.game?.internalId}&quot; from
                  the modules list.
                </p>
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={cancelDeleteModule}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmDeleteModule}
                  className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-700"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        </Portal>
      )}

      <RoleBreakdown
        selectedRole={selectedRole}
        selectedCount={selectedCount}
        roleAuditSummary={roleAuditSummary}
        allScreens={ACTIVE_SCREENS}
        isOpen={canShowRoleBreakdown && isSummaryOpen}
      />

      {permissionPanelOpen && permissionPanelRole && (
        <RolePermissionPanel
          role={permissionPanelRole}
          screens={ACTIVE_SCREENS}
          permissionNavScreens={permissionNavScreens}
          selectedScreenId={permissionPanelScreenId}
          onSelectScreen={setPermissionPanelScreenId}
          canClose={!savingMatrix}
          onClose={closePermissionPanel}
          layoutByScreen={layoutByScreen}
          isGroupEnabled={isGroupEnabled}
          toggleGroupEnabled={toggleGroupEnabled}
          hasPermission={hasPermission}
          togglePermission={togglePermission}
          matrixLoading={matrixLoading}
          matrixError={matrixError}
          savingMatrix={savingMatrix}
          pendingChangesCount={pendingChangesCount}
          onSave={handleSaveMatrix}
          getRoleAuditSummaryFor={getRoleAuditSummaryFor}
        />
      )}

      <UserModal
        modalConfig={modalConfig}
        formData={formData}
        setFormData={setFormData}
        inviteLink={inviteLink}
        handleApplyChanges={handleApplyChanges}
        closeModal={closeModal}
        error={userMutationError}
        saving={userMutationSaving}
      />
    </>
  );
}
