"use client";

import React, { memo } from "react";
import { ChevronDown, RefreshCw, RotateCcw, Search } from "lucide-react";
import FilterDropdown from "@/components/ui/FilterDropdown";
import StatusFilterDropdown, {
  type StatusFilterOption,
} from "@/components/ui/StatusFilterDropdown";
import { useAgents } from "@/hooks/use-agents";
import { useTaxonomyOptions } from "@/hooks/use-taxonomy-options";
import SalesSubpageTabs from "./SalesSubpageTabs";

export type OutboundCallsFilterProps = {
  activeTab?: "sales" | "calls" | "reports";
  querySearch: string;
  setQuerySearch: (value: string) => void;
  queryStatus: string;
  setQueryStatus: (value: string) => void;
  queryAgentId: string;
  setQueryAgentId: (value: string) => void;
  onSubmit?: () => void;
  onReset?: () => void;
  onRefresh?: () => void;
  isFetching?: boolean;
};

const CALL_STATUS_OPTIONS: StatusFilterOption[] = [
  {
    value: "",
    label: "All Status",
    description: "Show all outbound sales calls",
    dotClass: "bg-slate-400",
    textClass: "text-foreground",
  },
  {
    value: "COMPLETED",
    label: "Completed",
    description: "Call successfully connected & finished",
    dotClass: "bg-emerald-500",
    textClass: "text-emerald-400",
  },
  {
    value: "AI_ACTIVE",
    label: "Active / In Call",
    description: "AI agent currently speaking with lead",
    dotClass: "bg-blue-500",
    textClass: "text-blue-400",
  },
  {
    value: "RINGING",
    label: "Ringing",
    description: "Dialing recipient handset",
    dotClass: "bg-sky-500",
    textClass: "text-sky-700",
  },
  {
    value: "QUEUED",
    label: "Queued",
    description: "Pending dialer dispatch",
    dotClass: "bg-amber-500",
    textClass: "text-amber-400",
  },
  {
    value: "NO_ANSWER",
    label: "No Answer",
    description: "Call rang out without pick-up",
    dotClass: "bg-rose-400",
    textClass: "text-rose-400",
  },
  {
    value: "BUSY",
    label: "Busy Line",
    description: "Line engaged or rejected",
    dotClass: "bg-orange-500",
    textClass: "text-orange-700",
  },
  {
    value: "FAILED",
    label: "Failed",
    description: "Telephony connection error",
    dotClass: "bg-rose-600",
    textClass: "text-rose-400",
  },
];

const CALL_STATUS_DECOR = Object.fromEntries(
  CALL_STATUS_OPTIONS.map((option) => [option.value, option]),
);

const OutboundCallsFilter = memo(function OutboundCallsFilter({
  activeTab = "calls",
  querySearch,
  setQuerySearch,
  queryStatus,
  setQueryStatus,
  queryAgentId,
  setQueryAgentId,
  onSubmit,
  onReset,
  onRefresh,
  isFetching = false,
}: OutboundCallsFilterProps) {
  const agents = useAgents({ limit: 100 });
  const agentList = agents.data?.items || [];
  const statusOptions = useTaxonomyOptions(
    "CAMPAIGNS",
    "CALL_STATUS",
    CALL_STATUS_OPTIONS,
    CALL_STATUS_DECOR,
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
          className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
        <input
          className="h-11 w-full rounded-lg border border-border bg-card/60 pl-9 pr-4 text-[12px] font-medium text-foreground placeholder:text-muted-foreground outline-none focus:border-border transition-all sm:h-8"
          placeholder="Search by contact, phone, or agent..."
          value={querySearch}
          onChange={(e) => setQuerySearch(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      </div>

      <FilterDropdown
        value={queryAgentId}
        onChange={setQueryAgentId}
        options={agentList.map((ag) => ({ value: ag.id, label: ag.name }))}
        allLabel="All Assigned Agents"
      />

      <StatusFilterDropdown
        value={queryStatus}
        onChange={setQueryStatus}
        options={statusOptions}
      />

      {(querySearch || queryStatus || queryAgentId) && onReset && (
        <button
          type="button"
          onClick={onReset}
          className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-border bg-card/60 px-3 text-[11px] font-bold text-muted-foreground shadow-xs transition-colors hover:border-border hover:bg-muted/50 hover:text-foreground cursor-pointer sm:h-8"
        >
          <RotateCcw size={12} />
          Reset
        </button>
      )}

      <button
        type="button"
        className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-border bg-card/60 px-3 text-[11px] font-bold text-muted-foreground shadow-xs transition-colors hover:border-border hover:bg-muted/50 hover:text-foreground cursor-pointer sm:h-8"
        onClick={onRefresh}
      >
        <RefreshCw size={12} className={isFetching ? "animate-spin" : ""} />
        Refresh
      </button>
    </form>
  );
});

export default OutboundCallsFilter;
