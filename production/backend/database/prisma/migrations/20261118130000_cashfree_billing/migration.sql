ALTER TABLE "OrganizationSubscription"
  ADD COLUMN "provider" TEXT,
  ADD COLUMN "providerPlanId" TEXT,
  ADD COLUMN "providerCustomerId" TEXT,
  ADD COLUMN "providerSubscriptionId" TEXT,
  ADD COLUMN "billingInterval" TEXT NOT NULL DEFAULT 'MONTH',
  ADD COLUMN "billingIntervalCount" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "maxBillingCycles" INTEGER NOT NULL DEFAULT 120,
  ADD COLUMN "billingContactPhone" TEXT;

CREATE UNIQUE INDEX "OrganizationSubscription_providerSubscriptionId_key"
  ON "OrganizationSubscription"("providerSubscriptionId");

ALTER TABLE "PlatformPayment"
  ADD COLUMN "provider" TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN "providerOrderId" TEXT,
  ADD COLUMN "providerPaymentId" TEXT,
  ADD COLUMN "providerEventId" TEXT,
  ADD COLUMN "metadata" JSONB NOT NULL DEFAULT '{}';

CREATE UNIQUE INDEX "PlatformPayment_provider_providerPaymentId_key"
  ON "PlatformPayment"("provider", "providerPaymentId");
CREATE UNIQUE INDEX "PlatformPayment_provider_providerEventId_key"
  ON "PlatformPayment"("provider", "providerEventId");
