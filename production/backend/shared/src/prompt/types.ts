export interface PromptLayers {
  workflows?: { sales: boolean; support: boolean; commerce: boolean };
  agentName: string;
  companyName: string;
  agentRole: string;
  industry: string;
  companyDescription: string;
  primaryObjective: string;
  secondaryObjectives: string[];
  customerName: string;
  customerContext: string;
  campaignName: string;
  personality: string;
  tone: string;
  speakingStyle: string;
  products: string;
  services: string;
  pricing: string;
  policies: string;
  faqs: string;
  businessRules: string;
  salesObjective: string;
  qualificationQuestions: string;
  discoveryQuestions: string;
  offers: string;
  objectionHandling: string;
  availableTools: string;
  handoffRules: string;
  callEndRules: string;
}

export interface PromptModuleInput {
  layers: PromptLayers;
}
 
export interface RuntimePromptContext {
  layers: PromptLayers;
  supportedLanguages: string[];
  defaultLanguage: string;
  voiceId: string;
  enabledTools: string[];
  organizationId: string;
  agentId: string;
  agentVersionId: string;
  callId?: string;
  campaignId?: string;
}
