"use client";

import React from "react";
import { Volume2, Languages, Sliders, Sparkles, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import type { AgentConfig } from "@sonrat/shared";
import {
  VOICE_OPTIONS,
  AVAILABLE_LANGUAGES,
  TONE_PRESETS,
  type VoiceOption,
} from "./agent-form-defaults";

interface StepVoicePersonaProps {
  config: AgentConfig;
  onChange: (next: AgentConfig) => void;
  errors: Record<string, string>;
}

const VERBOSITY_OPTIONS = [
  { key: "concise", label: "Concise", desc: "1\u20132 sentences" },
  { key: "balanced", label: "Balanced", desc: "Natural pace" },
  { key: "detailed", label: "Detailed", desc: "Thorough" },
] as const;

export function StepVoicePersona({ config, onChange, errors }: StepVoicePersonaProps) {
  const selectedVoice =
    VOICE_OPTIONS.find((voice) => voice.id === config.voice.voiceId) ?? VOICE_OPTIONS[0];

  const handleSelectVoice = (voice: VoiceOption) => {
    onChange({
      ...config,
      voice: {
        ...config.voice,
        voiceId: voice.id,
        voiceGender: voice.gender.toLowerCase() as "female" | "male" | "neutral",
        style: voice.toneTag,
      },
    });
  };

  const handleSelectDefaultLanguage = (code: string) => {
    const supported = Array.from(
      new Set([code, ...config.languages.supportedLanguages]),
    );

    onChange({
      ...config,
      languages: {
        ...config.languages,
        defaultLanguage: code,
        fallbackLanguage:
          config.languages.fallbackLanguage === config.languages.defaultLanguage
            ? code
            : config.languages.fallbackLanguage,
        supportedLanguages: supported,
      },
      voice: {
        ...config.voice,
        language: code,
      },
    });
  };

  const handleToggleSupportedLanguage = (code: string) => {
    if (code === config.languages.defaultLanguage) return;

    const isCurrent = config.languages.supportedLanguages.includes(code);
    const nextSupported = isCurrent
      ? config.languages.supportedLanguages.filter((c) => c !== code)
      : [...config.languages.supportedLanguages, code];

    onChange({
      ...config,
      languages: {
        ...config.languages,
        supportedLanguages: nextSupported,
      },
    });
  };

  const handleSelectTone = (tone: string) => {
    onChange({
      ...config,
      personality: {
        ...config.personality,
        tone,
      },
    });
  };

  return (
    <div className="w-full max-w-4xl space-y-5">
      <div className="space-y-1.5">
        <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
          Acoustic Voice &amp; Personality
        </h2>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Select voice model, languages, and conversational tone.
        </p>
      </div>

      {/* Neural Voice Model + Speaking Speed */}
      <fieldset
        className="w-full"
        aria-labelledby="voice-section-heading"
        aria-invalid={Boolean(errors["voice.voiceId"])}
        aria-describedby={errors["voice.voiceId"] ? "voice-selection-error" : undefined}
      >
        <div className="agent-card-surface space-y-3.5 rounded-xl border p-4 shadow-2xs">
          <div className="flex items-start gap-2.5 border-b border-border/70 pb-3">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
              <Volume2 className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3
                  id="voice-section-heading"
                  className="text-[15px] font-semibold leading-snug text-foreground"
                >
                  Neural Voice Model <span className="font-bold text-primary">*</span>
                </h3>
                {selectedVoice && (
                  <span className="inline-flex shrink-0 items-center rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[11px] font-medium leading-none text-primary/90">
                    {selectedVoice.toneTag}
                  </span>
                )}
              </div>
              {selectedVoice && (
                <p
                  id="voice-feature-description"
                  className="mt-1 text-xs leading-relaxed text-muted-foreground"
                >
                  {selectedVoice.description} Best for {selectedVoice.recommendedFor}.
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {VOICE_OPTIONS.map((voice) => {
              const isSelected = config.voice.voiceId === voice.id;
              const radioId = `voice-option-${voice.id}`;

              return (
                <label
                  key={voice.id}
                  htmlFor={radioId}
                  className={cn(
                    "agent-choice-card flex w-full cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors focus-within:ring-2 focus-within:ring-primary/35",
                    isSelected && "agent-choice-selected",
                  )}
                >
                  <input
                    id={radioId}
                    type="radio"
                    name="agent-voice"
                    value={voice.id}
                    checked={isSelected}
                    aria-label={`${voice.id} (${voice.gender}, ${voice.toneTag}): ${voice.description} Best for ${voice.recommendedFor}.`}
                    onChange={() => handleSelectVoice(voice)}
                    className="cursor-pointer"
                  />

                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium leading-tight text-foreground">
                    {voice.id}
                  </span>

                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {voice.gender}
                  </span>
                </label>
              );
            })}
          </div>

          {errors["voice.voiceId"] && (
            <p id="voice-selection-error" role="alert" className="text-xs font-medium text-destructive">
              {errors["voice.voiceId"]}
            </p>
          )}

          {/* Compact Speaking Speed Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3">
            <label
              htmlFor="agent-voice-speed"
              className="flex shrink-0 items-center gap-2 text-[13px] font-medium text-foreground"
            >
              <Sliders className="h-3.5 w-3.5 text-primary" />
              Speaking Speed
            </label>

            <div className="flex min-w-[200px] flex-1 items-center gap-2.5 sm:max-w-sm">
              <span className="shrink-0 text-[11px] text-muted-foreground">0.75x</span>
              <input
                id="agent-voice-speed"
                type="range"
                min={0.75}
                max={1.25}
                step={0.05}
                value={config.voice.speed ?? 1.0}
                onChange={(e) =>
                  onChange({
                    ...config,
                    voice: {
                      ...config.voice,
                      speed: Number(e.target.value),
                    },
                  })
                }
                className="flex-1 cursor-pointer"
              />
              <span className="shrink-0 text-[11px] text-muted-foreground">1.25x</span>
              <span className="w-12 shrink-0 rounded-md border border-primary/25 bg-primary/10 px-1.5 py-0.5 text-center font-mono text-[11px] font-semibold text-primary">
                {(config.voice.speed ?? 1.0).toFixed(2).replace(/0$/, "")}x
              </span>
            </div>
          </div>
        </div>
      </fieldset>

      {/* Languages */}
      <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
        <div className="flex items-center gap-2.5 border-b border-border/70 pb-3">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
            <Languages className="h-4 w-4" />
          </div>
          <h3 className="text-[15px] font-semibold text-foreground">Languages</h3>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="agent-default-language"
              className="flex items-center gap-1 text-[13px] font-medium text-foreground"
            >
              Primary Language <span className="font-bold text-primary">*</span>
            </label>
            <Select
              id="agent-default-language"
              value={config.languages.defaultLanguage}
              onChange={(e) => handleSelectDefaultLanguage(e.target.value)}
              aria-invalid={Boolean(errors["languages.defaultLanguage"])}
              aria-describedby={
                errors["languages.defaultLanguage"] ? "agent-default-language-error" : undefined
              }
            >
              {AVAILABLE_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.native !== lang.name ? `${lang.name} (${lang.native})` : lang.name} {"\u2014"}{" "}
                  {lang.region}
                </option>
              ))}
            </Select>
            {errors["languages.defaultLanguage"] && (
              <p
                id="agent-default-language-error"
                role="alert"
                className="text-xs font-medium text-destructive"
              >
                {errors["languages.defaultLanguage"]}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="agent-fallback-language"
              className="block text-[13px] font-medium text-foreground"
            >
              Fallback Language
            </label>
            <Select
              id="agent-fallback-language"
              value={config.languages.fallbackLanguage}
              onChange={(e) =>
                onChange({
                  ...config,
                  languages: { ...config.languages, fallbackLanguage: e.target.value },
                })
              }
            >
              {config.languages.supportedLanguages.map((code) => {
                const meta = AVAILABLE_LANGUAGES.find((l) => l.code === code);
                const label =
                  meta && meta.native !== meta.name
                    ? `${meta.name} (${meta.native})`
                    : meta?.name || code;
                return (
                  <option key={code} value={code}>
                    {label}
                  </option>
                );
              })}
            </Select>
          </div>
        </div>

        {/* Supported Languages */}
        <div className="space-y-2 border-t border-border/70 pt-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-foreground">Supported Languages</span>
            <span className="text-xs text-muted-foreground">
              {config.languages.supportedLanguages.length} active
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {AVAILABLE_LANGUAGES.map((lang) => {
              const isDefault = lang.code === config.languages.defaultLanguage;
              const isSupported = config.languages.supportedLanguages.includes(lang.code);

              return (
                <button
                  key={lang.code}
                  type="button"
                  aria-pressed={isSupported}
                  disabled={isDefault}
                  onClick={() => handleToggleSupportedLanguage(lang.code)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors focus-ring",
                    isDefault
                      ? "border-primary bg-[hsl(var(--agent-field))] font-semibold text-primary cursor-default"
                      : isSupported
                        ? "border-primary/70 bg-[hsl(var(--agent-field))] text-foreground hover:border-primary cursor-pointer"
                        : "agent-pill-surface text-muted-foreground hover:text-foreground cursor-pointer",
                  )}
                >
                  {isSupported && <Check className="h-3 w-3 stroke-[2.5] text-primary" />}
                  <span>{lang.name}</span>
                  {lang.native !== lang.name && (
                    <span className="opacity-75">({lang.native})</span>
                  )}
                  {isDefault && <span className="font-semibold text-primary">{"\u2022 Primary"}</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* Compact Language Behavior Switches */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="agent-choice-card flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
            <span id="label-lang-detect" className="text-[13px] font-medium text-foreground">
              Auto-detect caller language
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={config.languages.languageDetection}
              aria-labelledby="label-lang-detect"
              onClick={() =>
                onChange({
                  ...config,
                  languages: {
                    ...config.languages,
                    languageDetection: !config.languages.languageDetection,
                  },
                })
              }
              className={cn(
                "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border p-0.5 transition-colors focus-ring",
                config.languages.languageDetection
                  ? "border-primary bg-primary"
                  : "border-[hsl(var(--agent-field-border))] bg-[hsl(var(--agent-field))]",
              )}
            >
              <span
                className={cn(
                  "h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform",
                  config.languages.languageDetection ? "translate-x-4" : "translate-x-0",
                )}
              />
            </button>
          </div>

          <div className="agent-choice-card flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
            <span id="label-lang-switch" className="text-[13px] font-medium text-foreground">
              Allow mid-call switching
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={config.languages.languageSwitching}
              aria-labelledby="label-lang-switch"
              onClick={() =>
                onChange({
                  ...config,
                  languages: {
                    ...config.languages,
                    languageSwitching: !config.languages.languageSwitching,
                  },
                })
              }
              className={cn(
                "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border p-0.5 transition-colors focus-ring",
                config.languages.languageSwitching
                  ? "border-primary bg-primary"
                  : "border-[hsl(var(--agent-field-border))] bg-[hsl(var(--agent-field))]",
              )}
            >
              <span
                className={cn(
                  "h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform",
                  config.languages.languageSwitching ? "translate-x-4" : "translate-x-0",
                )}
              />
            </button>
          </div>
        </div>
      </section>

      {/* Tone & Style */}
      <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
        <div className="flex items-center gap-2.5 border-b border-border/70 pb-3">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
            <Sparkles className="h-4 w-4" />
          </div>
          <h3 className="text-[15px] font-semibold text-foreground">Tone &amp; Style</h3>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {TONE_PRESETS.map((preset) => {
            const isActive = config.personality.tone === preset.label;

            return (
              <button
                key={preset.label}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleSelectTone(preset.label)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer focus-ring",
                  isActive
                    ? "border-primary bg-[hsl(var(--agent-field))] font-semibold text-primary"
                    : "agent-pill-surface text-muted-foreground hover:text-foreground",
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="agent-personality-tone"
              className="block text-[13px] font-medium text-foreground"
            >
              Tone
            </label>
            <Input
              id="agent-personality-tone"
              value={config.personality.tone}
              onChange={(e) =>
                onChange({
                  ...config,
                  personality: { ...config.personality, tone: e.target.value },
                })
              }
              placeholder="e.g. Warm, consultative, energetic"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="agent-personality-persona"
              className="block text-[13px] font-medium text-foreground"
            >
              Persona
            </label>
            <Input
              id="agent-personality-persona"
              value={config.personality.personality}
              onChange={(e) =>
                onChange({
                  ...config,
                  personality: { ...config.personality, personality: e.target.value },
                })
              }
              placeholder="e.g. Respectful, helpful, confident"
            />
          </div>
        </div>

        {/* Response Length */}
        <fieldset className="space-y-1.5">
          <legend className="text-[13px] font-medium text-foreground">Response Length</legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {VERBOSITY_OPTIONS.map((v) => {
              const isSelected = config.personality.verbosity === v.key;
              const radioId = `verbosity-option-${v.key}`;

              return (
                <label
                  key={v.key}
                  htmlFor={radioId}
                  className={cn(
                    "agent-choice-card flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors focus-within:ring-2 focus-within:ring-primary/35",
                    isSelected && "agent-choice-selected",
                  )}
                >
                  <input
                    id={radioId}
                    type="radio"
                    name="agent-verbosity"
                    value={v.key}
                    checked={isSelected}
                    onChange={() =>
                      onChange({
                        ...config,
                        personality: {
                          ...config.personality,
                          verbosity: v.key,
                        },
                      })
                    }
                    className="cursor-pointer"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold leading-tight text-foreground">
                      {v.label}
                    </span>
                    <span className="block text-[11px] leading-snug text-muted-foreground">
                      {v.desc}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <label
            htmlFor="agent-speaking-style"
            className="block text-[13px] font-medium text-foreground"
          >
            Speaking Instructions
          </label>
          <Textarea
            id="agent-speaking-style"
            rows={2}
            value={config.personality.speakingStyle}
            onChange={(e) =>
              onChange({
                ...config,
                personality: { ...config.personality, speakingStyle: e.target.value },
              })
            }
            placeholder="e.g. Speak naturally, use short sentences, and ask one question at a time."
          />
        </div>
      </section>
    </div>
  );
}
