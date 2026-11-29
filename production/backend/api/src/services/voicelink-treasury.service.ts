import { db } from "@sonrat/database";
import { logger } from "../lib/logger.js";
import { VoiceLinkService } from "./voicelink.service.js";

const REFILL_THRESHOLD_PERCENT = 25;

export class VoiceLinkTreasuryService {
  constructor(private readonly voiceLink = new VoiceLinkService()) {}

  async reconcile(organizationId: string, actorUserId?: string) {
    const [subscription, account] = await Promise.all([
      db.organizationSubscription.findUnique({ where: { organizationId } }),
      db.voiceLinkAccount.findUnique({ where: { organizationId } }),
    ]);
    if (!subscription || !["ACTIVE", "TRIAL"].includes(subscription.status))
      return { skipped: true, reason: "NO_ACTIVE_SUBSCRIPTION" };
    if (!account?.providerClientId)
      return { skipped: true, reason: "PROVIDER_CLIENT_NOT_READY" };
    const plan = await db.planVersion.findFirst({
      where: { planKey: subscription.planKey, active: true },
      orderBy: { version: "desc" },
    });
    if (!plan || plan.walletTargetMinor <= 0)
      return { skipped: true, reason: "NO_WALLET_POLICY" };

    const synced = await this.voiceLink.syncBalance(organizationId);
    const currentMinor = Math.max(0, Math.round(Number(synced.balance ?? 0) * 100));
    const threshold = Math.floor((plan.walletTargetMinor * REFILL_THRESHOLD_PERCENT) / 100);
    if (currentMinor > threshold)
      return { skipped: true, reason: "ABOVE_THRESHOLD", currentMinor, threshold };
    const amountMinor = plan.walletTargetMinor - currentMinor;
    const cycle = subscription.currentPeriodStart?.toISOString().slice(0, 10) ?? "initial";
    const operationKey = `treasury:${subscription.id}:${cycle}:${plan.walletTargetMinor}`;
    const result = await this.voiceLink.allocateBalance(organizationId, actorUserId, {
      amount: (amountMinor / 100).toFixed(2),
      description: `Automated ${plan.displayName} client wallet buffer`,
      operationKey,
    });
    logger.info("voicelink_client_wallet_reconciled", {
      organization_id: organizationId,
      plan: plan.planKey,
      amount_minor: amountMinor,
    });
    return { skipped: false, amountMinor, targetMinor: plan.walletTargetMinor, result };
  }

  async reconcileAll(limit = 100) {
    const subscriptions = await db.organizationSubscription.findMany({
      where: { status: { in: ["ACTIVE", "TRIAL"] } },
      select: { organizationId: true },
      take: limit,
    });
    const results = [];
    for (const { organizationId } of subscriptions) {
      try {
        results.push({ organizationId, ...(await this.reconcile(organizationId)) });
      } catch (error) {
        logger.error("voicelink_treasury_reconcile_failed", {
          organization_id: organizationId,
          error: error instanceof Error ? error.message : String(error),
        });
        results.push({ organizationId, skipped: true, reason: "RECONCILE_FAILED" });
      }
    }
    return { checked: subscriptions.length, results };
  }
}
