"use client";

import React, { memo } from "react";
import { ChevronDown, RefreshCw, Search } from "lucide-react";
import FilterDropdown from "@/components/ui/FilterDropdown";
import StatusFilterDropdown, {
  type StatusFilterOption,
} from "@/components/ui/StatusFilterDropdown";
import { useTaxonomyOptions } from "@/hooks/use-taxonomy-options";

export type AgentNewFilterProps = {
  queryName: string;
  setQueryName: (value: string) => void;
  queryDescription?: string;
  setQueryDescription?: (value: string) => void;
  queryStatus: string;
  setQueryStatus: (value: string) => void;
  queryPurpose: string;
  setQueryPurpose: (value: string) => void;
  onSubmit?: () => void;
  onRefresh?: () => void;
};

const AGENT_STATUS_OPTIONS: StatusFilterOption[] = [
  {
    value: "",
    label: "All Status",
    description: "Show all agents",
    dotClass: "bg-slate-400",
    textClass: "text-foreground",
  },
  {
    value: "PUBLISHED",
    label: "Live / Published",
    description: "Active production agents",
    dotClass: "bg-emerald-500",
    textClass: "text-emerald-400",
  },
  {
    value: "DRAFT",
    label: "Draft",
    description: "In-development agents",
    dotClass: "bg-amber-500",
    textClass: "text-amber-400",
  },
  {
    value: "ARCHIVED",
    label: "Archived",
    description: "Inactive / archived agents",
    dotClass: "bg-rose-500",
    textClass: "text-rose-400",
  },
];

const PURPOSE_OPTIONS = [
  { value: "", label: "All Purposes" },
  { value: "sales", label: "Sales" },
  { value: "support", label: "Support" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "hybrid", label: "Hybrid" },
];

const AGENT_STATUS_DECOR = Object.fromEntries(
  AGENT_STATUS_OPTIONS.map((option) => [option.value, option]),
);

const AgentNewFilter = memo(function AgentNewFilter({
  queryName,
  setQueryName,
  queryDescription: _queryDescription = "",
  setQueryDescription: _setQueryDescription,
  queryStatus,
  setQueryStatus,
  queryPurpose,
  setQueryPurpose,
  onSubmit,
  onRefresh,
}: AgentNewFilterProps) {
  const statusOptions = useTaxonomyOptions(
    "AGENTS",
    "AGENT_STATUS",
    AGENT_STATUS_OPTIONS,
    AGENT_STATUS_DECOR,
  );
  const purposeOptions = useTaxonomyOptions("AGENTS", "AGENT_PURPOSE", PURPOSE_OPTIONS);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.();
      }}
      className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
    >
      <div className="relative min-w-0 flex-[1_1_100%] sm:min-w-[200px] sm:max-w-xs">
        <Search
          size={14}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
        <input
          className="h-11 w-full rounded-lg border border-border bg-card/60 pl-9 pr-4 text-[12px] font-medium text-foreground placeholder:text-muted-foreground outline-none focus:border-border transition-all sm:h-8"
          placeholder="Search agents by name or description..."
          value={queryName}
          onChange={(e) => setQueryName(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      </div>

      <FilterDropdown
        value={queryPurpose}
        onChange={setQueryPurpose}
        options={purposeOptions}
        allLabel="All Purposes"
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

export default AgentNewFilter;
