import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { db, Prisma } from "@sonrat/database";
import { getConfig } from "@sonrat/config";
import {
  AppError,
  ConfigurationError,
  ConflictError,
  agentPurposeFromConfig,
  isInboundAgentPurpose,
  NotFoundError,
  ProviderError,
} from "@sonrat/shared";
import {
  VoiceLinkClient,
  voiceLinkKycDetailsSchema,
} from "@sonrat/shared/telephony/voicelink";
import { AuditService } from "./audit.service.js";
import { normalizePhone } from "@sonrat/shared";
import { voiceLinkCallbackToken } from "@sonrat/shared/telephony/voicelink-auth";
import { getOrganizationTelephonyProvider } from "./telephony-provider.service.js";
let resellerClient: VoiceLinkClient | undefined;
export async function getVoiceLinkClient(_organizationId: string) {
  const config = getConfig();
  if (!config.VOICELINK_ENABLED)
    throw new ConfigurationError("VoiceLink setup is not enabled.");
  if (!config.VOICELINK_USERNAME || !config.VOICELINK_PASSWORD)
    throw new ConfigurationError(
      "VoiceLink reseller credentials are not configured",
    );
  resellerClient ??= new VoiceLinkClient({
    username: config.VOICELINK_USERNAME,
    password: config.VOICELINK_PASSWORD,
    timeoutMs: config.VOICELINK_TIMEOUT_MS,
    baseUrl: config.VOICELINK_API_BASE_URL,
  });
  return resellerClient;
}

export const createVoiceLinkAccountSchema = z.object({
  acceptTerms: z.literal(true),
  confirmLawfulUse: z.literal(true),
  confirmConsentResponsibility: z.literal(true),
});

const COMPLIANCE_VERSION = "2026-10-26";

const kycStatus = z.object({
  is_complete: z.boolean(),
  current_step: z.string().optional(),
  kyc_status_label: z.string().optional(),
  pan_verified: z.boolean().optional(),
  aadhaar_verified: z.boolean().optional(),
  gst_verified: z.boolean().optional(),
  photo_verified: z.boolean().optional(),
  live_photo_verified: z.boolean().optional(),
  signature_uploaded: z.boolean().optional(),
  submitted: z.boolean().optional(),
  rejection_reason: z.string().max(500).optional(),
  account_type: z.string().optional(),
  documents: z.record(z.object({ uploaded: z.boolean() })).optional(),
});

function kycState(progress: z.infer<typeof kycStatus>) {
  if (progress.is_complete) return "NUMBER_REQUIRED";
  if (
    progress.current_step ||
    progress.pan_verified ||
    progress.aadhaar_verified ||
    progress.gst_verified ||
    Object.keys(progress.documents ?? {}).length > 0
  )
    return "KYC_IN_PROGRESS";
  return "KYC_REQUIRED";
}

const providerProfile = z.object({
  id: z.number().int().positive(),
  currency: z.literal("INR"),
  is_verified: z.union([z.boolean(), z.number()]),
  billing_mode: z.string().nullish(),
  active_plan: z
    .object({
      plan_name: z.string().nullish(),
      plan_type: z.string().nullish(),
      pulse_seconds: z.coerce.number().int().positive().nullish(),
      inbound_rate: z.coerce.number().nonnegative().nullish(),
      outbound_rate: z.coerce.number().nonnegative().nullish(),
      monthly_channel_rate: z.coerce.number().nonnegative().nullish(),
      end_date: z.string().nullish(),
    })
    .nullish(),
  channels: z
    .object({
      total_purchased: z.coerce.number().int().nonnegative().nullish(),
      total_allocated: z.coerce.number().int().nonnegative().nullish(),
      available: z.coerce.number().int().nonnegative().nullish(),
      unlimited: z.union([z.boolean(), z.number()]).nullish(),
    })
    .nullish(),
});

const providerClients = z.array(
  z.object({
    id: z.number().int().positive(),
    channel_count: z.coerce.number().int().nonnegative().optional(),
    channels: z
      .object({ allocated: z.coerce.number().int().nonnegative().optional() })
      .optional(),
    username: z.string().optional(),
    email: z.string().email().optional(),
    is_verified: z.union([z.boolean(), z.number()]).optional(),
    dids: z.array(z.unknown()).optional(),
    wallet: z
      .object({
        balance: z.union([z.string(), z.number()]),
        currency: z.literal("INR"),
      })
      .optional(),
  }),
);

function accountSnapshot(
  progress: z.infer<typeof kycStatus>,
  profile: z.infer<typeof providerProfile>,
): Prisma.InputJsonObject {
  return JSON.parse(
    JSON.stringify({
      ...progress,
      billing_mode: profile.billing_mode,
      plan: profile.active_plan,
    }),
  ) as Prisma.InputJsonObject;
}

export class VoiceLinkService {
  /** No provisioning or purchases: report only this tenant's verified capacity. */
  async capacity(organizationId: string) {
    const [account, organization] = await Promise.all([
      db.voiceLinkAccount.findUnique({ where: { organizationId } }),
      db.organization.findUnique({ where: { id: organizationId } }),
    ]);
    if (!organization) throw new NotFoundError("Organization");
    if (!account?.providerClientId)
      return {
        plan: organization.callingPlan,
        organizationLimit: organization.maxConcurrentCalls,
        providerChannels: null,
        verifiedLimit: null,
        reservedInboundCalls: organization.reservedInboundCalls,
        outboundLimit: 0,
        maxOutboundCps: organization.maxOutboundCps,
        status: "NOT_PROVISIONED",
      };
    const clients = providerClients.parse(
      await (await this.provider(organizationId)).clients(),
    );
    const own = clients.find(
      (client) => client.id === account.providerClientId,
    );
    const channels = own?.channels?.allocated ?? own?.channel_count ?? null;
    if (channels !== null)
      await db.voiceLinkAccount.update({
        where: { organizationId },
        data: { allocatedChannels: channels, capacitySyncedAt: new Date() },
      });
    const verifiedLimit =
      channels === null
        ? null
        : Math.min(organization.maxConcurrentCalls, channels);
    const reservedInboundCalls =
      verifiedLimit === null
        ? organization.reservedInboundCalls
        : Math.min(
            organization.reservedInboundCalls,
            Math.max(0, verifiedLimit - 1),
          );
    return {
      plan: organization.callingPlan,
      organizationLimit: organization.maxConcurrentCalls,
      providerChannels: channels,
      verifiedLimit,
      reservedInboundCalls,
      outboundLimit:
        verifiedLimit === null
          ? null
          : Math.max(0, verifiedLimit - reservedInboundCalls),
      maxOutboundCps: Math.min(
        organization.maxOutboundCps,
        account.allocatedCps,
      ),
      status:
        channels === null
          ? "PROVIDER_CAPACITY_UNKNOWN"
          : channels < organization.maxConcurrentCalls
            ? "PROVIDER_CHANNEL_LIMIT"
            : "CONFIGURED",
      note: "Configured limits only. AI quotas, infrastructure and carrier overlap require load verification.",
    };
  }

  private callbackEndpoints(organizationId: string) {
    const config = getConfig();
    if (
      !config.VOICELINK_CALLBACK_SECRET ||
      !config.VOICELINK_PUBLIC_API_URL ||
      !config.VOICELINK_PUBLIC_VOICE_URL
    )
      throw new ConflictError("Calling callback endpoints are not configured");

    const voiceUrl = new URL(
      "/ws/voicelink",
      config.VOICELINK_PUBLIC_VOICE_URL,
    );
    voiceUrl.protocol = "wss:";
    const webhookUrl = new URL(
      "/webhooks/voicelink",
      config.VOICELINK_PUBLIC_API_URL,
    );
    for (const [url, purpose] of [
      [voiceUrl, "media"],
      [webhookUrl, "events"],
    ] as const) {
      url.searchParams.set("organizationId", organizationId);
      url.searchParams.set(
        "key",
        voiceLinkCallbackToken(
          config.VOICELINK_CALLBACK_SECRET,
          organizationId,
          purpose,
        ),
      );
    }
    const fingerprint = createHash("sha256")
      .update(`${voiceUrl.toString()}\n${webhookUrl.toString()}`)
      .digest("hex");
    return {
      voiceUrl: voiceUrl.toString(),
      webhookUrl: webhookUrl.toString(),
      fingerprint,
    };
  }

  /**
   * Existing numbers may have been provisioned while a tunnel, domain, or
   * callback secret was different. Refresh them idempotently before a call.
   * This never creates a second DID or a second bot when the existing bot is
   * still present. It repairs that bot and keeps the existing DID route.
   */
  private async syncExistingNumberEndpoints(
    organizationId: string,
    account: { providerClientId: number },
    phone: { id: string; metadata: unknown },
    provider: Awaited<ReturnType<typeof getVoiceLinkClient>>,
    force = false,
  ) {
    // Kept defensive for provider adapters that do not expose bot mutation.
    // The real VoiceLink adapter always implements this method.
    if (typeof provider.updateBot !== "function") return;
    const metadata = z
      .object({
        voiceLinkDidId: z.coerce.number().int().positive(),
        voiceLinkBotId: z.coerce.number().int().positive(),
        voiceLinkEndpointFingerprint: z.string().optional(),
      })
      .safeParse(phone.metadata);
    if (!metadata.success) return;
    const endpoints = this.callbackEndpoints(organizationId);
    let providerBotNeedsUpdate = false;
    try {
      // Some test/fallback adapters do not expose bot listing. Treat that as
      // needing repair; never skip the repair and leave a bot with media
      // streaming disabled.
      if (typeof provider.bots !== "function") {
        providerBotNeedsUpdate = true;
      } else {
        const botList = z
          .union([
            z.array(z.record(z.string(), z.unknown())),
            z
              .object({ data: z.array(z.record(z.string(), z.unknown())) })
              .passthrough(),
          ])
          .parse(await provider.bots());
        const bots = Array.isArray(botList) ? botList : botList.data;
        const current = bots.find(
          (item) => Number(item.id) === metadata.data.voiceLinkBotId,
        );
        providerBotNeedsUpdate =
          !current ||
          Number(current?.status ?? 0) === 0 ||
          // VoiceLink has two WebSocket modes. Sonrat's Pipecat runtime uses
          // the standard media-stream mode; the provider's separate API mode
          // can release the call before the media handshake reaches us.
          Number(current?.websocket_api ?? 0) !== 0 ||
          String(current?.websocket_url ?? "") !== endpoints.voiceUrl ||
          String(current?.webhook_url ?? "") !== endpoints.webhookUrl;
      }
    } catch {
      // The update below is the repair path if the provider's list response is
      // temporarily unavailable or has an older shape.
      providerBotNeedsUpdate = true;
    }
    const botNeedsUpdate =
      force ||
      providerBotNeedsUpdate ||
      metadata.data.voiceLinkEndpointFingerprint !== endpoints.fingerprint;

    // A matching endpoint fingerprint means the bot and route were already
    // reconciled. This keeps the outbound hot path fast and avoids rewriting
    // provider routing on every call.
    if (!botNeedsUpdate) return;

    const botId = metadata.data.voiceLinkBotId;
    if (botNeedsUpdate) {
      await provider.updateBot(
        botId,
        account.providerClientId,
        `Sonrat ${metadata.data.voiceLinkDidId}`,
        endpoints.voiceUrl,
        endpoints.webhookUrl,
      );
    }

    const routingResponse = z
      .union([
        z.array(z.record(z.string(), z.unknown())),
        z
          .object({ data: z.array(z.record(z.string(), z.unknown())) })
          .passthrough(),
      ])
      .parse(await provider.routingList());
    const routes = Array.isArray(routingResponse)
      ? routingResponse
      : routingResponse.data;
    const route = routes.find(
      (item) => Number(item.did_id) === metadata.data.voiceLinkDidId,
    );
    if (route) {
      await provider.updateRouting(
        Number(route.id),
        metadata.data.voiceLinkDidId,
        botId,
      );
    } else {
      await provider.createRouting(metadata.data.voiceLinkDidId, botId);
    }

    await db.phoneNumber.update({
      where: { id: phone.id },
      data: {
        metadata: {
          ...(typeof phone.metadata === "object" && phone.metadata !== null
            ? phone.metadata
            : {}),
          voiceLinkBotId: botId,
          voiceLinkEndpointFingerprint: endpoints.fingerprint,
        },
      },
    });
  }

  /** Refresh the organisation's active VoiceLink route before an outbound call. */
  async syncActiveNumberEndpoints(organizationId: string, force = false) {
    const account = await db.voiceLinkAccount.findUnique({
      where: { organizationId },
      select: { providerClientId: true },
    });
    const phone = await db.phoneNumber.findFirst({
      where: { organizationId, provider: "voicelink", isActive: true },
      select: { id: true, metadata: true },
      orderBy: { updatedAt: "desc" },
    });
    const providerClientId = account?.providerClientId;
    if (!providerClientId || !phone) return;
    await this.syncExistingNumberEndpoints(
      organizationId,
      { providerClientId },
      phone,
      await this.provider(organizationId),
      force,
    );
  }

  constructor(
    private readonly provider = getVoiceLinkClient,
    private readonly audit = new AuditService(),
  ) {}

  async status(organizationId: string) {
    const config = getConfig();
    if (!config.VOICELINK_ENABLED)
      return {
        enabled: false,
        account: null,
        capabilities: {
          providerPortal: true,
          directProviderPayment: false,
          calling: false,
        },
        requirements: [],
      };
    const [account, organizationProvider] = await Promise.all([
      db.voiceLinkAccount.findUnique({
        where: { organizationId },
        select: {
          providerClientId: true,
          state: true,
          kycComplete: true,
          kycProgress: true,
          balance: true,
          currency: true,
          lastSyncedAt: true,
          balanceSyncedAt: true,
          suspendedAt: true,
          suspendedReason: true,
        },
      }),
      getOrganizationTelephonyProvider(organizationId),
    ]);
    return {
      enabled: config.VOICELINK_ENABLED,
      account,
      capabilities: {
        providerPortal: false,
        directProviderPayment: false,
        calling:
          config.VOICELINK_CALLING_ENABLED &&
          organizationProvider === "voicelink" &&
          !config.MOCK_TELEPHONY,
      },
      requirements: [
        "PAN verification and document",
        "DigiLocker and Aadhaar document",
        "GST for business accounts",
        "Live photo, signature and agreement",
      ],
    };
  }

  async account(organizationId: string) {
    const [account, organizationProvider] = await Promise.all([
      db.voiceLinkAccount.findUnique({ where: { organizationId } }),
      getOrganizationTelephonyProvider(organizationId),
    ]);
    if (!account?.providerClientId)
      throw new ConflictError("Create your calling account first");
    if (account.suspendedAt)
      throw new ConflictError("Calling is suspended for this organisation");
    return { ...account, providerClientId: account.providerClientId };
  }

  /**
   * Returns the durable onboarding checkpoint without contacting VoiceLink.
   * This is safe to call during refreshes and after an application restart.
   */
  async onboardingStatus(organizationId: string) {
    const [account, phone, operations, subscription] = await Promise.all([
      db.voiceLinkAccount.findUnique({
        where: { organizationId },
        select: {
          providerClientId: true,
          state: true,
          kycComplete: true,
          suspendedAt: true,
          lastSyncedAt: true,
        },
      }),
      db.phoneNumber.findFirst({
        where: { organizationId, provider: "voicelink", isActive: true },
        select: { id: true, e164: true },
        orderBy: { updatedAt: "desc" },
      }),
      db.voiceLinkOperation.findMany({
        where: { organizationId },
        select: { kind: true, state: true, createdAt: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
        take: 10,
      }),
      db.organizationSubscription.findUnique({
        where: { organizationId },
        select: { status: true, planKey: true },
      }),
    ]);

    if (!getConfig().VOICELINK_ENABLED)
      return {
        step: "DISABLED",
        label: "VoiceLink is disabled",
        canRetry: false,
        account: null,
        number: null,
        operations,
      };
    const paymentGateEnabled = (getConfig().CASHFREE_ONBOARDING_ORGANIZATION_IDS ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
      .includes(organizationId);
    if (
      paymentGateEnabled &&
      !account?.providerClientId &&
      (!subscription || !["PAYMENT_AUTHORIZED", "ACTIVE", "TRIAL"].includes(subscription.status))
    )
      return {
        step: "PAYMENT_REQUIRED",
        label: subscription?.status === "PAYMENT_PENDING"
          ? "Complete Cashfree payment authorization"
          : "Choose a plan and authorize payment",
        canRetry: true,
        account,
        number: phone,
        operations,
      };
    if (account?.suspendedAt)
      return {
        step: "SUSPENDED",
        label: "Calling is suspended",
        canRetry: false,
        account,
        number: phone,
        operations,
      };
    if (!account || !account.providerClientId)
      return {
        step: "CREATE_ACCOUNT",
        label: "Create the organisation calling account",
        canRetry: true,
        account,
        number: phone,
        operations,
      };

    switch (account.state) {
      case "CLIENT_CREATING":
        return {
          step: "ACCOUNT_CREATING",
          label: "Creating the VoiceLink account",
          canRetry: false,
          account,
          number: phone,
          operations,
        };
      case "CLIENT_REVIEW_REQUIRED":
        return {
          step: "ACCOUNT_REVIEW",
          label: "VoiceLink account needs reconciliation",
          canRetry: true,
          account,
          number: phone,
          operations,
        };
      case "KYC_REQUIRED":
      case "KYC_IN_PROGRESS":
        return {
          step: "KYC",
          label: account.kycComplete
            ? "KYC status is syncing"
            : "Complete organisation verification",
          canRetry: true,
          account,
          number: phone,
          operations,
        };
      case "NUMBER_REQUIRED":
        return {
          step: "NUMBER",
          label: "Select and activate a business number",
          canRetry: true,
          account,
          number: phone,
          operations,
        };
      case "ACTIVE":
        if (!phone)
          return {
            step: "ROUTING",
            label: "Finish number and call routing setup",
            canRetry: true,
            account,
            number: null,
            operations,
          };
        return {
          step: "READY",
          label: "Calling is ready",
          canRetry: false,
          account,
          number: phone,
          operations,
        };
      default:
        return {
          step: "RECONCILE",
          label: "Synchronise calling setup",
          canRetry: true,
          account,
          number: phone,
          operations,
        };
    }
  }

  /** Refresh provider-owned state at a bounded cadence before the UI renders it. */
  async onboardingStatusFresh(organizationId: string) {
    const account = await db.voiceLinkAccount.findUnique({
      where: { organizationId },
      select: { providerClientId: true, lastSyncedAt: true },
    });
    const phone = await db.phoneNumber.findFirst({
      where: { organizationId, provider: "voicelink", isActive: true },
      select: { id: true, metadata: true },
      orderBy: { updatedAt: "desc" },
    });
    const stale =
      !account?.lastSyncedAt ||
      Date.now() - account.lastSyncedAt.getTime() > 15_000;
    let endpointChanged = false;
    if (account?.providerClientId && phone) {
      try {
        const metadata = z
          .object({ voiceLinkEndpointFingerprint: z.string().optional() })
          .safeParse(phone.metadata);
        endpointChanged =
          !metadata.success ||
          metadata.data.voiceLinkEndpointFingerprint !==
            this.callbackEndpoints(organizationId).fingerprint;
      } catch {
        endpointChanged = false;
      }
    }
    if (account?.providerClientId && (stale || endpointChanged)) {
      try {
        if (stale) await this.syncAccount(organizationId);
        // Repair provider-side WebSocket bot and DID routing whenever the
        // public callback URL or callback secret changes. This is idempotent
        // and prevents calls from silently landing on an old tunnel/bot.
        await this.syncActiveNumberEndpoints(organizationId, endpointChanged);
      } catch {
        // Keep the durable checkpoint on provider/network failure. It will be
        // retried on the next refresh without claiming that calling is ready.
      }
    }
    return this.onboardingStatus(organizationId);
  }

  async reconcileOnboarding(organizationId: string) {
    const account = await db.voiceLinkAccount.findUnique({
      where: { organizationId },
      select: { providerClientId: true, providerUsername: true },
    });
    if (!account) return this.onboardingStatus(organizationId);
    if (!account.providerClientId && account.providerUsername) {
      const clients = providerClients.parse(
        await (await this.provider(organizationId)).clients(),
      );
      const candidate = clients.find(
        (client) => client.username === account.providerUsername,
      );
      if (candidate) {
        const claimedByAnotherOrganization =
          await db.voiceLinkAccount.findFirst({
            where: {
              providerClientId: candidate.id,
              organizationId: { not: organizationId },
            },
            select: { organizationId: true },
          });
        if (claimedByAnotherOrganization)
          throw new ConflictError(
            "The recovered VoiceLink client belongs to another organisation",
          );
        await db.voiceLinkAccount.update({
          where: { organizationId },
          data: {
            providerClientId: candidate.id,
            state: "KYC_REQUIRED",
          },
        });
        await this.audit.log({
          organizationId,
          action: "voicelink.client.reconcile",
          resource: "telephony",
          metadata: { providerClientId: candidate.id },
        });
      }
    }
    const linked = await db.voiceLinkAccount.findUnique({
      where: { organizationId },
      select: { providerClientId: true },
    });
    if (!linked?.providerClientId) return this.onboardingStatus(organizationId);
    const phone = await db.phoneNumber.findFirst({
      where: { organizationId, provider: "voicelink", isActive: true },
      select: { metadata: true },
      orderBy: { updatedAt: "desc" },
    });
    const phoneMetadata = z
      .object({ voiceLinkDidId: z.coerce.number().int().positive() })
      .safeParse(phone?.metadata);
    if (phoneMetadata.success)
      await this.reconcileNumberOperations(
        organizationId,
        phoneMetadata.data.voiceLinkDidId,
        await this.provider(organizationId),
      );
    await this.syncAccount(organizationId);
    return this.onboardingStatus(organizationId);
  }

  /** Durable claim prevents double-spending and duplicate client creation across requests/restarts. */
  async operation(
    organizationId: string,
    kind: string,
    key: string,
    run: () => Promise<Prisma.InputJsonObject>,
  ) {
    const prior = await db.voiceLinkOperation.findUnique({
      where: { organizationId_key: { organizationId, key } },
    });
    if (prior) {
      if (prior.kind !== kind)
        throw new ConflictError(
          "Operation key already used for another action",
        );
      if (prior.state === "SUCCEEDED") return prior.result;
      throw new ConflictError(
        "An earlier operation needs reconciliation before retrying",
        { operationId: prior.id, state: prior.state },
      );
    }
    let claim;
    try {
      claim = await db.voiceLinkOperation.create({
        data: { organizationId, kind, key },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        throw new ConflictError("This operation is already being processed");
      throw error;
    }
    try {
      const result = await run();
      await db.voiceLinkOperation.update({
        where: { id: claim.id },
        data: { state: "SUCCEEDED", result },
      });
      return result;
    } catch (error) {
      // Even a known rejection requires an explicit new reviewed operation, not silent replay.
      await db.voiceLinkOperation.update({
        where: { id: claim.id },
        data: { state: "REVIEW_REQUIRED" },
      });
      throw error;
    }
  }

  /** VoiceLink clients require one channel. Commercial auto-purchase is opt-in and capped. */
  private async ensureChannelCapacity(
    organizationId: string,
    provider: VoiceLinkClient,
    profile: z.infer<typeof providerProfile>,
  ) {
    if (
      profile.channels?.unlimited === true ||
      profile.channels?.unlimited === 1
    )
      return;
    // Older VoiceLink responses did not expose channel inventory. Do not
    // invent a purchase when capacity is unknown; client creation retains its
    // previous provider-controlled behaviour in that case.
    if (!profile.channels) return;
    if ((profile.channels?.available ?? 0) >= 1) return;

    const config = getConfig();
    if (
      !config.VOICELINK_AUTO_PURCHASE_CHANNELS ||
      config.VOICELINK_AUTO_PURCHASE_MAX_CHANNELS < 1
    )
      throw new ConflictError(
        "VoiceLink capacity is full. A platform administrator must approve additional channel capacity.",
      );

    const months = config.VOICELINK_CHANNEL_PURCHASE_MONTHS;
    const key = `capacity:${organizationId}:channel:1:${months}:months`;
    const baseDraftKey = `${key}:draft`;
    const previousDraft = await db.voiceLinkOperation.findUnique({
      where: { organizationId_key: { organizationId, key: baseDraftKey } },
      select: { state: true },
    });
    // add-channel creates only a draft order. A rejected draft is safe to
    // retry with a fresh key; confirmation remains locked to the exact order
    // id and is never duplicated.
    const draftKey =
      previousDraft?.state === "REVIEW_REQUIRED"
        ? `${baseDraftKey}:retry:${randomBytes(8).toString("hex")}`
        : baseDraftKey;
    let draft: Prisma.InputJsonObject;
    try {
      const draftResult = await this.operation(
        organizationId,
        "PURCHASE_CHANNEL_DRAFT",
        draftKey,
        async () => {
          const result = await provider.addChannel(1, months);
          return { orderId: result.order_id };
        },
      );
      draft = JSON.parse(JSON.stringify(draftResult)) as Prisma.InputJsonObject;
    } catch (error) {
      const providerMessage =
        error instanceof ProviderError &&
        typeof error.details === "object" &&
        error.details !== null &&
        "providerMessage" in error.details &&
        typeof error.details.providerMessage === "string"
          ? error.details.providerMessage
          : undefined;
      if (providerMessage?.toLowerCase().includes("free plan allows"))
        throw new ConflictError(
          "VoiceLink capacity is full on the current Free plan. Upgrade the reseller plan or release an unused channel, then retry onboarding.",
        );
      throw error;
    }
    const orderId = z
      .object({ orderId: z.number().int().positive() })
      .parse(draft).orderId;
    const summary = z
      .object({
        order_id: z.number().int().positive(),
        total: z.coerce.string(),
        wallet_balance: z.coerce.string().optional(),
      })
      .passthrough()
      .parse(await provider.purchaseSummary(orderId));
    if (summary.order_id !== orderId)
      throw new ConflictError("VoiceLink channel order mismatch");

    const total = new Prisma.Decimal(summary.total);
    // A single monthly channel is intentionally bounded. If VoiceLink changes
    // pricing or returns a malformed quote, stop before charging the wallet.
    if (
      total.lessThan(0) ||
      total.greaterThan(config.VOICELINK_AUTO_PURCHASE_MAX_INR)
    )
      throw new ConflictError(
        "VoiceLink returned an unexpected channel price. Review it before continuing.",
        {
          orderId,
          total: summary.total,
        },
      );

    const purchaseData = {
      orderId,
      purchaseOrderId: orderId,
      total: summary.total,
    } satisfies Prisma.InputJsonObject;
    const priorPurchase = await db.voiceLinkOperation.findUnique({
      where: { organizationId_key: { organizationId, key } },
    });
    let purchase: Prisma.InputJsonObject;
    if (priorPurchase?.state === "REVIEW_REQUIRED") {
      // A provider timeout can happen after the wallet was charged. First
      // inspect inventory; if it is still empty, retry the same order id only
      // (never create a second order).
      const current = providerProfile.parse(await provider.profile());
      if ((current.channels?.available ?? 0) >= 1) {
        purchase = purchaseData;
      } else {
        const result = z
          .object({ purchase_order_id: z.number().int().positive().optional() })
          .passthrough()
          .parse(await provider.confirmPurchase(orderId));
        purchase = {
          ...purchaseData,
          purchaseOrderId: result.purchase_order_id ?? orderId,
          recovered: true,
        };
      }
      await db.voiceLinkOperation.update({
        where: { id: priorPurchase.id },
        data: { state: "SUCCEEDED", result: purchase },
      });
    } else {
      const operationResult = await this.operation(
        organizationId,
        "PURCHASE_CHANNEL",
        key,
        async () => {
          const result = z
            .object({
              purchase_order_id: z.number().int().positive().optional(),
            })
            .passthrough()
            .parse(await provider.confirmPurchase(orderId));
          return {
            ...purchaseData,
            purchaseOrderId: result.purchase_order_id ?? orderId,
          };
        },
      );
      purchase = JSON.parse(
        JSON.stringify(operationResult),
      ) as Prisma.InputJsonObject;
    }
    const refreshed = providerProfile.parse(await provider.profile());
    if (
      refreshed.channels?.unlimited !== true &&
      refreshed.channels?.unlimited !== 1 &&
      (refreshed.channels?.available ?? 0) < 1
    )
      throw new ConflictError(
        "VoiceLink confirmed the channel order but has not reflected capacity yet",
        { purchase },
      );

    await this.audit.log({
      organizationId,
      action: "voicelink.channel.purchase",
      resource: "telephony",
      metadata: { orderId, total: summary.total },
    });
  }

  async createAccount(
    organizationId: string,
    actorUserId: string,
    input: unknown,
  ) {
    createVoiceLinkAccountSchema.parse(input);
    const paymentGateEnabled = (getConfig().CASHFREE_ONBOARDING_ORGANIZATION_IDS ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
      .includes(organizationId);
    if (paymentGateEnabled) {
      const paymentSubscription = await db.organizationSubscription.findUnique({
        where: { organizationId },
        select: { status: true },
      });
      if (!paymentSubscription || !["PAYMENT_AUTHORIZED", "ACTIVE", "TRIAL"].includes(paymentSubscription.status))
        throw new ConflictError("Authorize the Cashfree subscription before starting KYC");
    }
    const existing = await db.voiceLinkAccount.findUnique({
      where: { organizationId },
    });
    if (existing?.providerClientId) return this.status(organizationId);
    const [organization, user] = await Promise.all([
      db.organization.findUnique({
        where: { id: organizationId },
        select: { name: true, slug: true },
      }),
      db.user.findUnique({
        where: { id: actorUserId },
        select: { name: true, email: true },
      }),
    ]);
    if (!organization || !user) throw new NotFoundError("Organisation owner");
    const username = `sonrat_${organization.slug.replace(/[^a-z0-9]/gi, "_").slice(0, 28)}_${organizationId.slice(0, 8)}`;
    const names = user.name.trim().split(/\s+/);

    // VoiceLink reseller credentials are global, but KYC ownership is not.
    // Only recover a client by this organisation's deterministic username.
    // Never match by email: an email can belong to a user who creates a
    // second organisation, and matching it would silently reuse another
    // organisation's VoiceLink client and KYC state.
    const provider = await this.provider(organizationId);
    const providerClient = providerClients
      .parse(await provider.clients())
      .find((client) => client.username === username);
    if (providerClient) {
      const claimedByAnotherOrganization = await db.voiceLinkAccount.findFirst({
        where: {
          providerClientId: providerClient.id,
          organizationId: { not: organizationId },
        },
        select: { organizationId: true },
      });
      if (claimedByAnotherOrganization)
        throw new ConflictError(
          "This VoiceLink client is already assigned to another organisation",
        );

      await db.voiceLinkAccount.upsert({
        where: { organizationId },
        create: {
          organizationId,
          providerClientId: providerClient.id,
          providerUsername: providerClient.username ?? username,
          state: "KYC_REQUIRED",
          complianceVersion: COMPLIANCE_VERSION,
          complianceAcceptedAt: new Date(),
          complianceAcceptedBy: actorUserId,
        },
        update: {
          providerClientId: providerClient.id,
          providerUsername: providerClient.username ?? username,
          state: "KYC_REQUIRED",
          complianceVersion: COMPLIANCE_VERSION,
          complianceAcceptedAt: new Date(),
          complianceAcceptedBy: actorUserId,
        },
      });
      await this.audit.log({
        organizationId,
        actorUserId,
        action: "voicelink.client.link",
        resource: "telephony",
        metadata: { providerClientId: providerClient.id },
      });
      return this.syncAccount(organizationId);
    }

    const resellerProfile = providerProfile.parse(await provider.profile());
    await this.ensureChannelCapacity(organizationId, provider, resellerProfile);

    await db.voiceLinkAccount.upsert({
      where: { organizationId },
      create: {
        organizationId,
        providerUsername: username,
        state: "CLIENT_CREATING",
        complianceVersion: COMPLIANCE_VERSION,
        complianceAcceptedAt: new Date(),
        complianceAcceptedBy: actorUserId,
      },
      update: {
        providerUsername: username,
        state: "CLIENT_CREATING",
        complianceVersion: COMPLIANCE_VERSION,
        complianceAcceptedAt: new Date(),
        complianceAcceptedBy: actorUserId,
      },
    });
    const previousCreate = await db.voiceLinkOperation.findUnique({
      where: {
        organizationId_key: {
          organizationId,
          key: `client:${organizationId}`,
        },
      },
      select: { state: true },
    });
    const operationKey =
      previousCreate?.state === "REVIEW_REQUIRED"
        ? `client:${organizationId}:retry:${randomBytes(8).toString("hex")}`
        : `client:${organizationId}`;
    let result: { clientId: number };
    try {
      const activePlan = resellerProfile.active_plan;
      result = z.object({ clientId: z.number().int().positive() }).parse(
        await this.operation(
          organizationId,
          "CREATE_CLIENT",
          operationKey,
          async () => ({
            clientId: await (
              await this.provider(organizationId)
            ).createClient({
              first_name: names[0] || organization.name.slice(0, 80),
              last_name:
                names.slice(1).join(" ").slice(0, 80) || "Organisation",
              username,
              email: user.email,
              password: randomBytes(24).toString("base64url"),
              channel_count: 1,
              negative_threshold: 0,
              plan_type:
                activePlan?.plan_type?.toLowerCase() === "unlimited"
                  ? "unlimited"
                  : "limited",
              pulse_seconds: activePlan?.pulse_seconds ?? 60,
              inbound_rate: activePlan?.inbound_rate ?? 0,
              outbound_rate: activePlan?.outbound_rate ?? 0,
              wallet_bypass: 0,
            }),
          }),
        ),
      );
    } catch (error) {
      await db.voiceLinkAccount.update({
        where: { organizationId },
        data: { state: "CLIENT_REVIEW_REQUIRED" },
      });
      throw error;
    }
    await db.voiceLinkAccount.update({
      where: { organizationId },
      data: {
        providerClientId: result.clientId,
        providerUsername: username,
        state: "KYC_REQUIRED",
        allocatedChannels: 1,
        allocatedCps: 1,
        capacitySyncedAt: new Date(),
      },
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "voicelink.client.create",
      resource: "telephony",
      metadata: {
        providerClientId: result.clientId,
        complianceVersion: COMPLIANCE_VERSION,
      },
    });
    const subscription = await db.organizationSubscription.findUnique({
      where: { organizationId },
      select: { status: true, channelEntitlement: true },
    });
    if (
      subscription &&
      ["ACTIVE", "TRIAL"].includes(subscription.status) &&
      subscription.channelEntitlement > 1
    ) {
      const { VoiceLinkCapacityService } = await import(
        "./voicelink-capacity.service.js"
      );
      await new VoiceLinkCapacityService(this.provider, this.audit).provision(
        organizationId,
        {
          reason: "SUBSCRIPTION_ACTIVATED",
          actorUserId,
        },
      );
    }
    return this.status(organizationId);
  }

  async syncAccount(organizationId: string) {
    const account = await db.voiceLinkAccount.findUnique({
      where: { organizationId },
    });
    if (!account?.providerClientId)
      throw new ConflictError(
        "Create this organisation's calling client first",
      );
    const provider = await this.provider(organizationId);
    const profile = providerProfile.parse(await provider.profile());
    const clients = providerClients.parse(await provider.clients());
    const ownClient = clients.find(
      (client) => client.id === account.providerClientId,
    );
    if (!ownClient)
      throw new ConflictError(
        "VoiceLink client mapping needs administrator review",
      );
    const progress = kycStatus.parse(await provider.kycStatus(ownClient.id));
    const complete = progress.is_complete;
    const allocatedChannels =
      ownClient.channels?.allocated ?? ownClient.channel_count ?? 0;
    await db.voiceLinkAccount.update({
      where: { organizationId },
      data: {
        // The client KYC endpoint is authoritative for the organisation.
        // `profile.is_verified` is the reseller profile state and must not
        // keep an otherwise verified tenant blocked from using its DID.
        kycComplete: progress.is_complete,
        kycProgress: accountSnapshot(progress, profile),
        balance: ownClient.wallet
          ? new Prisma.Decimal(ownClient.wallet.balance)
          : null,
        balanceSyncedAt: ownClient.wallet ? new Date() : null,
        lastSyncedAt: new Date(),
        allocatedChannels,
        capacitySyncedAt: new Date(),
        state: complete
          ? account.state === "ACTIVE"
            ? "ACTIVE"
            : "NUMBER_REQUIRED"
          : kycState(progress),
      },
    });
    return this.status(organizationId);
  }

  async syncKyc(organizationId: string) {
    const account = await this.account(organizationId);
    const raw = await (
      await this.provider(organizationId)
    ).kycStatus(account.providerClientId);
    const progress = kycStatus.parse(raw); // Strip document URLs and identity numbers before persistence/response.
    await db.voiceLinkAccount.update({
      where: { organizationId },
      data: {
        kycComplete: progress.is_complete,
        kycProgress: progress as Prisma.InputJsonObject,
        state:
          progress.is_complete && account.state === "ACTIVE"
            ? "ACTIVE"
            : kycState(progress),
        lastSyncedAt: new Date(),
      },
    });
    return this.status(organizationId);
  }

  private async runKycMutation<T extends object>(
    organizationId: string,
    kind: string,
    key: string,
    action: () => Promise<T>,
  ): Promise<T> {
    const result = await this.operation(
      organizationId,
      kind,
      key,
      async () =>
        JSON.parse(JSON.stringify(await action())) as Prisma.InputJsonObject,
    );
    return result as T;
  }

  async saveKyc(organizationId: string, input: unknown) {
    const data = voiceLinkKycDetailsSchema.parse(input);
    const key = `kyc-details:${createHash("sha256").update(JSON.stringify(data)).digest("hex")}`;
    return this.runKycMutation(organizationId, "KYC_DETAILS", key, async () => {
      const account = await this.account(organizationId);
      await (
        await this.provider(organizationId)
      ).registerKyc(account.providerClientId, data);
      return this.syncKyc(organizationId);
    });
  }

  async pan(
    organizationId: string,
    input: { pan_number: string; pan_holder_name: string },
  ) {
    const pan = {
      pan_number: input.pan_number.trim().toUpperCase(),
      pan_holder_name: input.pan_holder_name.trim(),
    };
    const key = `kyc-pan:${createHash("sha256").update(JSON.stringify(pan)).digest("hex")}`;
    return this.runKycMutation(organizationId, "KYC_PAN", key, async () => {
      const account = await this.account(organizationId);
      await (
        await this.provider(organizationId)
      ).verifyPan(account.providerClientId, pan);
      return this.syncKyc(organizationId);
    });
  }

  async aadhaar(organizationId: string, requestOrigin?: string) {
    const account = await this.account(organizationId);
    const config = getConfig();
    const configuredOrigin = new URL(config.PUBLIC_APP_URL).origin;
    const allowedOrigins = new Set([
      configuredOrigin,
      ...config.CORS_ORIGINS.split(",").map((value) => {
        try {
          return new URL(value.trim()).origin;
        } catch {
          return "";
        }
      }),
    ]);
    let callbackOrigin = configuredOrigin;
    if (requestOrigin) {
      try {
        const candidate = new URL(requestOrigin).origin;
        const localDevelopmentOrigin = [
          "localhost",
          "127.0.0.1",
          "[::1]",
        ].includes(new URL(requestOrigin).hostname);
        if (allowedOrigins.has(candidate) || localDevelopmentOrigin)
          callbackOrigin = candidate;
      } catch {
        // Fall back to the configured public application URL.
      }
    }
    const url = new URL("/calling", callbackOrigin);
    const result = await (
      await this.provider(organizationId)
    ).startAadhaar(account.providerClientId, url.toString());
    if (!result.redirect_url) {
      await this.syncKyc(organizationId);
      return { redirectUrl: null };
    }
    if (new URL(result.redirect_url).protocol !== "https:")
      throw new AppError("Invalid verification redirect", {
        code: "PROVIDER_ERROR",
        statusCode: 502,
      });
    // No identity information or redirect query parameters are logged or persisted.
    return { redirectUrl: result.redirect_url };
  }

  async gst(organizationId: string, gstNumber: string) {
    const gst = gstNumber.trim().toUpperCase();
    const baseKey = `kyc-gst:${createHash("sha256").update(gst).digest("hex")}`;
    const previous = await db.voiceLinkOperation.findUnique({
      where: { organizationId_key: { organizationId, key: baseKey } },
      select: { state: true, result: true },
    });
    // A provider timeout is recorded as REVIEW_REQUIRED so we never silently
    // replay a mutation. A deliberate user retry gets a new durable key; a
    // previously successful verification remains idempotent.
    const key =
      previous?.state === "REVIEW_REQUIRED"
        ? `${baseKey}:retry:${randomBytes(8).toString("hex")}`
        : baseKey;
    return this.runKycMutation(organizationId, "KYC_GST", key, async () => {
      const account = await this.account(organizationId);
      await (
        await this.provider(organizationId)
      ).verifyGst(account.providerClientId, gst);
      return this.syncKyc(organizationId);
    });
  }

  async upload(
    organizationId: string,
    type: "pan" | "aadhaar" | "gst",
    file: File,
  ) {
    const bytes = Buffer.from(await file.arrayBuffer());
    const fingerprint = createHash("sha256").update(bytes).digest("hex");
    const extension =
      file.type === "application/pdf"
        ? "pdf"
        : file.type === "image/png"
          ? "png"
          : "jpg";
    const key = `kyc-document:${type}:${fingerprint}`;
    return this.runKycMutation(
      organizationId,
      "KYC_DOCUMENT",
      key,
      async () => {
        const account = await this.account(organizationId);
        await (
          await this.provider(organizationId)
        ).uploadDocument(
          account.providerClientId,
          type,
          new File([bytes], `document.${extension}`, { type: file.type }),
          `document.${extension}`,
        );
        return this.syncKyc(organizationId);
      },
    );
  }

  async numbers(organizationId: string) {
    const account = await this.account(organizationId);
    return z
      .object({
        data: z.array(
          z
            .object({
              id: z.coerce.number().int().positive(),
              did_number: z.coerce.string().min(10),
            })
            .passthrough(),
        ),
      })
      .passthrough()
      .parse(
        await (
          await this.provider(organizationId)
        ).purchasedDids(account.providerClientId),
      );
  }

  async recommendNumber(organizationId: string, months: number) {
    const account = await this.account(organizationId);
    const provider = await this.provider(organizationId);
    const status = kycStatus.parse(
      await provider.kycStatus(account.providerClientId),
    );
    if (!status.is_complete)
      throw new ConflictError(
        "Complete provider verification before selecting a number",
      );

    const typeList = z
      .union([
        z.array(
          z.object({
            id: z.number().int().positive(),
            name: z.string(),
            requires_request: z.coerce.number(),
          }),
        ),
        z.object({
          data: z.array(
            z.object({
              id: z.number().int().positive(),
              name: z.string(),
              requires_request: z.coerce.number(),
            }),
          ),
        }),
      ])
      .parse(await provider.didTypes());
    const types = Array.isArray(typeList) ? typeList : typeList.data;
    const availableTypes = types.filter((type) => type.requires_request === 0);
    const preferred =
      availableTypes.find((type) => /mobile/i.test(type.name)) ??
      availableTypes[0];
    if (!preferred)
      throw new NotFoundError("Immediately available Indian number type");

    const inventory = z
      .object({
        data: z.array(
          z.object({
            id: z.number().int().positive(),
            did_number: z.coerce.string().min(10),
            total_price: z.union([z.string(), z.number()]).optional(),
            monthly_rate: z.union([z.string(), z.number()]).optional(),
          }),
        ),
      })
      .parse(await provider.availableDids(preferred.id, months));
    const number = inventory.data[0];
    if (!number) throw new NotFoundError("Available Indian business number");
    return { type: preferred, number, months };
  }

  async reserveNumber(
    organizationId: string,
    input: { didId: number; months: number; operationKey: string },
  ) {
    const account = await this.account(organizationId);
    // A cached boolean is insufficient authorization for a number purchase.
    const kyc = kycStatus.parse(
      await (
        await this.provider(organizationId)
      ).kycStatus(account.providerClientId),
    );
    if (!kyc.is_complete)
      throw new ConflictError(
        "Complete provider verification before reserving a number",
      );
    const fingerprint = createHash("sha256")
      .update(`${input.didId}:${input.months}`)
      .digest("hex");
    await this.operation(
      organizationId,
      `RESERVE_NUMBER:${fingerprint}`,
      input.operationKey,
      async () => {
        const result = z
          .object({
            order_id: z.number().int().positive(),
            locked_dids: z.array(
              z.object({
                did_id: z.number().int().positive(),
                did_number: z.coerce.string(),
                locked_until: z.string(),
              }),
            ),
          })
          .parse(
            await (
              await this.provider(organizationId)
            ).lockDid(input.didId, input.months),
          );
        const did = result.locked_dids.find(
          (item) => item.did_id === input.didId,
        );
        if (!did)
          throw new ConflictError("Provider reservation needs reconciliation");
        return {
          orderId: result.order_id,
          didId: did.did_id,
          number: did.did_number,
          lockedUntil: did.locked_until,
          months: input.months,
          providerClientId: account.providerClientId,
        };
      },
    );
    const operation = await db.voiceLinkOperation.findUnique({
      where: {
        organizationId_key: { organizationId, key: input.operationKey },
      },
      select: { id: true },
    });
    if (!operation)
      throw new ConflictError("Number reservation needs reconciliation");
    return this.numberSummary(organizationId, operation.id);
  }

  private async reservation(organizationId: string, operationId: string) {
    const operation = await db.voiceLinkOperation.findFirst({
      where: {
        id: operationId,
        organizationId,
        state: "SUCCEEDED",
        kind: { startsWith: "RESERVE_NUMBER:" },
      },
    });
    if (!operation) throw new NotFoundError("Number reservation");
    const account = await this.account(organizationId);
    const result = z
      .object({
        orderId: z.number().int().positive(),
        didId: z.number().int().positive(),
        number: z.string(),
        providerClientId: z.number().int().positive(),
      })
      .parse(operation.result);
    if (result.providerClientId !== account.providerClientId)
      throw new ConflictError(
        "Reservation belongs to a different provider account",
      );
    return { ...result, id: operation.id };
  }

  async reservations(organizationId: string) {
    return db.voiceLinkOperation.findMany({
      where: { organizationId, kind: { startsWith: "RESERVE_NUMBER:" } },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
  }

  async numberSummary(organizationId: string, operationId: string) {
    const reservation = await this.reservation(organizationId, operationId);
    const summary = z
      .object({
        order_id: z.number(),
        total: z.coerce.string(),
        subtotal: z.coerce.string().optional(),
        did_cost: z.coerce.string().optional(),
        channel_cost: z.coerce.string().optional(),
        wallet_balance: z.coerce.string().optional(),
      })
      .parse(
        await (
          await this.provider(organizationId)
        ).purchaseSummary(reservation.orderId),
      );
    if (summary.order_id !== reservation.orderId)
      throw new ConflictError("Provider order mismatch");
    return { reservation, summary };
  }

  async confirmNumber(
    organizationId: string,
    actorUserId: string,
    operationId: string,
    expectedTotal: string,
    agentId: string,
  ) {
    if (!getConfig().VOICELINK_CALLING_ENABLED)
      throw new ConflictError(
        "Calling activation must be enabled before purchasing numbers",
      );
    const account = await this.account(organizationId);
    if (
      !kycStatus.parse(
        await (
          await this.provider(organizationId)
        ).kycStatus(account.providerClientId),
      ).is_complete
    )
      throw new ConflictError("Complete verification before purchasing");
    await this.publishedAgent(organizationId, agentId);
    const { reservation, summary } = await this.numberSummary(
      organizationId,
      operationId,
    );
    if (!new Prisma.Decimal(summary.total).equals(expectedTotal))
      throw new ConflictError(
        "The provider price changed. Review the current order summary before confirming.",
      );
    const purchaseKey = `purchase:${operationId}`;
    const priorPurchase = await db.voiceLinkOperation.findUnique({
      where: { organizationId_key: { organizationId, key: purchaseKey } },
    });
    if (priorPurchase?.state === "REVIEW_REQUIRED") {
      const purchased = z
        .object({
          data: z.array(
            z.object({
              id: z.number().int().positive(),
              did_number: z.coerce.string(),
              client_id: z.number().int().positive(),
              is_expired: z.boolean().optional(),
            }),
          ),
        })
        .parse(
          await (
            await this.provider(organizationId)
          ).purchasedDids(account.providerClientId),
        );
      const recovered = purchased.data.find(
        (did) =>
          did.id === reservation.didId &&
          did.client_id === account.providerClientId &&
          !did.is_expired,
      );
      if (recovered) {
        await db.voiceLinkOperation.update({
          where: { id: priorPurchase.id },
          data: {
            state: "SUCCEEDED",
            result: {
              purchaseOrderId: reservation.orderId,
              total: summary.total,
              didId: reservation.didId,
              recovered: true,
            },
          },
        });
      }
    }
    const purchase = await this.operation(
      organizationId,
      "PURCHASE_NUMBER",
      purchaseKey,
      async () => {
        const result = z
          .object({
            purchase_order_id: z.number().int().positive(),
            total: z.coerce.string(),
          })
          .parse(
            await (
              await this.provider(organizationId)
            ).confirmPurchase(reservation.orderId),
          );
        return {
          purchaseOrderId: result.purchase_order_id,
          total: result.total,
          didId: reservation.didId,
        };
      },
    );
    const phone = await this.activateNumber(
      organizationId,
      reservation.didId,
      agentId,
      true,
    );
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "voicelink.number.purchase",
      resource: "phone_number",
      resourceId: phone.id,
    });
    return { phone, purchase };
  }

  private async publishedAgent(organizationId: string, agentId: string) {
    const agent = await db.agent.findFirst({
      where: {
        id: agentId,
        organizationId,
        deletedAt: null,
        activeVersionId: { not: null },
      },
    });
    if (!agent?.activeVersionId)
      throw new ConflictError(
        "Select a published agent from this organisation",
      );
    const version = await db.agentVersion.findFirst({
      where: {
        id: agent.activeVersionId,
        agentId: agent.id,
        organizationId,
        status: "ACTIVE",
      },
      select: { config: true },
    });
    const purpose = agentPurposeFromConfig(
      version?.config ?? agent.draftConfig,
    );
    if (!purpose || !isInboundAgentPurpose(purpose)) {
      throw new ConflictError(
        "Select a published Customer Support, Orders & Product, or Customer Service agent for this number",
      );
    }
    return agent;
  }

  async activateNumber(
    organizationId: string,
    didId: number,
    agentId: string,
    mapToClient = false,
  ) {
    const config = getConfig();
    if (
      !config.VOICELINK_CALLING_ENABLED ||
      !config.VOICELINK_CALLBACK_SECRET ||
      !config.VOICELINK_PUBLIC_API_URL ||
      !config.VOICELINK_PUBLIC_VOICE_URL
    )
      throw new ConflictError("Calling activation is not configured");
    const account = await this.account(organizationId);
    if (!account.kycComplete)
      throw new ConflictError("Complete verification before activation");
    await this.publishedAgent(organizationId, agentId);
    const provider = await this.provider(organizationId);
    await this.reconcileNumberOperations(organizationId, didId, provider);
    if (mapToClient)
      await this.operation(
        organizationId,
        "MAP_NUMBER",
        `map:${didId}`,
        async () => {
          const result = z
            .object({ did_id: z.number(), client_id: z.number() })
            .parse(
              await provider.mapDid(
                account.providerClientId,
                didId,
                config.VOICELINK_CALL_RECORDING,
              ),
            );
          if (
            result.did_id !== didId ||
            result.client_id !== account.providerClientId
          )
            throw new ConflictError("Provider number mapping needs review");
          return { didId };
        },
      );
    const inventory = z
      .object({
        data: z.array(
          z.object({
            id: z.number(),
            did_number: z.coerce.string(),
            client_id: z.number(),
            is_expired: z.boolean().optional(),
          }),
        ),
      })
      .parse(await provider.purchasedDids(account.providerClientId));
    const number = inventory.data.find(
      (item) =>
        item.id === didId &&
        item.client_id === account.providerClientId &&
        !item.is_expired,
    );
    const e164 = number ? normalizePhone(number.did_number).e164 : null;
    if (!e164) throw new NotFoundError("Assigned VoiceLink number");
    if (
      await db.phoneNumber.findFirst({
        where: {
          e164,
          organizationId: { not: organizationId },
          isActive: true,
        },
      })
    )
      throw new ConflictError(
        "This number is assigned to another organisation",
      );
    const endpoints = this.callbackEndpoints(organizationId);
    const bot = z.object({ botId: z.number().int().positive() }).parse(
      await this.operation(
        organizationId,
        "CREATE_BOT",
        `bot:${didId}`,
        async () => {
          // Reuse an existing active bot for this tenant/DID before creating
          // anything. VoiceLink is eventually consistent; creating another bot
          // on every retry can leave multiple active bots and an ambiguous route.
          const botList = z
            .union([
              z.array(z.record(z.string(), z.unknown())),
              z
                .object({ data: z.array(z.record(z.string(), z.unknown())) })
                .passthrough(),
            ])
            .parse(await provider.bots());
          const bots = Array.isArray(botList) ? botList : botList.data;
          const activeBots = bots
            .map((item) => ({
              id: Number(item.id),
              clientId: Number(item.client_id),
              name: typeof item.bot_name === "string" ? item.bot_name : "",
              websocketUrl:
                typeof item.websocket_url === "string"
                  ? item.websocket_url
                  : "",
              webhookUrl:
                typeof item.webhook_url === "string" ? item.webhook_url : "",
              websocketApi: Number(item.websocket_api),
              status: Number(item.status),
            }))
            .filter(
              (item) =>
                Number.isInteger(item.id) &&
                item.id > 0 &&
                item.clientId === account.providerClientId &&
                item.name === `Sonrat ${didId}` &&
                item.status === 1,
            );
          const exact = activeBots.find(
            (item) =>
              item.websocketUrl === endpoints.voiceUrl &&
              item.webhookUrl === endpoints.webhookUrl,
          );
          const existing = exact ?? activeBots[0];
          if (existing) return { botId: existing.id, reused: true };
          const result = z
            .object({ id: z.number().int().positive() })
            .parse(
              await provider.createBot(
                account.providerClientId,
                `Sonrat ${didId}`,
                endpoints.voiceUrl,
                endpoints.webhookUrl,
              ),
            );
          return { botId: result.id };
        },
      ),
    );
    await this.operation(
      organizationId,
      "CONFIGURE_BOT",
      `bot-v2:${didId}`,
      async () => {
        await provider.updateBot(
          bot.botId,
          account.providerClientId,
          `Sonrat ${didId}`,
          endpoints.voiceUrl,
          endpoints.webhookUrl,
        );
        return { botId: bot.botId };
      },
    );
    await this.operation(
      organizationId,
      "CONFIGURE_ROUTING",
      `routing-v3:${didId}`,
      async () => {
        const routingResponse = z
          .union([
            z.array(
              z.object({
                id: z.number().int().positive(),
                did_id: z.number().int().positive(),
              }),
            ),
            z
              .object({
                data: z.array(
                  z.object({
                    id: z.number().int().positive(),
                    did_id: z.number().int().positive(),
                  }),
                ),
              })
              .passthrough(),
          ])
          .parse(await provider.routingList());
        const routes = Array.isArray(routingResponse)
          ? routingResponse
          : routingResponse.data;
        const existing = routes.find((route) => route.did_id === didId);
        if (existing) {
          await provider.updateRouting(existing.id, didId, bot.botId);
          return { routingId: existing.id, updated: true };
        }
        const result = z
          .object({ id: z.number().int().positive() })
          .parse(await provider.createRouting(didId, bot.botId));
        return { routingId: result.id, updated: false };
      },
    );
    const phone = await db.phoneNumber.upsert({
      where: { organizationId_e164: { organizationId, e164 } },
      create: {
        organizationId,
        e164,
        provider: "voicelink",
        inboundAgentId: agentId,
        displayName: "VoiceLink",
        isActive: true,
        metadata: {
          voiceLinkDidId: didId,
          voiceLinkBotId: bot.botId,
          voiceLinkEndpointFingerprint: endpoints.fingerprint,
        },
      },
      update: {
        provider: "voicelink",
        inboundAgentId: agentId,
        isActive: true,
        metadata: {
          voiceLinkDidId: didId,
          voiceLinkBotId: bot.botId,
          voiceLinkEndpointFingerprint: endpoints.fingerprint,
        },
      },
    });
    await db.voiceLinkAccount.update({
      where: { organizationId },
      data: { state: "ACTIVE" },
    });
    return phone;
  }

  private async reconcileNumberOperations(
    organizationId: string,
    didId: number,
    provider: Awaited<ReturnType<typeof getVoiceLinkClient>>,
  ) {
    const routes = z
      .union([
        z.array(
          z
            .object({
              id: z.number().int().positive(),
              did_id: z.number().int().positive(),
              inbound_websocket_bot_id: z.coerce
                .number()
                .int()
                .positive()
                .optional(),
              outbound_websocket_bot_id: z.coerce
                .number()
                .int()
                .positive()
                .optional(),
            })
            .passthrough(),
        ),
        z
          .object({
            data: z.array(
              z
                .object({
                  id: z.number().int().positive(),
                  did_id: z.number().int().positive(),
                  inbound_websocket_bot_id: z.coerce
                    .number()
                    .int()
                    .positive()
                    .optional(),
                  outbound_websocket_bot_id: z.coerce
                    .number()
                    .int()
                    .positive()
                    .optional(),
                })
                .passthrough(),
            ),
          })
          .passthrough(),
      ])
      .parse(await provider.routingList());
    const list = Array.isArray(routes) ? routes : routes.data;
    const route = list.find((item) => item.did_id === didId);
    const botId =
      route?.inbound_websocket_bot_id ?? route?.outbound_websocket_bot_id;
    if (!route || !botId) return;

    for (const [key, result] of [
      [`bot:${didId}`, { botId, recovered: true }],
      [`bot-v2:${didId}`, { botId, recovered: true }],
      [`routing-v3:${didId}`, { routingId: route.id, botId, recovered: true }],
    ] as const) {
      const operation = await db.voiceLinkOperation.findUnique({
        where: { organizationId_key: { organizationId, key } },
      });
      if (operation?.state === "REVIEW_REQUIRED") {
        await db.voiceLinkOperation.update({
          where: { id: operation.id },
          data: { state: "SUCCEEDED", result },
        });
      }
    }
  }

  async readiness(organizationId: string) {
    const config = getConfig();
    const [account, phone] = await Promise.all([
      db.voiceLinkAccount.findUnique({ where: { organizationId } }),
      db.phoneNumber.findFirst({
        where: { organizationId, provider: "voicelink", isActive: true },
        include: {
          inboundAgent: {
            select: { id: true, name: true, activeVersionId: true },
          },
        },
        orderBy: { updatedAt: "desc" },
      }),
    ]);
    let organizationProvider: Awaited<
      ReturnType<typeof getOrganizationTelephonyProvider>
    >;
    let providerSelectionError: string | null = null;
    try {
      organizationProvider =
        await getOrganizationTelephonyProvider(organizationId);
    } catch (error) {
      // Provider selection is durable, but a transient database timeout must
      // not turn a health/readiness screen into a 500. Use the configured
      // fallback for this read-only diagnostic and let the next refresh retry.
      organizationProvider = config.MOCK_TELEPHONY
        ? "mock"
        : (config.DEFAULT_ORG_TELEPHONY_PROVIDER ?? config.TELEPHONY_PROVIDER);
      providerSelectionError =
        error instanceof Error
          ? "Organisation provider setting is temporarily unavailable"
          : "Organisation provider setting could not be read";
    }
    const callbacksConfigured = Boolean(
      config.VOICELINK_CALLBACK_SECRET &&
      config.VOICELINK_PUBLIC_API_URL?.startsWith("https://") &&
      config.VOICELINK_PUBLIC_VOICE_URL?.startsWith("https://"),
    );
    const liveProviderSelected =
      config.VOICELINK_CALLING_ENABLED &&
      organizationProvider === "voicelink" &&
      !config.MOCK_TELEPHONY;
    let providerNumberActive = false;
    let providerRoutingActive = false;
    let providerError: string | null = providerSelectionError;
    if (account?.providerClientId && phone) {
      try {
        const provider = await this.provider(organizationId);
        if (callbacksConfigured && liveProviderSelected) {
          await this.syncExistingNumberEndpoints(
            organizationId,
            { providerClientId: account.providerClientId },
            { id: phone.id, metadata: phone.metadata },
            provider,
          );
        }
        const inventory = z
          .object({
            data: z.array(
              z.object({
                did_number: z.coerce.string(),
                is_expired: z.boolean().optional(),
              }),
            ),
          })
          .parse(await provider.purchasedDids(account.providerClientId));
        providerNumberActive = inventory.data.some((item) => {
          try {
            return (
              normalizePhone(item.did_number).e164 === phone.e164 &&
              !item.is_expired
            );
          } catch {
            return false;
          }
        });

        const metadata = z
          .object({
            voiceLinkDidId: z.coerce.number().int().positive(),
            voiceLinkBotId: z.coerce.number().int().positive(),
          })
          .safeParse(phone.metadata);
        if (metadata.success && providerNumberActive) {
          const routingResponse = z
            .union([
              z.array(z.record(z.string(), z.unknown())),
              z
                .object({ data: z.array(z.record(z.string(), z.unknown())) })
                .passthrough(),
            ])
            .parse(await provider.routingList());
          const routes = Array.isArray(routingResponse)
            ? routingResponse
            : routingResponse.data;
          const route = routes.find((item) => {
            const didId = Number(item.did_id);
            const inboundBotId = Number(item.inbound_websocket_bot_id);
            const outboundBotId = Number(item.outbound_websocket_bot_id);
            const status = item.status;
            const active =
              status === undefined || status === true || Number(status) === 1;
            return (
              didId === metadata.data.voiceLinkDidId &&
              inboundBotId === metadata.data.voiceLinkBotId &&
              outboundBotId === metadata.data.voiceLinkBotId &&
              active
            );
          });
          providerRoutingActive = Boolean(route);
        }
      } catch (error) {
        providerError =
          error instanceof Error
            ? error.message
            : "VoiceLink provider verification failed";
      }
    }
    const checks = {
      organizationAccount: Boolean(account?.providerClientId),
      kycApproved: Boolean(account?.kycComplete),
      businessNumber: Boolean(phone && providerNumberActive),
      providerRoutingActive: Boolean(phone && providerRoutingActive),
      assistantPublished: Boolean(phone?.inboundAgent?.activeVersionId),
      callbacksConfigured,
      liveProviderSelected,
    };
    return {
      ready: Object.values(checks).every(Boolean),
      checks,
      number: phone?.e164 ?? null,
      assistant: phone?.inboundAgent
        ? { id: phone.inboundAgent.id, name: phone.inboundAgent.name }
        : null,
      providerError,
    };
  }

  async financials(organizationId: string) {
    const [account, usage, charges, purchases] = await Promise.all([
      db.voiceLinkAccount.findUnique({ where: { organizationId } }),
      db.call.aggregate({
        where: { organizationId, provider: "voicelink" },
        _count: true,
        _sum: { durationSeconds: true },
      }),
      db.voiceLinkCharge.aggregate({
        where: { organizationId },
        _sum: { amount: true },
      }),
      db.voiceLinkOperation.findMany({
        where: { organizationId, kind: "PURCHASE_NUMBER", state: "SUCCEEDED" },
        select: { result: true },
      }),
    ]);
    const numberCost = purchases.reduce((sum, item) => {
      const parsed = z
        .object({ total: z.string().regex(/^\d+(?:\.\d+)?$/) })
        .safeParse(item.result);
      return parsed.success ? sum.plus(parsed.data.total) : sum;
    }, new Prisma.Decimal(0));
    const totalCost = numberCost.plus(charges._sum.amount ?? 0);
    return {
      balance: account?.balance ?? null,
      currency: "INR",
      lastSyncedAt: account?.balanceSyncedAt ?? null,
      finalizedCallCost: charges._sum.amount?.toString() ?? "0",
      numberPurchaseCost: numberCost.toString(),
      trackedProviderCost: totalCost.toString(),
      callCount: usage._count,
      durationSeconds: usage._sum.durationSeconds ?? 0,
      directProviderPayment: false,
    };
  }

  async billingHistory(organizationId: string, limit = 25) {
    const [charges, purchases] = await Promise.all([
      db.voiceLinkCharge.findMany({
        where: { organizationId },
        orderBy: { finalizedAt: "desc" },
        take: limit,
        select: {
          id: true,
          callId: true,
          amount: true,
          currency: true,
          talkSeconds: true,
          finalizedAt: true,
        },
      }),
      db.voiceLinkOperation.findMany({
        where: { organizationId, kind: "PURCHASE_NUMBER", state: "SUCCEEDED" },
        orderBy: { updatedAt: "desc" },
        take: limit,
        select: { id: true, result: true, updatedAt: true },
      }),
    ]);

    const entries = [
      ...charges.map((charge) => ({
        id: charge.id,
        type: "CALL" as const,
        occurredAt: charge.finalizedAt,
        amount: charge.amount.toString(),
        currency: charge.currency,
        description: `Connected call · ${Math.ceil(charge.talkSeconds / 60)} minute${Math.ceil(charge.talkSeconds / 60) === 1 ? "" : "s"}`,
        reference: charge.callId,
      })),
      ...purchases.flatMap((purchase) => {
        const parsed = z
          .object({
            total: z.union([z.string(), z.number()]),
            number: z.string().optional(),
            did_number: z.string().optional(),
            didId: z.union([z.string(), z.number()]).optional(),
            purchaseOrderId: z.union([z.string(), z.number()]).optional(),
          })
          .safeParse(purchase.result);
        if (!parsed.success) return [];
        return [
          {
            id: purchase.id,
            type: "NUMBER" as const,
            occurredAt: purchase.updatedAt,
            amount: String(parsed.data.total),
            currency: "INR",
            description:
              (parsed.data.number ?? parsed.data.did_number)
                ? `Business number ${parsed.data.number ?? parsed.data.did_number}`
                : `Business number purchase${parsed.data.didId ? ` · DID ${parsed.data.didId}` : ""}`,
            reference: parsed.data.purchaseOrderId
              ? String(parsed.data.purchaseOrderId)
              : purchase.id,
          },
        ];
      }),
    ]
      .sort(
        (left, right) => right.occurredAt.getTime() - left.occurredAt.getTime(),
      )
      .slice(0, limit);

    return { entries };
  }

  async syncBalance(organizationId: string) {
    const account = await this.account(organizationId);
    const clients = z
      .array(
        z.object({
          id: z.number(),
          wallet: z.object({
            balance: z.union([z.string(), z.number()]),
            currency: z.string(),
          }),
        }),
      )
      .parse(await (await this.provider(organizationId)).clients());
    const entry = clients.find((item) => item.id === account.providerClientId);
    if (!entry) throw new NotFoundError("VoiceLink client");
    if (entry.wallet.currency !== "INR")
      throw new ConflictError("VoiceLink client currency must be INR");
    await db.voiceLinkAccount.update({
      where: { organizationId },
      data: {
        balance: new Prisma.Decimal(entry.wallet.balance),
        balanceSyncedAt: new Date(),
      },
    });
    return this.financials(organizationId);
  }

  async allocateBalance(
    organizationId: string,
    actorUserId: string | undefined,
    input: { amount: string; description: string; operationKey: string },
  ) {
    const account = await this.account(organizationId);
    const amount = new Prisma.Decimal(input.amount);
    if (!amount.isPositive() || amount.decimalPlaces() > 2)
      throw new ConflictError(
        "Enter a positive INR amount with at most two decimals",
      );
    const existingLedger = await db.voiceLinkWalletLedger.findUnique({
      where: {
        organizationId_operationKey: {
          organizationId,
          operationKey: input.operationKey,
        },
      },
    });
    if (existingLedger?.status === "COMPLETED")
      return this.financials(organizationId);
    const ledger = existingLedger ??
      (await db.voiceLinkWalletLedger.create({
        data: {
          organizationId,
          actorUserId,
          operationKey: input.operationKey,
          kind: "PROVIDER_WALLET_ALLOCATION",
          amount,
          previousBalance: account.balance,
          currency: "INR",
          reason: input.description.trim(),
          status: "PENDING",
        },
      }));
    const fingerprint = createHash("sha256")
      .update(
        `${account.providerClientId}:${amount.toFixed(2)}:${input.description.trim()}`,
      )
      .digest("hex");
    try {
      await this.operation(
        organizationId,
        `ALLOCATE_BALANCE:${fingerprint}`,
        input.operationKey,
        async () => {
          await (
            await this.provider(organizationId)
          ).allocateWallet(
            account.providerClientId,
            amount.toFixed(2),
            input.description.trim(),
          );
          return { amount: amount.toFixed(2), currency: "INR" };
        },
      );
      const financials = await this.syncBalance(organizationId);
      await db.voiceLinkWalletLedger.update({
        where: { id: ledger.id },
        data: {
          status: "COMPLETED",
          resultingBalance: financials.balance,
          completedAt: new Date(),
        },
      });
    } catch (error) {
      await db.voiceLinkWalletLedger.update({
        where: { id: ledger.id },
        data: {
          status: "REVIEW_REQUIRED",
          metadata: {
            failure:
              error instanceof Error
                ? error.message.slice(0, 500)
                : "Unknown provider failure",
          },
        },
      });
      throw error;
    }
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "voicelink.balance.allocate",
      resource: "billing",
      metadata: {
        amount: amount.toFixed(2),
        currency: "INR",
        description: input.description,
      },
    });
    return this.financials(organizationId);
  }

  async setSuspended(
    organizationId: string,
    actorUserId: string,
    suspended: boolean,
    reason?: string,
  ) {
    const account = await db.voiceLinkAccount.findUnique({
      where: { organizationId },
    });
    if (!account) throw new NotFoundError("VoiceLink organisation account");
    const accountUpdate = db.voiceLinkAccount.update({
      where: { organizationId },
      data: suspended
        ? {
            suspendedAt: new Date(),
            suspendedReason: reason!,
            state: "SUSPENDED",
          }
        : {
            suspendedAt: null,
            suspendedReason: null,
            state: account.kycComplete ? "NUMBER_REQUIRED" : "KYC_REQUIRED",
          },
    });
    if (suspended) {
      await db.$transaction([
        accountUpdate,
        db.campaign.updateMany({
          where: { organizationId, status: { in: ["RUNNING", "SCHEDULED"] } },
          data: { status: "PAUSED" },
        }),
        db.phoneNumber.updateMany({
          where: { organizationId, provider: "voicelink" },
          data: { isActive: false },
        }),
      ]);
    } else {
      // Resume only clears the suspension. It must not pause campaigns that
      // were started after suspension or were already intentionally running.
      await db.$transaction([accountUpdate]);
    }
    await this.audit.log({
      organizationId,
      actorUserId,
      action: suspended
        ? "voicelink.organisation.suspend"
        : "voicelink.organisation.resume",
      resource: "telephony",
      metadata: suspended ? { reason } : {},
    });
    return this.status(organizationId);
  }
}
