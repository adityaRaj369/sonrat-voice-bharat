ALTER TABLE "Campaign"
  ALTER COLUMN "maxAttempts" SET DEFAULT 1,
  ALTER COLUMN "concurrencyLimit" SET DEFAULT 1,
  ALTER COLUMN "callTimeoutSeconds" SET DEFAULT 600;
