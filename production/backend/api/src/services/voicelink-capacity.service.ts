import { createHash } from "node:crypto";
import { db, Prisma } from "@sonrat/database";
import { getConfig } from "@sonrat/config";
import {
  ConflictError,
  NotFoundError,
  ProviderError,
  ValidationError,
} from "@sonrat/shared";
import { z } from "zod";
import { AuditService } from "./audit.service.js";
import { getVoiceLinkClient } from "./voicelink.service.js";

const ACTIVE_SUBSCRIPTION_STATES = new Set(["ACTIVE", "TRIAL"]);

const providerProfileSchema = z
  .object({
    wallet: z
      .object({
        balance: z.union([z.string(), z.number()]).nullish(),
        currency: z.string().nullish(),
        bill_amount: z.union([z.string(), z.number()]).nullish(),
      })
      .nullish(),
    channels: z
      .object({
        available: z.coerce.number().int().nonnegative().nullish(),
        total_purchased: z.coerce.number().int().nonnegative().nullish(),
        total_allocated: z.coerce.number().int().nonnegative().nullish(),
        unlimited: z.union([z.boolean(), z.number()]).nullish(),
      })
      .nullish(),
    active_plan: z
      .object({
        plan_type: z.string().nullish(),
        pulse_seconds: z.coerce.number().int().positive().nullish(),
        inbound_rate: z.coerce.number().nonnegative().nullish(),
        outbound_rate: z.coerce.number().nonnegative().nullish(),
      })
      .nullish(),
  })
  .passthrough();

const providerClientSchema = z
  .object({
    id: z.number().int().positive(),
    first_name: z.string().nullish(),
    last_name: z.string().nullish(),
    username: z.string().nullish(),
    email: z.string().email().nullish(),
    phone: z.string().nullish(),
    is_active: z.coerce.number().int().min(0).max(1).nullish(),
    channel_count: z.coerce.number().int().nonnegative().nullish(),
    negative_threshold: z.coerce.number().nonpositive().nullish(),
    plan_type: z.string().nullish(),
    pulse_seconds: z.coerce.number().int().positive().nullish(),
    inbound_rate: z.coerce.number().nonnegative().nullish(),
    outbound_rate: z.coerce.number().nonnegative().nullish(),
    wallet_bypass: z.coerce.number().int().min(0).max(1).nullish(),
    channels: z
      .object({ allocated: z.coerce.number().int().nonnegative().nullish() })
      .nullish(),
  })
  .passthrough();

const providerClientsSchema = z.union([
  z.array(providerClientSchema),
  z.object({ data: z.array(providerClientSchema) }).passthrough(),
]);

function providerClients(input: unknown) {
  const parsed = providerClientsSchema.parse(input);
  return Array.isArray(parsed) ? parsed : parsed.data;
}

function allocatedChannels(client: z.infer<typeof providerClientSchema>) {
  return client.channels?.allocated ?? client.channel_count ?? 0;
}

function safeProviderError(error: unknown) {
  if (error instanceof ProviderError) {
    const details = error.details;
    const providerStatus =
      typeof details === "object" && details !== null && "providerStatus" in details
        ? String(details.providerStatus)
        : "unknown";
    return { code: `VOICELINK_${providerStatus}`, message: error.message };
  }
  if (error instanceof Error)
    return { code: "PROVISIONING_FAILED", message: error.message.slice(0, 500) };
  return { code: "PROVISIONING_FAILED", message: "Unknown provisioning failure" };
}

export interface ProvisionCapacityInput {
  reason: "SUBSCRIPTION_ACTIVATED" | "SUBSCRIPTION_CHANGED" | "ADMIN_RECONCILE";
  actorUserId?: string;
  operationKey?: string;
}

/**
 * Applies paid Sonrat entitlements to the isolated VoiceLink client.
 *
 * Provider updates are serialized by a durable allocation operation key and
 * verified with a read after write. Commercial purchases remain bounded by
 * explicit environment policy; the default is fail-safe admin review.
 */
export class VoiceLinkCapacityService {
  constructor(
    private readonly provider = getVoiceLinkClient,
    private readonly audit = new AuditService(),
  ) {}

  async desiredChannels(organizationId: string) {
    const subscription = await db.organizationSubscription.findUnique({
      where: { organizationId },
    });
    if (!subscription) return 0;
    const stillInPaidPeriod =
      subscription.status === "CANCELLED" &&
      subscription.cancelAtPeriodEnd &&
      Boolean(subscription.currentPeriodEnd && subscription.currentPeriodEnd > new Date());
    if (!ACTIVE_SUBSCRIPTION_STATES.has(subscription.status) && !stillInPaidPeriod)
      return 0;
    return z.number().int().min(1).max(10_000).parse(subscription.channelEntitlement);
  }

  async provision(organizationId: string, input: ProvisionCapacityInput) {
    const [organization, subscription, account] = await Promise.all([
      db.organization.findUnique({
        where: { id: organizationId },
        include: {
          members: {
            where: { role: "OWNER" },
            include: { user: { select: { name: true, email: true } } },
            take: 1,
          },
        },
      }),
      db.organizationSubscription.findUnique({ where: { organizationId } }),
      db.voiceLinkAccount.findUnique({ where: { organizationId } }),
    ]);
    if (!organization) throw new NotFoundError("Organization");
    if (!subscription) throw new ConflictError("Activate a subscription before provisioning channels");
    if (!account?.providerClientId)
      throw new ConflictError("Create the organization calling account before provisioning channels");
    if (account.suspendedAt)
      throw new ConflictError("Calling is suspended for this organization");

    const desired = await this.desiredChannels(organizationId);
    if (desired === 0)
      return this.reclaimForInactiveSubscription(organizationId, {
        actorUserId: input.actorUserId,
        reason: subscription.status,
      });

    const operationKey =
      input.operationKey ??
      createHash("sha256")
        .update(`${subscription.id}:${subscription.updatedAt.toISOString()}:${desired}`)
        .digest("hex");
    const allocation = await db.voiceLinkChannelAllocation.upsert({
      where: { organizationId_operationKey: { organizationId, operationKey } },
      create: {
        organizationId,
        subscriptionId: subscription.id,
        operationKey,
        reason: input.reason,
        requestedChannels: desired,
        previousChannels: account.allocatedChannels,
      },
      update: {},
    });
    if (allocation.status === "ACTIVE") return this.snapshot(organizationId);
    if (allocation.status === "APPLYING")
      throw new ConflictError("Channel provisioning is already in progress");

    await db.$transaction([
      db.voiceLinkChannelAllocation.update({
        where: { id: allocation.id },
        data: { status: "APPLYING", errorCode: null, errorMessage: null },
      }),
      db.voiceLinkAccount.update({
        where: { organizationId },
        data: {
          desiredChannels: desired,
          provisioningStatus: "APPLYING",
          provisioningError: null,
          provisioningVersion: { increment: 1 },
        },
      }),
      db.organizationSubscription.update({
        where: { id: subscription.id },
        data: { provisioningStatus: "APPLYING", provisioningError: null },
      }),
    ]);

    try {
      const provider = await this.provider(organizationId);
      const [profile, clientsRaw] = await Promise.all([
        provider.profile(),
        provider.clients(),
      ]);
      let profileParsed = providerProfileSchema.parse(profile);
      let clients = providerClients(clientsRaw);
      let own = clients.find((client) => client.id === account.providerClientId);
      if (!own)
        throw new ConflictError("VoiceLink client mapping needs administrator review");
      const previous = allocatedChannels(own);

      let providerPurchaseId: number | undefined;
      if (desired > previous) {
        const delta = desired - previous;
        const available = profileParsed.channels?.available;
        const unlimited =
          profileParsed.channels?.unlimited === true ||
          profileParsed.channels?.unlimited === 1;
        if (!unlimited && available != null && available < delta) {
          providerPurchaseId = await this.purchaseShortfall(
            organizationId,
            delta - available,
            provider,
          );
          profileParsed = providerProfileSchema.parse(await provider.profile());
          if ((profileParsed.channels?.available ?? 0) < delta)
            throw new ConflictError(
              "VoiceLink has not reflected the purchased channel capacity yet",
            );
        }
      }

      const owner = organization.members[0]?.user;
      const providerEmail = own.email ?? owner?.email;
      if (!providerEmail)
        throw new ConflictError(
          "VoiceLink client has no verified contact email; administrator review is required",
        );
      const names = (own.first_name || own.last_name
        ? `${own.first_name ?? ""} ${own.last_name ?? ""}`
        : owner?.name ?? organization.name)
        .trim()
        .split(/\s+/);
      const planType =
        (own.plan_type ?? profileParsed.active_plan?.plan_type)?.toLowerCase() ===
        "unlimited"
          ? "unlimited"
          : "limited";
      await provider.updateClient(account.providerClientId, {
        first_name: own.first_name?.trim() || names[0] || organization.name,
        last_name:
          own.last_name?.trim() || names.slice(1).join(" ") || "Organization",
        username: own.username?.trim() || account.providerUsername || `sonrat_${organization.id.slice(0, 8)}`,
        email: providerEmail,
        ...(own.phone ? { phone: own.phone } : {}),
        is_active: 1,
        channel_count: desired,
        negative_threshold: own.negative_threshold ?? 0,
        plan_type: planType,
        pulse_seconds: own.pulse_seconds ?? profileParsed.active_plan?.pulse_seconds ?? 60,
        inbound_rate: own.inbound_rate ?? profileParsed.active_plan?.inbound_rate ?? 0,
        outbound_rate: own.outbound_rate ?? profileParsed.active_plan?.outbound_rate ?? 0,
        wallet_bypass: own.wallet_bypass === 1 ? 1 : 0,
      });

      clients = providerClients(await provider.clients());
      own = clients.find((client) => client.id === account.providerClientId);
      const applied = own ? allocatedChannels(own) : -1;
      if (applied !== desired)
        throw new ConflictError("VoiceLink channel allocation verification failed", {
          expected: desired,
          actual: applied,
        });

      const now = new Date();
      await db.$transaction([
        db.voiceLinkChannelAllocation.update({
          where: { id: allocation.id },
          data: {
            status: "ACTIVE",
            appliedChannels: applied,
            providerPurchaseId,
            providerSnapshot: {
              availableChannels: profileParsed.channels?.available ?? null,
              totalPurchased: profileParsed.channels?.total_purchased ?? null,
              totalAllocated: profileParsed.channels?.total_allocated ?? null,
            },
            appliedAt: now,
          },
        }),
        db.voiceLinkAccount.update({
          where: { organizationId },
          data: {
            desiredChannels: desired,
            allocatedChannels: applied,
            capacitySyncedAt: now,
            provisioningStatus: "ACTIVE",
            provisioningError: null,
            provisionedAt: now,
          },
        }),
        db.organizationSubscription.update({
          where: { id: subscription.id },
          data: {
            provisioningStatus: "ACTIVE",
            provisioningError: null,
            provisionedAt: now,
          },
        }),
      ]);
      await this.audit.log({
        organizationId,
        actorUserId: input.actorUserId,
        action: "voicelink.channels.provision",
        resource: "telephony_capacity",
        resourceId: allocation.id,
        metadata: { previous, desired, applied, providerPurchaseId, reason: input.reason },
      });
      return this.snapshot(organizationId);
    } catch (error) {
      const failure = safeProviderError(error);
      await db.$transaction([
        db.voiceLinkChannelAllocation.update({
          where: { id: allocation.id },
          data: {
            status: "ACTION_REQUIRED",
            errorCode: failure.code,
            errorMessage: failure.message,
          },
        }),
        db.voiceLinkAccount.update({
          where: { organizationId },
          data: {
            provisioningStatus: "ACTION_REQUIRED",
            provisioningError: failure.message,
          },
        }),
        db.organizationSubscription.update({
          where: { id: subscription.id },
          data: {
            provisioningStatus: "ACTION_REQUIRED",
            provisioningError: failure.message,
          },
        }),
      ]);
      throw error;
    }
  }

  private async purchaseShortfall(
    organizationId: string,
    shortfall: number,
    provider: Awaited<ReturnType<typeof getVoiceLinkClient>>,
  ) {
    const config = getConfig();
    const purchaseChannels = shortfall + config.VOICELINK_WARM_CHANNEL_BUFFER;
    if (
      !config.VOICELINK_AUTO_PURCHASE_CHANNELS ||
      purchaseChannels > config.VOICELINK_AUTO_PURCHASE_MAX_CHANNELS
    )
      throw new ConflictError(
        `Additional VoiceLink capacity requires platform approval (${purchaseChannels} channels)`,
      );

    const draft = await provider.addChannel(
      purchaseChannels,
      config.VOICELINK_CHANNEL_PURCHASE_MONTHS,
    );
    const summary = z
      .object({
        order_id: z.number().int().positive(),
        total: z.coerce.number().nonnegative(),
        channel_count: z.coerce.number().int().positive().optional(),
      })
      .passthrough()
      .parse(await provider.purchaseSummary(draft.order_id));
    if (summary.order_id !== draft.order_id)
      throw new ConflictError("VoiceLink channel order mismatch");
    if (summary.total > config.VOICELINK_AUTO_PURCHASE_MAX_INR)
      throw new ConflictError(
        `VoiceLink channel purchase requires approval (₹${summary.total})`,
      );

    const operationKey = `capacity-purchase:${summary.order_id}`;
    const existing = await db.voiceLinkOperation.findUnique({
      where: { organizationId_key: { organizationId, key: operationKey } },
    });
    if (existing?.state === "SUCCEEDED") {
      const result = z
        .object({ purchaseOrderId: z.number().int().positive() })
        .parse(existing.result);
      return result.purchaseOrderId;
    }
    if (existing)
      throw new ConflictError("VoiceLink channel purchase needs reconciliation");

    const operation = await db.voiceLinkOperation.create({
      data: {
        organizationId,
        key: operationKey,
        kind: "PURCHASE_CHANNEL_CAPACITY",
        state: "PENDING",
        result: {
          orderId: summary.order_id,
          channels: purchaseChannels,
          total: summary.total,
        },
      },
    });
    try {
      const confirmation = z
        .object({ purchase_order_id: z.number().int().positive().optional() })
        .passthrough()
        .parse(await provider.confirmPurchase(summary.order_id));
      const purchaseOrderId = confirmation.purchase_order_id ?? summary.order_id;
      await db.voiceLinkOperation.update({
        where: { id: operation.id },
        data: {
          state: "SUCCEEDED",
          result: {
            orderId: summary.order_id,
            purchaseOrderId,
            channels: purchaseChannels,
            total: summary.total,
          },
        },
      });
      return purchaseOrderId;
    } catch (error) {
      await db.voiceLinkOperation.update({
        where: { id: operation.id },
        data: { state: "REVIEW_REQUIRED" },
      });
      throw error;
    }
  }

  private async reclaimForInactiveSubscription(
    organizationId: string,
    input: { actorUserId?: string; reason: string },
  ) {
    const account = await db.voiceLinkAccount.findUnique({
      where: { organizationId },
    });
    if (!account?.providerClientId) return this.snapshot(organizationId);
    const provider = await this.provider(organizationId);
    const response = await provider.channelPurchases({
      client_id: account.providerClientId,
    });
    const rows = z
      .union([
        z.array(z.record(z.string(), z.unknown())),
        z
          .object({ data: z.array(z.record(z.string(), z.unknown())) })
          .passthrough(),
      ])
      .parse(response);
    const purchases = Array.isArray(rows) ? rows : rows.data;
    const unassigned: number[] = [];
    for (const purchase of purchases) {
      const purchaseId = Number(purchase.purchase_id ?? purchase.id);
      const assignments = Array.isArray(purchase.assignments)
        ? purchase.assignments
        : Array.isArray(purchase.client_assignments)
          ? purchase.client_assignments
          : [];
      const assigned = assignments.find(
        (candidate) =>
          typeof candidate === "object" &&
          candidate !== null &&
          Number((candidate as Record<string, unknown>).client_id) ===
            account.providerClientId,
      ) as Record<string, unknown> | undefined;
      if (
        Number.isInteger(purchaseId) &&
        purchaseId > 0 &&
        assigned &&
        assigned.can_unassign !== false
      ) {
        await provider.unassignChannels(account.providerClientId, purchaseId);
        unassigned.push(purchaseId);
      }
    }
    const providerAccount = providerClients(await provider.clients()).find(
      (client) => client.id === account.providerClientId,
    );
    const remainingChannels = providerAccount
      ? allocatedChannels(providerAccount)
      : null;
    if (remainingChannels !== 0) {
      const message =
        remainingChannels == null
          ? "VoiceLink client mapping could not be verified after channel reclaim"
          : `VoiceLink still reports ${remainingChannels} allocated channel(s) after reclaim`;
      await db.$transaction([
        db.voiceLinkAccount.update({
          where: { organizationId },
          data: {
            provisioningStatus: "ACTION_REQUIRED",
            provisioningError: message,
          },
        }),
        db.organizationSubscription.update({
          where: { organizationId },
          data: {
            provisioningStatus: "ACTION_REQUIRED",
            provisioningError: message,
          },
        }),
      ]);
      throw new ConflictError(message);
    }
    const now = new Date();
    await db.$transaction([
      db.voiceLinkAccount.update({
        where: { organizationId },
        data: {
          desiredChannels: 0,
          allocatedChannels: 0,
          capacitySyncedAt: now,
          provisioningStatus: "SUSPENDED",
          provisioningError: null,
          provisionedAt: now,
        },
      }),
      db.organizationSubscription.update({
        where: { organizationId },
        data: {
          provisioningStatus: "SUSPENDED",
          provisioningError: null,
          provisionedAt: now,
        },
      }),
    ]);
    await this.audit.log({
      organizationId,
      actorUserId: input.actorUserId,
      action: "voicelink.channels.reclaim",
      resource: "telephony_capacity",
      metadata: { reason: input.reason, purchaseIds: unassigned },
    });
    return this.snapshot(organizationId);
  }

  async reconcile(
    organizationId: string,
    repair = false,
    actorUserId?: string,
    repairKey?: string,
  ) {
    const [account, desired] = await Promise.all([
      db.voiceLinkAccount.findUnique({ where: { organizationId } }),
      this.desiredChannels(organizationId),
    ]);
    if (!account?.providerClientId)
      throw new ConflictError("VoiceLink client is not provisioned");
    const provider = await this.provider(organizationId);
    const own = providerClients(await provider.clients()).find(
      (client) => client.id === account.providerClientId,
    );
    const actual = own ? allocatedChannels(own) : null;
    const differences = actual === desired ? [] : ["CHANNEL_ALLOCATION_MISMATCH"];
    const record = await db.voiceLinkReconciliation.create({
      data: {
        organizationId,
        kind: "CHANNEL_CAPACITY",
        status: differences.length ? "DRIFT" : "MATCHED",
        expected: { channels: desired },
        actual: { channels: actual },
        differences,
      },
    });
    if (repair && differences.length) {
      await this.provision(organizationId, {
        reason: "ADMIN_RECONCILE",
        actorUserId,
        operationKey: `reconcile:${repairKey ?? record.id}`,
      });
      await db.voiceLinkReconciliation.update({
        where: { id: record.id },
        data: { status: "REPAIRED", repairedAt: new Date() },
      });
    }
    return { ...record, desiredChannels: desired, actualChannels: actual };
  }

  async reconcileAll(input?: {
    limit?: number;
    repair?: boolean;
    cycleKey?: string;
  }) {
    const limit = Math.min(500, Math.max(1, input?.limit ?? 100));
    const subscriptions = await db.organizationSubscription.findMany({
      where: {
        OR: [
          { status: { in: ["ACTIVE", "TRIAL"] } },
          {
            status: "CANCELLED",
            cancelAtPeriodEnd: true,
            currentPeriodEnd: { gt: new Date() },
          },
        ],
        organization: {
          voiceLinkAccount: {
            is: { providerClientId: { not: null }, suspendedAt: null },
          },
        },
      },
      orderBy: { updatedAt: "asc" },
      take: limit,
      select: { organizationId: true },
    });
    const results: Array<{
      organizationId: string;
      status: "MATCHED" | "DRIFT" | "REPAIRED" | "FAILED";
      error?: string;
    }> = [];
    for (const subscription of subscriptions) {
      try {
        const record = await this.reconcile(
          subscription.organizationId,
          input?.repair ?? false,
          undefined,
          input?.cycleKey,
        );
        results.push({
          organizationId: subscription.organizationId,
          status: record.status as "MATCHED" | "DRIFT" | "REPAIRED",
        });
      } catch (error) {
        results.push({
          organizationId: subscription.organizationId,
          status: "FAILED",
          error:
            error instanceof Error
              ? error.message.slice(0, 300)
              : "Capacity reconciliation failed",
        });
      }
    }
    return {
      checked: results.length,
      matched: results.filter((item) => item.status === "MATCHED").length,
      drifted: results.filter((item) => item.status === "DRIFT").length,
      repaired: results.filter((item) => item.status === "REPAIRED").length,
      failed: results.filter((item) => item.status === "FAILED").length,
      results,
    };
  }

  async snapshot(organizationId: string) {
    const [
      organization,
      subscription,
      account,
      allocations,
      reconciliations,
      walletLedger,
    ] =
      await Promise.all([
        db.organization.findUnique({
          where: { id: organizationId },
          select: { id: true, name: true, callingPlan: true, maxConcurrentCalls: true },
        }),
        db.organizationSubscription.findUnique({ where: { organizationId } }),
        db.voiceLinkAccount.findUnique({ where: { organizationId } }),
        db.voiceLinkChannelAllocation.findMany({
          where: { organizationId },
          orderBy: { requestedAt: "desc" },
          take: 20,
        }),
        db.voiceLinkReconciliation.findMany({
          where: { organizationId },
          orderBy: { checkedAt: "desc" },
          take: 10,
        }),
        db.voiceLinkWalletLedger.findMany({
          where: { organizationId },
          orderBy: { createdAt: "desc" },
          take: 20,
        }),
      ]);
    if (!organization) throw new NotFoundError("Organization");
    return {
      organization,
      subscription,
      account: account
        ? { ...account, balance: account.balance?.toString() ?? null }
        : null,
      allocations,
      reconciliations,
      walletLedger: walletLedger.map((entry) => ({
        ...entry,
        amount: entry.amount.toString(),
        previousBalance: entry.previousBalance?.toString() ?? null,
        resultingBalance: entry.resultingBalance?.toString() ?? null,
      })),
    };
  }

  async platformOverview() {
    const [accounts, pendingKyc, verifiedKyc, activeNumbers, actionRequired, wallet] =
      await Promise.all([
        db.voiceLinkAccount.aggregate({
          _count: { _all: true },
          _sum: {
            allocatedChannels: true,
            desiredChannels: true,
            balance: true,
          },
        }),
        db.voiceLinkAccount.count({ where: { kycComplete: false } }),
        db.voiceLinkAccount.count({ where: { kycComplete: true } }),
        db.phoneNumber.count({ where: { provider: "voicelink", isActive: true } }),
        db.voiceLinkAccount.count({
          where: { provisioningStatus: "ACTION_REQUIRED" },
        }),
        this.provider("platform-overview")
          .then((provider) => provider.profile())
          .then((profile) => providerProfileSchema.parse(profile))
          .catch(() => null),
      ]);
    return {
      clients: accounts._count._all,
      kyc: { pending: pendingKyc, verified: verifiedKyc },
      channels: {
        entitled: accounts._sum.desiredChannels ?? 0,
        allocated: accounts._sum.allocatedChannels ?? 0,
        purchased: wallet?.channels?.total_purchased ?? null,
        available: wallet?.channels?.available ?? null,
      },
      providerBalance:
        wallet?.wallet?.balance == null ? null : String(wallet.wallet.balance),
      providerCurrency: wallet?.wallet?.currency ?? null,
      providerOutstanding:
        wallet?.wallet?.bill_amount == null
          ? null
          : String(wallet.wallet.bill_amount),
      trackedClientBalance: accounts._sum.balance?.toString() ?? "0",
      activeNumbers,
      actionRequired,
    };
  }

  async platformClients(input: {
    page?: number;
    limit?: number;
    search?: string;
    kyc?: "pending" | "verified";
    provisioningStatus?:
      | "NOT_REQUESTED"
      | "PENDING"
      | "APPLYING"
      | "ACTIVE"
      | "ACTION_REQUIRED"
      | "FAILED"
      | "SUSPENDED";
  }) {
    const page = Math.max(1, input.page ?? 1);
    const limit = Math.min(100, Math.max(1, input.limit ?? 25));
    const providerFilter = {
      ...(input.kyc ? { kycComplete: input.kyc === "verified" } : {}),
      ...(input.provisioningStatus
        ? { provisioningStatus: input.provisioningStatus }
        : {}),
    };
    const where: Prisma.OrganizationWhereInput = {
      ...(input.search
        ? {
            OR: [
              { name: { contains: input.search, mode: "insensitive" } },
              { slug: { contains: input.search, mode: "insensitive" } },
            ],
          }
        : {}),
      ...(Object.keys(providerFilter).length
        ? { voiceLinkAccount: { is: providerFilter } }
        : {}),
    };
    const [total, organizations] = await Promise.all([
      db.organization.count({ where }),
      db.organization.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          name: true,
          slug: true,
          callingPlan: true,
          maxConcurrentCalls: true,
          telephonyProvider: true,
          subscription: true,
          voiceLinkAccount: {
            select: {
              providerClientId: true,
              providerUsername: true,
              state: true,
              kycComplete: true,
              allocatedChannels: true,
              desiredChannels: true,
              capacitySyncedAt: true,
              provisioningStatus: true,
              provisioningError: true,
              balance: true,
              currency: true,
              suspendedAt: true,
              lastSyncedAt: true,
            },
          },
          phoneNumbers: {
            where: { provider: "voicelink" },
            orderBy: { updatedAt: "desc" },
            take: 5,
            select: { id: true, e164: true, isActive: true, displayName: true },
          },
        },
      }),
    ]);
    return {
      data: organizations.map((organization) => ({
        ...organization,
        voiceLinkAccount: organization.voiceLinkAccount
          ? {
              ...organization.voiceLinkAccount,
              balance: organization.voiceLinkAccount.balance?.toString() ?? null,
            }
          : null,
      })),
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  static validateEntitlement(channels: number) {
    if (!Number.isInteger(channels) || channels < 1 || channels > 10_000)
      throw new ValidationError("Channel entitlement must be between 1 and 10,000");
    return channels;
  }
}
