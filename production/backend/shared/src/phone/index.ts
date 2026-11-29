import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

export interface NormalizedPhone {
  raw: string;
  normalized: string | null;
  countryCode: string | null;
  valid: boolean;
  e164: string | null;
}

export function normalizePhone(
  raw: string,
  defaultCountry: CountryCode = "IN",
): NormalizedPhone {
  let trimmed = raw.trim();
  if (!trimmed) {
    return { raw, normalized: null, countryCode: null, valid: false, e164: null };
  }

  // Voice providers commonly send Indian numbers as `91XXXXXXXXXX` or
  // `0091XXXXXXXXXX` instead of E.164.  libphonenumber treats those values
  // as an invalid local number when no leading `+` is present, which caused
  // valid VoiceLink DIDs to miss the phone-number lookup. Canonicalize those
  // provider formats before parsing while leaving other countries untouched.
  const digits = trimmed.replace(/\D/g, "");
  if (/^0091[6-9]\d{9}$/.test(digits)) trimmed = `+${digits.slice(2)}`;
  else if (/^91[6-9]\d{9}$/.test(digits)) trimmed = `+${digits}`;
  else if (/^[6-9]\d{9}$/.test(digits) && !trimmed.startsWith("+")) {
    trimmed = digits;
  }

  const parsed = parsePhoneNumberFromString(trimmed, defaultCountry);
  if (!parsed || !parsed.isValid()) {
    return {
      raw: trimmed,
      normalized: null,
      countryCode: null,
      valid: false,
      e164: null,
    };
  }

  return {
    raw: trimmed,
    normalized: parsed.number,
    countryCode: parsed.country ?? null,
    valid: true,
    e164: parsed.format("E.164"),
  };
}
