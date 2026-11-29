"use client";

import React, { useState } from "react";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AgentConfig } from "@sonrat/shared";
import { PURPOSE_OPTIONS } from "./agent-form-defaults";

export interface StepDefinition {
  id: number;
  title: string;
  shortTitle: string;
  subtitle: string;
}

export const FORM_STEPS: StepDefinition[] = [
  {
    id: 0,
    title: "Identity & Mission",
    shortTitle: "Identity",
    subtitle: "Name, role, mission, and company context",
  },
  {
    id: 1,
    title: "Voice & Language",
    shortTitle: "Voice",
    subtitle: "Voice persona, speaking pace, and dialects",
  },
  {
    id: 2,
    title: "Behavior & Script",
    shortTitle: "Behavior",
    subtitle: "Greeting, primary objective, and guardrails",
  },
  {
    id: 3,
    title: "Knowledge & Tools",
    shortTitle: "Knowledge",
    subtitle: "Capabilities, FAQs, questions, and catalog",
  },
  {
    id: 4,
    title: "Review & Draft",
    shortTitle: "Review",
    subtitle: "Check fields, draft status, and publish",
  },
];

export interface AgentFormStepperProps {
  currentStep: number;
  onSelectStep: (step: number) => void;
  config: AgentConfig;
  dirty: boolean;
  hasSavedDraft?: boolean;
  isSaving?: boolean;
}

function DraftSummaryCard({
  config,
  statusLabel,
  statusTone,
}: {
  config: AgentConfig;
  statusLabel: string;
  statusTone: "saving" | "unsaved" | "saved";
}) {
  const purposeMeta = PURPOSE_OPTIONS.find((p) => p.key === config.general.purpose);

  return (
    <div className="agent-card-surface rounded-lg border p-3 shadow-2xs">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/70">
        <span className="text-xs font-semibold text-foreground">
          Draft Summary
        </span>
        <span
          data-testid="stepper-draft-status"
          className={cn(
            "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold",
            statusTone === "saving" && "border-primary/30 bg-primary/10 text-primary",
            statusTone === "unsaved" && "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300",
            statusTone === "saved" && "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
          )}
        >
          {statusLabel}
        </span>
      </div>

      <dl className="mt-2.5 space-y-1.5 text-xs">
        <div className="flex items-baseline justify-between gap-2">
          <dt className="text-muted-foreground shrink-0">Name</dt>
          <dd className="font-semibold text-foreground truncate text-right">
            {config.general.name?.trim() || "Untitled Agent"}
          </dd>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <dt className="text-muted-foreground shrink-0">Purpose</dt>
          <dd className="font-medium text-foreground truncate text-right">
            {purposeMeta?.title || config.general.purpose}
          </dd>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <dt className="text-muted-foreground shrink-0">Voice</dt>
          <dd className="font-medium text-foreground truncate text-right">
            {config.voice.voiceId} {"\u2022"} {config.languages.defaultLanguage.toUpperCase()}
          </dd>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <dt className="text-muted-foreground shrink-0">Tools</dt>
          <dd className="font-medium text-foreground text-right">
            {config.tools.enabledTools.length} enabled
          </dd>
        </div>
      </dl>
    </div>
  );
}

export function AgentFormStepper({
  currentStep,
  onSelectStep,
  config,
  dirty,
  hasSavedDraft = false,
  isSaving,
}: AgentFormStepperProps) {
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);

  const activeStep = FORM_STEPS.find((s) => s.id === currentStep) ?? { id: 0, title: "Identity & Mission", shortTitle: "Identity", subtitle: "Name, role, mission, and company context" };
  const statusTone: "saving" | "unsaved" | "saved" = isSaving
    ? "saving"
    : !hasSavedDraft || dirty
      ? "unsaved"
      : "saved";
  const statusLabel =
    statusTone === "saving"
      ? "Saving\u2026"
      : statusTone === "unsaved"
        ? "Unsaved"
        : "Saved draft";

  return (
    <aside
      className={cn(
        "agent-rail-surface shrink-0 border-b border-border text-foreground md:flex md:w-[244px] md:flex-col md:justify-between md:overflow-y-auto md:border-b-0 md:border-r",
        mobileSummaryOpen && "max-h-[46vh] overflow-y-auto md:max-h-none",
      )}
    >
      {/* Mobile Compact Stepper + Reachable Summary Toggle */}
      <div className="space-y-2.5 p-3 md:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2">
            <span className="text-xs font-semibold text-foreground">
              Step {currentStep + 1} of {FORM_STEPS.length}
            </span>
            <span
              className={cn(
                "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold",
                statusTone === "saving" && "border-primary/30 bg-primary/10 text-primary",
                statusTone === "unsaved" && "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300",
                statusTone === "saved" && "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
              )}
            >
              {statusLabel}
            </span>
          </div>

          <button
            type="button"
            aria-expanded={mobileSummaryOpen}
            aria-controls="agent-mobile-draft-summary"
            onClick={() => setMobileSummaryOpen((prev) => !prev)}
            className="agent-pill-surface inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/50 focus-ring cursor-pointer"
          >
            <span>Summary</span>
            {mobileSummaryOpen ? (
              <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
            )}
          </button>
        </div>

        <nav aria-label="Configuration steps" className="flex flex-wrap gap-1.5">
          {FORM_STEPS.map((step) => {
            const isCompleted = currentStep > step.id;
            const isActive = currentStep === step.id;
            return (
              <button
                key={step.id}
                type="button"
                disabled={isSaving}
                aria-current={isActive ? "step" : undefined}
                onClick={() => onSelectStep(step.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors focus-ring cursor-pointer disabled:opacity-60",
                  isActive
                    ? "border-primary bg-primary/15 text-foreground font-semibold"
                    : isCompleted
                      ? "border-border/80 bg-[hsl(var(--agent-card))] text-foreground/90"
                      : "border-border/60 bg-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-[11px] font-semibold",
                    isActive
                      ? "bg-primary !text-primary-foreground font-bold"
                      : isCompleted
                        ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300"
                        : "bg-muted text-muted-foreground",
                  )}
                >
                  {isCompleted ? <Check className="h-3 w-3 stroke-[2.5]" /> : step.id + 1}
                </span>
                <span>{step.shortTitle}</span>
              </button>
            );
          })}
        </nav>

        <p className="text-xs text-muted-foreground leading-relaxed">
          <span className="font-medium text-foreground">{activeStep.title}:</span>{" "}
          {activeStep.subtitle}
        </p>

        {mobileSummaryOpen && (
          <div id="agent-mobile-draft-summary" className="pt-1">
            <DraftSummaryCard
              config={config}
              statusLabel={statusLabel}
              statusTone={statusTone}
            />
          </div>
        )}
      </div>

      {/* Desktop Left Navigation Rail */}
      <div className="hidden md:flex md:flex-1 md:flex-col md:justify-between md:gap-4 md:p-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Configuration
            </span>
            <span className="text-xs font-medium text-muted-foreground">
              {currentStep + 1} / {FORM_STEPS.length}
            </span>
          </div>

          <nav aria-label="Configuration steps" className="space-y-1">
            {FORM_STEPS.map((step) => {
              const isCompleted = currentStep > step.id;
              const isActive = currentStep === step.id;

              return (
                <button
                  key={step.id}
                  type="button"
                  disabled={isSaving}
                  aria-current={isActive ? "step" : undefined}
                  onClick={() => onSelectStep(step.id)}
                  className={cn(
                    "group flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors focus-ring cursor-pointer disabled:opacity-60",
                    isActive
                      ? "border-primary/45 bg-[hsl(var(--agent-card))] shadow-2xs"
                      : "border-transparent hover:border-border/70 hover:bg-[hsl(var(--agent-card)/0.6)]",
                  )}
                >
                  <div
                    className={cn(
                      "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold transition-colors",
                      isActive
                        ? "bg-primary !text-primary-foreground font-bold shadow-2xs"
                        : isCompleted
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                          : "bg-muted text-muted-foreground group-hover:text-foreground",
                    )}
                  >
                    {isCompleted ? (
                      <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                    ) : (
                      <span>{step.id + 1}</span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block truncate text-[13px] font-medium leading-tight",
                        isActive
                          ? "font-semibold text-foreground"
                          : isCompleted
                            ? "text-foreground/90"
                            : "text-muted-foreground group-hover:text-foreground",
                      )}
                    >
                      {step.title}
                    </span>

                    {isActive && (
                      <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                        {step.subtitle}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </nav>
        </div>

        <DraftSummaryCard
          config={config}
          statusLabel={statusLabel}
          statusTone={statusTone}
        />
      </div>
    </aside>
  );
}
