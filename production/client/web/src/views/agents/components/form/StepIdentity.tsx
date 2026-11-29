"use client";

import React from "react";
import { Bot, Building2, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { AgentConfig } from "@sonrat/shared";
import { defaultToolsForPurpose } from "@sonrat/shared";
import { useAgents } from "@/hooks/use-agents";
import { PURPOSE_OPTIONS, type AgentPurposeKey } from "./agent-form-defaults";

interface StepIdentityProps {
  config: AgentConfig;
  onChange: (next: AgentConfig) => void;
  errors: Record<string, string>;
  agentId?: string;
}

export function StepIdentity({ config, onChange, errors, agentId }: StepIdentityProps) {
  const { data: directory } = useAgents({ limit: 100 });
  const selectedPurposes = config.general.purposes ?? [config.general.purpose];
  const routing = config.general.routing ?? { enabled: false, agentIds: [], description: "", maxHandoffs: 5 };
  const candidates = (directory?.items ?? []).filter(agent => agent.id !== agentId && agent.status === "PUBLISHED" && agent.activeVersionId);
  const selectedOption =
    PURPOSE_OPTIONS.find((opt) => opt.key === config.general.purpose) ?? PURPOSE_OPTIONS[0];

  const handlePurposeSelect = (purpose: AgentPurposeKey) => {
    const selected = PURPOSE_OPTIONS.find((p) => p.key === purpose);
    const purposes = selectedPurposes.includes(purpose) ? selectedPurposes.filter(value => value !== purpose) : [...selectedPurposes, purpose];
    if (!purposes.length) return;
    const newTools = [...new Set(purposes.flatMap(defaultToolsForPurpose))];

    onChange({
      ...config,
      general: {
        ...config.general,
        purpose: purposes[0]!,
        purposes,
        role:
          config.general.role === "Company representative" && selected
            ? selected.recommendedRole
            : config.general.role,
      },
      sales: {
        ...config.sales,
        primaryObjective:
          purpose === "sales" || purpose === "lead_qualification"
            ? selected?.recommendedObjective || config.sales.primaryObjective
            : config.sales.primaryObjective,
      },
      tools: {
        enabledTools: newTools,
      },
    });
  };

  return (
    <div className="w-full max-w-4xl space-y-5">
      <div className="space-y-1.5">
        <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
          Assistant Identity &amp; Purpose
        </h2>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Choose a mission, persona, and company profile.
        </p>
      </div>

      {/* Primary Mission & Capability */}
      <fieldset className="w-full" aria-labelledby="mission-section-heading">
        <div className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
          <div className="flex items-start gap-3 border-b border-border/70 pb-3.5">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3
                  id="mission-section-heading"
                  className="text-[15px] font-semibold leading-snug text-foreground"
                >
                  Agent Capabilities
                </h3>
                {selectedOption && (
                  <span className="inline-flex shrink-0 items-center rounded-full border border-primary/40 px-2.5 py-0.5 text-[11px] font-medium leading-none text-primary">
                    {selectedOption.badge}
                  </span>
                )}
              </div>
              {selectedOption && (
                <p
                  id="mission-feature-description"
                  className="text-xs leading-relaxed text-muted-foreground"
                >
                  {selectedOption.description}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {PURPOSE_OPTIONS.map((opt) => {
              const isSelected = selectedPurposes.includes(opt.key);
              const radioId = `purpose-option-${opt.key}`;

              return (
                <label
                  key={opt.key}
                  htmlFor={radioId}
                  className={cn(
                    "agent-choice-card flex w-full cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors focus-within:ring-2 focus-within:ring-primary/35",
                    isSelected && "agent-choice-selected",
                  )}
                >
                  <input
                    id={radioId}
                    type="checkbox"
                    value={opt.key}
                    checked={isSelected}
                    aria-label={`${opt.title} (${opt.badge}): ${opt.description}`}
                    onChange={() => handlePurposeSelect(opt.key)}
                    className="cursor-pointer"
                  />

                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium leading-normal text-foreground">
                    {opt.title}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      </fieldset>

      <section className="space-y-3 rounded-xl border border-border p-5">
        <label className="flex gap-2 items-center text-sm font-medium">
          <input type="checkbox" checked={routing.enabled} onChange={event => onChange({ ...config, general: { ...config.general, routing: { ...routing, enabled: event.target.checked } } })} />
          Route requests to specialist agents
        </label>
        <p className="text-xs text-muted-foreground">Select published agents from your organisation. The assistant preserves the caller’s language and conversation when switching specialists.</p>
        {routing.enabled && <>
          {candidates.length === 0 && <p className="text-sm">Publish another agent to enable routing.</p>}
          {candidates.map(agent => <label key={agent.id} className="flex gap-2 items-center text-sm">
            <input type="checkbox" checked={routing.agentIds.includes(agent.id)} onChange={event => onChange({ ...config, general: { ...config.general, routing: { ...routing, agentIds: event.target.checked ? [...routing.agentIds, agent.id] : routing.agentIds.filter(id => id !== agent.id) } } })} />
            {agent.name}
          </label>)}
          <label className="block text-sm">Specialist expertise
            <Textarea value={routing.description} maxLength={500} placeholder="For example: billing complaints and refunds" onChange={event => onChange({ ...config, general: { ...config.general, routing: { ...routing, description: event.target.value } } })} />
          </label>
        </>}
      </section>

      {/* General Persona */}
      <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
        <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
            <Bot className="h-4 w-4" />
          </div>
          <h3 className="text-[15px] font-semibold leading-snug text-foreground">
            General Persona
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Agent Name */}
          <div className="space-y-1.5">
            <label
              htmlFor="agent-general-name"
              className="flex items-center gap-1 text-[13px] font-medium text-foreground"
            >
              Agent Name <span className="font-bold text-primary">*</span>
            </label>
            <Input
              id="agent-general-name"
              value={config.general.name}
              onChange={(e) =>
                onChange({
                  ...config,
                  general: { ...config.general, name: e.target.value },
                })
              }
              placeholder={"e.g. Sarah \u2014 Senior Outreach Specialist"}
              aria-invalid={Boolean(errors["general.name"])}
              aria-describedby={errors["general.name"] ? "agent-name-error" : "agent-name-help"}
            />
            {errors["general.name"] ? (
              <p id="agent-name-error" role="alert" className="text-xs font-medium leading-normal text-destructive">
                {errors["general.name"]}
              </p>
            ) : (
              <p id="agent-name-help" className="text-xs leading-normal text-muted-foreground">
                Internal dashboard name only.
              </p>
            )}
          </div>

          {/* Spoken Role */}
          <div className="space-y-1.5">
            <label
              htmlFor="agent-general-role"
              className="flex items-center gap-1 text-[13px] font-medium text-foreground"
            >
              Spoken Role / Title <span className="font-bold text-primary">*</span>
            </label>
            <Input
              id="agent-general-role"
              value={config.general.role}
              onChange={(e) =>
                onChange({
                  ...config,
                  general: { ...config.general, role: e.target.value },
                })
              }
              placeholder="How the agent introduces itself (e.g. Client Advisor)"
              aria-invalid={Boolean(errors["general.role"])}
              aria-describedby={errors["general.role"] ? "agent-role-error" : undefined}
            />
            {errors["general.role"] && (
              <p id="agent-role-error" role="alert" className="text-xs font-medium leading-normal text-destructive">
                {errors["general.role"]}
              </p>
            )}
          </div>
        </div>

        {/* Internal Description */}
        <div className="space-y-1.5">
          <label
            htmlFor="agent-general-description"
            className="block text-[13px] font-medium text-foreground"
          >
            Internal Notes
          </label>
          <Textarea
            id="agent-general-description"
            rows={2}
            value={config.general.description || ""}
            onChange={(e) =>
              onChange({
                ...config,
                general: { ...config.general, description: e.target.value },
              })
            }
            placeholder="Optional team notes or campaign scope (not spoken on calls)..."
          />
        </div>
      </section>

      {/* Company Context */}
      <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
        <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
            <Building2 className="h-4 w-4" />
          </div>
          <h3 className="text-[15px] font-semibold leading-snug text-foreground">
            Company Context
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Company Name */}
          <div className="space-y-1.5">
            <label
              htmlFor="agent-company-name"
              className="flex items-center gap-1 text-[13px] font-medium text-foreground"
            >
              Company Name <span className="font-bold text-primary">*</span>
            </label>
            <Input
              id="agent-company-name"
              value={config.company.companyName}
              onChange={(e) =>
                onChange({
                  ...config,
                  company: { ...config.company, companyName: e.target.value },
                })
              }
              placeholder="e.g. Acme Corporation"
              aria-invalid={Boolean(errors["company.companyName"])}
              aria-describedby={errors["company.companyName"] ? "agent-company-error" : undefined}
            />
            {errors["company.companyName"] && (
              <p id="agent-company-error" role="alert" className="text-xs font-medium leading-normal text-destructive">
                {errors["company.companyName"]}
              </p>
            )}
          </div>

          {/* Website */}
          <div className="space-y-1.5">
            <label
              htmlFor="agent-company-website"
              className="block text-[13px] font-medium text-foreground"
            >
              Website / URL
            </label>
            <Input
              id="agent-company-website"
              value={config.company.website || ""}
              onChange={(e) =>
                onChange({
                  ...config,
                  company: { ...config.company, website: e.target.value },
                })
              }
              placeholder="https://example.com"
            />
          </div>

          {/* Industry */}
          <div className="space-y-1.5">
            <label
              htmlFor="agent-general-industry"
              className="block text-[13px] font-medium text-foreground"
            >
              Industry / Vertical
            </label>
            <Input
              id="agent-general-industry"
              value={config.general.industry || ""}
              onChange={(e) =>
                onChange({
                  ...config,
                  general: { ...config.general, industry: e.target.value },
                })
              }
              placeholder="e.g. Healthcare, Real Estate, SaaS"
            />
          </div>

          {/* Timezone */}
          <div className="space-y-1.5">
            <label
              htmlFor="agent-company-timezone"
              className="block text-[13px] font-medium text-foreground"
            >
              Operating Timezone
            </label>
            <Input
              id="agent-company-timezone"
              value={config.company.timezone || "UTC"}
              onChange={(e) =>
                onChange({
                  ...config,
                  company: { ...config.company, timezone: e.target.value },
                })
              }
              placeholder="e.g. Asia/Kolkata or America/New_York"
            />
          </div>
        </div>

        {/* Company Overview */}
        <div className="space-y-1.5">
          <label
            htmlFor="agent-company-description"
            className="block text-[13px] font-medium text-foreground"
          >
            Company Overview
          </label>
          <Textarea
            id="agent-company-description"
            rows={2}
            value={config.company.companyDescription || ""}
            onChange={(e) =>
              onChange({
                ...config,
                company: { ...config.company, companyDescription: e.target.value },
              })
            }
            placeholder="Brief summary of products or services shared with the AI during calls..."
          />
        </div>
      </section>
    </div>
  );
}
