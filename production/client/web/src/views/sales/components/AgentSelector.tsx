"use client";

import React, { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Agent } from "@/lib/types";

export interface AgentSelectorProps {
  agents: Agent[];
  value: string;
  onChange: (agentId: string) => void;
  required?: boolean;
  error?: string;
}

function getAgentLanguage(agent: Agent): string {
  const cfg = agent.draftConfig as
    | { languages?: { defaultLanguage?: unknown } }
    | undefined;
  return typeof cfg?.languages?.defaultLanguage === "string"
    ? cfg.languages.defaultLanguage
    : "";
}

export default function AgentSelector({
  agents,
  value,
  onChange,
  required = false,
  error,
}: AgentSelectorProps) {
  const [search, setSearch] = useState("");

  const filteredAgents = useMemo(() => {
    if (!search.trim()) return agents;
    const q = search.toLowerCase().trim();
    return agents.filter((a) => {
      const voiceLang = getAgentLanguage(a);
      return (
        a.name.toLowerCase().includes(q) ||
        voiceLang.toLowerCase().includes(q) ||
        a.status.toLowerCase().includes(q)
      );
    });
  }, [agents, search]);

  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === value) ?? null,
    [agents, value],
  );

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-1 text-[13px] font-medium text-foreground">
          Assigned AI Voice Agent{" "}
          {required && <span className="font-bold text-primary">*</span>}
        </label>

        {selectedAgent && (
          <span className="inline-flex shrink-0 items-center rounded-full border border-primary/40 px-2.5 py-0.5 text-[11px] font-medium leading-none text-primary">
            Selected: {selectedAgent.name}
          </span>
        )}
      </div>

      {/* Compact Search Bar */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Search ${agents.length} ${agents.length === 1 ? "agent" : "agents"} by name or language...`}
          className="agent-input-icon-left w-full !pl-9"
        />
      </div>

      {/* Compact Radio Tile Grid — outline only on selection, no filler icons */}
      <div
        role="radiogroup"
        aria-label="Assigned AI Voice Agent"
        aria-invalid={Boolean(error)}
        className={cn(
          "max-h-56 space-y-1.5 overflow-y-auto pr-0.5",
          error && "rounded-lg border border-destructive/50 p-1.5",
        )}
      >
        {filteredAgents.length === 0 ? (
          <div className="agent-choice-card rounded-lg border px-3 py-5 text-center">
            <p className="text-xs font-medium text-foreground">
              {agents.length === 0
                ? "No compatible outbound agents available"
                : `No agents matching "${search}"`}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Create or enable an Outbound Sales or Lead Qualification agent in Agents.
            </p>
          </div>
        ) : (
          filteredAgents.map((agent) => {
            const isSelected = value === agent.id;
            const radioId = `campaign-agent-${agent.id}`;
            const langCode = getAgentLanguage(agent);

            return (
              <label
                key={agent.id}
                htmlFor={radioId}
                className={cn(
                  "agent-choice-card flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors focus-within:ring-2 focus-within:ring-primary/35",
                  isSelected && "agent-choice-selected",
                )}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <input
                    id={radioId}
                    type="radio"
                    name="campaign-agent"
                    value={agent.id}
                    checked={isSelected}
                    onChange={() => onChange(agent.id)}
                    className="cursor-pointer"
                  />

                  <span className="truncate text-[13px] font-medium leading-normal text-foreground">
                    {agent.name}
                  </span>

                  {langCode && (
                    <span className="shrink-0 text-[11px] font-normal uppercase tracking-wide text-muted-foreground">
                      {langCode}
                    </span>
                  )}
                </div>

                <span
                  className={cn(
                    "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide leading-none",
                    agent.status === "PUBLISHED"
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-border bg-transparent text-muted-foreground",
                  )}
                >
                  {agent.status}
                </span>
              </label>
            );
          })
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium leading-normal text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
