import { describe, expect, it } from "vitest";
import { explicitLanguageChoice } from "./language-choice.js";
const supported = ["en", "hi", "bho", "kn", "ta", "bn", "te", "mr", "gu", "ml", "pa", "es", "fr", "ar", "zh"];
describe("caller language choice", () => {
  it.each([["English", "en"], ["हिंदी में बात करो", "hi"], ["भोजपुरी", "bho"], ["ಕನ್ನಡ", "kn"], ["தமிழ்", "ta"], ["বাংলা", "bn"]])("honors %s", (text, language) => {
    expect(explicitLanguageChoice(text, supported)).toBe(language);
  });
  it.each(["Not Hindi", "I do not speak Hindi", "English manual", "My Hindi language book is damaged", "yes", "ठीक है", "iPhone 16", "The English product manual is missing from my order", "Hindi or English?"])("does not infer a switch from %s", text => {
    expect(explicitLanguageChoice(text, supported)).toBeNull();
  });
  it("respects configured support", () => expect(explicitLanguageChoice("Tamil", ["en"])).toBeNull());
  it.each([["Please continue in Telugu", "te"], ["Speak Marathi", "mr"], ["ગુજરાતીમાં વાત કરો", "gu"], ["Please speak Malayalam", "ml"], ["Continue in Punjabi", "pa"], ["Speak Spanish", "es"], ["Continue in French", "fr"], ["Speak Arabic", "ar"], ["Please continue in Chinese", "zh"]])("switches %s", (text, language) => {
    expect(explicitLanguageChoice(text, supported)).toBe(language);
  });
});
