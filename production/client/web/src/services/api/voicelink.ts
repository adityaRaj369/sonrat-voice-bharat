import { http } from "./http";

export interface KycProgress {
  is_complete?: boolean;
  current_step?: string;
  kyc_status_label?: string;
  account_type?: "individual" | "business";
  pan_verified?: boolean;
  aadhaar_verified?: boolean;
  gst_verified?: boolean;
  photo_verified?: boolean;
  submitted?: boolean;
  documents?: Record<string, { uploaded: boolean }>;
  billing_mode?: string;
  plan?: { plan_name?: string; plan_type?: string; end_date?: string };
}

export interface CallingStatus {
  enabled: boolean;
  account: null | {
    state: string;
    kycComplete: boolean;
    kycProgress: KycProgress;
    lastSyncedAt: string | null;
    suspendedAt: string | null;
    suspendedReason: string | null;
  };
  capabilities: {
    providerPortal: boolean;
    directProviderPayment: boolean;
    calling: boolean;
  };
}
export interface CallingOnboardingStatus {
  step: string;
  label: string;
  canRetry: boolean;
  account: {
    state: string;
    kycComplete: boolean;
    suspendedAt: string | null;
  } | null;
  number: { id: string; e164: string } | null;
  operations: Array<{
    kind: string;
    state: string;
    createdAt: string;
    updatedAt: string;
  }>;
}
export interface CallingBilling {
  numberPurchaseCost: string;
  trackedProviderCost: string;
  finalizedCallCost: string;
  balance: string | null;
  currency: string;
  lastSyncedAt: string | null;
  callCount: number;
  durationSeconds: number;
  directProviderPayment: boolean;
}
export interface CashfreeBillingStatus {
  enabled: boolean;
  environment: "sandbox" | "production";
  kycUnlocked: boolean;
  subscription: {
    planKey: string;
    status: string;
    provider: string | null;
    providerPlanId: string | null;
    providerSubscriptionId: string | null;
    billingContactPhone: string | null;
  } | null;
}
export interface CreditSummary {
  account: null | {
    availableCredits: string;
    reservedCredits: string;
    lifetimeGranted: string;
    lifetimeConsumed: string;
    lowBalanceThreshold: string;
    enforcementMode: string;
  };
  subscription: CashfreeBillingStatus["subscription"];
  ledger: Array<{
    id: string;
    kind: string;
    credits: string;
    description: string | null;
    createdAt: string;
  }>;
}
export interface CreditCatalog {
  creditsPerRupee: number;
  plans: Array<{
    planKey: string;
    displayName: string;
    monthlyPriceMinor: number;
    includedCredits: string;
    channelEntitlement: number;
    didEntitlement: number;
  }>;
  topUps: Array<{ key: string; amountMinor: number; credits: string }>;
  rate: null | {
    inboundCreditsPerMinute: string;
    outboundCreditsPerMinute: string;
  };
}
export interface CallingCapacity {
  plan: string;
  organizationLimit: number;
  providerChannels: number | null;
  verifiedLimit: number | null;
  reservedInboundCalls: number;
  outboundLimit: number | null;
  maxOutboundCps: number;
  status:
    | "NOT_PROVISIONED"
    | "PROVIDER_CAPACITY_UNKNOWN"
    | "PROVIDER_CHANNEL_LIMIT"
    | "CONFIGURED";
  note?: string;
}
export interface CallingAdmin {
  pendingEvents?: Array<{
    id: string;
    organizationId: string | null;
    eventKey: string;
    createdAt: string;
  }>;
  page: number;
  pageSize: number;
  total: number;
  enabled: boolean;
  organizations: Array<{
    organizationId: string;
    state: string;
    kycComplete: boolean;
    organization: { name: string };
    financials: CallingBilling;
  }>;
  reviewRequired?: Array<{
    id: string;
    organizationId: string;
    kind: string;
    state: string;
    createdAt: string;
  }>;
}
const base = "/api/v1/voicelink";
export interface VoiceLinkNumber {
  id: number;
  did_number: string;
  total_price?: string | number;
  monthly_rate?: string | number;
  expiry_date?: string;
  is_expired?: boolean;
}
export interface NumberReservation {
  id: string;
  state: string;
  result: { number?: string; orderId?: number; lockedUntil?: string };
}
export const voiceLinkApi = {
  reconcileEvent: (eventId: string) =>
    http.post(`${base}/admin/reconcile-event`, { eventId }),
  exportCsv: () => http.get<string>(`${base}/admin/export`),
  catalog: () =>
    http.get<Array<{ id: number; name: string; requires_request: number }>>(
      `${base}/catalog`,
    ),
  inventory: (type: number, months: number) =>
    http.get<{ data: VoiceLinkNumber[] }>(`${base}/inventory`, {
      type,
      months,
    }),
  numbers: () => http.get<{ data: VoiceLinkNumber[] }>(`${base}/numbers`),
  recommendation: (months: number) =>
    http.get<{
      type: { id: number; name: string; requires_request: number };
      number: VoiceLinkNumber;
      months: number;
    }>(`${base}/numbers/recommendation`, { months }),
  reservations: () => http.get<NumberReservation[]>(`${base}/reservations`),
  reserve: (body: Record<string, unknown>) =>
    http.post<{
      summary: { total: string; subtotal?: string; wallet_balance?: string };
      reservation: { id?: string; number: string };
    }>(`${base}/numbers/reserve`, body),
  summary: (id: string) =>
    http.get<{
      summary: { total: string; subtotal?: string; wallet_balance?: string };
      reservation: { number: string };
    }>(`${base}/reservations/${id}/summary`),
  confirmNumber: (id: string, expectedTotal: string, agentId: string) =>
    http.post(`${base}/reservations/${id}/confirm`, { expectedTotal, agentId }),
  activate: (didId: number, agentId: string) =>
    http.post(`${base}/numbers/activate`, { didId, agentId }),
  status: () => http.get<CallingStatus>(`${base}/status`),
  capacity: () => http.get<CallingCapacity>(`${base}/capacity`),
  onboarding: () => http.get<CallingOnboardingStatus>(`${base}/onboarding`),
  reconcileOnboarding: () =>
    http.post<CallingOnboardingStatus>(`${base}/onboarding/reconcile`),
  createAccount: (body: {
    acceptTerms: true;
    confirmLawfulUse: true;
    confirmConsentResponsibility: true;
  }) => http.post(`${base}/account`, body),
  syncAccount: () => http.post(`${base}/account/sync`),
  details: (body: Record<string, unknown>) =>
    http.post(`${base}/kyc/details`, body),
  pan: (body: Record<string, unknown>) => http.post(`${base}/kyc/pan`, body),
  aadhaar: () =>
    http.post<{ redirectUrl: string | null }>(`${base}/kyc/aadhaar`),
  gst: (body: Record<string, unknown>) => http.post(`${base}/kyc/gst`, body),
  syncKyc: () => http.post(`${base}/kyc/sync`),
  upload: (type: string, document: File) => {
    const formData = new FormData();
    formData.set("document_type", type);
    formData.set("document", document);
    return http.upload(`${base}/kyc/document`, formData);
  },
  billing: () => http.get<CallingBilling>(`${base}/billing`),
  billingHistory: (limit = 25) =>
    http.get<{
      entries: Array<{
        id: string;
        type: "CALL" | "NUMBER";
        occurredAt: string;
        amount: string;
        currency: string;
        description: string;
        reference: string;
      }>;
    }>(`${base}/billing/history`, { limit }),
  readiness: () =>
    http.get<{
      ready: boolean;
      checks: {
        organizationAccount: boolean;
        kycApproved: boolean;
        businessNumber: boolean;
        providerRoutingActive: boolean;
        assistantPublished: boolean;
        callbacksConfigured: boolean;
        liveProviderSelected: boolean;
      };
      number: string | null;
      assistant: { id: string; name: string } | null;
      providerError: string | null;
    }>(`${base}/readiness`),
  testCall: (destination: string, operationKey: string) =>
    http.post<{ id: string; status: string }>(`${base}/test-call`, {
      destination,
      confirmConsent: true,
      operationKey,
    }),
  syncBalance: () => http.post(`${base}/billing/sync`),
  cashfreeStatus: () => http.get<CashfreeBillingStatus>("/api/v1/billing/cashfree/status"),
  creditSummary: () => http.get<CreditSummary>("/api/v1/billing/credits"),
  creditCatalog: () => http.get<CreditCatalog>("/api/v1/billing/plans"),
  createCashfreeSubscription: (phone: string, planKey?: string) =>
    http.post<{
      subscriptionId: string;
      subscriptionSessionId: string;
      environment: "sandbox" | "production";
    }>("/api/v1/billing/cashfree/subscription", { phone, planKey }),
  createCashfreeTopUp: (phone: string, packKey: string) =>
    http.post<{
      orderId: string;
      paymentSessionId: string;
      environment: "sandbox" | "production";
    }>("/api/v1/billing/cashfree/topup", { phone, packKey }),
  admin: (page = 1) =>
    http.get<CallingAdmin>(`${base}/admin/overview`, { page }),
  adminSyncBalance: (organizationId: string) =>
    http.post(`${base}/admin/sync-balance`, { organizationId }),
  adminReconcileOnboarding: (organizationId: string) =>
    http.post<CallingOnboardingStatus>(`${base}/admin/reconcile-onboarding`, {
      organizationId,
    }),
  adminAllocateBalance: (
    organizationId: string,
    amount: string,
    description: string,
  ) =>
    http.post(`${base}/admin/allocate-balance`, {
      organizationId,
      amount,
      description,
      operationKey: crypto.randomUUID(),
    }),
  adminSuspend: (organizationId: string, reason: string) =>
    http.post(`${base}/admin/suspend`, { organizationId, reason }),
  adminResume: (organizationId: string) =>
    http.post(`${base}/admin/resume`, { organizationId }),
};
