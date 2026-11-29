import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  config: {
    CASHFREE_APP_ID: "sandbox-app",
    CASHFREE_SECRET_KEY: "sandbox-secret",
    CASHFREE_API_VERSION: "2025-01-01",
    CASHFREE_ENV: "sandbox" as const,
    CASHFREE_RETURN_URL: "http://localhost:3000/calls?payment=return",
    CASHFREE_AUTH_AMOUNT_INR: 1,
  },
  organization: { findUnique: vi.fn() },
  member: { findFirst: vi.fn() },
  subscription: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  plan: { findFirst: vi.fn() },
  payment: { findUnique: vi.fn(), create: vi.fn() },
  audit: { log: vi.fn() },
}));

vi.mock("@sonrat/config", () => ({ getConfig: () => mocks.config }));
vi.mock("@sonrat/database", () => ({ db: {
  organization: mocks.organization,
  organizationMember: mocks.member,
  organizationSubscription: mocks.subscription,
  planVersion: mocks.plan,
  platformPayment: mocks.payment,
} }));
vi.mock("../services/audit.service.js", () => ({ AuditService: class { log = mocks.audit.log; } }));
vi.mock("../services/voicelink-capacity.service.js", () => ({
  VoiceLinkCapacityService: class { provision = vi.fn().mockResolvedValue(undefined); },
}));
vi.mock("../services/voicelink-treasury.service.js", () => ({
  VoiceLinkTreasuryService: class { reconcile = vi.fn().mockResolvedValue(undefined); },
}));

import { CashfreeBillingService } from "../services/cashfree-billing.service.js";

describe("Cashfree sandbox billing", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.organization.findUnique.mockResolvedValue({ id: "org-1", name: "Example" });
    mocks.member.findFirst.mockResolvedValue({ user: { name: "Asha", email: "asha@example.com" } });
    mocks.subscription.findUnique.mockResolvedValue({
      id: "sub-1", organizationId: "org-1", planKey: "STARTER", status: "PAYMENT_REQUIRED",
      currency: "INR", monthlyPriceMinor: 10000, channelEntitlement: 1,
      billingInterval: "MONTH", billingIntervalCount: 1, maxBillingCycles: 12,
      providerSubscriptionId: null,
    });
    mocks.subscription.update.mockResolvedValue({ id: "sub-1" });
    mocks.plan.findFirst.mockResolvedValue({
      planKey: "STARTER", displayName: "Starter", version: 1,
      monthlyPriceMinor: 10000, includedCredits: 1000n, channelEntitlement: 1,
    });
    mocks.payment.findUnique.mockResolvedValue(null);
    mocks.payment.create.mockResolvedValue({ id: "event-1" });
  });

  it("creates a sandbox subscription with refundable authorization", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      subscription_id: "sonrat_org_1", subscription_session_id: "session_123",
      cf_subscription_id: "cf_sub_1", subscription_status: "INITIALIZED",
    }), { status: 200 })));
    const result = await new CashfreeBillingService().checkout("org-1", "user-1", { phone: "9661048610" });
    expect(result.subscriptionSessionId).toBe("session_123");
    const request = JSON.parse(String(vi.mocked(fetch).mock.calls[0]?.[1]?.body));
    expect(request.authorization_details).toEqual({ authorization_amount: 1, authorization_amount_refund: true });
    expect(request.plan_details.plan_interval_type).toBe("MONTH");
    expect(mocks.subscription.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ provider: "cashfree", status: "PAYMENT_PENDING" }),
    }));
  });

  it("verifies Cashfree timestamp signatures", () => {
    const raw = JSON.stringify({ type: "SUBSCRIPTION_STATUS_CHANGED", data: {} });
    const timestamp = "1730000000";
    const signature = createHmac("sha256", mocks.config.CASHFREE_SECRET_KEY)
      .update(`${timestamp}${raw}`).digest("base64");
    const service = new CashfreeBillingService();
    expect(service.verifyWebhook(raw, timestamp, signature)).toBe(true);
    expect(service.verifyWebhook(raw, timestamp, `${signature}x`)).toBe(false);
  });

  it("unlocks KYC only after a signed authorization-success event", async () => {
    const raw = JSON.stringify({
      type: "SUBSCRIPTION_AUTH_STATUS", data: { subscription: {
        subscription_id: "sonrat_org_1", authorization_status: "SUCCESS", subscription_status: "ACTIVE",
      } },
    });
    mocks.subscription.findUnique.mockResolvedValue({
      id: "sub-1", organizationId: "org-1", status: "PAYMENT_PENDING", currency: "INR",
      providerSubscriptionId: "sonrat_org_1",
    });
    const timestamp = "1730000000";
    const signature = createHmac("sha256", mocks.config.CASHFREE_SECRET_KEY)
      .update(`${timestamp}${raw}`).digest("base64");
    await new CashfreeBillingService().processWebhook(raw, timestamp, signature);
    expect(mocks.subscription.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "PAYMENT_AUTHORIZED" }),
    }));
  });
});
