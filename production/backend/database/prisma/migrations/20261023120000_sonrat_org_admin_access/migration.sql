-- Rename the seeded company organization without changing its UUID or any tenant data.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Organization" WHERE slug = 'demo-org')
     AND NOT EXISTS (SELECT 1 FROM "Organization" WHERE slug = 'sonrat-org') THEN
    UPDATE "Organization"
    SET slug = 'sonrat-org', name = 'Sonrat Organization'
    WHERE slug = 'demo-org';
  END IF;
END $$;

-- Give the Sonrat platform administrator access to the company workspace as its owner.
INSERT INTO "OrganizationMember" (
  "id",
  "organizationId",
  "userId",
  "role",
  "roleIds",
  "isApproved",
  "isBlocked",
  "createdAt",
  "updatedAt"
)
SELECT
  gen_random_uuid(),
  organization.id,
  "User".id,
  'OWNER',
  ARRAY['OWNER'],
  true,
  false,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Organization" organization
CROSS JOIN "User"
WHERE organization.slug = 'sonrat-org'
  AND "User".email = 'aditya.raj@sonrat.com'
ON CONFLICT ("organizationId", "userId") DO UPDATE
SET
  "role" = 'OWNER',
  "roleIds" = ARRAY['OWNER'],
  "isApproved" = true,
  "isBlocked" = false,
  "updatedAt" = CURRENT_TIMESTAMP;
