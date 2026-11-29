"use client";

import React from "react";
import { TrendingUp, PhoneCall, FileText } from "lucide-react";
import cx from "@/utils/cx";
import { useWorkspaceNav } from "@/components/workspace/WorkspaceNav";

export type SalesSubpageTabsProps = {
  activeTab: "sales" | "calls" | "reports";
  counts?: {
    sales?: number;
    calls?: number;
    reports?: number;
  };
};

export default function SalesSubpageTabs({
  activeTab,
  counts,
}: SalesSubpageTabsProps) {
  const { navigate } = useWorkspaceNav();

  return (
    <div className="order-first flex h-11 w-full shrink-0 items-center overflow-x-auto rounded-lg border border-border bg-muted/40 p-0.5 sm:h-8 sm:w-auto">
      <button
        type="button"
        onClick={() => navigate("/sales")}
        className={cx(
          "flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[10.5px] font-bold uppercase tracking-wider transition-all cursor-pointer sm:h-7",
          activeTab === "sales"
            ? "bg-card text-foreground shadow-xs border border-border/50"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <TrendingUp
          size={12}
          className={activeTab === "sales" ? "text-emerald-500" : "text-muted-foreground"}
        />
        Sales{counts?.sales !== undefined ? ` (${counts.sales})` : ""}
      </button>

      <button
        type="button"
        onClick={() => navigate("/sales/calls")}
        className={cx(
          "flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[10.5px] font-bold uppercase tracking-wider transition-all cursor-pointer sm:h-7",
          activeTab === "calls"
            ? "bg-card text-foreground shadow-xs border border-border/50"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <PhoneCall
          size={12}
          className={activeTab === "calls" ? "text-emerald-500" : "text-muted-foreground"}
        />
        Outbound Calls{counts?.calls !== undefined ? ` (${counts.calls})` : ""}
      </button>

      <button
        type="button"
        onClick={() => navigate("/sales/reports")}
        className={cx(
          "flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[10.5px] font-bold uppercase tracking-wider transition-all cursor-pointer sm:h-7",
          activeTab === "reports"
            ? "bg-card text-foreground shadow-xs border border-border/50"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <FileText
          size={12}
          className={activeTab === "reports" ? "text-emerald-500" : "text-muted-foreground"}
        />
        Reports{counts?.reports !== undefined ? ` (${counts.reports})` : ""}
      </button>
    </div>
  );
}
