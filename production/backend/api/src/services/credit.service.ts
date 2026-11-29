import { db, Prisma, type CallDirection } from "@sonrat/database";
import { ConflictError, NotFoundError, ValidationError } from "@sonrat/shared";
import { logger } from "../lib/logger.js";

const RATE_KEY = "VOICE_STANDARD";
const INITIAL_RESERVATION_SECONDS = 120;
const METER_BUFFER_SECONDS = 60;
const RESERVATION_TTL_MS = 2 * 60 * 60 * 1000;

export const CREDIT_TOP_UPS = [
  { key: "TOPUP_500", amountMinor: 50_000, credits: 5_000n },
  { key: "TOPUP_1000", amountMinor: 100_000, credits: 10_000n },
  { key: "TOPUP_5000", amountMinor: 500_000, credits: 50_000n },
  { key: "TOPUP_10000", amountMinor: 1_000_000, credits: 100_000n },
  { key: "TOPUP_25000", amountMinor: 2_500_000, credits: 250_000n },
] as const;

type Tx = Prisma.TransactionClient;

function asNumberString(value: bigint) {
  return value.toString();
}

export function calculateRatedCredits(seconds: number, perMinute: bigint) {
  if (seconds <= 0) return 0n;
  return (BigInt(Math.ceil(seconds)) * perMinute + 59n) / 60n;
}

function rateForDirection(
  direction: CallDirection,
  rate: { inboundCreditsPerMinute: bigint; outboundCreditsPerMinute: bigint },
) {
  return direction === "INBOUND"
    ? rate.inboundCreditsPerMinute
    : rate.outboundCreditsPerMinute;
}

export class CreditService {
  private async lockAccount(tx: Tx, organizationId: string) {
    await tx.creditAccount.upsert({
      where: { organizationId },
      create: { organizationId },
      update: {},
    });
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "CreditAccount" WHERE "organizationId" = ${organizationId}::uuid FOR UPDATE`,
    );
    return tx.creditAccount.findUniqueOrThrow({ where: { organizationId } });
  }

  private async activeRate(tx: Tx) {
    const rate = await tx.rateCardVersion.findFirst({
      where: {
        rateKey: RATE_KEY,
        active: true,
        effectiveFrom: { lte: new Date() },
        OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: new Date() } }],
      },
      orderBy: [{ version: "desc" }],
    });
    if (!rate)
      throw new ConflictError("No active voice credit rate is configured");
    return rate;
  }

  async plans() {
    const [plans, rate] = await Promise.all([
      db.planVersion.findMany({
        where: { active: true, effectiveFrom: { lte: new Date() } },
        orderBy: { monthlyPriceMinor: "asc" },
      }),
      db.rateCardVersion.findFirst({
        where: { rateKey: RATE_KEY, active: true },
        orderBy: { version: "desc" },
      }),
    ]);
    return {
      creditsPerRupee: 10,
      plans: plans.map((plan) => ({
        ...plan,
        includedCredits: asNumberString(plan.includedCredits),
      })),
      topUps: CREDIT_TOP_UPS.map((pack) => ({
        ...pack,
        credits: asNumberString(pack.credits),
      })),
      rate: rate
        ? {
            key: rate.rateKey,
            version: rate.version,
            inboundCreditsPerMinute: asNumberString(
              rate.inboundCreditsPerMinute,
            ),
            outboundCreditsPerMinute: asNumberString(
              rate.outboundCreditsPerMinute,
            ),
          }
        : null,
    };
  }

  async summary(organizationId: string) {
    const [account, subscription, ledger] = await Promise.all([
      db.creditAccount.findUnique({ where: { organizationId } }),
      db.organizationSubscription.findUnique({ where: { organizationId } }),
      db.creditLedgerEntry.findMany({
        where: { organizationId },
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
    ]);
    return {
      account: account
        ? {
            ...account,
            availableCredits: asNumberString(account.availableCredits),
            reservedCredits: asNumberString(account.reservedCredits),
            lifetimeGranted: asNumberString(account.lifetimeGranted),
            lifetimeConsumed: asNumberString(account.lifetimeConsumed),
            lowBalanceThreshold: asNumberString(account.lowBalanceThreshold),
          }
        : null,
      subscription,
      ledger: ledger.map((entry) => ({
        ...entry,
        credits: asNumberString(entry.credits),
        availableAfter: asNumberString(entry.availableAfter),
        reservedAfter: asNumberString(entry.reservedAfter),
      })),
    };
  }

  async grant(input: {
    organizationId: string;
    credits: bigint;
    source: string;
    sourceReference: string;
    idempotencyKey: string;
    actorUserId?: string;
    description?: string;
    expiresAt?: Date;
    enforcementMode?: "MONITOR" | "ENFORCE";
    metadata?: Prisma.InputJsonValue;
  }) {
    if (input.credits <= 0n)
      throw new ValidationError("Credits must be positive");
    return db.$transaction(
      async (tx) => {
        const duplicate = await tx.creditLedgerEntry.findUnique({
          where: {
            organizationId_idempotencyKey: {
              organizationId: input.organizationId,
              idempotencyKey: input.idempotencyKey,
            },
          },
        });
        if (duplicate) return this.summary(input.organizationId);

        const account = await this.lockAccount(tx, input.organizationId);
        const lot = await tx.creditLot.create({
          data: {
            organizationId: input.organizationId,
            creditAccountId: account.id,
            source: input.source,
            sourceReference: input.sourceReference,
            initialCredits: input.credits,
            remainingCredits: input.credits,
            expiresAt: input.expiresAt,
            metadata: input.metadata ?? {},
          },
        });
        const updated = await tx.creditAccount.update({
          where: { id: account.id },
          data: {
            availableCredits: { increment: input.credits },
            lifetimeGranted: { increment: input.credits },
            ...(input.enforcementMode
              ? { enforcementMode: input.enforcementMode }
              : {}),
          },
        });
        await tx.creditLedgerEntry.create({
          data: {
            organizationId: input.organizationId,
            creditAccountId: account.id,
            creditLotId: lot.id,
            kind: "GRANT",
            credits: input.credits,
            availableAfter: updated.availableCredits,
            reservedAfter: updated.reservedCredits,
            idempotencyKey: input.idempotencyKey,
            actorUserId: input.actorUserId,
            description: input.description,
            metadata: input.metadata ?? {},
          },
        });
        return {
          availableCredits: updated.availableCredits,
          reservedCredits: updated.reservedCredits,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async assertCanStart(organizationId: string, direction: CallDirection) {
    const account = await db.creditAccount.findUnique({
      where: { organizationId },
    });
    if (!account || account.enforcementMode !== "ENFORCE") return;
    const rate = await db.rateCardVersion.findFirst({
      where: { rateKey: RATE_KEY, active: true },
      orderBy: { version: "desc" },
    });
    if (!rate) throw new ConflictError("Voice credit rates are unavailable");
    const required = calculateRatedCredits(
      INITIAL_RESERVATION_SECONDS,
      rateForDirection(direction, rate),
    );
    if (account.availableCredits < required)
      throw new ConflictError("Insufficient call credits", {
        requiredCredits: required.toString(),
        availableCredits: account.availableCredits.toString(),
      });
  }

  async meterCall(callId: string, elapsedSeconds: number) {
    const call = await db.call.findUnique({ where: { id: callId } });
    if (!call) throw new NotFoundError("Call");
    if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < 0)
      throw new ValidationError("Elapsed seconds must be non-negative");

    return db.$transaction(
      async (tx) => {
        const account = await tx.creditAccount.findUnique({
          where: { organizationId: call.organizationId },
        });
        if (!account || account.enforcementMode !== "ENFORCE")
          return { enforced: false, continueCall: true };
        await tx.$queryRaw(
          Prisma.sql`SELECT "id" FROM "CreditAccount" WHERE "id" = ${account.id}::uuid FOR UPDATE`,
        );
        const locked = await tx.creditAccount.findUniqueOrThrow({
          where: { id: account.id },
        });
        const final = await tx.ratedUsage.findUnique({ where: { callId } });
        if (final)
          return { enforced: true, continueCall: false, finalized: true };

        const existing = await tx.creditReservation.findUnique({
          where: { callId },
        });
        const rate = existing
          ? await tx.rateCardVersion.findUniqueOrThrow({
              where: {
                rateKey_version: {
                  rateKey: existing.rateCardKey,
                  version: existing.rateCardVersion,
                },
              },
            })
          : await this.activeRate(tx);
        const targetSeconds = Math.max(
          INITIAL_RESERVATION_SECONDS,
          Math.ceil(elapsedSeconds) + METER_BUFFER_SECONDS,
        );
        const target = calculateRatedCredits(
          targetSeconds,
          rateForDirection(call.direction, rate),
        );
        const current = existing?.reservedCredits ?? 0n;
        const delta = target > current ? target - current : 0n;
        if (delta > locked.availableCredits)
          return {
            enforced: true,
            continueCall: false,
            reason: "INSUFFICIENT_CREDITS",
            availableCredits: locked.availableCredits.toString(),
          };

        const reservation = existing
          ? await tx.creditReservation.update({
              where: { id: existing.id },
              data: {
                reservedCredits: target,
                meteredSeconds: Math.max(
                  existing.meteredSeconds,
                  Math.ceil(elapsedSeconds),
                ),
                expiresAt: new Date(Date.now() + RESERVATION_TTL_MS),
              },
            })
          : await tx.creditReservation.create({
              data: {
                organizationId: call.organizationId,
                creditAccountId: locked.id,
                callId,
                rateCardKey: rate.rateKey,
                rateCardVersion: rate.version,
                direction: call.direction,
                reservedCredits: target,
                meteredSeconds: Math.ceil(elapsedSeconds),
                expiresAt: new Date(Date.now() + RESERVATION_TTL_MS),
              },
            });
        if (delta > 0n) {
          const updated = await tx.creditAccount.update({
            where: { id: locked.id },
            data: {
              availableCredits: { decrement: delta },
              reservedCredits: { increment: delta },
            },
          });
          await tx.creditLedgerEntry.create({
            data: {
              organizationId: call.organizationId,
              creditAccountId: locked.id,
              callId,
              reservationId: reservation.id,
              kind: "RESERVE",
              credits: -delta,
              availableAfter: updated.availableCredits,
              reservedAfter: updated.reservedCredits,
              idempotencyKey: `call:${callId}:reserve:${target}`,
              description: "Reserved voice-call credits",
              metadata: {
                elapsedSeconds: Math.ceil(elapsedSeconds),
                targetSeconds,
              },
            },
          });
          return {
            enforced: true,
            continueCall: true,
            availableCredits: updated.availableCredits.toString(),
            reservedCredits: updated.reservedCredits.toString(),
          };
        }
        return {
          enforced: true,
          continueCall: true,
          availableCredits: locked.availableCredits.toString(),
          reservedCredits: locked.reservedCredits.toString(),
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        // Voice bootstrap runs against an external PostgreSQL service. The
        // Prisma default interactive-transaction timeout (5s) can close the
        // transaction while a concurrent settlement briefly holds the credit
        // account lock, which previously made the whole media session return
        // HTTP 500 before the agent could speak.
        maxWait: 10_000,
        timeout: 30_000,
      },
    );
  }

  async settleCall(callId: string, overrideSeconds?: number) {
    const call = await db.call.findUnique({
      where: { id: callId },
      include: { voiceLinkCharge: true },
    });
    if (!call) throw new NotFoundError("Call");
    const seconds = Math.max(
      0,
      Math.ceil(
        overrideSeconds ??
          call.durationSeconds ??
          (call.connectedAt && call.endedAt
            ? (call.endedAt.getTime() - call.connectedAt.getTime()) / 1000
            : 0),
      ),
    );

    return db.$transaction(
      async (tx) => {
        const already = await tx.ratedUsage.findUnique({ where: { callId } });
        if (already)
          return {
            finalized: true,
            creditsCharged: already.creditsCharged.toString(),
          };
        const account = await tx.creditAccount.findUnique({
          where: { organizationId: call.organizationId },
        });
        if (!account || account.enforcementMode !== "ENFORCE")
          return { finalized: false, enforced: false };
        await tx.$queryRaw(
          Prisma.sql`SELECT "id" FROM "CreditAccount" WHERE "id" = ${account.id}::uuid FOR UPDATE`,
        );
        const locked = await tx.creditAccount.findUniqueOrThrow({
          where: { id: account.id },
        });
        const reservation = await tx.creditReservation.findUnique({
          where: { callId },
        });
        const rate = reservation
          ? await tx.rateCardVersion.findUniqueOrThrow({
              where: {
                rateKey_version: {
                  rateKey: reservation.rateCardKey,
                  version: reservation.rateCardVersion,
                },
              },
            })
          : await this.activeRate(tx);
        const requestedCharge = calculateRatedCredits(
          seconds,
          rateForDirection(call.direction, rate),
        );
        const reserved = reservation?.reservedCredits ?? 0n;
        const funds = reserved + locked.availableCredits;
        const charged = requestedCharge > funds ? funds : requestedCharge;
        const nextAvailable = locked.availableCredits + reserved - charged;
        const nextReserved = locked.reservedCredits - reserved;

        let remaining = charged;
        const lots = await tx.creditLot.findMany({
          where: {
            organizationId: call.organizationId,
            status: "ACTIVE",
            remainingCredits: { gt: 0 },
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          },
          orderBy: [{ expiresAt: "asc" }, { createdAt: "asc" }],
        });
        for (const lot of lots) {
          if (remaining <= 0n) break;
          const use =
            lot.remainingCredits < remaining ? lot.remainingCredits : remaining;
          const left = lot.remainingCredits - use;
          await tx.creditLot.update({
            where: { id: lot.id },
            data: {
              remainingCredits: left,
              status: left === 0n ? "CONSUMED" : "ACTIVE",
            },
          });
          remaining -= use;
        }

        const updated = await tx.creditAccount.update({
          where: { id: locked.id },
          data: {
            availableCredits: nextAvailable,
            reservedCredits: nextReserved,
            lifetimeConsumed: { increment: charged },
          },
        });
        if (reservation) {
          await tx.creditReservation.update({
            where: { id: reservation.id },
            data: { status: "CAPTURED", meteredSeconds: seconds },
          });
        }
        await tx.ratedUsage.create({
          data: {
            organizationId: call.organizationId,
            callId,
            rateCardKey: rate.rateKey,
            rateCardVersion: rate.version,
            direction: call.direction,
            connectedSeconds: seconds,
            creditsCharged: charged,
            providerCostMinor: call.voiceLinkCharge
              ? Math.round(Number(call.voiceLinkCharge.amount) * 100)
              : null,
            metadata: {
              requestedCredits: requestedCharge.toString(),
              underfundedCredits: (requestedCharge - charged).toString(),
            },
          },
        });
        await tx.creditLedgerEntry.create({
          data: {
            organizationId: call.organizationId,
            creditAccountId: locked.id,
            callId,
            reservationId: reservation?.id,
            kind: "CAPTURE",
            credits: reserved - charged,
            availableAfter: updated.availableCredits,
            reservedAfter: updated.reservedCredits,
            idempotencyKey: `call:${callId}:capture`,
            description: "Final voice-call credit charge",
            metadata: {
              seconds,
              charged: charged.toString(),
              reserved: reserved.toString(),
            },
          },
        });
        await tx.usageRecord.create({
          data: {
            organizationId: call.organizationId,
            callId,
            campaignId: call.campaignId,
            agentId: call.agentId,
            metric: "voice_credits",
            quantity: new Prisma.Decimal(charged.toString()),
            unit: "credits",
            metadata: {
              rateKey: rate.rateKey,
              rateVersion: rate.version,
              seconds,
            },
          },
        });
        if (requestedCharge > charged)
          logger.error("credit_settlement_underfunded", {
            organization_id: call.organizationId,
            call_id: callId,
            requested_credits: requestedCharge.toString(),
            charged_credits: charged.toString(),
          });
        return {
          finalized: true,
          creditsCharged: charged.toString(),
          availableCredits: updated.availableCredits.toString(),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async releaseExpiredReservations(limit = 100) {
    const expired = await db.creditReservation.findMany({
      where: { status: "ACTIVE", expiresAt: { lt: new Date() } },
      select: { callId: true },
      take: limit,
    });
    const results = await Promise.allSettled(
      expired.map(({ callId }) => this.settleCall(callId)),
    );
    return {
      checked: expired.length,
      failed: results.filter((result) => result.status === "rejected").length,
    };
  }
}
