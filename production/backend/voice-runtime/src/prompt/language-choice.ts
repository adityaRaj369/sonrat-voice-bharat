// Language preference is an explicit caller choice, never inferred from script.
const choices: Array<[string, RegExp]> = [
  ["bho", /bhoj[ -]?puri|भोजप[ुू]री/i],
  ["hi", /hindi|हिंदी|हिन्दी/i],
  ["en", /english|अंग्रेज़ी|अंग्रेजी/i],
  ["kn", /kannad(?:a)?|ಕನ್ನಡ|कन्न[डड़]/i],
  ["ta", /tamil|தமிழ்?|तमिल/i],
  ["bn", /bengali|bangla|বাংলা|बंगाली|बांग्ला|बङ्गला/i],
  ["te", /telugu|తెలుగు|तेलुगु/i],
  ["mr", /marathi|मराठी/i],
  ["gu", /gujarati|ગુજરાતી|गुजराती/i],
  ["ml", /malayalam|മലയാളം|मलयालम/i],
  ["pa", /punjabi|ਪੰਜਾਬੀ|पंजाबी/i],
  ["es", /spanish|español|स्पैनिश/i],
  ["fr", /french|français|फ्रेंच/i],
  ["ar", /arabic|العربية|अरबी/i],
  ["zh", /chinese|mandarin|中文|चीनी/i],
];
export function explicitLanguageChoice(text: string, supported: string[]): string | null {
  const value = text.trim();
  // A short answer to the opening question, or a clear request later in the call.
  if (/\b(?:not|never|no|cannot|can't|don't|dont|isn't|without)\b|नहीं|नही|मत |ಬೇಡ|வேண்டாம்/i.test(value)) return null;
  const request = /speak|talk|continue|switch|prefer|बोल|बात|भाषा|चाह|में|ಬೇಡ|ಮಾತನಾಡ|பேச|বলুন|বলো|વાત|માં|మాట్లాడ|സംസാര|ਬੋਲ|تحدث|说/i.test(value);
  const matches = choices.filter(([, pattern]) => pattern.test(value));
  if (matches.length !== 1 || (!request && value.split(/\s+/).length > 3)) return null;
  const [code, pattern] = matches[0]!;
  if (!request && value.replace(pattern, "").replace(/please|pls|जी|कृपया|[\s.,!?।]/gi, "")) return null;
  return supported.some((item) => item.toLowerCase().split(/[-_]/)[0] === code) ? code : null;
}
