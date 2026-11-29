DO $$ BEGIN
  CREATE TYPE "PlatformRole" AS ENUM ('NONE', 'SUPPORT', 'SUPER_ADMIN');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "AuthProvider" AS ENUM ('PASSWORD', 'GOOGLE');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "Organization"
  ADD COLUMN IF NOT EXISTS "primaryEmailDomain" TEXT,
  ADD COLUMN IF NOT EXISTS "allowedEmailDomains" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "platformRole" "PlatformRole" NOT NULL DEFAULT 'NONE',
  ALTER COLUMN "passwordHash" DROP NOT NULL;

ALTER TABLE "OrganizationMember"
  ADD COLUMN IF NOT EXISTS "roleIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "isBlocked" BOOLEAN NOT NULL DEFAULT false;

UPDATE "OrganizationMember" SET "roleIds" = ARRAY["role"::TEXT] WHERE cardinality("roleIds") = 0;

CREATE TABLE IF NOT EXISTS "UserIdentity" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "provider" "AuthProvider" NOT NULL,
  "providerUserId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "emailVerified" BOOLEAN NOT NULL DEFAULT false,
  "profile" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UserIdentity_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "UserIdentity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "UserIdentity_provider_providerUserId_key" ON "UserIdentity"("provider","providerUserId");
CREATE INDEX IF NOT EXISTS "UserIdentity_userId_idx" ON "UserIdentity"("userId");
CREATE INDEX IF NOT EXISTS "UserIdentity_email_idx" ON "UserIdentity"("email");

CREATE TABLE IF NOT EXISTS "OrganizationRole" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "key" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "isSystem" BOOLEAN NOT NULL DEFAULT false,
  "isAssignable" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OrganizationRole_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OrganizationRole_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "OrganizationRole_organizationId_key_key" ON "OrganizationRole"("organizationId","key");
CREATE INDEX IF NOT EXISTS "OrganizationRole_organizationId_name_idx" ON "OrganizationRole"("organizationId","name");

CREATE TABLE IF NOT EXISTS "OrganizationRolePermission" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "roleId" UUID NOT NULL,
  "permissionKey" TEXT NOT NULL,
  "allowed" BOOLEAN NOT NULL DEFAULT false,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OrganizationRolePermission_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OrganizationRolePermission_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "OrganizationRolePermission_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "OrganizationRole"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "OrganizationRolePermission_roleId_permissionKey_key" ON "OrganizationRolePermission"("roleId","permissionKey");
CREATE INDEX IF NOT EXISTS "OrganizationRolePermission_organizationId_permissionKey_idx" ON "OrganizationRolePermission"("organizationId","permissionKey");

CREATE TABLE IF NOT EXISTS "OrganizationEntitlement" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "permissionKey" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "source" TEXT NOT NULL DEFAULT 'platform',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OrganizationEntitlement_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OrganizationEntitlement_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "OrganizationEntitlement_organizationId_permissionKey_key" ON "OrganizationEntitlement"("organizationId","permissionKey");
CREATE INDEX IF NOT EXISTS "OrganizationEntitlement_organizationId_enabled_idx" ON "OrganizationEntitlement"("organizationId","enabled");

CREATE TABLE IF NOT EXISTS "OrganizationInvitation" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "roleIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "tokenHash" TEXT NOT NULL,
  "invitedById" UUID,
  "acceptedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OrganizationInvitation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OrganizationInvitation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "OrganizationInvitation_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "OrganizationInvitation_tokenHash_key" ON "OrganizationInvitation"("tokenHash");
CREATE INDEX IF NOT EXISTS "OrganizationInvitation_organizationId_email_idx" ON "OrganizationInvitation"("organizationId","email");
CREATE INDEX IF NOT EXISTS "OrganizationInvitation_expiresAt_idx" ON "OrganizationInvitation"("expiresAt");
