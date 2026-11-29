-- Carrier capacity is an enforced tenant limit, not merely a UI setting.
ALTER TABLE "Organization"
  ADD COLUMN "callingPlan" TEXT NOT NULL DEFAULT 'STARTER',
  ADD COLUMN "reservedInboundCalls" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "maxOutboundCps" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "VoiceLinkAccount"
  ADD COLUMN "allocatedChannels" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "allocatedCps" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "capacitySyncedAt" TIMESTAMP(3);

ALTER TABLE "Organization"
  ADD CONSTRAINT "Organization_reservedInboundCalls_check"
  CHECK ("reservedInboundCalls" >= 0 AND "reservedInboundCalls" <= "maxConcurrentCalls"),
  ADD CONSTRAINT "Organization_maxOutboundCps_check"
  CHECK ("maxOutboundCps" > 0);

ALTER TABLE "VoiceLinkAccount"
  ADD CONSTRAINT "VoiceLinkAccount_allocatedChannels_check"
  CHECK ("allocatedChannels" >= 0),
  ADD CONSTRAINT "VoiceLinkAccount_allocatedCps_check"
  CHECK ("allocatedCps" > 0);

-- A real carrier DID can belong to only one tenant. This fails closed if old
-- data already contains a cross-tenant duplicate so it can be reconciled
-- rather than silently routing callers to the wrong organisation.
CREATE UNIQUE INDEX "PhoneNumber_provider_e164_key"
  ON "PhoneNumber"("provider", "e164");
