-- Move the seeded demo workspace from the old sonrat.ai domain to the live sonrat.com domain.
-- The guards make this safe to run against databases that were already partially updated.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "User" WHERE email = 'demo@sonrat.ai')
     AND NOT EXISTS (SELECT 1 FROM "User" WHERE email = 'demo@sonrat.com') THEN
    UPDATE "User" SET email = 'demo@sonrat.com' WHERE email = 'demo@sonrat.ai';
  END IF;

  IF EXISTS (SELECT 1 FROM "User" WHERE email = 'admin@sonrat.ai')
     AND NOT EXISTS (SELECT 1 FROM "User" WHERE email = 'aditya.raj@sonrat.com') THEN
    UPDATE "User"
    SET email = 'aditya.raj@sonrat.com', name = 'Aditya Raj', "platformRole" = 'SUPER_ADMIN'
    WHERE email = 'admin@sonrat.ai';
  END IF;
END $$;

UPDATE "UserIdentity"
SET email = 'demo@sonrat.com', "providerUserId" = 'demo@sonrat.com'
WHERE provider = 'PASSWORD' AND email = 'demo@sonrat.ai';

UPDATE "UserIdentity"
SET email = 'aditya.raj@sonrat.com', "providerUserId" = 'aditya.raj@sonrat.com'
WHERE provider = 'PASSWORD' AND email = 'admin@sonrat.ai';

UPDATE "Organization"
SET "primaryEmailDomain" = 'sonrat.com', "allowedEmailDomains" = ARRAY['sonrat.com']
WHERE slug IN ('sonrat-platform', 'demo-org');
