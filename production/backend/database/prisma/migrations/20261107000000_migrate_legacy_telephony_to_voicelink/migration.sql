-- VoiceLink is now the only production carrier. Preserve existing records while
-- moving legacy provider labels to the active carrier.
UPDATE "Organization"
SET "telephonyProvider" = 'voicelink'
WHERE "telephonyProvider" = 'exotel';

UPDATE "PhoneNumber"
SET "provider" = 'voicelink'
WHERE "provider" = 'exotel';
