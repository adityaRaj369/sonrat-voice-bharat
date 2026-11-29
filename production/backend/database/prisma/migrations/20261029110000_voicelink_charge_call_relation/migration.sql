-- Preserve existing charge rows while enforcing the relation for new writes.
ALTER TABLE "VoiceLinkCharge"
  ADD CONSTRAINT "VoiceLinkCharge_callId_fkey"
  FOREIGN KEY ("callId") REFERENCES "Call"("id")
  ON DELETE CASCADE ON UPDATE CASCADE
  NOT VALID;
