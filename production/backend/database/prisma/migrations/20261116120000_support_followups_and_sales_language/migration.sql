ALTER TABLE "Campaign" ADD COLUMN "language" TEXT NOT NULL DEFAULT 'en';

ALTER TABLE "SupportTicket"
  ADD COLUMN "subcategory" TEXT,
  ADD COLUMN "severity" TEXT NOT NULL DEFAULT 'normal',
  ADD COLUMN "expectedResolution" TEXT,
  ADD COLUMN "aiSummary" TEXT,
  ADD COLUMN "transcriptSnapshot" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "complaintAt" TIMESTAMP(3),
  ADD COLUMN "followUpRequired" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "followUpStatus" TEXT NOT NULL DEFAULT 'not_required';
ALTER TABLE "SupportTicket" ALTER COLUMN "status" SET DEFAULT 'new';
ALTER TABLE "SupportTicket" DROP CONSTRAINT IF EXISTS "SupportTicket_status_check";
ALTER TABLE "SupportTicket"
  ADD CONSTRAINT "SupportTicket_status_check"
  CHECK ("status" IN ('new','open','in_progress','awaiting_human','pending','resolved','closed'));

CREATE TABLE "HumanFollowUp" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "ticketId" UUID NOT NULL,
  "authorizedByUserId" UUID NOT NULL,
  "action" TEXT NOT NULL,
  "notes" TEXT,
  "scheduledAt" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'authorized',
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "HumanFollowUp_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "HumanFollowUp_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "HumanFollowUp_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "HumanFollowUp_organizationId_status_createdAt_idx" ON "HumanFollowUp"("organizationId", "status", "createdAt");
CREATE INDEX "HumanFollowUp_ticketId_createdAt_idx" ON "HumanFollowUp"("ticketId", "createdAt");

CREATE TABLE "ContactAgentLanguagePreference" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "contactId" UUID NOT NULL,
  "agentId" UUID NOT NULL,
  "language" TEXT NOT NULL,
  "source" TEXT NOT NULL DEFAULT 'explicit_caller_request',
  "lastCallId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ContactAgentLanguagePreference_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ContactAgentLanguagePreference_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ContactAgentLanguagePreference_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ContactAgentLanguagePreference_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ContactAgentLanguagePreference_organizationId_contactId_agentId_key" ON "ContactAgentLanguagePreference"("organizationId", "contactId", "agentId");
CREATE INDEX "ContactAgentLanguagePreference_organizationId_agentId_language_idx" ON "ContactAgentLanguagePreference"("organizationId", "agentId", "language");
