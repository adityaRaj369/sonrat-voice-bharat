CREATE TABLE "SupportTicket" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "contactId" UUID,
  "callId" UUID,
  "subject" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'general',
  "priority" TEXT NOT NULL DEFAULT 'normal',
  "status" TEXT NOT NULL DEFAULT 'open',
  "assigneeUserId" UUID,
  "resolution" TEXT,
  "dueAt" TIMESTAMP(3),
  "revision" INTEGER NOT NULL DEFAULT 1,
  "idempotencyKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SupportTicket_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SupportTicket_status_check" CHECK ("status" IN ('open','pending','resolved','closed')),
  CONSTRAINT "SupportTicket_priority_check" CHECK ("priority" IN ('low','normal','high','urgent'))
);
CREATE UNIQUE INDEX "SupportTicket_organizationId_idempotencyKey_key" ON "SupportTicket"("organizationId","idempotencyKey");
CREATE INDEX "SupportTicket_organizationId_status_createdAt_idx" ON "SupportTicket"("organizationId","status","createdAt");
CREATE INDEX "SupportTicket_organizationId_contactId_idx" ON "SupportTicket"("organizationId","contactId");
CREATE TABLE "SupportTicketEvent" (
  "id" UUID NOT NULL,
  "ticketId" UUID NOT NULL,
  "actorUserId" UUID,
  "type" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SupportTicketEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SupportTicketEvent_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "SupportTicketEvent_ticketId_createdAt_idx" ON "SupportTicketEvent"("ticketId","createdAt");
