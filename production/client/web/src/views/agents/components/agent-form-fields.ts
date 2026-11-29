export type AgentField = {
  key: string;
  label: string;
  kind?: "text" | "textarea" | "number" | "boolean" | "list" | "select" | "rows";
  options?: string[];
  fields?: AgentField[];
  initial?: Record<string, unknown>;
};

// Top worldwide languages + Hindi: English, Hindi, Spanish, French, Arabic, Chinese
const DEFAULT_LANGUAGE_OPTIONS = ["en", "hi", "es", "fr", "ar", "zh"];
const text = (key: string, label: string): AgentField => ({ key, label });
const area = (key: string, label: string): AgentField => ({
  key,
  label,
  kind: "textarea",
});
const list = (key: string, label: string): AgentField => ({ key, label, kind: "list" });
const select = (key: string, label: string, options: string[]): AgentField => ({
  key,
  label,
  kind: "select",
  options,
});
const number = (key: string, label: string): AgentField => ({
  key,
  label,
  kind: "number",
});
const boolean = (key: string, label: string): AgentField => ({
  key,
  label,
  kind: "boolean",
});

export const agentFieldGroups: Record<string, AgentField[]> = {
  general: [
    text("name", "Agent name"),
    select("purpose", "Purpose", ["sales", "support", "whatsapp", "hybrid"]),
    text("role", "Role"),
    text("industry", "Industry"),
    area("description", "Internal description"),
  ],
  company: [
    text("companyName", "Company name"),
    area("companyDescription", "Company description"),
    text("website", "Website"),
    text("contactEmail", "Contact email"),
    text("contactPhone", "Contact phone"),
    text("address", "Address"),
    text("timezone", "Timezone"),
    list("locations", "Locations"),
    {
      key: "businessHours",
      label: "Business hours",
      kind: "rows",
      fields: [
        select("day", "Day (0 = Sunday)", ["0", "1", "2", "3", "4", "5", "6"]),
        text("open", "Opening time"),
        text("close", "Closing time"),
      ],
      initial: { day: 1, open: "09:00", close: "18:00" },
    },
  ],
  personality: [
    text("personality", "Personality"),
    text("tone", "Tone"),
    area("speakingStyle", "Speaking style"),
    select("verbosity", "Response length", ["concise", "balanced", "detailed"]),
    number("friendliness", "Friendliness (1-10)"),
    number("professionalism", "Professionalism (1-10)"),
  ],
  voice: [
    select("voiceId", "Voice", ["Kore", "Aoede", "Puck", "Fenrir", "Charon"]),
    text("style", "Voice style"),
  ],
  languages: [
    list("supportedLanguages", "Supported language codes"),
    select("defaultLanguage", "Default language", DEFAULT_LANGUAGE_OPTIONS),
    select("fallbackLanguage", "Fallback language", DEFAULT_LANGUAGE_OPTIONS),
    boolean("languageDetection", "Detect customer language"),
    boolean("languageSwitching", "Allow language switching"),
  ],
  sales: [
    area("primaryObjective", "Primary objective"),
    list("secondaryObjectives", "Secondary objectives"),
    list("qualificationQuestions", "Qualification questions"),
    list("discoveryQuestions", "Discovery questions"),
    list("offers", "Approved offers"),
    list("objectionHandling", "Objection responses"),
    area("closingBehavior", "Closing behavior"),
    list("leadQualificationRules", "Qualification rules"),
  ],
  support: [
    list("issueCategories", "Issue categories"),
    list("supportWorkflows", "Resolution instructions"),
    list("escalationRules", "Escalation conditions"),
    list("humanHandoffRules", "Human handoff instructions"),
    list("prohibitedAnswers", "Unsupported answers"),
  ],
  safety: [
    list("prohibitedTopics", "Prohibited topics"),
    list("unsupportedClaims", "Unsupported claims"),
    area("privacyBehavior", "Privacy behavior"),
    list("sensitiveInformationRules", "Sensitive information rules"),
    list("escalationRequirements", "Required escalations"),
  ],
  callBehavior: [
    area("greeting", "Greeting"),
    area("closing", "Closing"),
    text("interruptionHandling", "Interruption behavior"),
    text("silenceBehavior", "Silence behavior"),
    number("maximumCallDurationSeconds", "Maximum conversation duration (seconds)"),
    text("callbackBehavior", "Callback behavior"),
    list("callEndRules", "Call end conditions"),
  ],
  knowledge: [
    {
      key: "faqs",
      label: "Frequently asked questions",
      kind: "rows",
      fields: [text("question", "Question"), area("answer", "Answer")],
      initial: { question: "", answer: "" },
    },
    list("policies", "Company policies"),
    list("supportInformation", "Support information"),
    list("salesInformation", "Sales information"),
    list("additionalKnowledge", "Additional knowledge"),
  ],
};

export const productField: AgentField = {
  key: "products",
  label: "Products and services",
  kind: "rows",
  initial: {
    name: "",
    description: "",
    features: [],
    benefits: [],
    currency: "INR",
    priceMinor: null,
  },
  fields: [
    text("name", "Name"),
    area("description", "Description"),
    number("priceMinor", "Price in minor units (paise/cents)"),
    text("currency", "Currency"),
    text("pricingNotes", "Pricing notes"),
    text("availability", "Availability"),
    text("eligibility", "Eligibility"),
    text("restrictions", "Restrictions"),
    list("features", "Features"),
    list("benefits", "Benefits"),
  ],
};
export const questionField: AgentField = {
  key: "questions",
  label: "Structured questions",
  kind: "rows",
  initial: {
    key: "",
    question: "",
    answerType: "text",
    choices: [],
    required: false,
    askWhen: "",
    qualificationRule: "",
    sensitive: false,
  },
  fields: [
    text("key", "Answer key"),
    area("question", "Question"),
    select("answerType", "Answer type", ["text", "number", "boolean", "choice", "date"]),
    list("choices", "Choices"),
    boolean("required", "Required answer"),
    text("askWhen", "Ask when"),
    text("qualificationRule", "Qualification rule"),
    boolean("sensitive", "Sensitive answer"),
  ],
};
