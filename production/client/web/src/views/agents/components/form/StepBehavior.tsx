"use client";

import React from "react";
import { MessageSquare, Clock, ShieldCheck, Plus, Target } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { AgentConfig } from "@sonrat/shared";

interface StepBehaviorProps {
  config: AgentConfig;
  onChange: (next: AgentConfig) => void;
  errors: Record<string, string>;
}

const DURATION_PRESETS = [
  { label: "5 mins", seconds: 300 },
  { label: "10 mins", seconds: 600 },
  { label: "15 mins", seconds: 900 },
  { label: "20 mins", seconds: 1200 },
] as const;

export function StepBehavior({ config, onChange, errors }: StepBehaviorProps) {
  const handleInsertTag = (tag: string) => {
    const current = config.callBehavior.greeting || "";
    onChange({
      ...config,
      callBehavior: {
        ...config.callBehavior,
        greeting: `${current} ${tag}`.trim(),
      },
    });
  };

  return (
    <div className="w-full max-w-4xl space-y-5">
      <div className="space-y-1.5">
        <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
          Script &amp; Conversation Flow
        </h2>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Set opening greeting, call objective, pacing, and privacy rules.
        </p>
      </div>

      {/* Opening Greeting */}
      <section className="agent-card-surface space-y-3.5 rounded-xl border p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
              <MessageSquare className="h-4 w-4" />
            </div>
            <h3 className="text-[15px] font-semibold text-foreground">Opening Greeting</h3>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {["{{customer_name}}", "{{company_name}}", "{{agent_name}}"].map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => handleInsertTag(tag)}
                className="agent-pill-surface inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium text-primary transition-colors hover:border-primary/50 focus-ring"
              >
                <Plus className="h-3 w-3" /> {tag}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="agent-call-greeting"
            className="flex items-center gap-1 text-[13px] font-medium text-foreground"
          >
            Greeting Script <span className="font-bold text-primary">*</span>
          </label>
          <Textarea
            id="agent-call-greeting"
            rows={3}
            value={config.callBehavior.greeting}
            onChange={(e) =>
              onChange({
                ...config,
                callBehavior: {
                  ...config.callBehavior,
                  greeting: e.target.value,
                },
              })
            }
            placeholder="e.g. Hello {{customer_name}}, this is {{agent_name}} calling from {{company_name}}."
            aria-invalid={Boolean(errors["callBehavior.greeting"])}
            aria-describedby={
              errors["callBehavior.greeting"] ? "agent-greeting-error" : undefined
            }
          />
          {errors["callBehavior.greeting"] && (
            <p id="agent-greeting-error" role="alert" className="text-xs font-medium text-destructive">
              {errors["callBehavior.greeting"]}
            </p>
          )}
        </div>
      </section>

      {/* Conversation Objective */}
      <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
        <div className="flex items-center gap-2.5 border-b border-border/70 pb-3">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
            <Target className="h-4 w-4" />
          </div>
          <h3 className="text-[15px] font-semibold text-foreground">Conversation Objective</h3>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="agent-primary-objective"
            className="flex items-center gap-1 text-[13px] font-medium text-foreground"
          >
            Primary Objective <span className="font-bold text-primary">*</span>
          </label>
          <Textarea
            id="agent-primary-objective"
            rows={2}
            value={config.sales.primaryObjective}
            onChange={(e) =>
              onChange({
                ...config,
                sales: {
                  ...config.sales,
                  primaryObjective: e.target.value,
                },
              })
            }
            placeholder="e.g. Qualify interest, confirm timeline, and schedule an onboarding call."
            aria-invalid={Boolean(errors["sales.primaryObjective"])}
            aria-describedby={
              errors["sales.primaryObjective"] ? "agent-objective-error" : undefined
            }
          />
          {errors["sales.primaryObjective"] && (
            <p id="agent-objective-error" role="alert" className="text-xs font-medium text-destructive">
              {errors["sales.primaryObjective"]}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="agent-call-closing"
            className="block text-[13px] font-medium text-foreground"
          >
            Closing Line
          </label>
          <Input
            id="agent-call-closing"
            value={config.callBehavior.closing}
            onChange={(e) =>
              onChange({
                ...config,
                callBehavior: {
                  ...config.callBehavior,
                  closing: e.target.value,
                },
              })
            }
            placeholder="e.g. Thank you for your time today. Have a great week!"
          />
        </div>
      </section>

      {/* Call Limits & Pacing */}
      <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
        <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
              <Clock className="h-4 w-4" />
            </div>
            <h3 className="text-[15px] font-semibold text-foreground">Call Limits &amp; Pacing</h3>
          </div>
          <span className="rounded-md border border-primary/25 bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary">
            {Math.floor(config.callBehavior.maximumCallDurationSeconds / 60)} min
          </span>
        </div>

        <fieldset className="space-y-1.5">
          <legend className="text-[13px] font-medium text-foreground">Maximum Duration</legend>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {DURATION_PRESETS.map((preset) => {
              const isSelected =
                config.callBehavior.maximumCallDurationSeconds === preset.seconds;
              const radioId = `duration-preset-${preset.seconds}`;

              return (
                <label
                  key={preset.seconds}
                  htmlFor={radioId}
                  className={cn(
                    "agent-choice-card inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors focus-within:ring-2 focus-within:ring-primary/35",
                    isSelected && "agent-choice-selected font-semibold text-foreground",
                  )}
                >
                  <input
                    id={radioId}
                    type="radio"
                    name="agent-max-duration"
                    value={preset.seconds}
                    checked={isSelected}
                    onChange={() =>
                      onChange({
                        ...config,
                        callBehavior: {
                          ...config.callBehavior,
                          maximumCallDurationSeconds: preset.seconds,
                        },
                      })
                    }
                    className="cursor-pointer"
                  />
                  <span>{preset.label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="agent-interruption-handling"
              className="block text-[13px] font-medium text-foreground"
            >
              Interruption Handling
            </label>
            <Input
              id="agent-interruption-handling"
              value={config.callBehavior.interruptionHandling}
              onChange={(e) =>
                onChange({
                  ...config,
                  callBehavior: {
                    ...config.callBehavior,
                    interruptionHandling: e.target.value,
                  },
                })
              }
              placeholder="e.g. Stop speaking immediately and listen attentively."
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="agent-silence-behavior"
              className="block text-[13px] font-medium text-foreground"
            >
              Silence Behavior
            </label>
            <Input
              id="agent-silence-behavior"
              value={config.callBehavior.silenceBehavior}
              onChange={(e) =>
                onChange({
                  ...config,
                  callBehavior: {
                    ...config.callBehavior,
                    silenceBehavior: e.target.value,
                  },
                })
              }
              placeholder="e.g. Ask a brief clarifying question after 5 seconds."
            />
          </div>
        </div>
      </section>

      {/* Safety & Privacy */}
      <section className="agent-card-surface space-y-3.5 rounded-xl border p-4 shadow-2xs">
        <div className="flex items-center gap-2.5 border-b border-border/70 pb-3">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <h3 className="text-[15px] font-semibold text-foreground">Safety &amp; Privacy</h3>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="agent-privacy-behavior"
            className="block text-[13px] font-medium text-foreground"
          >
            Privacy &amp; Verification Rules
          </label>
          <Textarea
            id="agent-privacy-behavior"
            rows={2}
            value={config.safety.privacyBehavior || ""}
            onChange={(e) =>
              onChange({
                ...config,
                safety: {
                  ...config.safety,
                  privacyBehavior: e.target.value,
                },
              })
            }
            placeholder="e.g. Verify email or phone before sharing account info. Never request passwords or CVV."
          />
        </div>
      </section>
    </div>
  );
}
