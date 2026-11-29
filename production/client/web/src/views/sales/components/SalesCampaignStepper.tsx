"use client";

import React, { useState } from "react";
import { Check, ChevronDown, ChevronUp, Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SalesStepDefinition {
  id: number;
  key: string;
  title: string;
  shortTitle: string;
  subtitle: string;
}

export interface SalesCampaignStepperProps {
  headingLabel: string;
  steps: SalesStepDefinition[];
  activeStepIndex: number;
  onSelectStep: (stepIndex: number) => void;
  /** Marks steps strictly before currentStep as completed in wizard create mode */
  sequentialCompletion?: boolean;
  /** Live campaign summary values */
  campaignName: string;
  agentName?: string;
  leadsCount: number;
  callingWindow: string;
  statusLabel: string;
  statusTone: "saving" | "unsaved" | "saved" | "running" | "paused";
  isBusy?: boolean;
  /** Optional launch/pause control shown in Edit mode */
  dialerAction?: {
    isRunning: boolean;
    onToggle: () => void;
    disabled?: boolean;
  };
}

function StatusPill({
  label,
  tone,
}: {
  label: string;
  tone: SalesCampaignStepperProps["statusTone"];
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold leading-none",
        tone === "saving" && "border-primary/30 bg-primary/10 text-primary",
        tone === "unsaved" &&
          "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300",
        tone === "paused" &&
          "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300",
        (tone === "saved" || tone === "running") &&
          "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
      )}
    >
      {label}
    </span>
  );
}

function CampaignSummaryCard({
  campaignName,
  agentName,
  leadsCount,
  callingWindow,
  statusLabel,
  statusTone,
  dialerAction,
}: Pick<
  SalesCampaignStepperProps,
  | "campaignName"
  | "agentName"
  | "leadsCount"
  | "callingWindow"
  | "statusLabel"
  | "statusTone"
  | "dialerAction"
>) {
  return (
    <div className="agent-card-surface rounded-lg border p-3 shadow-2xs">
      <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
        <span className="text-xs font-semibold text-foreground">Summary</span>
        <StatusPill label={statusLabel} tone={statusTone} />
      </div>

      <dl className="mt-2.5 space-y-1.5 text-xs">
        <div className="flex items-baseline justify-between gap-2">
          <dt className="shrink-0 text-muted-foreground">Campaign</dt>
          <dd className="truncate text-right font-semibold text-foreground">
            {campaignName.trim() || "Untitled Campaign"}
          </dd>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <dt className="shrink-0 text-muted-foreground">Agent</dt>
          <dd className="truncate text-right font-medium text-foreground">
            {agentName || "Unassigned"}
          </dd>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <dt className="shrink-0 text-muted-foreground">Leads</dt>
          <dd className="text-right font-medium text-foreground">
            {leadsCount} {leadsCount === 1 ? "contact" : "contacts"}
          </dd>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <dt className="shrink-0 text-muted-foreground">Window</dt>
          <dd className="truncate text-right font-medium text-foreground">
            {callingWindow}
          </dd>
        </div>
      </dl>

      {dialerAction && (
        <div className="mt-3 border-t border-border/70 pt-2.5">
          <button
            type="button"
            disabled={dialerAction.disabled}
            onClick={dialerAction.onToggle}
            className={cn(
              "inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold text-white transition-colors disabled:opacity-50",
              dialerAction.isRunning
                ? "bg-amber-600 hover:bg-amber-700"
                : "bg-emerald-600 hover:bg-emerald-700",
            )}
          >
            {dialerAction.isRunning ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                Pause Dialer
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                Launch Dialer
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}

export function SalesCampaignStepper({
  headingLabel,
  steps,
  activeStepIndex,
  onSelectStep,
  sequentialCompletion = false,
  campaignName,
  agentName,
  leadsCount,
  callingWindow,
  statusLabel,
  statusTone,
  isBusy,
  dialerAction,
}: SalesCampaignStepperProps) {
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const activeStep = steps[activeStepIndex] ?? steps[0];

  return (
    <aside
      className={cn(
        "agent-rail-surface shrink-0 border-b border-border text-foreground md:flex md:w-[244px] md:flex-col md:justify-between md:overflow-y-auto md:border-b-0 md:border-r",
        mobileSummaryOpen && "max-h-[46vh] overflow-y-auto md:max-h-none",
      )}
    >
      {/* Mobile Compact Header & Step Pills */}
      <div className="space-y-2.5 p-3 md:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-xs font-semibold text-foreground">
              Step {activeStepIndex + 1} of {steps.length}
            </span>
            <StatusPill label={statusLabel} tone={statusTone} />
          </div>

          <div className="flex items-center gap-1.5">
            {dialerAction && (
              <button
                type="button"
                disabled={dialerAction.disabled}
                onClick={dialerAction.onToggle}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold text-white transition-colors disabled:opacity-50",
                  dialerAction.isRunning
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-emerald-600 hover:bg-emerald-700",
                )}
              >
                {dialerAction.isRunning ? (
                  <>
                    <Pause className="h-3 w-3" /> Pause
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3" /> Launch
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              aria-expanded={mobileSummaryOpen}
              aria-controls="sales-mobile-summary"
              onClick={() => setMobileSummaryOpen((prev) => !prev)}
              className="agent-pill-surface inline-flex cursor-pointer items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/50"
            >
              <span>Summary</span>
              {mobileSummaryOpen ? (
                <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
              )}
            </button>
          </div>
        </div>

        <nav aria-label="Campaign steps" className="flex flex-wrap gap-1.5">
          {steps.map((step, idx) => {
            const isActive = activeStepIndex === idx;
            const isCompleted = sequentialCompletion && activeStepIndex > idx;
            return (
              <button
                key={step.key}
                type="button"
                disabled={isBusy}
                aria-current={isActive ? "step" : undefined}
                onClick={() => onSelectStep(idx)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-60",
                  isActive
                    ? "border-primary bg-primary/15 font-semibold text-foreground"
                    : isCompleted
                      ? "border-border/80 bg-[hsl(var(--agent-card))] text-foreground/90"
                      : "border-border/60 bg-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-[11px] font-semibold",
                    isActive
                      ? "bg-primary font-bold !text-primary-foreground"
                      : isCompleted
                        ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300"
                        : "bg-muted text-muted-foreground",
                  )}
                >
                  {isCompleted ? <Check className="h-3 w-3 stroke-[2.5]" /> : idx + 1}
                </span>
                <span>{step.shortTitle}</span>
              </button>
            );
          })}
        </nav>

        {activeStep && (
          <p className="text-xs leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">{activeStep.title}:</span>{" "}
            {activeStep.subtitle}
          </p>
        )}

        {mobileSummaryOpen && (
          <div id="sales-mobile-summary" className="pt-1">
            <CampaignSummaryCard
              campaignName={campaignName}
              agentName={agentName}
              leadsCount={leadsCount}
              callingWindow={callingWindow}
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
              {headingLabel}
            </span>
            <span className="text-xs font-medium text-muted-foreground">
              {activeStepIndex + 1} / {steps.length}
            </span>
          </div>

          <nav aria-label="Campaign steps" className="space-y-1">
            {steps.map((step, idx) => {
              const isActive = activeStepIndex === idx;
              const isCompleted = sequentialCompletion && activeStepIndex > idx;

              return (
                <button
                  key={step.key}
                  type="button"
                  disabled={isBusy}
                  aria-current={isActive ? "step" : undefined}
                  onClick={() => onSelectStep(idx)}
                  className={cn(
                    "group flex w-full cursor-pointer items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors disabled:opacity-60",
                    isActive
                      ? "border-primary/45 bg-[hsl(var(--agent-card))] shadow-2xs"
                      : "border-transparent hover:border-border/70 hover:bg-[hsl(var(--agent-card)/0.6)]",
                  )}
                >
                  <div
                    className={cn(
                      "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold transition-colors",
                      isActive
                        ? "bg-primary font-bold !text-primary-foreground shadow-2xs"
                        : isCompleted
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                          : "bg-muted text-muted-foreground group-hover:text-foreground",
                    )}
                  >
                    {isCompleted ? (
                      <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                    ) : (
                      <span>{idx + 1}</span>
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
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        {step.subtitle}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </nav>
        </div>

        <CampaignSummaryCard
          campaignName={campaignName}
          agentName={agentName}
          leadsCount={leadsCount}
          callingWindow={callingWindow}
          statusLabel={statusLabel}
          statusTone={statusTone}
          dialerAction={dialerAction}
        />
      </div>
    </aside>
  );
}
