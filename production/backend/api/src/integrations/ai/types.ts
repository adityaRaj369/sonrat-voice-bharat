export interface AiSessionConfig {
  systemPrompt: string;
  voiceId: string;
  language: string;
  supportedLanguages: string[];
  languageDetection?: boolean;
  languageSwitching?: boolean;
  model?: string;
}

export interface AiProvider {
  name: string;
  buildSessionConfig(input: AiSessionConfig): Promise<{
    provider: string;
    model: string;
    systemPrompt: string;
    voiceId: string;
    language: string;
    supportedLanguages: string[];
    languageDetection?: boolean;
    languageSwitching?: boolean;
    ephemeralToken?: string;
  }>;
  validateCredentials(): Promise<boolean>;
}
