CREATE TYPE "TelephonyProvisioningStatus" AS ENUM (
  'NOT_REQUESTED',
  'PENDING',
  'APPLYING',
  'ACTIVE',
  'ACTION_REQUIRED',
  'FAILED',
  'SUSPENDED'
);

ALTER TABLE "VoiceLinkAccount"
  ADD COLUMN "desiredChannels" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "provisioningStatus" "TelephonyProvisioningStatus" NOT NULL DEFAULT 'NOT_REQUESTED',
  ADD COLUMN "provisioningError" TEXT,
  ADD COLUMN "provisioningVersion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "provisionedAt" TIMESTAMP(3);

ALTER TABLE "OrganizationSubscription"
  ADD COLUMN "channelEntitlement" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "provisioningStatus" "TelephonyProvisioningStatus" NOT NULL DEFAULT 'NOT_REQUESTED',
  ADD COLUMN "provisioningError" TEXT,
  ADD COLUMN "provisionedAt" TIMESTAMP(3);

CREATE TABLE "VoiceLinkChannelAllocation" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "subscriptionId" UUID,
  "operationKey" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "requestedChannels" INTEGER NOT NULL,
  "previousChannels" INTEGER NOT NULL,
  "appliedChannels" INTEGER,
  "providerPurchaseId" INTEGER,
  "providerSnapshot" JSONB NOT NULL DEFAULT '{}',
  "status" "TelephonyProvisioningStatus" NOT NULL DEFAULT 'PENDING',
  "errorCode" TEXT,
  "errorMessage" TEXT,
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "appliedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VoiceLinkChannelAllocation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VoiceLinkWalletLedger" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "actorUserId" UUID,
  "operationKey" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "previousBalance" DECIMAL(18,2),
  "resultingBalance" DECIMAL(18,2),
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "reason" TEXT NOT NULL,
  "providerReference" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "VoiceLinkWalletLedger_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VoiceLinkReconciliation" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "expected" JSONB NOT NULL DEFAULT '{}',
  "actual" JSONB NOT NULL DEFAULT '{}',
  "differences" JSONB NOT NULL DEFAULT '[]',
  "errorMessage" TEXT,
  "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "repairedAt" TIMESTAMP(3),
  CONSTRAINT "VoiceLinkReconciliation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "VoiceLinkChannelAllocation_organizationId_operationKey_key"
  ON "VoiceLinkChannelAllocation"("organizationId", "operationKey");
CREATE INDEX "VoiceLinkChannelAllocation_organizationId_requestedAt_idx"
  ON "VoiceLinkChannelAllocation"("organizationId", "requestedAt");
CREATE INDEX "VoiceLinkChannelAllocation_status_requestedAt_idx"
  ON "VoiceLinkChannelAllocation"("status", "requestedAt");
CREATE INDEX "VoiceLinkChannelAllocation_providerPurchaseId_idx"
  ON "VoiceLinkChannelAllocation"("providerPurchaseId");

CREATE UNIQUE INDEX "VoiceLinkWalletLedger_organizationId_operationKey_key"
  ON "VoiceLinkWalletLedger"("organizationId", "operationKey");
CREATE INDEX "VoiceLinkWalletLedger_organizationId_createdAt_idx"
  ON "VoiceLinkWalletLedger"("organizationId", "createdAt");
CREATE INDEX "VoiceLinkWalletLedger_status_createdAt_idx"
  ON "VoiceLinkWalletLedger"("status", "createdAt");

CREATE INDEX "VoiceLinkReconciliation_organizationId_checkedAt_idx"
  ON "VoiceLinkReconciliation"("organizationId", "checkedAt");
CREATE INDEX "VoiceLinkReconciliation_status_checkedAt_idx"
  ON "VoiceLinkReconciliation"("status", "checkedAt");

ALTER TABLE "VoiceLinkChannelAllocation"
  ADD CONSTRAINT "VoiceLinkChannelAllocation_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VoiceLinkChannelAllocation"
  ADD CONSTRAINT "VoiceLinkChannelAllocation_subscriptionId_fkey"
  FOREIGN KEY ("subscriptionId") REFERENCES "OrganizationSubscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "VoiceLinkWalletLedger"
  ADD CONSTRAINT "VoiceLinkWalletLedger_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VoiceLinkWalletLedger"
  ADD CONSTRAINT "VoiceLinkWalletLedger_actorUserId_fkey"
  FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "VoiceLinkReconciliation"
  ADD CONSTRAINT "VoiceLinkReconciliation_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
