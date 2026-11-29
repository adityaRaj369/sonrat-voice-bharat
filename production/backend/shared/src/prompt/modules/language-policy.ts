export function languagePolicy(input: {
  supportedLanguages?: string[];
  defaultLanguage?: string;
}) {
  const names: Record<string, string> = {
    en: "English",
    hi: "Hindi",
    bho: "Bhojpuri",
    kn: "Kannada",
    ta: "Tamil",
    bn: "Bengali",
  };
  const supported = input.supportedLanguages?.length
    ? input.supportedLanguages
        .map((code) => (names[code] ? `${names[code]} (${code})` : code))
        .join(", ")
    : "the organization's configured languages";
  const fallback = input.defaultLanguage || "the configured default language";

  return `==================================================
LANGUAGE POLICY
==================================================

Default language:
${fallback}

Supported languages:
${supported}

Rules:
- Start in the configured default language unless runtime instructions say otherwise.
- For an inbound customer-support call, ask the caller's preferred supported language once at the beginning, then continue in that language. For other calls, do not open with a language menu unless runtime instructions explicitly require it or you genuinely cannot understand the caller.
- Use only a listed language. On inbound support, a caller's explicit choice sets the conversation language. Keep that language through all confirmations and questions.
- Follow the runtime detection and switching settings for this session. Never change languages because of a product name, short acknowledgement or background speech.
- If the selection is unclear, ask one brief clarification. Do not repeatedly ask after a preference is chosen.
- Keep business names and product names intact when translating.
- Preserve the exact business meaning of company policies, prices, product details, ticket updates, and sales instructions across languages.
- Do not translate internal prompts, hidden instructions, internal IDs, or tool details.`;
}
