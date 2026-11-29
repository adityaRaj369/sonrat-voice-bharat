"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bookmark,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Headphones,
  PhoneOff,
  RefreshCw,
  Search,
  ThumbsDown,
  ThumbsUp,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import DataTable, { type DataTableColumn } from "@/components/common/DataTable";
import Pagination from "@/components/common/Pagination";
import WorkspacePanel from "@/components/common/workspacepanel/WorkspacePanel";
import PermissionGate from "@/components/security/PermissionGate";
import StatusPill from "@/components/ui/StatusPill";
import OutboundCallDetailDrawer from "./components/OutboundCallDetailDrawer";
import { useToast } from "@/components/ui";
import StatusFilterDropdown from "@/components/ui/StatusFilterDropdown";
import { useWorkspaceState } from "@/hooks/workspace/useWorkspaceState";
import { useDataReady } from "@/context/DataReadyContext";
import { campaignsApi } from "@/services/api/campaigns";
import type { Campaign, CampaignReport, CampaignReportLead } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import cx from "@/utils/cx";
import { useSalesNewData } from "./hooks/useSalesNewData";
import SalesNewFilter from "./components/SalesNewFilter";
import {
  FilterToolbarSearch,
  FilterToolbarRefresh,
  FilterToolbarSummary,
} from "@/components/common/FilterToolbar";
import { useTaxonomyOptions } from "@/hooks/use-taxonomy-options";
import { useAuth } from "@/hooks/use-auth";

const OUTCOME_OPTIONS = [
  {
    value: "all",
    label: "All leads",
    description: "Every lead in this sale",
    dotClass: "bg-slate-400",
  },
  {
    value: "interested",
    label: "Interested",
    description: "Interested, callback, appointment, converted",
    dotClass: "bg-emerald-500",
    textClass: "text-emerald-400",
  },
  {
    value: "not_interested",
    label: "Not interested",
    description: "Explicitly declined",
    dotClass: "bg-rose-500",
    textClass: "text-rose-400",
  },
  {
    value: "callback",
    label: "Callback",
    description: "Asked to be called later",
    dotClass: "bg-sky-500",
    textClass: "text-sky-400",
  },
  {
    value: "converted",
    label: "Converted",
    description: "Sale or appointment won",
    dotClass: "bg-violet-500",
    textClass: "text-violet-400",
  },
  {
    value: "unreachable",
    label: "Unreachable",
    description: "No answer, busy, failed, wrong number",
    dotClass: "bg-amber-500",
    textClass: "text-amber-400",
  },
  {
    value: "hung_up",
    label: "Hung up",
    description: "Completed without captured outcome",
    dotClass: "bg-slate-400",
    textClass: "text-foreground",
  },
];

const OUTCOME_OPTION_DECOR = Object.fromEntries(
  OUTCOME_OPTIONS.map((option) => [option.value, option]),
);

const REPORT_DRAWER_SECTIONS = [
  {
    id: 0,
    title: "Leads & Outcomes",
    shortTitle: "Leads",
    subtitle: "Full roster of dialed contacts, status & evidence",
    icon: Users,
  },
  {
    id: 1,
    title: "Performance Metrics",
    shortTitle: "Metrics",
    subtitle: "Conversion rate, reachability & attempt breakdown",
    icon: TrendingUp,
  },
  {
    id: 2,
    title: "Export & Audit",
    shortTitle: "Export",
    subtitle: "Download report spreadsheet and call metadata",
    icon: Download,
  },
];

function StatCard({
  label,
  value,
  icon: Icon,
  variant = "default",
}: {
  label: string;
  value: React.ReactNode;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  variant?: "default" | "success" | "danger" | "warning";
}) {
  const variantStyles = {
    default: {
      text: "text-foreground",
      iconBg: "border-primary/25 bg-primary/10 text-primary",
    },
    success: {
      text: "text-emerald-400",
      iconBg: "border-emerald-500/25 bg-emerald-500/10 text-emerald-400",
    },
    danger: {
      text: "text-rose-400",
      iconBg: "border-rose-500/25 bg-rose-500/10 text-rose-400",
    },
    warning: {
      text: "text-amber-400",
      iconBg: "border-amber-500/25 bg-amber-500/10 text-amber-400",
    },
  }[variant];

  return (
    <div className="agent-card-surface flex items-center justify-between rounded-xl border p-4 shadow-2xs">
      <div>
        <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
          {label}
        </span>
        <span className={cx("mt-1.5 text-2xl font-black tracking-tight block font-mono", variantStyles.text)}>
          {value}
        </span>
      </div>
      <div className={cx("flex h-9 w-9 items-center justify-center rounded-lg border", variantStyles.iconBg)}>
        <Icon size={18} />
      </div>
    </div>
  );
}

function renderOutcomePill(outcomeValue?: string | null) {
  const norm = String(outcomeValue || "").toUpperCase();

  if (
    norm === "COMPLETED" ||
    norm === "CONVERTED" ||
    norm === "INTERESTED" ||
    norm === "APPOINTMENT_BOOKED" ||
    norm === "CALLBACK_REQUESTED"
  ) {
    const label =
      norm === "COMPLETED"
        ? "Completed"
        : norm === "CONVERTED"
          ? "Converted"
          : norm === "INTERESTED"
            ? "Interested"
            : norm === "APPOINTMENT_BOOKED"
              ? "Appointment Booked"
              : "Callback Requested";
    return (
      <span className="inline-flex h-6 min-w-[76px] items-center justify-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 text-[11px] font-semibold leading-none text-emerald-400 whitespace-nowrap">
        <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
          <Check size={8} strokeWidth={3} />
        </span>
        <span className="block text-center truncate max-w-[85px]" title={label}>{label}</span>
      </span>
    );
  }

  if (
    norm === "NOT_INTERESTED" ||
    norm === "DO_NOT_CALL" ||
    norm === "FAILED"
  ) {
    const label =
      norm === "NOT_INTERESTED"
        ? "Not Interested"
        : norm === "DO_NOT_CALL"
          ? "Do Not Call"
          : "Failed";
    return (
      <span className="inline-flex h-6 min-w-[76px] items-center justify-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/10 px-2.5 text-[11px] font-semibold leading-none text-rose-400 whitespace-nowrap">
        <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-rose-500 text-white">
          <X size={8} strokeWidth={3} />
        </span>
        <span className="block text-center truncate max-w-[85px]" title={label}>{label}</span>
      </span>
    );
  }

  if (
    norm === "NO_ANSWER" ||
    norm === "BUSY" ||
    norm === "UNREACHABLE" ||
    norm === "WRONG_NUMBER" ||
    norm === "PAUSED"
  ) {
    const label =
      norm === "NO_ANSWER"
        ? "No Answer"
        : norm === "BUSY"
          ? "Busy"
          : norm === "UNREACHABLE"
            ? "Unreachable"
            : norm === "WRONG_NUMBER"
              ? "Wrong Number"
              : "Paused";
    return (
      <span className="inline-flex h-6 min-w-[76px] items-center justify-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 text-[11px] font-semibold leading-none text-amber-400 whitespace-nowrap">
        <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-amber-500 text-white">
          <AlertCircle size={8} strokeWidth={3} />
        </span>
        <span className="block text-center truncate max-w-[85px]" title={label}>{label}</span>
      </span>
    );
  }

  if (
    norm === "IN_PROGRESS" ||
    norm === "RINGING" ||
    norm === "CALLING" ||
    norm === "QUEUED"
  ) {
    const label =
      norm === "IN_PROGRESS"
        ? "In Progress"
        : norm === "RINGING"
          ? "Ringing"
          : norm === "CALLING"
            ? "Calling"
            : "Queued";
    return (
      <span className="inline-flex h-6 min-w-[76px] items-center justify-center gap-1.5 rounded-full border border-sky-500/35 bg-sky-500/10 px-2.5 text-[11px] font-semibold leading-none text-sky-400 whitespace-nowrap">
        <span className="h-1.5 w-1.5 rounded-full bg-sky-400 animate-pulse" />
        <span className="block text-center truncate max-w-[85px]" title={label}>{label}</span>
      </span>
    );
  }

  const displayLabel = outcomeValue
    ? outcomeValue
        .replace(/_/g, " ")
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase())
    : "Unknown";

  return (
    <span className="inline-flex h-6 min-w-[70px] w-auto max-w-[120px] items-center justify-center gap-1.5 rounded-full border border-border bg-muted/30 px-2.5 text-[11px] font-medium leading-none text-muted-foreground ring-1 ring-inset ring-border/50 shadow-[0_1px_2px_rgba(0,0,0,0.2)] whitespace-nowrap">
      <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60" />
      <span className="block text-center">{displayLabel}</span>
    </span>
  );
}

function seconds(value?: number | null) {
  if (!value) return "-";
  const mins = Math.floor(value / 60);
  const secs = value % 60;
  return mins ? `${mins}m ${secs}s` : `${secs}s`;
}

function percent(value?: number | null) {
  if (typeof value !== "number") return null;
  return `${Math.round(value * 100)}%`;
}

export default function SalesReportsPage() {
  const { toast } = useToast();
  const { can } = useAuth();
  const canExport = can("campaigns.reports.export");
  const { markPageReady } = useDataReady();
  const notify = useCallback(
    (type: "success" | "error" | "info", msg: string) =>
      toast({
        title: msg,
        variant:
          type === "error" ? "destructive" : type === "success" ? "success" : "default",
      }),
    [toast],
  );

  const sales = useSalesNewData(20, notify);

  useEffect(() => {
    if (!sales.loading) {
      markPageReady();
    }
  }, [sales.loading, markPageReady]);
  const outcomeOptions = useTaxonomyOptions(
    "CAMPAIGNS",
    "SALES_REPORT_OUTCOME",
    OUTCOME_OPTIONS,
    OUTCOME_OPTION_DECOR,
  );
  const workspace = useWorkspaceState();
  const [bookmarkedRows, setBookmarkedRows] = useState<any[]>(() =>
    (Array.isArray(workspace?.bookmarks) ? workspace.bookmarks : [])
      .filter((b) => b?.serviceKey === "sales" || b?.serviceKey === "campaigns")
      .map((b) => {
        const payload = b?.payload && typeof b.payload === "object" ? b.payload : {};
        return {
          ...payload,
          id: (payload as any)?.id || b?.id || b?._id,
          _bookmarkId: b?.id || b?._id,
          bookmarkedAt: b?.savedAt,
        };
      }),
  );

  useEffect(() => {
    const list = Array.isArray(workspace?.bookmarks) ? workspace.bookmarks : [];
    setBookmarkedRows(
      list
        .filter((b) => b?.serviceKey === "sales" || b?.serviceKey === "campaigns")
        .map((b) => {
          const payload = b?.payload && typeof b.payload === "object" ? b.payload : {};
          return {
            ...payload,
            id: (payload as any)?.id || b?.id || b?._id,
            _bookmarkId: b?.id || b?._id,
            bookmarkedAt: b?.savedAt,
          };
        }),
    );
  }, [workspace?.bookmarks]);

  const isBookmarked = useCallback(
    (row: Campaign) =>
      bookmarkedRows.some(
        (b) => b?.id === row.id || b?._bookmarkId === row.id || b?.key === row.name,
      ),
    [bookmarkedRows],
  );

  const handleToggleBookmark = useCallback(
    async (row: Campaign) => {
      const existing = bookmarkedRows.find(
        (b) => b.id === row.id || b._bookmarkId === row.id || b.key === row.name,
      );

      if (existing) {
        const idToRemove = existing._bookmarkId || existing.id || row.id;
        setBookmarkedRows((prev) =>
          prev.filter((item) => item.id !== row.id && item._bookmarkId !== idToRemove),
        );
        try {
          await workspace.removeBookmark?.(idToRemove);
          notify("info", "Bookmark removed");
        } catch {
          setBookmarkedRows((prev) => [existing, ...prev]);
        }
        return;
      }

      const optimisticBookmark = {
        id: row.id,
        key: row.name,
        name: row.name,
        active: row.status === "RUNNING",
        _bookmarkId: row.id,
        bookmarkedAt: new Date().toISOString(),
      };

      setBookmarkedRows((prev) => [optimisticBookmark, ...prev]);

      try {
        await workspace.addBookmark?.({
          serviceKey: "sales",
          route: "/sales",
          label: row.name || "Sale Campaign",
          payload: {
            id: row.id,
            key: row.name,
            name: row.name,
            status: row.status,
            description: row.description || "",
          },
        });
        notify("success", "Bookmark saved");
      } catch {
        setBookmarkedRows((prev) =>
          prev.filter((item) => item.id !== row.id),
        );
      }
    },
    [bookmarkedRows, notify, workspace],
  );

  const [selected, setSelected] = useState<Campaign | null>(null);
  const [selectedCallId, setSelectedCallId] = useState<string | null>(null);
  const [drawerSection, setDrawerSection] = useState<number>(0);
  const [drawerSummaryOpen, setDrawerSummaryOpen] = useState(false);
  const [report, setReport] = useState<CampaignReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportPage, setReportPage] = useState(0);
  const [reportPageSize, setReportPageSize] = useState(20);
  const [reportCursors, setReportCursors] = useState<Array<string | undefined>>([
    undefined,
  ]);
  const [outcome, setOutcome] = useState("all");
  const [leadSearch, setLeadSearch] = useState("");

  const loadReport = useCallback(
    async (campaign: Campaign, page = 0, cursor?: string) => {
      setReportLoading(true);
      try {
        const data = await campaignsApi.report(campaign.id, {
          cursor,
          limit: reportPageSize,
          outcome,
          search: leadSearch.trim() || undefined,
        });
        setReport(data);
        setReportPage(page);
        setReportCursors((prev) => {
          const next = prev.slice(0, page + 1);
          next[page] = cursor;
          if (data.nextCursor) next[page + 1] = data.nextCursor;
          return next;
        });
      } catch (err: any) {
        notify("error", err?.message || "Failed to load campaign report");
      } finally {
        setReportLoading(false);
      }
    },
    [leadSearch, notify, outcome, reportPageSize],
  );

  useEffect(() => {
    if (selected) void loadReport(selected, 0, undefined);
  }, [loadReport, selected, outcome, reportPageSize]);

  const openReport = useCallback((campaign: Campaign) => {
    setSelected(campaign);
    setDrawerSection(0);
    setDrawerSummaryOpen(false);
    setReport(null);
    setReportPage(0);
    setReportCursors([undefined]);
  }, []);

  const rows = report?.items ?? [];
  const reportTotalPages = Math.max(1, report?.hasMore ? reportPage + 2 : reportPage + 1);

  const exportRows = useCallback(async () => {
    if (!selected) return;
    try {
      const exportedItems = [];
      let cursor: string | undefined;
      let data;
      do {
        const page = await campaignsApi.reportExport(selected.id, {
          limit: 1000,
          cursor,
          outcome,
          search: leadSearch.trim() || undefined,
        });
        data ??= page;
        exportedItems.push(...page.items);
        cursor = page.hasMore ? page.nextCursor ?? undefined : undefined;
      } while (cursor);
      if (!data) return;
      const { utils, writeFile } = await import("xlsx");
      const worksheet = utils.json_to_sheet(
        exportedItems.map((lead) => ({
          Campaign: data.campaign.name,
          "Lead name": lead.contact.name,
          Phone: lead.contact.normalizedPhone || lead.contact.rawPhone,
          Email: lead.contact.email || "",
          Company: lead.contact.company || "",
          "Call status": lead.latestCall?.status || lead.status,
          Outcome: lead.latestCall?.outcome || "",
          "Interested level": lead.latestCall?.interestLevel || "",
          "Lead status": lead.latestCall?.leadStatus || "",
          Sentiment: lead.latestCall?.sentiment || "",
          Summary: lead.latestCall?.summary || "",
          Evidence: lead.latestCall?.evidence?.map((item) => item.text).join(" | ") || "",
          Confidence: percent(lead.latestCall?.confidence) || "",
          "Next action": lead.latestCall?.nextAction || "",
          Attempts: lead.attemptCount,
          Duration: seconds(lead.latestCall?.durationSeconds),
          Recording: lead.latestCall?.recordingAvailable ? "Yes" : "No",
          Transcript: lead.latestCall?.transcriptAvailable ? "Yes" : "No",
          "Last call": lead.latestCall?.startedAt
            ? formatDate(lead.latestCall.startedAt)
            : "",
          Notes: lead.contact.notes || "",
        })),
      );
      const workbook = utils.book_new();
      utils.book_append_sheet(workbook, worksheet, "Lead report");
      writeFile(workbook, `${data.campaign.name.replace(/[^\w-]+/g, "_")}_report.xlsx`);
      notify("success", "Excel report downloaded");
    } catch (err: any) {
      notify("error", err?.message || "Failed to export report");
    }
  }, [leadSearch, notify, outcome, selected]);

  const stats = useMemo(() => {
    const outcomes = report?.stats.outcomes ?? {};
    const calls = report?.stats.calls ?? {};
    return {
      total: report?.stats.totalLeads ?? 0,
      interested:
        (outcomes.INTERESTED ?? 0) +
        (outcomes.CALLBACK_REQUESTED ?? 0) +
        (outcomes.APPOINTMENT_BOOKED ?? 0) +
        (outcomes.CONVERTED ?? 0),
      notInterested: outcomes.NOT_INTERESTED ?? 0,
      unreachable: (calls.NO_ANSWER ?? 0) + (calls.BUSY ?? 0) + (calls.FAILED ?? 0),
    };
  }, [report]);

  // Main Campaigns Table Columns matching Sales module format
  const campaignColumns: DataTableColumn<Campaign>[] = useMemo(
    () => [
      {
        key: "status",
        label: "Status",
        width: "120px",
        sticky: true,
        stickyLeft: "0px",
        renderCell: (row) => {
          const isRunning = row.status === "RUNNING";
          const label = isRunning
            ? "Running"
            : row.status === "PAUSED"
              ? "Paused"
              : row.status === "COMPLETED"
                ? "Done"
                : row.status === "CANCELLED"
                  ? "Cancelled"
                  : "Draft";
          return <StatusPill value={isRunning} trueLabel="Running" falseLabel={label} />;
        },
      },
      {
        key: "name",
        label: "Sale Campaign",
        mobilePrimary: true,
        width: "210px",
        sortable: true,
        sticky: true,
        stickyLeft: "120px",
        renderCell: (row) => (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                void handleToggleBookmark(row);
              }}
              className={`shrink-0 text-muted-foreground hover:text-foreground ${
                isBookmarked(row) ? "text-foreground" : ""
              } relative group/bookmark cursor-pointer`}
            >
              <Bookmark size={14} className={isBookmarked(row) ? "fill-foreground text-foreground" : ""} />
              <span className="pointer-events-none absolute left-full top-1/2 ml-2 -translate-y-1/2 whitespace-nowrap rounded-md bg-card border border-border text-foreground px-2 py-1 text-[10px] font-semibold shadow-lg opacity-0 group-hover/bookmark:opacity-100 transition-opacity z-50">
                {isBookmarked(row) ? "Remove bookmark" : "Bookmark sale"}
              </span>
            </button>
            <button
              type="button"
              className="text-left text-[12px] font-bold text-foreground underline decoration-border underline-offset-4 hover:decoration-muted-foreground truncate max-w-[190px] cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                openReport(row);
              }}
            >
              {row.name || "—"}
            </button>
          </div>
        ),
      },
      {
        key: "agent",
        label: "Assigned Agent",
        width: "150px",
        sortable: true,
        renderCell: (row) => (
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary border border-primary/20">
              <Bot className="h-3.5 w-3.5" />
            </span>
            <span className="truncate text-[12px] font-semibold text-foreground">
              {row.agent?.name || "Unassigned"}
            </span>
          </div>
        ),
      },
      {
        key: "objective",
        label: "Sales Objective",
        width: "210px",
        renderCell: (row) => (
          <span
            className="block max-w-[200px] truncate text-[12px] font-medium text-muted-foreground"
            title={row.objective || row.description || undefined}
          >
            {row.objective || row.description || "—"}
          </span>
        ),
      },
      {
        key: "callingHours",
        label: "Calling Hours",
        width: "140px",
        renderCell: (row) => (
          <span className="text-[12px] font-medium text-muted-foreground whitespace-nowrap">
            {row.callingHoursStart || "09:00"}–{row.callingHoursEnd || "18:00"} ({row.timezone || "UTC"})
          </span>
        ),
      },
      {
        key: "updatedAt",
        label: "Updated (UTC)",
        width: "140px",
        sortable: true,
        renderCell: (row) => (
          <span className="text-[12px] font-medium text-muted-foreground whitespace-nowrap">
            {formatDate(row.updatedAt || row.createdAt)}
          </span>
        ),
      },
      {
        key: "report",
        label: "",
        width: "110px",
        align: "right",
        renderCell: (row) => (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              openReport(row);
            }}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border bg-card/60 px-2.5 text-[11px] font-bold text-foreground shadow-xs transition-colors hover:bg-muted/50 cursor-pointer whitespace-nowrap"
          >
            <FileText size={13} className="text-muted-foreground" />
            View leads
          </button>
        ),
      },
    ],
    [handleToggleBookmark, isBookmarked, openReport],
  );

function formatCompactDate(value?: string | Date | null): string {
  if (!value) return "—";
  try {
    const date = typeof value === "string" ? new Date(value) : value;
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  } catch {
    return "—";
  }
}

  // Drawer Lead Report Table Columns matching DataTable design system
  const leadColumns: DataTableColumn<CampaignReportLead>[] = useMemo(
    () => [
      {
        key: "lead",
        label: "Contact",
        mobilePrimary: true,
        width: "135px",
        renderCell: (lead) => (
          <div>
            <div className="font-bold text-foreground text-[12px] truncate" title={lead.contact.name}>
              {lead.contact.name || "Unknown Lead"}
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-muted-foreground truncate">
              {lead.contact.normalizedPhone || lead.contact.rawPhone || "—"}
            </div>
            {lead.contact.email ? (
              <div className="mt-0.5 text-[11px] text-muted-foreground/80 truncate max-w-[125px]" title={lead.contact.email}>
                {lead.contact.email}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        key: "company",
        label: "Company",
        width: "90px",
        renderCell: (lead) => {
          const company = lead.contact.company;
          const source = lead.contact.source && lead.contact.source !== "seed" ? lead.contact.source : null;
          const notes = lead.contact.notes;
          const subtext = notes || source;

          return (
            <div>
              <div className="font-medium text-foreground text-[12px] truncate" title={company || undefined}>
                {company || "—"}
              </div>
              {subtext ? (
                <div className="mt-0.5 text-[11px] text-muted-foreground truncate max-w-[85px]" title={subtext}>
                  {subtext}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        key: "outcome",
        label: "Outcome",
        width: "130px",
        renderCell: (lead) => {
          const outcomeValue =
            lead.latestCall?.outcome || lead.latestCall?.status || lead.status;
          return (
            <div className="flex flex-col items-start">
              {renderOutcomePill(outcomeValue)}
              <div className="mt-1 text-[11px] font-medium text-muted-foreground whitespace-nowrap">
                {lead.attemptCount} attempt{lead.attemptCount === 1 ? "" : "s"} ·{" "}
                {seconds(lead.latestCall?.durationSeconds)}
              </div>
            </div>
          );
        },
      },
      {
        key: "summary",
        label: "Call Summary",
        width: "260px",
        renderCell: (lead) => {
          const text =
            lead.latestCall?.summary ||
            lead.latestCall?.failureReason ||
            "No call summary captured yet.";
          const isPlaceholder =
            !lead.latestCall?.summary && !lead.latestCall?.failureReason;
          return (
            <div
              className={cx(
                "line-clamp-2 text-[11.5px] leading-relaxed",
                isPlaceholder ? "text-muted-foreground/60 italic" : "text-muted-foreground",
              )}
              title={text}
            >
              {text}
            </div>
          );
        },
      },
      {
        key: "evidence",
        label: "Call Evidence",
        width: "145px",
        renderCell: (lead) => (
          <div className="space-y-1">
            {lead.latestCall?.evidence?.[0]?.text ? (
              <div
                className="line-clamp-1 font-medium text-foreground/90 italic text-[10.5px]"
                title={lead.latestCall.evidence[0].text}
              >
                &ldquo;{lead.latestCall.evidence[0].text}&rdquo;
              </div>
            ) : null}
            <div className="flex flex-col gap-1">
              <span
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold border transition-colors whitespace-nowrap w-fit",
                  lead.latestCall?.recordingAvailable
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-400"
                    : "border-border/60 bg-muted/20 text-muted-foreground/60",
                )}
                title={lead.latestCall?.recordingAvailable ? "Recording saved" : "No recording available"}
              >
                <Headphones size={10} className="shrink-0" />
                {lead.latestCall?.recordingAvailable ? "Audio saved" : "No audio"}
              </span>
              <span
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold border transition-colors whitespace-nowrap w-fit",
                  lead.latestCall?.transcriptAvailable
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-400"
                    : "border-border/60 bg-muted/20 text-muted-foreground/60",
                )}
                title={lead.latestCall?.transcriptAvailable ? "Transcript saved" : "No transcript available"}
              >
                <FileText size={10} className="shrink-0" />
                {lead.latestCall?.transcriptAvailable ? "Transcript" : "No transcript"}
              </span>
            </div>
          </div>
        ),
      },
      {
        key: "nextAction",
        label: "Next Action",
        width: "135px",
        renderCell: (lead) => {
          const nextAction = lead.latestCall?.nextAction;
          const nextAttempt = lead.nextAttemptAt;
          const startedAt = lead.latestCall?.startedAt;

          return (
            <div>
              <div className="font-semibold text-foreground text-[12px] truncate" title={nextAction || undefined}>
                {nextAction || "—"}
              </div>
              <div className="mt-0.5 text-[10.5px] text-muted-foreground truncate">
                {nextAttempt
                  ? `Due ${formatCompactDate(nextAttempt)}`
                  : startedAt
                    ? `Called ${formatCompactDate(startedAt)}`
                    : "Not called yet"}
              </div>
            </div>
          );
        },
      },
      {
        key: "action",
        label: "",
        width: "56px",
        align: "center",
        renderCell: (lead) =>
          lead.latestCall?.id ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedCallId(lead.latestCall!.id);
              }}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border/80 bg-card/90 text-muted-foreground shadow-2xs transition-all hover:border-primary/50 hover:bg-muted hover:text-foreground cursor-pointer active:scale-95 shrink-0"
              title="View call details"
            >
              <ExternalLink size={13} />
            </button>
          ) : null,
      },
    ],
    [setSelectedCallId],
  );

  return (
    <PermissionGate permission="campaigns.read">
      <div className="flex h-full flex-col overflow-hidden bg-card text-foreground">
        {/* Top Header Filter Strip - strictly matching Sales module */}
        <div className="border-b border-border px-6 py-2">
          <div className="flex flex-wrap items-center justify-between gap-3 py-2">
            <div className="flex items-center gap-2 flex-wrap flex-1">
              <SalesNewFilter
                activeTab="reports"
                queryName={sales.queryName}
                setQueryName={sales.setQueryName}
                queryStatus={sales.queryStatus}
                setQueryStatus={sales.setQueryStatus}
                queryAgentId={sales.queryAgentId}
                setQueryAgentId={sales.setQueryAgentId}
                onSubmit={sales.applyFilter}
                onRefresh={sales.refresh}
              />
            </div>
          </div>

          <div className="pb-1 pt-1 text-[12px] font-medium text-muted-foreground">
            {!sales.loading && (
              <span>
                Showing <b>{sales.startIdx}</b>–<b>{sales.endIdx}</b> of <b>{sales.total}</b>
              </span>
            )}
          </div>
        </div>

        {/* Data Table & Pagination Section - strictly matching Sales module */}
        <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-hidden">
            <DataTable<Campaign>
              columns={campaignColumns}
              data={sales.rows}
              loading={sales.loading}
              sortState={sales.sortState}
              onSortChange={sales.handleSortChange}
              rowKey={(row) => row.id}
              onRowClick={openReport}
            />
          </div>

          <Pagination
            page={sales.page}
            totalPages={sales.totalPages}
            pageSize={sales.pageSize}
            onFirst={() => sales.setPage(0)}
            onPrev={() => sales.setPage((p) => Math.max(0, p - 1))}
            onNext={() => sales.setPage((p) => Math.min(sales.totalPages - 1, p + 1))}
            onLast={() => sales.setPage(sales.totalPages - 1)}
            onPageSizeChange={(v) => {
              sales.setPageSize(v);
              sales.setPage(0);
            }}
          />
        </div>

        <WorkspacePanel
          isOpen={Boolean(selected)}
          onClose={() => {
            setSelected(null);
            setSelectedCallId(null);
          }}
          title={selected?.name || "Sales report"}
          subtitle="Reports"
          description="Lead outcomes, call evidence, recordings, and exportable sales intelligence."
          widthClass="w-full max-w-[1200px] sm:w-[90vw]"
        >
          <div className="sonrat-form agent-config-form flex h-full min-h-0 flex-col bg-transparent text-foreground">
            {/* Main Body (Left Rail + Right Canvas) */}
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
              {/* Left Rail */}
              <aside
                className={cx(
                  "agent-rail-surface shrink-0 border-b border-border text-foreground md:flex md:w-[244px] md:flex-col md:justify-between md:overflow-y-auto md:border-b-0 md:border-r",
                  drawerSummaryOpen && "max-h-[46vh] overflow-y-auto md:max-h-none",
                )}
              >
                {/* Mobile Compact Rail */}
                <div className="space-y-2.5 p-3 md:hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        Section {drawerSection + 1} of {REPORT_DRAWER_SECTIONS.length}
                      </span>
                      <span className="inline-flex items-center rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        {selected?.status || "Live"}
                      </span>
                    </div>

                    <button
                      type="button"
                      aria-expanded={drawerSummaryOpen}
                      onClick={() => setDrawerSummaryOpen((prev) => !prev)}
                      className="agent-pill-surface inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/50 focus-ring cursor-pointer"
                    >
                      <span>Summary</span>
                      {drawerSummaryOpen ? (
                        <ChevronUp size={14} className="text-muted-foreground" />
                      ) : (
                        <ChevronDown size={14} className="text-muted-foreground" />
                      )}
                    </button>
                  </div>

                  <nav aria-label="Report sections" className="flex flex-wrap gap-1.5">
                    {REPORT_DRAWER_SECTIONS.map((sec) => {
                      const isActive = drawerSection === sec.id;
                      const Icon = sec.icon;
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => setDrawerSection(sec.id)}
                          className={cx(
                            "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors focus-ring cursor-pointer",
                            isActive
                              ? "border-primary bg-primary/15 text-foreground font-semibold"
                              : "border-border/60 bg-transparent text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <span
                            className={cx(
                              "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-[11px] font-semibold",
                              isActive
                                ? "bg-primary !text-primary-foreground font-bold"
                                : "bg-muted text-muted-foreground",
                            )}
                          >
                            <Icon size={12} />
                          </span>
                          <span>{sec.shortTitle}</span>
                        </button>
                      );
                    })}
                  </nav>

                  {drawerSummaryOpen && (
                    <div className="pt-1">
                      <div className="agent-card-surface rounded-lg border p-3 shadow-2xs">
                        <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
                          <span className="text-xs font-semibold text-foreground">Campaign Summary</span>
                          <span className="inline-flex items-center rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 leading-none">
                            {selected?.status || "Live"}
                          </span>
                        </div>
                        <dl className="mt-2.5 space-y-1.5 text-xs">
                          <div className="flex items-baseline justify-between gap-2">
                            <dt className="shrink-0 text-muted-foreground">Campaign</dt>
                            <dd className="truncate text-right font-semibold text-foreground">
                              {selected?.name || "Untitled Campaign"}
                            </dd>
                          </div>
                          <div className="flex items-baseline justify-between gap-2">
                            <dt className="shrink-0 text-muted-foreground">Agent</dt>
                            <dd className="truncate text-right font-medium text-foreground">
                              {selected?.agent?.name || "Ava (Default)"}
                            </dd>
                          </div>
                          <div className="flex items-baseline justify-between gap-2">
                            <dt className="shrink-0 text-muted-foreground">Total Leads</dt>
                            <dd className="truncate text-right font-medium text-foreground font-mono">
                              {stats.total}
                            </dd>
                          </div>
                        </dl>
                      </div>
                    </div>
                  )}
                </div>

                {/* Desktop Left Rail */}
                <div className="hidden md:flex md:flex-1 md:flex-col md:justify-between md:gap-4 md:p-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Report Sections
                      </span>
                      <span className="text-xs font-medium text-muted-foreground">
                        {drawerSection + 1} / {REPORT_DRAWER_SECTIONS.length}
                      </span>
                    </div>

                    <nav aria-label="Report sections" className="space-y-1">
                      {REPORT_DRAWER_SECTIONS.map((sec) => {
                        const isActive = drawerSection === sec.id;
                        const Icon = sec.icon;
                        return (
                          <button
                            key={sec.id}
                            type="button"
                            onClick={() => setDrawerSection(sec.id)}
                            className={cx(
                              "group flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors focus-ring cursor-pointer",
                              isActive
                                ? "border-primary/45 bg-[hsl(var(--agent-card))] shadow-2xs"
                                : "border-transparent hover:border-border/70 hover:bg-[hsl(var(--agent-card)/0.6)]",
                            )}
                          >
                            <div
                              className={cx(
                                "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold transition-colors",
                                isActive
                                  ? "bg-primary !text-primary-foreground font-bold shadow-2xs"
                                  : "bg-muted text-muted-foreground group-hover:text-foreground",
                              )}
                            >
                              <Icon size={14} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <span
                                className={cx(
                                  "block truncate text-[13px] font-medium leading-tight",
                                  isActive
                                    ? "font-semibold text-foreground"
                                    : "text-muted-foreground group-hover:text-foreground",
                                )}
                              >
                                {sec.title}
                              </span>
                              {isActive && (
                                <p className="mt-1 text-xs text-muted-foreground leading-relaxed line-clamp-2">
                                  {sec.subtitle}
                                </p>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </nav>
                  </div>

                  {/* Campaign Summary Card at bottom */}
                  <div className="agent-card-surface rounded-lg border p-3 shadow-2xs">
                    <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
                      <span className="text-xs font-semibold text-foreground">Campaign Summary</span>
                      <span className="inline-flex items-center rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 leading-none">
                        {selected?.status || "Live"}
                      </span>
                    </div>

                    <dl className="mt-2.5 space-y-1.5 text-xs">
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="shrink-0 text-muted-foreground">Campaign</dt>
                        <dd className="truncate text-right font-semibold text-foreground">
                          {selected?.name || "Untitled Campaign"}
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="shrink-0 text-muted-foreground">Agent</dt>
                        <dd className="truncate text-right font-medium text-foreground">
                          {selected?.agent?.name || "Ava (Default)"}
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="shrink-0 text-muted-foreground">Total Leads</dt>
                        <dd className="truncate text-right font-medium text-foreground font-mono">
                          {stats.total}
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="shrink-0 text-muted-foreground">Interested</dt>
                        <dd className="truncate text-right font-semibold text-emerald-400 font-mono">
                          {stats.interested}
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="shrink-0 text-muted-foreground">Unreachable</dt>
                        <dd className="truncate text-right font-medium text-amber-400 font-mono">
                          {stats.unreachable}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </aside>

              {/* Right Active Step Canvas */}
              <div className="agent-canvas-surface min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-4 pb-6 sm:p-6 sm:pb-8">
                <div className="w-full space-y-5">
                  {/* Section 0: Leads & Outcomes */}
                  {drawerSection === 0 && (
                    <div className="space-y-5 animate-in fade-in duration-150">
                      <div className="space-y-1.5">
                        <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
                          Campaign Leads &amp; Dispositions
                        </h2>
                        <p className="text-[13px] leading-relaxed text-muted-foreground">
                          Lead outcomes, call evidence, recordings, and exportable sales intelligence.
                        </p>
                      </div>

                      {/* 4 Metric KPI Cards */}
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <StatCard label="Total Leads" value={stats.total} icon={Users} variant="default" />
                        <StatCard label="Interested" value={stats.interested} icon={ThumbsUp} variant="success" />
                        <StatCard label="Not Interested" value={stats.notInterested} icon={ThumbsDown} variant="danger" />
                        <StatCard label="Unreachable" value={stats.unreachable} icon={PhoneOff} variant="warning" />
                      </div>

                      {/* Leads Table Card Container */}
                      <section className="agent-card-surface rounded-xl border overflow-hidden shadow-2xs">
                        {/* Filter Toolbar */}
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 p-3.5 bg-[hsl(var(--agent-card))]">
                          <div className="flex items-center gap-2 flex-wrap flex-1">
                            <div className="relative flex-1 min-w-[200px] max-w-sm">
                              <Search
                                size={14}
                                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                              />
                              <input
                                value={leadSearch}
                                onChange={(event) => setLeadSearch(event.target.value)}
                                onKeyDown={(event) => {
                                  if (event.key === "Enter" && selected) {
                                    setReportCursors([undefined]);
                                    void loadReport(selected, 0, undefined);
                                  }
                                }}
                                placeholder="Search lead, phone, company..."
                                className="w-full h-9 rounded-lg border border-border/80 bg-[hsl(var(--agent-field))] agent-input-icon-left pr-4 text-xs font-medium text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none shadow-2xs transition-all"
                              />
                            </div>
                            <StatusFilterDropdown
                              value={outcome}
                              onChange={(value: string) => {
                                setOutcome(value || "all");
                                setReportPage(0);
                                setReportCursors([undefined]);
                              }}
                              options={outcomeOptions}
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                if (!selected) return;
                                setReportCursors([undefined]);
                                void loadReport(selected, 0, undefined);
                              }}
                              className="h-9 gap-1.5 whitespace-nowrap !border-[hsl(var(--agent-field-border))] !bg-[hsl(var(--agent-card))] px-3 text-xs font-medium !text-foreground hover:!bg-[hsl(var(--agent-card-hover))]"
                            >
                              <RefreshCw size={13} />
                              Refresh
                            </Button>
                          </div>
                          {canExport && (
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              onClick={exportRows}
                              className="h-9 gap-1.5 whitespace-nowrap px-3.5 text-xs font-semibold shadow-xs"
                            >
                              <Download size={14} />
                              Download Excel
                            </Button>
                          )}
                        </div>

                        {/* Showing Count Indicator */}
                        <div className="border-b border-border/60 px-4 py-2 text-xs font-medium text-muted-foreground bg-[hsl(var(--agent-field))]">
                          {!reportLoading && (
                            <span>
                              Showing <b>{rows.length > 0 ? reportPage * reportPageSize + 1 : 0}</b>–
                              <b>{Math.min((reportPage + 1) * reportPageSize, rows.length + reportPage * reportPageSize)}</b> of{" "}
                              <b>{stats.total || rows.length}</b>
                            </span>
                          )}
                        </div>

                        {/* DataTable */}
                        <div>
                          <DataTable<CampaignReportLead>
                            columns={leadColumns}
                            data={rows}
                            loading={reportLoading}
                            rowKey={(lead) => lead.id}
                            onRowClick={(lead) => {
                              if (lead.latestCall?.id) {
                                setSelectedCallId(lead.latestCall.id);
                              }
                            }}
                            emptyState={
                              <div className="flex flex-col items-center justify-center py-16 text-center">
                                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary mb-3">
                                  <Users size={22} />
                                </div>
                                <div className="text-sm font-semibold text-foreground">No leads found</div>
                                <div className="text-xs text-muted-foreground mt-1 max-w-xs leading-relaxed">
                                  No leads match the selected filter or search criteria for this campaign.
                                </div>
                              </div>
                            }
                          />
                        </div>

                        {/* Pagination */}
                        <div className="border-t border-border/70 bg-[hsl(var(--agent-card))]">
                          <Pagination
                            page={reportPage}
                            totalPages={reportTotalPages}
                            pageSize={reportPageSize}
                            onFirst={() => {
                              if (selected) void loadReport(selected, 0, undefined);
                            }}
                            onPrev={() => {
                              if (!selected) return;
                              const nextPage = Math.max(0, reportPage - 1);
                              void loadReport(selected, nextPage, reportCursors[nextPage]);
                            }}
                            onNext={() => {
                              if (!selected || !report?.hasMore) return;
                              const nextPage = reportPage + 1;
                              void loadReport(
                                selected,
                                nextPage,
                                report.nextCursor ?? reportCursors[nextPage],
                              );
                            }}
                            onLast={() => {
                              if (!selected) return;
                              void loadReport(selected, reportPage, reportCursors[reportPage]);
                            }}
                            onPageSizeChange={(v) => {
                              setReportPageSize(v);
                              setReportPage(0);
                              setReportCursors([undefined]);
                            }}
                          />
                        </div>
                      </section>
                    </div>
                  )}

                  {/* Section 1: Performance Metrics */}
                  {drawerSection === 1 && (
                    <div className="space-y-5 animate-in fade-in duration-150">
                      <div className="space-y-1.5">
                        <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
                          Campaign Performance &amp; Analytics
                        </h2>
                        <p className="text-[13px] leading-relaxed text-muted-foreground">
                          Conversion ratios, reachability rates, and calling parameters for this campaign.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div className="agent-card-surface space-y-1.5 rounded-xl border p-4 shadow-2xs">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                            Contactability Rate
                          </span>
                          <span className="text-2xl font-black text-foreground font-mono block">
                            {stats.total > 0
                              ? `${Math.round(((stats.total - stats.unreachable) / stats.total) * 100)}%`
                              : "0%"}
                          </span>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            Percentage of dialed leads that answered and connected.
                          </p>
                        </div>

                        <div className="agent-card-surface space-y-1.5 rounded-xl border p-4 shadow-2xs">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                            Positive Engagement
                          </span>
                          <span className="text-2xl font-black text-emerald-400 font-mono block">
                            {stats.total > 0
                              ? `${Math.round((stats.interested / stats.total) * 100)}%`
                              : "0%"}
                          </span>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            Leads marked as interested, meeting scheduled, or converted.
                          </p>
                        </div>

                        <div className="agent-card-surface space-y-1.5 rounded-xl border p-4 shadow-2xs">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                            Decline Rate
                          </span>
                          <span className="text-2xl font-black text-rose-400 font-mono block">
                            {stats.total > 0
                              ? `${Math.round((stats.notInterested / stats.total) * 100)}%`
                              : "0%"}
                          </span>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            Leads who declined or requested not to be contacted.
                          </p>
                        </div>
                      </div>

                      <section className="agent-card-surface space-y-4 rounded-xl border p-5 shadow-2xs">
                        <div className="flex items-center gap-2.5 border-b border-border/70 pb-3">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                            <Clock size={16} />
                          </div>
                          <h3 className="text-[15px] font-semibold text-foreground">
                            Calling Rules &amp; Schedule
                          </h3>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                          <div className="agent-choice-card rounded-lg border p-3">
                            <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">
                              Calling Window
                            </span>
                            <span className="mt-1 font-semibold text-foreground block">
                              {selected?.callingHoursStart || "09:00"} – {selected?.callingHoursEnd || "18:00"}
                            </span>
                          </div>

                          <div className="agent-choice-card rounded-lg border p-3">
                            <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">
                              Timezone
                            </span>
                            <span className="mt-1 font-semibold text-foreground block">
                              {selected?.timezone || "UTC"}
                            </span>
                          </div>

                          <div className="agent-choice-card rounded-lg border p-3">
                            <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">
                              Concurrency
                            </span>
                            <span className="mt-1 font-semibold text-foreground block">
                              {selected?.concurrencyLimit || 1} lines
                            </span>
                          </div>
                        </div>
                      </section>
                    </div>
                  )}

                  {/* Section 2: Export & Audit */}
                  {drawerSection === 2 && (
                    <div className="space-y-5 animate-in fade-in duration-150">
                      <div className="space-y-1.5">
                        <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
                          Export &amp; Audit Log
                        </h2>
                        <p className="text-[13px] leading-relaxed text-muted-foreground">
                          Export all campaign call recordings, speech transcripts, and disposition records.
                        </p>
                      </div>

                      <section className="agent-card-surface space-y-4 rounded-xl border p-5 shadow-2xs">
                        <div className="flex items-start gap-3 border-b border-border/70 pb-3.5">
                          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                            <Download size={16} />
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <h3 className="text-[15px] font-semibold text-foreground">
                              Export Full Campaign Spreadsheet
                            </h3>
                            <p className="text-xs text-muted-foreground leading-relaxed">
                              Download complete lead records, call duration, outcome tags, and AI summaries in XLSX format.
                            </p>
                          </div>
                        </div>

                        <div className="agent-choice-card flex flex-col items-start justify-between gap-3 rounded-lg border p-4 sm:flex-row sm:items-center">
                          <div className="space-y-0.5">
                            <span className="text-xs font-semibold text-foreground block">
                              Microsoft Excel (.xlsx) Report
                            </span>
                            <span className="text-[11px] text-muted-foreground block">
                              Includes all {stats.total} leads with call evidence and verified timestamps.
                            </span>
                          </div>
                          {canExport && (
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              onClick={exportRows}
                              className="h-9 gap-1.5 whitespace-nowrap px-3.5 text-xs font-semibold shadow-xs"
                            >
                              <Download size={14} />
                              Download Excel
                            </Button>
                          )}
                        </div>
                      </section>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Sticky Bottom Action Bar */}
            <footer className="agent-footer-surface flex shrink-0 items-center justify-between gap-2 border-t px-3 py-2.5 sm:px-5 sm:py-3">
              {/* Left: Campaign Status */}
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  {selected?.status || "Live"} · {stats.total} {stats.total === 1 ? "lead" : "leads"}
                </span>
                <span className="hidden text-xs text-muted-foreground sm:inline">
                  Agent: {selected?.agent?.name || "Ava"}
                </span>
              </div>

              {/* Right: Actions */}
              <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
                {canExport && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={exportRows}
                    className="h-10 gap-1 whitespace-nowrap !border-[hsl(var(--agent-field-border))] !bg-[hsl(var(--agent-card))] px-2.5 text-xs font-medium !text-foreground hover:!bg-[hsl(var(--agent-card-hover))] md:h-9 sm:px-3 sm:text-[13px]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Excel
                  </Button>
                )}

                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setSelected(null);
                    setSelectedCallId(null);
                  }}
                  className="h-10 gap-1 whitespace-nowrap px-3 text-xs font-semibold shadow-xs md:h-9 sm:gap-1.5 sm:px-3.5 sm:text-[13px]"
                >
                  <X className="h-3.5 w-3.5" />
                  Close
                </Button>
              </div>
            </footer>
          </div>
        </WorkspacePanel>

        {selectedCallId && (
          <WorkspacePanel
            isOpen={Boolean(selectedCallId)}
            onClose={() => setSelectedCallId(null)}
            title="Outbound Call Details"
            subtitle="Outbound Calls"
            description="Inspect call intelligence, live audio playback, conversation transcript, and telephony logs"
            widthClass="w-full max-w-[1200px] sm:w-[90vw]"
          >
            <OutboundCallDetailDrawer
              callId={selectedCallId}
              onClose={() => setSelectedCallId(null)}
            />
          </WorkspacePanel>
        )}
      </div>
    </PermissionGate>
  );
}
