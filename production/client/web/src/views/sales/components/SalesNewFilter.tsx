"use client";

import React, { memo } from "react";
import { ChevronDown, RefreshCw, Search } from "lucide-react";
import FilterDropdown from "@/components/ui/FilterDropdown";
import StatusFilterDropdown, {
  type StatusFilterOption,
} from "@/components/ui/StatusFilterDropdown";
import { useAgents } from "@/hooks/use-agents";
import { useTaxonomyOptions } from "@/hooks/use-taxonomy-options";
import SalesSubpageTabs from "./SalesSubpageTabs";

export type SalesNewFilterProps = {
  activeTab?: "sales" | "calls" | "reports";
  queryName: string;
  setQueryName: (value: string) => void;
  queryStatus: string;
  setQueryStatus: (value: string) => void;
  queryAgentId: string;
  setQueryAgentId: (value: string) => void;
  onSubmit?: () => void;
  onRefresh?: () => void;
};

const CAMPAIGN_STATUS_OPTIONS: StatusFilterOption[] = [
  {
    value: "",
    label: "All Status",
    description: "Show all sales campaigns",
    dotClass: "bg-slate-400",
    textClass: "text-foreground",
  },
  {
    value: "RUNNING",
    label: "Running / Active",
    description: "Currently dialing leads",
    dotClass: "bg-emerald-500",
    textClass: "text-emerald-400",
  },
  {
    value: "DRAFT",
    label: "Draft",
    description: "Configured but not launched",
    dotClass: "bg-amber-500",
    textClass: "text-amber-400",
  },
  {
    value: "PAUSED",
    label: "Paused",
    description: "Dialer temporarily halted",
    dotClass: "bg-blue-500",
    textClass: "text-blue-400",
  },
  {
    value: "COMPLETED",
    label: "Completed",
    description: "All leads exhausted",
    dotClass: "bg-purple-500",
    textClass: "text-purple-400",
  },
  {
    value: "CANCELLED",
    label: "Cancelled",
    description: "Terminated campaign",
    dotClass: "bg-rose-500",
    textClass: "text-rose-400",
  },
];

const CAMPAIGN_STATUS_DECOR = Object.fromEntries(
  CAMPAIGN_STATUS_OPTIONS.map((option) => [option.value, option]),
);

const SalesNewFilter = memo(function SalesNewFilter({
  activeTab = "sales",
  queryName,
  setQueryName,
  queryStatus,
  setQueryStatus,
  queryAgentId,
  setQueryAgentId,
  onSubmit,
  onRefresh,
}: SalesNewFilterProps) {
  const agents = useAgents({ limit: 100 });
  const agentList = agents.data?.items || [];
  const statusOptions = useTaxonomyOptions(
    "CAMPAIGNS",
    "CAMPAIGN_STATE",
    CAMPAIGN_STATUS_OPTIONS,
    CAMPAIGN_STATUS_DECOR,
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.();
      }}
      className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
    >
      <SalesSubpageTabs activeTab={activeTab} />

      <div className="relative min-w-0 flex-[1_1_100%] sm:min-w-[200px] sm:max-w-xs">
        <Search
          size={14}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
        />
        <input
          className="h-11 w-full rounded-lg border border-border bg-card/60 pl-9 pr-4 text-[12px] font-medium text-foreground placeholder:text-muted-foreground outline-none focus:border-border transition-all sm:h-8"
          placeholder="Search sales campaigns..."
          value={queryName}
          onChange={(e) => setQueryName(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      </div>

      <FilterDropdown
        value={queryAgentId}
        onChange={setQueryAgentId}
        options={agentList.map((ag) => ({ value: ag.id, label: ag.name }))}
        allLabel="All Assigned Agents"
        allValue=""
      />

      <StatusFilterDropdown
        value={queryStatus}
        onChange={setQueryStatus}
        options={statusOptions}
      />

      <button
        type="button"
        className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-border bg-card/60 px-3 text-[11px] font-bold text-muted-foreground shadow-xs transition-colors hover:border-border hover:bg-muted/50 hover:text-foreground cursor-pointer sm:h-8"
        onClick={onRefresh}
      >
        <RefreshCw size={12} />
        Refresh
      </button>
    </form>
  );
});

export default SalesNewFilter;
