import { db } from "@sonrat/database";
import {
  ACQUIRE_CALL_LEASE,
  COUNT_CALL_LEASES,
  REFRESH_CALL_LEASE,
  RELEASE_CALL_LEASE,
  ConflictError,
} from "@sonrat/shared";
import { randomUUID } from "node:crypto";
import { logger } from "../lib/logger.js";
import { connectRedis } from "../lib/redis.js";
import { CreditService } from "./credit.service.js";

const LEASE_TTL_SECONDS = 2 * 60 * 60;
const PREFIX = "sonrat:call-lease:v3";
export type CallDirection = "INBOUND" | "OUTBOUND";
export type CallAdmissionLease = {
  organizationToken: string;
  providerClientId?: number;
  providerToken?: string;
  outboundToken?: string;
  campaignId?: string;
  campaignToken?: string;
  direction: CallDirection;
  effectiveLimit: number;
};

const ACTIVE_STATUSES = [
  "QUEUED",
  "INITIATING",
  "RINGING",
  "CONNECTED",
  "AI_ACTIVE",
  "HUMAN_HANDOFF",
] as const;

export class AdmissionControlService {
  constructor(private readonly credits = new CreditService()) {}
  private key(scope: string) {
    return `${PREFIX}:${scope}`;
  }

  private async acquire(scope: string, limit: number, token: string) {
    const redis = await connectRedis();
    return (
      Number(
        await redis.eval(
          ACQUIRE_CALL_LEASE,
          1,
          this.key(scope),
          String(limit),
          String(LEASE_TTL_SECONDS),
          token,
        ),
      ) === 1
    );
  }

  private async release(scope: string, token: string) {
    const redis = await connectRedis();
    await redis.eval(RELEASE_CALL_LEASE, 1, this.key(scope), token);
  }

  private async refresh(scope: string, token: string) {
    const redis = await connectRedis();
    return (
      Number(
        await redis.eval(
          REFRESH_CALL_LEASE,
          1,
          this.key(scope),
          String(LEASE_TTL_SECONDS),
          token,
        ),
      ) === 1
    );
  }

  private async enforceOutboundRate(organizationId: string, limitPerSecond: number) {
    const redis = await connectRedis();
    const second = Math.floor(Date.now() / 1000);
    const key = `${PREFIX}:rate:${organizationId}:${second}`;
    const count = Number(await redis.incr(key));
    if (count === 1) await redis.expire(key, 2);
    if (count > limitPerSecond)
      throw new ConflictError("Outbound carrier start rate reached", {
        maxOutboundCps: limitPerSecond,
      });
  }

  async getOrgLimits(organizationId: string) {
    const org = await db.organization.findUnique({
      where: { id: organizationId },
      select: {
        maxConcurrentCalls: true,
        reservedInboundCalls: true,
        maxOutboundCps: true,
        telephonyProvider: true,
        voiceLinkAccount: {
          select: {
            providerClientId: true,
            allocatedChannels: true,
            allocatedCps: true,
            kycComplete: true,
            suspendedAt: true,
          },
        },
      },
    });
    if (!org) throw new ConflictError("Organization not found");
    const account = org.voiceLinkAccount;
    const providerLimit =
      org.telephonyProvider === "voicelink"
        ? (account?.allocatedChannels ?? 0)
        : org.maxConcurrentCalls;
    const effectiveLimit = Math.min(org.maxConcurrentCalls, providerLimit);
    const reservedInboundCalls = Math.min(
      org.reservedInboundCalls,
      Math.max(0, effectiveLimit - 1),
    );
    return {
      organizationLimit: org.maxConcurrentCalls,
      providerLimit,
      effectiveLimit,
      reservedInboundCalls,
      outboundLimit: Math.max(0, effectiveLimit - reservedInboundCalls),
      maxOutboundCps: Math.min(
        org.maxOutboundCps,
        account?.allocatedCps ?? org.maxOutboundCps,
      ),
      providerClientId: account?.providerClientId ?? undefined,
      ready:
        org.telephonyProvider !== "voicelink" ||
        Boolean(
          account?.providerClientId &&
          account.kycComplete &&
          !account.suspendedAt &&
          effectiveLimit > 0,
        ),
    };
  }

  async countActiveCalls(organizationId: string): Promise<number> {
    return db.call.count({
      where: {
        organizationId,
        endedAt: null,
        status: { in: [...ACTIVE_STATUSES] },
      },
    });
  }

  async countCampaignActiveCalls(campaignId: string): Promise<number> {
    return db.call.count({
      where: {
        campaignId,
        endedAt: null,
        status: { in: [...ACTIVE_STATUSES] },
      },
    });
  }

  async admitCall(input: {
    organizationId: string;
    direction: CallDirection;
    campaignId?: string;
    campaignConcurrencyLimit?: number;
  }): Promise<{
    admitted: true;
    active: number;
    remaining: number;
    lease: CallAdmissionLease;
  }> {
    // Check customer funds before acquiring carrier/channel capacity. Existing
    // organizations remain in MONITOR mode until a paid plan or explicit
    // platform grant enables enforcement.
    await this.credits.assertCanStart(input.organizationId, input.direction);
    const limits = await this.getOrgLimits(input.organizationId);
    if (!limits.ready || limits.effectiveLimit < 1)
      throw new ConflictError(
        "Calling capacity is not provisioned for this organization",
        {
          organizationLimit: limits.organizationLimit,
          providerLimit: limits.providerLimit,
        },
      );
    const active = await this.countActiveCalls(input.organizationId);
    if (active >= limits.effectiveLimit)
      throw new ConflictError("Organization concurrent call capacity reached", {
        active,
        organizationLimit: limits.organizationLimit,
        providerLimit: limits.providerLimit,
        effectiveLimit: limits.effectiveLimit,
      });
    if (input.direction === "OUTBOUND")
      await this.enforceOutboundRate(input.organizationId, limits.maxOutboundCps);

    const lease: CallAdmissionLease = {
      organizationToken: randomUUID(),
      direction: input.direction,
      effectiveLimit: limits.effectiveLimit,
      providerClientId: limits.providerClientId,
    };
    const acquired: Array<[string, string]> = [];
    const reserve = async (scope: string, limit: number, token: string) => {
      if (limit < 1 || !(await this.acquire(scope, limit, token))) {
        for (const [heldScope, heldToken] of acquired.reverse())
          await this.release(heldScope, heldToken);
        throw new ConflictError("Calling capacity is currently in use", {
          effectiveLimit: limits.effectiveLimit,
          direction: input.direction,
        });
      }
      acquired.push([scope, token]);
    };

    await reserve(
      `organization:${input.organizationId}`,
      limits.effectiveLimit,
      lease.organizationToken,
    );
    if (limits.providerClientId) {
      lease.providerToken = randomUUID();
      await reserve(
        `provider-client:${limits.providerClientId}`,
        limits.providerLimit,
        lease.providerToken,
      );
    }
    if (input.direction === "OUTBOUND") {
      lease.outboundToken = randomUUID();
      await reserve(
        `outbound:${input.organizationId}`,
        limits.outboundLimit,
        lease.outboundToken,
      );
    }
    if (input.campaignId && input.campaignConcurrencyLimit != null) {
      lease.campaignId = input.campaignId;
      lease.campaignToken = randomUUID();
      await reserve(
        `campaign:${input.campaignId}`,
        Math.min(input.campaignConcurrencyLimit, limits.outboundLimit),
        lease.campaignToken,
      );
    }
    return {
      admitted: true,
      active,
      remaining: Math.max(0, limits.effectiveLimit - active - 1),
      lease,
    };
  }

  private leaseScopes(organizationId: string, lease: CallAdmissionLease) {
    return [
      ...(lease.campaignId && lease.campaignToken
        ? [[`campaign:${lease.campaignId}`, lease.campaignToken] as const]
        : []),
      ...(lease.outboundToken
        ? [[`outbound:${organizationId}`, lease.outboundToken] as const]
        : []),
      ...(lease.providerClientId && lease.providerToken
        ? [
            [
              `provider-client:${lease.providerClientId}`,
              lease.providerToken,
            ] as const,
          ]
        : []),
      [`organization:${organizationId}`, lease.organizationToken] as const,
    ];
  }

  private readLease(metadata: unknown): CallAdmissionLease | null {
    const root =
      metadata && typeof metadata === "object"
        ? (metadata as { admission?: CallAdmissionLease })
        : {};
    return root.admission?.organizationToken ? root.admission : null;
  }

  async refreshCallLease(
    organizationId: string,
    metadata: unknown,
  ): Promise<boolean> {
    const lease = this.readLease(metadata);
    if (!lease) return false;
    const refreshed = await Promise.all(
      this.leaseScopes(organizationId, lease).map(([scope, token]) =>
        this.refresh(scope, token),
      ),
    );
    return refreshed.every(Boolean);
  }

  async releaseCallLease(
    organizationId: string,
    metadata: unknown,
  ): Promise<void> {
    const lease = this.readLease(metadata);
    if (!lease) return;
    try {
      await Promise.all(
        this.leaseScopes(organizationId, lease).map(([scope, token]) =>
          this.release(scope, token),
        ),
      );
    } catch (error) {
      logger.warn("call_admission_release_failed", {
        organization_id: organizationId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async activeLeases(organizationId: string): Promise<number> {
    const redis = await connectRedis();
    return Number(
      await redis.eval(
        COUNT_CALL_LEASES,
        1,
        this.key(`organization:${organizationId}`),
      ),
    );
  }

  async canStartCampaign(organizationId: string): Promise<boolean> {
    const limits = await this.getOrgLimits(organizationId);
    return (
      limits.ready &&
      limits.outboundLimit > 0 &&
      (await this.countActiveCalls(organizationId)) < limits.outboundLimit
    );
  }
}
