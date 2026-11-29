CREATE TABLE "PlanVersion" (
  "id" UUID NOT NULL,
  "planKey" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "displayName" TEXT NOT NULL,
  "monthlyPriceMinor" INTEGER NOT NULL,
  "includedCredits" BIGINT NOT NULL,
  "channelEntitlement" INTEGER NOT NULL DEFAULT 1,
  "didEntitlement" INTEGER NOT NULL DEFAULT 1,
  "walletTargetMinor" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "effectiveUntil" TIMESTAMP(3),
  "features" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PlanVersion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RateCardVersion" (
  "id" UUID NOT NULL,
  "rateKey" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "inboundCreditsPerMinute" BIGINT NOT NULL,
  "outboundCreditsPerMinute" BIGINT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "effectiveUntil" TIMESTAMP(3),
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RateCardVersion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CreditAccount" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "availableCredits" BIGINT NOT NULL DEFAULT 0,
  "reservedCredits" BIGINT NOT NULL DEFAULT 0,
  "lifetimeGranted" BIGINT NOT NULL DEFAULT 0,
  "lifetimeConsumed" BIGINT NOT NULL DEFAULT 0,
  "lowBalanceThreshold" BIGINT NOT NULL DEFAULT 1000,
  "enforcementMode" TEXT NOT NULL DEFAULT 'MONITOR',
  "autoRechargeEnabled" BOOLEAN NOT NULL DEFAULT false,
  "autoRechargePackKey" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CreditAccount_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CreditLot" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "creditAccountId" UUID NOT NULL,
  "source" TEXT NOT NULL,
  "sourceReference" TEXT NOT NULL,
  "initialCredits" BIGINT NOT NULL,
  "remainingCredits" BIGINT NOT NULL,
  "expiresAt" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CreditLot_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CreditReservation" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "creditAccountId" UUID NOT NULL,
  "callId" UUID NOT NULL,
  "rateCardKey" TEXT NOT NULL,
  "rateCardVersion" INTEGER NOT NULL,
  "direction" "CallDirection" NOT NULL,
  "reservedCredits" BIGINT NOT NULL,
  "meteredSeconds" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CreditReservation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RatedUsage" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "callId" UUID NOT NULL,
  "rateCardKey" TEXT NOT NULL,
  "rateCardVersion" INTEGER NOT NULL,
  "direction" "CallDirection" NOT NULL,
  "connectedSeconds" INTEGER NOT NULL,
  "creditsCharged" BIGINT NOT NULL,
  "providerCostMinor" INTEGER,
  "state" TEXT NOT NULL DEFAULT 'FINAL',
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "ratedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RatedUsage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CreditLedgerEntry" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "creditAccountId" UUID NOT NULL,
  "creditLotId" UUID,
  "callId" UUID,
  "reservationId" UUID,
  "kind" TEXT NOT NULL,
  "credits" BIGINT NOT NULL,
  "availableAfter" BIGINT NOT NULL,
  "reservedAfter" BIGINT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "actorUserId" UUID,
  "description" TEXT,
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CreditLedgerEntry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PlanVersion_planKey_version_key" ON "PlanVersion"("planKey", "version");
CREATE INDEX "PlanVersion_active_effectiveFrom_idx" ON "PlanVersion"("active", "effectiveFrom");
CREATE UNIQUE INDEX "RateCardVersion_rateKey_version_key" ON "RateCardVersion"("rateKey", "version");
CREATE INDEX "RateCardVersion_active_effectiveFrom_idx" ON "RateCardVersion"("active", "effectiveFrom");
CREATE UNIQUE INDEX "CreditAccount_organizationId_key" ON "CreditAccount"("organizationId");
CREATE INDEX "CreditAccount_enforcementMode_availableCredits_idx" ON "CreditAccount"("enforcementMode", "availableCredits");
CREATE UNIQUE INDEX "CreditLot_organizationId_source_sourceReference_key" ON "CreditLot"("organizationId", "source", "sourceReference");
CREATE INDEX "CreditLot_organizationId_status_expiresAt_createdAt_idx" ON "CreditLot"("organizationId", "status", "expiresAt", "createdAt");
CREATE UNIQUE INDEX "CreditReservation_callId_key" ON "CreditReservation"("callId");
CREATE INDEX "CreditReservation_organizationId_status_expiresAt_idx" ON "CreditReservation"("organizationId", "status", "expiresAt");
CREATE UNIQUE INDEX "RatedUsage_callId_key" ON "RatedUsage"("callId");
CREATE INDEX "RatedUsage_organizationId_ratedAt_idx" ON "RatedUsage"("organizationId", "ratedAt");
CREATE UNIQUE INDEX "CreditLedgerEntry_organizationId_idempotencyKey_key" ON "CreditLedgerEntry"("organizationId", "idempotencyKey");
CREATE INDEX "CreditLedgerEntry_organizationId_createdAt_idx" ON "CreditLedgerEntry"("organizationId", "createdAt");
CREATE INDEX "CreditLedgerEntry_callId_idx" ON "CreditLedgerEntry"("callId");
CREATE UNIQUE INDEX "PlatformPayment_provider_providerOrderId_key" ON "PlatformPayment"("provider", "providerOrderId");

ALTER TABLE "CreditAccount" ADD CONSTRAINT "CreditAccount_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditLot" ADD CONSTRAINT "CreditLot_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditLot" ADD CONSTRAINT "CreditLot_creditAccountId_fkey" FOREIGN KEY ("creditAccountId") REFERENCES "CreditAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditReservation" ADD CONSTRAINT "CreditReservation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditReservation" ADD CONSTRAINT "CreditReservation_creditAccountId_fkey" FOREIGN KEY ("creditAccountId") REFERENCES "CreditAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditReservation" ADD CONSTRAINT "CreditReservation_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RatedUsage" ADD CONSTRAINT "RatedUsage_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RatedUsage" ADD CONSTRAINT "RatedUsage_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditLedgerEntry" ADD CONSTRAINT "CreditLedgerEntry_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditLedgerEntry" ADD CONSTRAINT "CreditLedgerEntry_creditAccountId_fkey" FOREIGN KEY ("creditAccountId") REFERENCES "CreditAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditLedgerEntry" ADD CONSTRAINT "CreditLedgerEntry_creditLotId_fkey" FOREIGN KEY ("creditLotId") REFERENCES "CreditLot"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CreditLedgerEntry" ADD CONSTRAINT "CreditLedgerEntry_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CreditLedgerEntry" ADD CONSTRAINT "CreditLedgerEntry_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "CreditReservation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "PlanVersion" ("id", "planKey", "version", "displayName", "monthlyPriceMinor", "includedCredits", "channelEntitlement", "didEntitlement", "walletTargetMinor", "features") VALUES
  ('11111111-1111-4111-8111-111111111111', 'LAUNCH', 1, 'Launch', 299900, 20000, 1, 1, 25000, '{"support":"standard"}'),
  ('22222222-2222-4222-8222-222222222222', 'GROWTH', 1, 'Growth', 999900, 75000, 3, 1, 75000, '{"support":"priority"}'),
  ('33333333-3333-4333-8333-333333333333', 'BUSINESS', 1, 'Business', 2499900, 180000, 10, 2, 200000, '{"support":"priority","analytics":"advanced"}'),
  ('44444444-4444-4444-8444-444444444444', 'ENTERPRISE', 1, 'Enterprise', 0, 0, 1, 1, 0, '{"custom":true}');

INSERT INTO "RateCardVersion" ("id", "rateKey", "version", "inboundCreditsPerMinute", "outboundCreditsPerMinute", "metadata") VALUES
  ('55555555-5555-4555-8555-555555555555', 'VOICE_STANDARD', 1, 65, 70, '{"creditsPerRupee":10,"rounding":"per-second-ceiling"}');
