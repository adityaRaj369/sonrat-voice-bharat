ALTER TABLE "SupportTicket"
  ADD CONSTRAINT "SupportTicket_contactId_fkey"
  FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "SupportTicket"
  ADD CONSTRAINT "SupportTicket_callId_fkey"
  FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "SupportTicket_organizationId_callId_idx" ON "SupportTicket"("organizationId","callId");
