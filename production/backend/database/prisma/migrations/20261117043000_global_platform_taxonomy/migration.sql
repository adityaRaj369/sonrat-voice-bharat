-- Taxonomy is a platform-owned global configuration. Organization users read
-- the platform catalog; only platform administrators may modify it.
DO $$
DECLARE
  platform_org_id UUID;
BEGIN
  SELECT "id" INTO platform_org_id
  FROM "Organization"
  WHERE "slug" = 'sonrat-platform'
  LIMIT 1;

  IF platform_org_id IS NOT NULL THEN
    -- Preserve organization-created modules that do not yet exist globally.
    INSERT INTO "TaxonomyCatalog" (
      "id", "organizationId", "title", "description", "catalogKey",
      "internalId", "createdAt", "updatedAt"
    )
    SELECT
      gen_random_uuid(), platform_org_id, source."title", source."description",
      source."catalogKey", source."internalId", NOW(), NOW()
    FROM (
      SELECT DISTINCT ON ("catalogKey")
        "title", "description", "catalogKey", "internalId"
      FROM "TaxonomyCatalog"
      WHERE "organizationId" <> platform_org_id
      ORDER BY "catalogKey", "updatedAt" DESC
    ) AS source
    WHERE NOT EXISTS (
      SELECT 1
      FROM "TaxonomyCatalog" AS target
      WHERE target."organizationId" = platform_org_id
        AND target."catalogKey" = source."catalogKey"
    );

    -- Preserve unique fields and values by mapping each source module to its
    -- platform module. Platform-owned values win when the same key exists.
    INSERT INTO "TaxonomyTerm" (
      "id", "organizationId", "catalogId", "label", "description", "key",
      "pairs", "createdAt", "updatedAt"
    )
    SELECT DISTINCT ON (target_catalog."id", source_term."key")
      gen_random_uuid(), platform_org_id, target_catalog."id",
      source_term."label", source_term."description", source_term."key",
      source_term."pairs", NOW(), NOW()
    FROM "TaxonomyTerm" AS source_term
    JOIN "TaxonomyCatalog" AS source_catalog
      ON source_catalog."id" = source_term."catalogId"
    JOIN "TaxonomyCatalog" AS target_catalog
      ON target_catalog."organizationId" = platform_org_id
     AND target_catalog."catalogKey" = source_catalog."catalogKey"
    WHERE source_term."organizationId" <> platform_org_id
      AND NOT EXISTS (
        SELECT 1
        FROM "TaxonomyTerm" AS target_term
        WHERE target_term."catalogId" = target_catalog."id"
          AND target_term."key" IS NOT DISTINCT FROM source_term."key"
      )
    ORDER BY target_catalog."id", source_term."key", source_term."updatedAt" DESC;

    DELETE FROM "TaxonomyCatalog"
    WHERE "organizationId" <> platform_org_id;
  END IF;
END $$;
