-- Additive only. Does not modify existing organisations, numbers, calls or credentials.
CREATE TABLE "VoiceLinkAccount" (
  "id" UUID NOT NULL, "organizationId" UUID NOT NULL,
  "providerClientId" INTEGER, "providerUsername" TEXT,
  "state" TEXT NOT NULL DEFAULT 'NOT_STARTED', "kycComplete" BOOLEAN NOT NULL DEFAULT false,
  "kycProgress" JSONB NOT NULL DEFAULT '{}', "complianceVersion" TEXT,
  "complianceAcceptedAt" TIMESTAMP(3), "complianceAcceptedBy" UUID,
  "suspendedAt" TIMESTAMP(3), "suspendedReason" TEXT,
  "balance" DECIMAL(18,2), "currency" TEXT NOT NULL DEFAULT 'INR',
  "lastSyncedAt" TIMESTAMP(3), "balanceSyncedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "VoiceLinkAccount_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VoiceLinkAccount_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "VoiceLinkAccount_complianceAcceptedBy_fkey" FOREIGN KEY ("complianceAcceptedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "VoiceLinkAccount_organizationId_key" ON "VoiceLinkAccount"("organizationId");
CREATE UNIQUE INDEX "VoiceLinkAccount_providerClientId_key" ON "VoiceLinkAccount"("providerClientId");
CREATE TABLE "VoiceLinkOperation" (
  "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "key" TEXT NOT NULL, "kind" TEXT NOT NULL,
  "state" TEXT NOT NULL DEFAULT 'PENDING', "result" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VoiceLinkOperation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VoiceLinkOperation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "VoiceLinkOperation_organizationId_key_key" ON "VoiceLinkOperation"("organizationId", "key");
CREATE INDEX "VoiceLinkOperation_state_createdAt_idx" ON "VoiceLinkOperation"("state", "createdAt");
CREATE TABLE "VoiceLinkCharge" (
  "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "callId" UUID NOT NULL,
  "providerCallId" TEXT NOT NULL, "amount" DECIMAL(18,6) NOT NULL, "currency" TEXT NOT NULL DEFAULT 'INR',
  "talkSeconds" INTEGER NOT NULL, "finalizedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VoiceLinkCharge_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VoiceLinkCharge_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "VoiceLinkCharge_callId_key" ON "VoiceLinkCharge"("callId");
CREATE INDEX "VoiceLinkCharge_organizationId_finalizedAt_idx" ON "VoiceLinkCharge"("organizationId", "finalizedAt");
