CREATE TABLE IF NOT EXISTS "TaxonomyCatalog" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "catalogKey" TEXT NOT NULL,
  "internalId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TaxonomyCatalog_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TaxonomyCatalog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "TaxonomyCatalog_organizationId_catalogKey_key" ON "TaxonomyCatalog"("organizationId", "catalogKey");
CREATE INDEX IF NOT EXISTS "TaxonomyCatalog_organizationId_title_idx" ON "TaxonomyCatalog"("organizationId", "title");

CREATE TABLE IF NOT EXISTS "TaxonomyTerm" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "catalogId" UUID NOT NULL,
  "label" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "key" TEXT,
  "pairs" JSONB NOT NULL DEFAULT '[]',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TaxonomyTerm_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TaxonomyTerm_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "TaxonomyTerm_catalogId_fkey" FOREIGN KEY ("catalogId") REFERENCES "TaxonomyCatalog"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "TaxonomyTerm_catalogId_key_key" ON "TaxonomyTerm"("catalogId", "key");
CREATE INDEX IF NOT EXISTS "TaxonomyTerm_organizationId_catalogId_idx" ON "TaxonomyTerm"("organizationId", "catalogId");
