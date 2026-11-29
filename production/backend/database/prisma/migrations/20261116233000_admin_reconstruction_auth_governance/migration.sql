ALTER TABLE "Organization"
  ADD COLUMN IF NOT EXISTS "bannedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "banReason" TEXT;

ALTER TABLE "AuthToken"
  ADD COLUMN IF NOT EXISTS "attempts" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "UserLegalAcceptance" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "document" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  CONSTRAINT "UserLegalAcceptance_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "UserLegalAcceptance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "UserLegalAcceptance_userId_document_version_key"
  ON "UserLegalAcceptance"("userId", "document", "version");
CREATE INDEX IF NOT EXISTS "UserLegalAcceptance_document_version_acceptedAt_idx"
  ON "UserLegalAcceptance"("document", "version", "acceptedAt");
