"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bot,
  Clock,
  Download,
  Headphones,
  Megaphone,
  PhoneCall,
  PhoneIncoming,
  PhoneOutgoing,
  RefreshCw,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAuth } from "@/hooks/use-auth";
import { useDataReady } from "@/context/DataReadyContext";
import { analyticsApi } from "@/services/api/analytics";
import { useWorkspaceNav } from "@/components/workspace/WorkspaceNav";
import type { AnalyticsOverview } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import DataTable, { type DataTableColumn } from "@/components/common/DataTable";
import cx from "@/utils/cx";

const TIMEFRAME_OPTIONS = [
  { label: "24h", value: 1 },
  { label: "7d", value: 7 },
  { label: "30d", value: 30 },
  { label: "All", value: 0 },
];

const OUTCOME_COLORS: Record<string, string> = {
  CONVERTED: "#10b981",
  INTERESTED: "#06b6d4",
  CALLBACK_REQUESTED: "#3b82f6",
  COMPLETED: "#6366f1",
  NOT_INTERESTED: "#f59e0b",
  BUSY: "#f43f5e",
  NO_ANSWER: "#94a3b8",
  FAILED: "#ef4444",
};

export default function AnalyticsHomePage() {
  const { data: auth } = useAuth();
  const { navigate } = useWorkspaceNav();
  const { markPageReady } = useDataReady();

  const [selectedDays, setSelectedDays] = useState<number>(30);
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isMounted, setIsMounted] = useState<boolean>(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const loadAnalytics = useCallback(async (days: number, isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const result = await analyticsApi.overview(days);
      setData(result);
    } catch (err: any) {
      setError(err?.message || "Failed to load analytics.");
    } finally {
      setLoading(false);
      setRefreshing(false);
      markPageReady();
    }
  }, [markPageReady]);

  useEffect(() => {
    void loadAnalytics(selectedDays);
  }, [selectedDays, loadAnalytics]);

  const handleExportXLSX = useCallback(async () => {
    if (!data) return;
    try {
      const { utils, writeFile } = await import("xlsx");
      const wb = utils.book_new();

      const summaryRows = [
        { Metric: "Total Calls", Value: data.totalCalls },
        { Metric: "Connected Calls", Value: data.connectedCalls },
        { Metric: "Connect Rate", Value: `${data.connectRate ?? 0}%` },
        { Metric: "Avg Duration (sec)", Value: data.averageDurationSeconds },
        { Metric: "AI Talk Time (Hours)", Value: data.totalDurationHours ?? 0 },
        { Metric: "Leads", Value: data.leads },
        { Metric: "Active Campaigns", Value: data.activeCampaigns },
        { Metric: "Total Contacts", Value: data.contacts },
        { Metric: "Commerce Orders", Value: data.commerceSnapshot?.totalOrders ?? 0 },
      ];
      utils.book_append_sheet(wb, utils.json_to_sheet(summaryRows), "Summary");

      if (data.callVolumeByDay?.length) {
        utils.book_append_sheet(wb, utils.json_to_sheet(data.callVolumeByDay), "Daily Volume");
      }

      if (data.recentCalls?.length) {
        const callsRows = data.recentCalls.map((c) => ({
          ID: c.id,
          Direction: c.direction,
          Status: c.status,
          Outcome: c.outcome || "N/A",
          DurationSec: c.durationSeconds ?? 0,
          Contact: c.contact?.name || "Customer",
          Phone: c.contact?.normalizedPhone || c.contact?.rawPhone || "N/A",
          Agent: c.agent?.name || "General",
          Date: c.createdAt,
        }));
        utils.book_append_sheet(wb, utils.json_to_sheet(callsRows), "Recent Calls");
      }

      writeFile(wb, `Sonrat_Analytics_${selectedDays || "all"}d.xlsx`);
    } catch (exportErr) {
      console.error("Export failed:", exportErr);
    }
  }, [data, selectedDays]);

  useEffect(() => {
    const onExport = () => void handleExportXLSX();
    window.addEventListener("sonrat-export-dashboard", onExport);
    return () => window.removeEventListener("sonrat-export-dashboard", onExport);
  }, [handleExportXLSX]);

  const pieData = useMemo(() => {
    if (!data?.outcomes?.length) {
      return [
        { name: "Completed", value: data?.completedCalls || 0, color: OUTCOME_COLORS.COMPLETED },
        { name: "Connected", value: data?.connectedCalls || 0, color: OUTCOME_COLORS.INTERESTED },
        {
          name: "Failed / Unreached",
          value: Math.max(0, (data?.totalCalls || 0) - (data?.connectedCalls || 0)),
          color: OUTCOME_COLORS.FAILED,
        },
      ].filter((p) => p.value > 0);
    }
    return data.outcomes.map((o) => ({
      name: o.outcome.replace(/_/g, " "),
      value: o.count,
      color: OUTCOME_COLORS[o.outcome] || "#64748b",
    }));
  }, [data]);

  const trendData = useMemo(() => {
    if (!data?.callVolumeByDay?.length) return [];
    return data.callVolumeByDay.map((d) => ({
      date: formatDate(d.date),
      calls: d.count,
    }));
  }, [data]);

  const hourlyData = useMemo(() => {
    if (!data?.hourlyVolume?.length) return [];
    return data.hourlyVolume;
  }, [data]);

  const recentCallColumns: DataTableColumn<NonNullable<AnalyticsOverview["recentCalls"]>[number]>[] = useMemo(
    () => [
      {
        key: "direction",
        label: "Direction",
        width: "120px",
        renderCell: (call) => (
          <span
            className={cx(
              "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap",
              call.direction === "INBOUND"
                ? "bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-400"
                : "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400",
            )}
          >
            {call.direction === "INBOUND" ? (
              <PhoneIncoming className="h-3 w-3 shrink-0" />
            ) : (
              <PhoneOutgoing className="h-3 w-3 shrink-0" />
            )}
            {call.direction}
          </span>
        ),
      },
      {
        key: "customer",
        label: "Customer",
        mobilePrimary: true,
        width: "200px",
        renderCell: (call) => (
          <div className="min-w-0">
            <div className="font-semibold text-foreground truncate">{call.contact?.name || "Customer"}</div>
            <div className="text-[10px] text-muted-foreground font-mono truncate">
              {call.contact?.normalizedPhone || call.contact?.rawPhone || call.toNumber || "Hidden"}
            </div>
          </div>
        ),
      },
      {
        key: "agent",
        label: "Agent",
        width: "140px",
        renderCell: (call) => (
          <span className="text-muted-foreground font-medium truncate block">
            {call.agent?.name || "Sonrat AI"}
          </span>
        ),
      },
      {
        key: "duration",
        label: "Duration",
        width: "100px",
        renderCell: (call) => (
          <span className="font-mono text-muted-foreground whitespace-nowrap">
            {call.durationSeconds != null ? `${call.durationSeconds}s` : "0s"}
          </span>
        ),
      },
      {
        key: "status",
        label: "Status",
        width: "120px",
        renderCell: (call) => (
          <span
            className={cx(
              "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase whitespace-nowrap",
              call.status === "COMPLETED"
                ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-200 dark:ring-emerald-800"
                : call.status === "AI_ACTIVE" || call.status === "CONNECTED"
                  ? "bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-400 ring-1 ring-sky-200 dark:ring-sky-800"
                  : call.status === "BUSY" || call.status === "NO_ANSWER"
                    ? "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 ring-1 ring-amber-200 dark:ring-amber-800"
                    : "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400 ring-1 ring-rose-200 dark:ring-rose-800",
            )}
          >
            {call.status}
          </span>
        ),
      },
      {
        key: "outcome",
        label: "Outcome",
        width: "140px",
        renderCell: (call) =>
          call.outcome ? (
            <span className="rounded border border-border bg-muted/60 px-1.5 py-0.5 text-[10px] font-semibold text-foreground whitespace-nowrap">
              {call.outcome.replace(/_/g, " ")}
            </span>
          ) : (
            <span className="text-muted-foreground italic text-[11px]">None</span>
          ),
      },
    ],
    [],
  );

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-card text-foreground">
      {/* Simple, Clean Workspace Header */}
      <div className="shrink-0 border-b border-border bg-card px-3 py-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <h1 className="text-base font-bold tracking-tight text-foreground">
              Analytics Overview
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live
            </span>
          </div>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            {/* Simple timeframe selector */}
            <div className="grid min-w-0 flex-1 grid-cols-4 rounded-xl border border-border bg-muted/40 p-0.5 text-xs font-semibold sm:flex sm:flex-none">
              {TIMEFRAME_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSelectedDays(opt.value)}
                  className={cx(
                    "rounded-lg px-2.5 py-1 text-xs transition-all cursor-pointer",
                    selectedDays === opt.value
                      ? "bg-card text-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Sync icon button */}
            <button
              type="button"
              onClick={() => void loadAnalytics(selectedDays, true)}
              disabled={loading || refreshing}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-card/60 text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
              title="Refresh"
            >
              <RefreshCw className={cx("h-3.5 w-3.5", refreshing && "animate-spin text-primary")} />
            </button>

            {/* Export button */}
            <button
              type="button"
              onClick={() => void handleExportXLSX()}
              disabled={!data}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary hover:bg-primary/90 px-3 py-1 text-xs font-bold text-primary-foreground transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Full-Width Content Canvas */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-4 space-y-5 sm:px-6 sm:py-5 sm:space-y-6">
        {error && (
          <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* 6 Key Metrics */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {/* Card 1: Total Calls */}
          <div className="rounded-xl border border-border bg-muted/20 hover:bg-muted/30 p-4 transition-all hover:shadow-xs rounded-xl">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-[11px] font-bold uppercase tracking-wider">Total Calls</span>
              <PhoneCall className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-foreground">
              {loading ? "..." : (data?.totalCalls ?? 0).toLocaleString()}
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span className="font-semibold text-indigo-600 dark:text-indigo-400">{data?.connectedCalls ?? 0}</span> connected
            </div>
          </div>

          {/* Card 2: Connect Rate */}
          <div className="rounded-xl border border-border bg-muted/20 hover:bg-muted/30 p-4 transition-all hover:shadow-xs rounded-xl">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-[11px] font-bold uppercase tracking-wider">Connect Rate</span>
              <TrendingUp className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
              {loading ? "..." : `${data?.connectRate ?? 0}%`}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              Target: <span className="font-semibold">22-30%</span>
            </div>
          </div>

          {/* Card 3: AI Talk Time */}
          <div className="rounded-xl border border-border bg-muted/20 hover:bg-muted/30 p-4 transition-all hover:shadow-xs rounded-xl">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-[11px] font-bold uppercase tracking-wider">Talk Time</span>
              <Clock className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-foreground">
              {loading ? "..." : `${data?.totalDurationHours ?? 0}h`}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              Avg: <span className="font-semibold">{data?.averageDurationSeconds ?? 0}s</span>
            </div>
          </div>

          {/* Card 4: Qualified Leads */}
          <div className="rounded-xl border border-border bg-muted/20 hover:bg-muted/30 p-4 transition-all hover:shadow-xs rounded-xl">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-[11px] font-bold uppercase tracking-wider">Leads</span>
              <Sparkles className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-violet-600 dark:text-violet-400">
              {loading ? "..." : data?.leads ?? 0}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              Callbacks: <span className="font-semibold">{data?.callbacks ?? 0}</span>
            </div>
          </div>

          {/* Card 5: Active Calls */}
          <div className="rounded-xl border border-border bg-muted/20 hover:bg-muted/30 p-4 transition-all hover:shadow-xs rounded-xl">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-[11px] font-bold uppercase tracking-wider">Active</span>
              <Activity className="h-3.5 w-3.5 text-amber-500" />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-foreground">
              {loading ? "..." : data?.activeCalls ?? 0}
            </div>
            <div className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
              In runtime
            </div>
          </div>

          {/* Card 6: Commerce Orders */}
          <div className="rounded-xl border border-border bg-muted/20 hover:bg-muted/30 p-4 transition-all hover:shadow-xs rounded-xl">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-[11px] font-bold uppercase tracking-wider">Orders</span>
              <ShoppingCart className="h-3.5 w-3.5 text-rose-500" />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-foreground">
              {loading ? "..." : data?.commerceSnapshot?.totalOrders ?? 0}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              ₹{((data?.commerceSnapshot?.revenueMinor ?? 0) / 100).toLocaleString()}
            </div>
          </div>
        </div>

        {/* Charts: Volume Trend & Outcome Distribution */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Main Chart: Call Volume */}
          <div className="rounded-xl border border-border bg-card p-5 shadow-2xs rounded-xl lg:col-span-2">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-foreground">
                  Call Volume Trajectory
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  Daily telephony traffic
                </p>
              </div>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium">
                <span className="h-2 w-2 rounded-full bg-indigo-600 dark:bg-indigo-500" />
                Calls handled
              </span>
            </div>

            <div className="mt-5 h-64 w-full">
              {isMounted && trendData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="volGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <XAxis
                      dataKey="date"
                      stroke="#94a3b8"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="#94a3b8"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0f172a",
                        borderRadius: "8px",
                        border: "1px solid #334155",
                        color: "#fff",
                        fontSize: "12px",
                      }}
                      labelStyle={{ color: "#94a3b8", fontWeight: "bold" }}
                    />
                    <Area
                      type="monotone"
                      dataKey="calls"
                      name="Calls"
                      stroke="#4f46e5"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#volGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">
                  {loading ? "Aggregating telemetry..." : "No call volume recorded."}
                </div>
              )}
            </div>
          </div>

          {/* Donut Chart: Outcomes */}
          <div className="rounded-xl border border-border bg-card p-5 shadow-2xs rounded-xl">
            <h2 className="text-sm font-bold text-foreground">
              Call Outcomes
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Outcome breakdown
            </p>

            <div className="mt-3 h-52 w-full">
              {isMounted && pieData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={75}
                      paddingAngle={3}
                    >
                      {pieData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0f172a",
                        borderRadius: "8px",
                        border: "1px solid #334155",
                        color: "#fff",
                        fontSize: "12px",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">
                  {loading ? "Loading..." : "No outcome data."}
                </div>
              )}
            </div>

            <div className="mt-2 space-y-1.5 border-t border-slate-100 dark:border-slate-800 pt-2.5">
              {pieData.slice(0, 4).map((p) => (
                <div key={p.name} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} />
                    <span className="truncate max-w-[120px]">{p.name}</span>
                  </span>
                  <span className="font-semibold text-foreground">{p.value} calls</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Hourly Distribution & Outreach Campaigns */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Peak Hours */}
          <div className="rounded-xl border border-border bg-card p-5 shadow-2xs rounded-xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-foreground">
                  Hourly Distribution
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  Traffic pattern by hour of day
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                <Zap className="h-3 w-3 text-amber-500" />
                24h
              </span>
            </div>

            <div className="mt-4 h-52 w-full">
              {isMounted && hourlyData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hourlyData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                    <XAxis
                      dataKey="label"
                      stroke="#94a3b8"
                      fontSize={10}
                      tickLine={false}
                      axisLine={false}
                      interval={3}
                    />
                    <YAxis
                      stroke="#94a3b8"
                      fontSize={10}
                      tickLine={false}
                      axisLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0f172a",
                        borderRadius: "8px",
                        border: "1px solid #334155",
                        color: "#fff",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="count" name="Calls" fill="#6366f1" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">
                  {loading ? "Loading..." : "No hourly patterns recorded."}
                </div>
              )}
            </div>
          </div>

          {/* Active Campaigns */}
          <div className="rounded-xl border border-border bg-card p-5 shadow-2xs rounded-xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-foreground">
                  Campaign Pipeline
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  Outreach execution status
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate("/sales")}
                className="text-xs font-semibold text-primary hover:text-primary/80 cursor-pointer"
              >
                View all →
              </button>
            </div>

            <div className="mt-3 divide-y divide-border">
              {data?.topCampaigns && data.topCampaigns.length > 0 ? (
                data.topCampaigns.map((camp) => {
                  const progressPct =
                    camp.contactsCount > 0
                      ? Math.min(100, Math.round((camp.callsCount / camp.contactsCount) * 100))
                      : 0;

                  return (
                    <div key={camp.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-foreground truncate max-w-[200px]">
                          {camp.name}
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            className={cx(
                              "rounded px-1.5 py-0.5 text-[10px] font-bold uppercase",
                              camp.status === "RUNNING"
                                ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400"
                                : camp.status === "PAUSED"
                                  ? "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400"
                                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400",
                            )}
                          >
                            {camp.status}
                          </span>
                          <span className="text-slate-400 font-mono text-[11px]">
                            {camp.callsCount}/{camp.contactsCount}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2 flex items-center gap-2.5">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                          <div
                            className={cx(
                              "h-full rounded-full transition-all duration-500",
                              camp.status === "RUNNING" ? "bg-indigo-600 dark:bg-indigo-500" : "bg-slate-400",
                            )}
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-semibold text-muted-foreground w-7 text-right">
                          {progressPct}%
                        </span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-8 text-center text-xs text-slate-400">
                  No active campaigns.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Recent Telephony Calls Table */}
        <div className="rounded-xl border border-border bg-card p-5 shadow-2xs rounded-xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-foreground">
                Recent Calls
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Live telephony activity log
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate("/sales/calls")}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 cursor-pointer"
            >
              Full log →
            </button>
          </div>

          <div className="mt-4 overflow-hidden rounded-xl border border-border">
            <DataTable
              columns={recentCallColumns}
              data={data?.recentCalls || []}
              loading={loading}
              rowKey={(call) => call.id}
              emptyState={
                <div className="py-8 text-center text-xs text-muted-foreground">
                  No recent telephony calls recorded.
                </div>
              }
            />
          </div>
        </div>

        {/* Quick Launchpad */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/20 p-4 rounded-xl">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Quick Actions
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate("/agents")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted/50 transition-colors cursor-pointer shadow-xs"
            >
              <Bot className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              Agents
            </button>
            <button
              type="button"
              onClick={() => navigate("/sales")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted/50 transition-colors cursor-pointer shadow-xs"
            >
              <Megaphone className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              Sales Campaigns
            </button>
            <button
              type="button"
              onClick={() => navigate("/company-agent")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted/50 transition-colors cursor-pointer shadow-xs"
            >
              <ShoppingCart className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              Product Catalog
            </button>
            <button
              type="button"
              onClick={() => navigate("/support")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted/50 transition-colors cursor-pointer shadow-xs"
            >
              <Headphones className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              Support
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
