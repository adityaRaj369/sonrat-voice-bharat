ALTER TABLE "CompanyProduct" ADD COLUMN "imageStorageKey" TEXT;

CREATE INDEX "CompanyProduct_organizationId_imageStorageKey_idx"
ON "CompanyProduct"("organizationId", "imageStorageKey");
