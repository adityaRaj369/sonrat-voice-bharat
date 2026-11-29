"use client";

import React from "react";
import { CheckCircle2, AlertTriangle, ArrowRight, ShieldCheck, Rocket, Bot, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AgentConfig } from "@sonrat/shared";
import type { Agent } from "@/lib/types";
import { PURPOSE_OPTIONS, AVAILABLE_LANGUAGES } from "./agent-form-defaults";

interface StepReviewProps {
  config: AgentConfig;
  saved?: Agent;
  dirty: boolean;
  onNavigateStep: (step: number) => void;
}

export function StepReview({ config, saved, dirty, onNavigateStep }: StepReviewProps) {
  const purposeMeta = PURPOSE_OPTIONS.find((p) => p.key === config.general.purpose);
  const langMeta = AVAILABLE_LANGUAGES.find((l) => l.code === config.languages.defaultLanguage);

  const hasSavedDraft = Boolean(saved);
  const isSavedClean = hasSavedDraft && !dirty;
  const isPublishedClean =
    isSavedClean && saved?.status === "PUBLISHED" && Boolean(saved?.activeVersionId);

  const checks = [
    {
      label: "Agent Name & Identity",
      valid: Boolean(config.general.name?.trim()),
      step: 0,
    },
    {
      label: "Spoken Role / Title",
      valid: Boolean(config.general.role?.trim()),
      step: 0,
    },
    {
      label: "Company Context",
      valid: Boolean(config.company.companyName?.trim()),
      step: 0,
    },
    {
      label: "Neural Voice Model",
      valid: Boolean(config.voice.voiceId),
      step: 1,
    },
    {
      label: "Primary Language",
      valid: Boolean(
        config.languages.defaultLanguage &&
          config.languages.supportedLanguages.includes(config.languages.defaultLanguage),
      ),
      step: 1,
    },
    {
      label: "Opening Greeting",
      valid: Boolean(config.callBehavior.greeting?.trim()),
      step: 2,
    },
    {
      label: "Primary Objective",
      valid: Boolean(config.sales.primaryObjective?.trim()),
      step: 2,
    },
  ];

  const allChecksPassed = checks.every((c) => c.valid);

  return (
    <div className="w-full max-w-4xl space-y-5">
      <div className="space-y-1.5">
        <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
          Configuration Review
        </h2>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Verify required fields and draft status before saving or publishing.
        </p>
      </div>

      {/* Required Fields & Draft Status */}
      <section className="agent-card-surface space-y-3.5 rounded-xl border p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <h3 className="text-[15px] font-semibold text-foreground">
              Validation &amp; Draft Status
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="review-draft-status"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                isSavedClean
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300",
              )}
            >
              {isSavedClean ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" /> Saved draft
                </>
              ) : (
                <>
                  <Clock className="h-3.5 w-3.5" /> Unsaved
                </>
              )}
            </span>

            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
                allChecksPassed
                  ? "border-border bg-muted/40 text-foreground"
                  : "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300",
              )}
            >
              {allChecksPassed ? "All required fields filled" : "Missing required fields"}
            </span>
          </div>
        </div>

        <p className="rounded-lg border border-border/80 bg-[hsl(var(--agent-field))] px-3 py-2 text-xs leading-relaxed text-muted-foreground">
          {!isSavedClean ? (
            <>
              <strong className="text-foreground">Unsaved edits:</strong>{" "}
              {allChecksPassed
                ? "Changes are not stored until you click Save Draft or Publish Agent."
                : "Resolve missing required fields below, then save your draft or publish."}
            </>
          ) : isPublishedClean ? (
            <>
              <strong className="text-foreground">Saved draft:</strong>{" "}
              Matches the active published version.
            </>
          ) : (
            <>
              <strong className="text-foreground">Saved draft:</strong>{" "}
              Stored as a draft. Click Publish Agent to create a live version.
            </>
          )}
        </p>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {checks.map((check, index) => (
            <div
              key={index}
              className={cn(
                "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors",
                check.valid
                  ? "border-emerald-500/25 bg-emerald-500/[0.06] text-foreground"
                  : "border-amber-500/35 bg-amber-500/[0.06] text-foreground",
              )}
            >
              <div className="flex min-w-0 items-center gap-2">
                {check.valid ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                )}
                <span className="truncate font-medium text-foreground">{check.label}</span>
              </div>

              {!check.valid && (
                <button
                  type="button"
                  onClick={() => onNavigateStep(check.step)}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded px-1 text-xs font-semibold text-amber-700 hover:underline dark:text-amber-300 focus-ring"
                >
                  Fix <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Summary */}
      <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
        <div className="flex items-center gap-2.5 border-b border-border/70 pb-3">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
            <Bot className="h-4 w-4" />
          </div>
          <h3 className="text-[15px] font-semibold text-foreground">Summary</h3>
        </div>

        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-0.5">
            <span className="block text-xs text-muted-foreground">Name</span>
            <span className="block break-words text-[13px] font-semibold text-foreground">
              {config.general.name?.trim() || "Untitled Agent"}
            </span>
          </div>

          <div className="space-y-0.5">
            <span className="block text-xs text-muted-foreground">Company</span>
            <span className="block break-words text-[13px] font-semibold text-foreground">
              {config.company.companyName?.trim() || "Not assigned"}
            </span>
          </div>

          <div className="space-y-0.5">
            <span className="block text-xs text-muted-foreground">Purpose</span>
            <span className="inline-flex items-center rounded-md bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">
              {(config.general.purposes ?? [config.general.purpose]).map(purpose => PURPOSE_OPTIONS.find(option => option.key === purpose)?.title ?? purpose).join(", ")}
            </span>
          </div>

          <div className="space-y-0.5">
            <span className="block text-xs text-muted-foreground">Voice</span>
            <span className="block text-[13px] font-semibold text-foreground">
              {config.voice.voiceId} ({config.voice.voiceGender}) {"\u2022"} {config.voice.speed ?? 1.0}x
            </span>
          </div>

          <div className="space-y-0.5">
            <span className="block text-xs text-muted-foreground">Language</span>
            <span className="block text-[13px] font-semibold text-foreground">
              {langMeta?.name || config.languages.defaultLanguage} (
              {config.languages.defaultLanguage.toUpperCase()})
            </span>
          </div>

          <div className="space-y-0.5">
            <span className="block text-xs text-muted-foreground">Detection</span>
            <span className="block text-[13px] font-medium text-foreground">
              {config.languages.supportedLanguages.length} active {"\u2022 "}
              {config.languages.languageDetection ? "Auto-detect" : "Fixed"}
            </span>
          </div>

          <div className="space-y-0.5">
            <span className="block text-xs text-muted-foreground">Max Duration</span>
            <span className="block text-[13px] font-semibold text-foreground">
              {Math.floor(config.callBehavior.maximumCallDurationSeconds / 60)} min
            </span>
          </div>

          <div className="space-y-0.5">
            <span className="block text-xs text-muted-foreground">Enabled Tools</span>
            <span className="block text-[13px] font-semibold text-foreground">
              {config.tools.enabledTools.length} active
            </span>
          </div>
        </div>

        <div className="space-y-1 rounded-lg border border-border/80 bg-[hsl(var(--agent-field))] p-3 text-xs">
          <span className="block text-xs text-muted-foreground">Opening Greeting</span>
          <p className="text-[13px] italic leading-relaxed text-foreground">
            {config.callBehavior.greeting?.trim()
              ? `"${config.callBehavior.greeting}"`
              : "No opening greeting configured yet."}
          </p>
        </div>
      </section>

      {/* Compact Publishing Note */}
      <div className="agent-card-surface flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs text-muted-foreground">
        <Rocket className="h-4 w-4 shrink-0 text-primary" />
        <span>
          <strong className="text-foreground">Save Draft</strong> stores edits without going live;{" "}
          <strong className="text-foreground">Publish Agent</strong> creates an immutable live calling version.
        </span>
      </div>
    </div>
  );
}
