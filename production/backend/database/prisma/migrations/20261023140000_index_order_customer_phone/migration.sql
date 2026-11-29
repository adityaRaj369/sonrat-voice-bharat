ALTER TABLE "CompanyOrder" ADD COLUMN "customerPhoneDigits" TEXT;

UPDATE "CompanyOrder"
SET "customerPhoneDigits" = RIGHT(regexp_replace("customerPhone", '[^0-9]', '', 'g'), 10)
WHERE "customerPhone" IS NOT NULL
  AND regexp_replace("customerPhone", '[^0-9]', '', 'g') <> '';

CREATE INDEX "CompanyOrder_organizationId_customerPhoneDigits_createdAt_idx"
ON "CompanyOrder"("organizationId", "customerPhoneDigits", "createdAt");
