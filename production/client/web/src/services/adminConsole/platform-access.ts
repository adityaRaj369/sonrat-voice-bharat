import { http } from "@/services/api/http";

const BASE = "/api/v1/access-control/platform";

export type OrganizationOperationalSummary = {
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
  lastActivityAt: string | null;
};

export type PlatformOrganization = {
  id: string;
  name: string;
  slug: string;
  primaryEmailDomain?: string | null;
  allowedEmailDomains?: string[];
  createdAt: string;
  bannedAt?: string | null;
  banReason?: string | null;
  _count?: {
    members: number;
    roles: number;
    entitlements: number;
    agents: number;
    campaigns: number;
    calls: number;
  };
  operationalSummary?: OrganizationOperationalSummary;
};

export type PlatformOrganizationMember = {
  id: string;
  role: string;
  roleIds: string[];
  isBlocked: boolean;
  isApproved: boolean;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
};

export type PlatformOrganizationOperations = {
  organization: {
    id: string;
    name: string;
    callingPlan: string;
    maxConcurrentCalls: number;
    reservedInboundCalls: number;
    maxOutboundCps: number;
    retentionDays: number;
    telephonyProvider: string;
  };
  provider: null | {
    state: string;
    providerClientId: number | null;
    kycComplete: boolean;
    allocatedChannels: number;
    desiredChannels: number;
    allocatedCps: number;
    capacitySyncedAt: string | null;
    provisioningStatus: string;
    provisioningError: string | null;
    provisionedAt: string | null;
    balance: string | null;
    currency: string;
    suspendedAt: string | null;
    suspendedReason: string | null;
  };
  usage: {
    finalizedCalls: number;
    talkSeconds: number;
    providerCost: string;
    pendingProviderEvents: number;
  };
  recentAudit: Array<{
    id: string;
    action: string;
    resource: string;
    resourceId: string | null;
    createdAt: string;
  }>;
};

export type PlatformOrganizationBilling = {
  organization: { id: string; name: string };
  subscription: null | {
    id: string;
    planKey: string;
    status: string;
    currency: string;
    monthlyPriceMinor: number;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    channelEntitlement: number;
    provisioningStatus: string;
    provisioningError: string | null;
    provisionedAt: string | null;
  };
  payments: Array<{
    id: string;
    amountMinor: number;
    currency: string;
    status: string;
    method: string;
    externalReference: string | null;
    description: string | null;
    paidAt: string | null;
    createdAt: string;
    recordedBy: { id: string; name: string; email: string } | null;
  }>;
  totals: { paidAmountMinor: number; paidPayments: number };
  credits: {
    account: null | {
      availableCredits: string;
      reservedCredits: string;
      lifetimeGranted: string;
      lifetimeConsumed: string;
      enforcementMode: string;
    };
    ledger: Array<{ id: string; kind: string; credits: string; description: string | null; createdAt: string }>;
  };
};

export const platformAccessService = {
  listOrganizations() {
    return http.get<PlatformOrganization[]>(`${BASE}/organizations`);
  },

  setOrganizationStatus(organizationId: string, body: { banned: boolean; reason?: string }) {
    return http.patch<{ success: boolean; organization: PlatformOrganization }>(
      `${BASE}/organizations/${organizationId}/status`,
      body,
    );
  },

  createOrganization(body: {
    name: string;
    slug?: string;
    primaryEmailDomain: string;
    allowedEmailDomains?: string[];
    adminName: string;
    adminEmail: string;
    adminPassword?: string;
    permissionKeys?: string[];
  }) {
    return http.post<{ success: boolean; organization: PlatformOrganization; admin: unknown }>(
      `${BASE}/organizations`,
      body,
    );
  },

  getOrganizationAccess(organizationId: string) {
    return http.get<{
      organization: PlatformOrganization;
      roles: Array<{ id: string; key: string; name: string; description?: string }>;
      entitlements: Array<{ permissionKey: string; enabled: boolean }>;
      members: PlatformOrganizationMember[];
      operationalSummary: OrganizationOperationalSummary;
    }>(`${BASE}/organizations/${organizationId}/access`);
  },

  getOrganizationOperations(organizationId: string) {
    return http.get<PlatformOrganizationOperations>(
      `${BASE}/organizations/${organizationId}/operations`,
    );
  },

  updateCallingPolicy(
    organizationId: string,
    body: {
      callingPlan?: string;
      maxConcurrentCalls?: number;
      reservedInboundCalls?: number;
      maxOutboundCps?: number;
      retentionDays?: number;
    },
  ) {
    return http.patch(
      `${BASE}/organizations/${organizationId}/calling-policy`,
      body,
    );
  },

  syncCallingCapacity(organizationId: string) {
    return http.post<{ capacity: {
      providerChannels: number | null;
      verifiedLimit: number | null;
      outboundLimit: number | null;
      status: string;
    } }>(`${BASE}/organizations/${organizationId}/calling-capacity/sync`);
  },

  getOrganizationBilling(organizationId: string) {
    return http.get<PlatformOrganizationBilling>(
      `${BASE}/organizations/${organizationId}/billing`,
    );
  },

  updateSubscription(
    organizationId: string,
    body: {
      planKey: string;
      status: "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED";
      currency: string;
      monthlyPriceMinor: number;
      channelEntitlement: number;
      currentPeriodStart?: string | null;
      currentPeriodEnd?: string | null;
      cancelAtPeriodEnd?: boolean;
    },
  ) {
    return http.put(
      `${BASE}/organizations/${organizationId}/subscription`,
      body,
    );
  },

  grantCredits(
    organizationId: string,
    body: { credits: string; operationKey: string; description: string; expiresAt?: string | null; enforce?: boolean },
  ) {
    return http.post(`${BASE}/organizations/${organizationId}/credits/grant`, body);
  },

  getTelephonyOverview() {
    return http.get<{
      clients: number;
      kyc: { pending: number; verified: number };
      channels: {
        entitled: number;
        allocated: number;
        purchased: number | null;
        available: number | null;
      };
      trackedClientBalance: string;
      providerBalance: string | null;
      providerCurrency: string | null;
      providerOutstanding: string | null;
      activeNumbers: number;
      actionRequired: number;
    }>(`${BASE}/telephony/overview`);
  },

  listTelephonyClients(query?: {
    page?: number;
    limit?: number;
    search?: string;
    kyc?: "pending" | "verified";
    provisioningStatus?: string;
  }) {
    const params = new URLSearchParams();
    Object.entries(query ?? {}).forEach(([key, value]) => {
      if (value !== undefined && value !== "") params.set(key, String(value));
    });
    const suffix = params.size ? `?${params.toString()}` : "";
    return http.get<{
      data: Array<{
        id: string;
        name: string;
        slug: string;
        callingPlan: string;
        maxConcurrentCalls: number;
        telephonyProvider: string;
        subscription: PlatformOrganizationBilling["subscription"];
        voiceLinkAccount: null | {
          providerClientId: number | null;
          providerUsername: string | null;
          state: string;
          kycComplete: boolean;
          allocatedChannels: number;
          desiredChannels: number;
          provisioningStatus: string;
          provisioningError: string | null;
          balance: string | null;
          currency: string;
          suspendedAt: string | null;
          lastSyncedAt: string | null;
        };
        phoneNumbers: Array<{
          id: string;
          e164: string;
          isActive: boolean;
          displayName: string | null;
        }>;
      }>;
      pagination: { page: number; limit: number; total: number; pages: number };
    }>(`${BASE}/telephony/clients${suffix}`);
  },

  getTelephonyClient(organizationId: string) {
    return http.get(`${BASE}/telephony/clients/${organizationId}`);
  },

  provisionTelephonyClient(organizationId: string, operationKey: string) {
    return http.post(`${BASE}/telephony/clients/${organizationId}/provision`, undefined, {
      headers: { "Idempotency-Key": operationKey },
    });
  },

  reconcileTelephonyClient(organizationId: string, repair: boolean) {
    return http.post(`${BASE}/telephony/clients/${organizationId}/reconcile`, {
      repair,
    });
  },

  allocateTelephonyBalance(
    organizationId: string,
    body: { amount: string; description: string; operationKey: string },
  ) {
    return http.post(
      `${BASE}/telephony/clients/${organizationId}/balance`,
      body,
    );
  },

  recordPayment(
    organizationId: string,
    body: {
      amountMinor: number;
      currency: string;
      status: "PENDING" | "PAID" | "FAILED" | "REFUNDED";
      method: "BANK_TRANSFER" | "UPI" | "CARD" | "CASH" | "OTHER";
      externalReference?: string;
      description?: string;
    },
  ) {
    return http.post(
      `${BASE}/organizations/${organizationId}/payments`,
      body,
    );
  },

  updatePaymentStatus(
    organizationId: string,
    paymentId: string,
    status: "PENDING" | "PAID" | "FAILED" | "REFUNDED",
  ) {
    return http.patch(
      `${BASE}/organizations/${organizationId}/payments/${paymentId}`,
      { status },
    );
  },

  updateOrganizationUser(
    organizationId: string,
    userId: string,
    body: { is_blocked?: boolean; is_approved?: boolean; role_ids?: string[] },
  ) {
    return http.put<{ success: boolean }>(
      `${BASE}/organizations/${organizationId}/users/${userId}`,
      body,
    );
  },

  removeOrganizationUser(organizationId: string, userId: string) {
    return http.delete<{ success: boolean }>(
      `${BASE}/organizations/${organizationId}/users/${userId}`,
    );
  },

  updateEntitlements(organizationId: string, permissionKeys: string[]) {
    return http.put<{ success: boolean }>(`${BASE}/organizations/${organizationId}/entitlements`, {
      permissionKeys,
    });
  },

  updateSecurity(
    organizationId: string,
    body: { primaryEmailDomain?: string | null; allowedEmailDomains?: string[] },
  ) {
    return http.put<{ success: boolean }>(`${BASE}/organizations/${organizationId}/security`, body);
  },

  createRole(
    organizationId: string,
    body: { roleName?: string; name?: string; description?: string },
  ) {
    return http.post<{ success: boolean }>(`${BASE}/organizations/${organizationId}/roles`, body);
  },

  updateRole(
    organizationId: string,
    roleId: string,
    body: { roleName?: string; name?: string; description?: string },
  ) {
    return http.put<{ success: boolean }>(
      `${BASE}/organizations/${organizationId}/roles/${roleId}`,
      body,
    );
  },

  deleteRole(organizationId: string, roleId: string) {
    return http.delete<{ success: boolean }>(`${BASE}/organizations/${organizationId}/roles/${roleId}`);
  },
};
