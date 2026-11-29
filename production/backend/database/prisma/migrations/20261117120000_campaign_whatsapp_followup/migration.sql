ALTER TABLE "Campaign"
  ADD COLUMN "whatsappFollowUpEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "whatsappFollowUpMessage" TEXT,
  ADD COLUMN "whatsappProductIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "whatsappIncludeProductImages" BOOLEAN NOT NULL DEFAULT true;
