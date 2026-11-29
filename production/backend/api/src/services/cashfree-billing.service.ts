import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@sonrat/database";
import { getConfig } from "@sonrat/config";
import { ConflictError, NotFoundError, ProviderError } from "@sonrat/shared";
import { z } from "zod";
import { AuditService } from "./audit.service.js";
import { VoiceLinkCapacityService } from "./voicelink-capacity.service.js";
import { CREDIT_TOP_UPS, CreditService } from "./credit.service.js";
import { VoiceLinkTreasuryService } from "./voicelink-treasury.service.js";

const createResponseSchema = z.object({
  subscription_id: z.string().min(1),
  subscription_session_id: z.string().min(1),
  cf_subscription_id: z.string().nullish(),
  subscription_status: z.string().nullish(),
}).passthrough();

const checkoutSchema = z.object({
  phone: z.string().regex(/^\+?[1-9]\d{9,14}$/),
  planKey: z.string().trim().toUpperCase().optional(),
});

const topUpSchema = z.object({
  phone: z.string().regex(/^\+?[1-9]\d{9,14}$/),
  packKey: z.string().trim().toUpperCase(),
});

const orderResponseSchema = z.object({
  order_id: z.string().min(1),
  payment_session_id: z.string().min(1),
}).passthrough();

function money(minor: number) {
  return Number((minor / 100).toFixed(2));
}

function providerEventId(rawBody: string) {
  return createHash("sha256").update(rawBody).digest("hex");
}

export class CashfreeBillingService {
  constructor(
    private readonly audit = new AuditService(),
    private readonly credits = new CreditService(),
  ) {}

  private config() {
    const config = getConfig();
    if (!config.CASHFREE_APP_ID || !config.CASHFREE_SECRET_KEY)
      throw new ConflictError("Cashfree sandbox checkout is not configured");
    return config;
  }

  private baseUrl() {
    return this.config().CASHFREE_ENV === "production"
      ? "https://api.cashfree.com"
      : "https://sandbox.cashfree.com";
  }

  private async request<T>(path: string, body: Record<string, unknown>) {
    const config = this.config();
    const response = await fetch(`${this.baseUrl()}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-client-id": config.CASHFREE_APP_ID!,
        "x-client-secret": config.CASHFREE_SECRET_KEY!,
        "x-api-version": config.CASHFREE_API_VERSION,
        "x-idempotency-key": crypto.randomUUID(),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await response.json().catch(() => ({}))) as T & { message?: string };
    if (!response.ok)
      throw new ProviderError(data.message || `Cashfree request failed (${response.status})`, {
        providerStatus: response.status,
      });
    return data;
  }

  async status(organizationId: string) {
    const config = getConfig();
    const subscription = await db.organizationSubscription.findUnique({
      where: { organizationId },
    });
    return {
      enabled: Boolean(config.CASHFREE_APP_ID && config.CASHFREE_SECRET_KEY),
      environment: config.CASHFREE_ENV,
      subscription,
      kycUnlocked: Boolean(subscription && ["PAYMENT_AUTHORIZED", "ACTIVE", "TRIAL"].includes(subscription.status)),
    };
  }

  async checkout(organizationId: string, actorUserId: string, input: unknown) {
    const { phone, planKey } = checkoutSchema.parse(input);
    const config = this.config();
    const [organization, existingSubscription, member] = await Promise.all([
      db.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true } }),
      db.organizationSubscription.findUnique({ where: { organizationId } }),
      db.organizationMember.findFirst({
        where: { organizationId, userId: actorUserId },
        select: { user: { select: { name: true, email: true } } },
      }),
    ]);
    if (!organization) throw new NotFoundError("Organization");
    if (!member) throw new ConflictError("Billing contact was not found");
    const selectedPlanKey = planKey ?? existingSubscription?.planKey ?? "LAUNCH";
    const plan = await db.planVersion.findFirst({
      where: { planKey: selectedPlanKey, active: true },
      orderBy: { version: "desc" },
    });
    if (!plan || plan.monthlyPriceMinor <= 0)
      throw new ConflictError("Select an active subscription plan");
    let subscription = existingSubscription;
    if (!subscription) {
      subscription = await db.organizationSubscription.create({
        data: {
          organizationId,
          planKey: plan.planKey,
          status: "PAYMENT_REQUIRED",
          currency: "INR",
          monthlyPriceMinor: plan.monthlyPriceMinor,
          channelEntitlement: plan.channelEntitlement,
          billingInterval: "MONTH",
          billingIntervalCount: 1,
          maxBillingCycles: 120,
        },
      });
    } else if (
      !subscription.providerSubscriptionId &&
      (subscription.planKey !== plan.planKey ||
        subscription.monthlyPriceMinor !== plan.monthlyPriceMinor ||
        subscription.channelEntitlement !== plan.channelEntitlement)
    ) {
      subscription = await db.organizationSubscription.update({
        where: { id: subscription.id },
        data: {
          planKey: plan.planKey,
          monthlyPriceMinor: plan.monthlyPriceMinor,
          channelEntitlement: plan.channelEntitlement,
        },
      });
    }
    if (subscription.monthlyPriceMinor <= 0)
      throw new ConflictError("The selected plan does not have a valid price");
    if (subscription.providerSubscriptionId)
      throw new ConflictError("A Cashfree subscription already exists for this organization");

    const merchantSubscriptionId = `sonrat_${organizationId.replaceAll("-", "").slice(0, 20)}_${Date.now()}`;
    const returnUrl = config.CASHFREE_RETURN_URL ?? "http://localhost:3000/calls?payment=return";
    const created = createResponseSchema.parse(await this.request("/pg/subscriptions", {
      subscription_id: merchantSubscriptionId,
      customer_details: {
        customer_name: member.user.name,
        customer_email: member.user.email,
        customer_phone: phone.replace(/^\+/, ""),
      },
      plan_details: {
        plan_name: `${subscription.planKey} ${subscription.billingInterval}`,
        plan_type: "PERIODIC",
        plan_currency: subscription.currency,
        plan_amount: money(subscription.monthlyPriceMinor),
        plan_max_amount: money(subscription.monthlyPriceMinor),
        plan_max_cycles: subscription.maxBillingCycles,
        plan_intervals: subscription.billingIntervalCount,
        plan_interval_type: subscription.billingInterval,
        plan_note: `Sonrat ${subscription.planKey} subscription`,
      },
      authorization_details: {
        authorization_amount: config.CASHFREE_AUTH_AMOUNT_INR,
        authorization_amount_refund: true,
      },
      subscription_meta: {
        return_url: returnUrl,
        notification_channel: ["EMAIL", "SMS"],
      },
      subscription_note: `Organization ${organization.id}`,
      subscription_tags: { organizationId, planKey: subscription.planKey },
    }));

    await db.organizationSubscription.update({
      where: { id: subscription.id },
      data: {
        provider: "cashfree",
        providerSubscriptionId: created.subscription_id,
        providerCustomerId: created.cf_subscription_id ?? null,
        billingContactPhone: phone,
        status: "PAYMENT_PENDING",
      },
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "billing.cashfree.subscription.created",
      resource: "organization_subscription",
      resourceId: subscription.id,
      metadata: { providerSubscriptionId: created.subscription_id, environment: config.CASHFREE_ENV },
    });
    return {
      subscriptionId: created.subscription_id,
      subscriptionSessionId: created.subscription_session_id,
      environment: config.CASHFREE_ENV,
    };
  }

  async topUpCheckout(organizationId: string, actorUserId: string, input: unknown) {
    const { phone, packKey } = topUpSchema.parse(input);
    const pack = CREDIT_TOP_UPS.find((candidate) => candidate.key === packKey);
    if (!pack) throw new ConflictError("Unknown credit pack");
    const config = this.config();
    const [organization, member] = await Promise.all([
      db.organization.findUnique({ where: { id: organizationId } }),
      db.organizationMember.findFirst({
        where: { organizationId, userId: actorUserId },
        select: { user: { select: { name: true, email: true } } },
      }),
    ]);
    if (!organization || !member) throw new NotFoundError("Billing organization");
    const orderId = `sonrat_topup_${organizationId.replaceAll("-", "").slice(0, 12)}_${Date.now()}`;
    const returnUrl = config.CASHFREE_RETURN_URL ?? "http://localhost:3000/calls?payment=return";
    const created = orderResponseSchema.parse(await this.request("/pg/orders", {
      order_id: orderId,
      order_amount: money(pack.amountMinor),
      order_currency: "INR",
      customer_details: {
        customer_id: `org_${organizationId.replaceAll("-", "")}`,
        customer_name: member.user.name,
        customer_email: member.user.email,
        customer_phone: phone.replace(/^\+/, ""),
      },
      order_meta: { return_url: `${returnUrl}${returnUrl.includes("?") ? "&" : "?"}order_id={order_id}` },
      order_note: `${pack.credits.toString()} Sonrat credits`,
      order_tags: { organizationId, packKey, credits: pack.credits.toString() },
    }));
    const payment = await db.platformPayment.create({
      data: {
        organizationId,
        amountMinor: pack.amountMinor,
        currency: "INR",
        status: "PENDING",
        method: "CASHFREE",
        provider: "cashfree",
        providerOrderId: created.order_id,
        externalReference: created.order_id,
        description: `${pack.credits.toString()} credit top-up`,
        metadata: { kind: "CREDIT_TOPUP", packKey, credits: pack.credits.toString() },
      },
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "billing.cashfree.topup.created",
      resource: "platform_payment",
      resourceId: payment.id,
      metadata: { orderId: created.order_id, packKey },
    });
    return {
      orderId: created.order_id,
      paymentSessionId: created.payment_session_id,
      environment: config.CASHFREE_ENV,
    };
  }

  verifyWebhook(rawBody: string, timestamp: string | undefined, signature: string | undefined) {
    const secret = getConfig().CASHFREE_SECRET_KEY;
    if (!secret || !timestamp || !signature) return false;
    const expected = createHmac("sha256", secret).update(`${timestamp}${rawBody}`).digest("base64");
    const received = Buffer.from(signature, "utf8");
    const computed = Buffer.from(expected, "utf8");
    return received.length === computed.length && timingSafeEqual(received, computed);
  }

  async processWebhook(rawBody: string, timestamp?: string, signature?: string) {
    if (!this.verifyWebhook(rawBody, timestamp, signature))
      throw new ConflictError("Invalid Cashfree webhook signature");
    const body = z.object({ type: z.string().min(1), data: z.record(z.unknown()).default({}) }).passthrough().parse(JSON.parse(rawBody));
    const eventId = providerEventId(rawBody);
    const existing = await db.platformPayment.findUnique({
      where: { provider_providerEventId: { provider: "cashfree", providerEventId: eventId } },
    });
    if (existing) return { accepted: true, duplicate: true };

    const subscriptionEntity = (body.data.subscription ?? {}) as Record<string, unknown>;
    const paymentEntity = (body.data.payment ?? {}) as Record<string, unknown>;
    const orderEntity = (body.data.order ?? {}) as Record<string, unknown>;
    const orderId = String(orderEntity.order_id ?? paymentEntity.order_id ?? "");
    const pendingTopUp = orderId
      ? await db.platformPayment.findUnique({
          where: { provider_providerOrderId: { provider: "cashfree", providerOrderId: orderId } },
        })
      : null;
    const paymentStatus = String(paymentEntity.payment_status ?? orderEntity.order_status ?? "").toUpperCase();
    const paymentId = String(paymentEntity.cf_payment_id ?? paymentEntity.payment_id ?? "") || null;
    if (pendingTopUp) {
      const metadata = pendingTopUp.metadata as { kind?: string; credits?: string };
      const succeeded = paymentStatus === "SUCCESS" || paymentStatus === "PAID";
      await db.platformPayment.update({
        where: { id: pendingTopUp.id },
        data: {
          status: paymentStatus || "EVENT",
          providerPaymentId: paymentId,
          providerEventId: eventId,
          paidAt: succeeded ? new Date() : null,
        },
      });
      if (succeeded && metadata.kind === "CREDIT_TOPUP" && metadata.credits) {
        await this.credits.grant({
          organizationId: pendingTopUp.organizationId,
          credits: BigInt(metadata.credits),
          source: "CASHFREE_TOPUP",
          sourceReference: paymentId ?? orderId,
          idempotencyKey: `cashfree:topup:${paymentId ?? orderId}`,
          description: pendingTopUp.description ?? "Cashfree credit top-up",
          enforcementMode: "ENFORCE",
          metadata: { orderId, paymentId },
        });
      }
      return { accepted: true, duplicate: false, organizationId: pendingTopUp.organizationId };
    }
    const subscriptionId = String(subscriptionEntity.subscription_id ?? paymentEntity.subscription_id ?? "");
    const subscription = subscriptionId
      ? await db.organizationSubscription.findUnique({ where: { providerSubscriptionId: subscriptionId } })
      : null;
    if (!subscription) return { accepted: true, ignored: true };

    const authorizationDetails = (subscriptionEntity.authorization_details
      ?? subscriptionEntity.authorisation_details
      ?? {}) as Record<string, unknown>;
    const authorizationStatus = String(
      authorizationDetails.authorization_status
      ?? subscriptionEntity.authorization_status
      ?? subscriptionEntity.authorisation_status
      ?? "",
    ).toUpperCase();
    const providerStatus = String(subscriptionEntity.subscription_status ?? "").toUpperCase();
    const paymentType = String(paymentEntity.payment_type ?? "").toUpperCase();
    let nextStatus: string | null = null;
    if (paymentStatus === "SUCCESS" && paymentType === "CHARGE") nextStatus = "ACTIVE";
    else if (authorizationStatus === "SUCCESS" || providerStatus === "ACTIVE") nextStatus = "PAYMENT_AUTHORIZED";
    else if (["FAILED", "CANCELLED", "EXPIRED"].includes(providerStatus)) nextStatus = "CANCELLED";
    else if (paymentStatus === "FAILED") nextStatus = subscription.status === "ACTIVE" ? "PAST_DUE" : "PAYMENT_PENDING";

    if (nextStatus) {
      await db.organizationSubscription.update({
        where: { id: subscription.id },
        data: { status: nextStatus, provisioningError: null },
      });
      if (nextStatus === "ACTIVE") {
        const plan = await db.planVersion.findFirst({
          where: { planKey: subscription.planKey, active: true },
          orderBy: { version: "desc" },
        });
        if (plan) {
          const reference = paymentId ?? eventId;
          await this.credits.grant({
            organizationId: subscription.organizationId,
            credits: plan.includedCredits,
            source: "SUBSCRIPTION",
            sourceReference: reference,
            idempotencyKey: `cashfree:subscription:${reference}`,
            description: `${plan.displayName} monthly credits`,
            expiresAt: new Date(Date.now() + 40 * 24 * 60 * 60 * 1000),
            enforcementMode: "ENFORCE",
            metadata: { planKey: plan.planKey, planVersion: plan.version, subscriptionId },
          });
          await db.organizationSubscription.update({
            where: { id: subscription.id },
            data: {
              currentPeriodStart: new Date(),
              currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            },
          });
        }
        try {
          await new VoiceLinkCapacityService().provision(subscription.organizationId, { reason: "SUBSCRIPTION_ACTIVATED" });
        } catch { /* capacity reconciliation records its own actionable state */ }
        try {
          await new VoiceLinkTreasuryService().reconcile(subscription.organizationId);
        } catch { /* treasury reconciliation is retried by maintenance */ }
      }
    }

    const amount = Number(paymentEntity.payment_amount ?? 0);
    await db.platformPayment.create({
      data: {
        organizationId: subscription.organizationId,
        amountMinor: Number.isFinite(amount) ? Math.round(amount * 100) : 0,
        currency: subscription.currency,
        status: paymentStatus || "EVENT",
        method: "CASHFREE",
        provider: "cashfree",
        providerPaymentId: paymentId,
        providerEventId: eventId,
        externalReference: paymentId,
        metadata: { event: body.type, subscriptionId, paymentType },
        paidAt: paymentStatus === "SUCCESS" ? new Date() : null,
      },
    });
    return { accepted: true, duplicate: false, organizationId: subscription.organizationId };
  }
}
