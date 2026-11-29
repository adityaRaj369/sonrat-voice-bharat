-- Ensure the Sonrat platform administrator can open the company workspace
-- that contains the seeded/demo tenant data.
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
