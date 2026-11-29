"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  Bot,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  HelpCircle,
  Layers,
  Loader2,
  Phone,
  PhoneCall,
  PhoneForwarded,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Tag,
  Wallet,
  X,
} from "lucide-react";
import { agentsApi } from "@/services/api/agents";
import { friendlyApiError } from "@/services/api/http";
import { voiceLinkApi, type VoiceLinkNumber } from "@/services/api/voicelink";
import { agentPurposeFromConfig, isInboundAgentPurpose } from "@sonrat/shared";

const DURATION_OPTIONS = [
  { value: 1, label: "1 Month" },
  { value: 3, label: "3 Months" },
  { value: 6, label: "6 Months" },
  { value: 12, label: "1 Year" },
];

export default function NumberSetup({
  organizationId,
  canWrite,
  verified,
  callingEnabled,
  balance,
  totalCalls,
  kycStatus,
}: {
  organizationId: string;
  canWrite: boolean;
  verified: boolean;
  callingEnabled: boolean;
  balance?: string | null;
  totalCalls?: number;
  kycStatus?: string;
}) {
  const cache = useQueryClient();
  const [type, setType] = useState(0);
  const [months, setMonths] = useState(1);
  const [agentId, setAgentId] = useState("");
  const [showCatalog, setShowCatalog] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copiedNumber, setCopiedNumber] = useState<string | null>(null);

  const [message, setMessage] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const [quote, setQuote] = useState<{
    id: string;
    total: string;
    subtotal?: string;
    walletBalance?: string;
    number: string;
  } | null>(null);

  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);

  const keys = useRef(new Map<string, string>());

  const numbers = useQuery({
    queryKey: ["voicelink", organizationId, "numbers"],
    queryFn: voiceLinkApi.numbers,
    enabled: verified,
    retry: false,
  });

  const agents = useQuery({
    queryKey: ["voicelink", organizationId, "agents"],
    queryFn: () => agentsApi.list({ limit: 100 }),
    enabled: verified,
    retry: false,
  });

  const readiness = useQuery({
    queryKey: ["voicelink", organizationId, "readiness"],
    queryFn: voiceLinkApi.readiness,
    enabled: verified,
    retry: false,
  });

  const recommendation = useQuery({
    queryKey: ["voicelink", organizationId, "recommendation", months],
    queryFn: () => voiceLinkApi.recommendation(months),
    enabled: verified && canWrite && (numbers.data?.data.length ?? 0) === 0,
    retry: false,
  });

  const catalog = useQuery({
    queryKey: ["voicelink", organizationId, "catalog"],
    queryFn: voiceLinkApi.catalog,
    enabled: showCatalog,
    retry: false,
  });

  const inventory = useQuery({
    queryKey: ["voicelink", organizationId, "inventory", type, months],
    queryFn: () => voiceLinkApi.inventory(type, months),
    enabled: showCatalog && type > 0,
    retry: false,
  });

  const publishedAgents = useMemo(
    () =>
      agents.data?.items.filter((agent) => {
        if (!agent.activeVersionId) return false;
        const purpose = agentPurposeFromConfig(agent.draftConfig);
        return purpose ? isInboundAgentPurpose(purpose) : false;
      }) ?? [],
    [agents.data],
  );

  useEffect(() => {
    if (!agentId && publishedAgents.length === 1) setAgentId(publishedAgents[0]!.id);
  }, [agentId, publishedAgents]);

  const assigned = numbers.data?.data.filter((number) => !number.is_expired) ?? [];
  const loading = numbers.isLoading || agents.isLoading;

  const handleCopy = (text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedNumber(text);
    setTimeout(() => setCopiedNumber(null), 2000);
  };

  async function act(action: () => Promise<unknown>, success: string) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ kind: "success", text: success });
      await cache.invalidateQueries({ queryKey: ["voicelink", organizationId] });
    } catch (error) {
      setMessage({ kind: "error", text: friendlyApiError(error) });
    } finally {
      setBusy(false);
    }
  }

  async function reserveAndQuote(number: { id: number; did_number: string }) {
    const id = `${number.id}:${months}`;
    const key = keys.current.get(id) ?? crypto.randomUUID();
    keys.current.set(id, key);

    await act(async () => {
      const result = await voiceLinkApi.reserve({
        didId: number.id,
        months,
        operationKey: key,
      });
      if (!result.reservation.id)
        throw new Error("VoiceLink reservation reference is missing");

      setQuote({
        id: result.reservation.id,
        total: result.summary.total,
        subtotal: result.summary.subtotal,
        walletBalance: result.summary.wallet_balance,
        number: result.reservation.number,
      });
      setPurchaseModalOpen(true);
    }, "Telephone number held in reservation. Review final carrier total.");
  }

  async function refreshQuote() {
    if (!quote || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await voiceLinkApi.summary(quote.id);
      setQuote((current) =>
        current
          ? {
              ...current,
              total: result.summary.total,
              subtotal: result.summary.subtotal,
              walletBalance: result.summary.wallet_balance,
              number: result.reservation.number,
            }
          : current,
      );
      setMessage({ kind: "success", text: "Latest VoiceLink wallet balance loaded." });
    } catch (error) {
      setMessage({ kind: "error", text: friendlyApiError(error) });
    } finally {
      setBusy(false);
    }
  }

  if (!verified) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center dark:border-slate-700 dark:bg-[#151b23]">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
          <Clock size={24} />
        </div>
        <h3 className="mt-4 text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
          Telephone Number Allocation Locked
        </h3>
        <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-[#86868b]">
          Under Indian Department of Telecommunications (DoT) guidelines, corporate phone number leasing unlocks immediately once VoiceLink approves your organization&apos;s KYC verification.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Toast Alert */}
      {message && (
        <div
          role={message.kind === "error" ? "alert" : "status"}
          className={`flex items-center gap-3 rounded-2xl border p-4 text-[13px] ${
            message.kind === "error"
              ? "border-rose-500/20 bg-rose-500/[0.08] text-rose-800 dark:text-rose-300"
              : "border-emerald-500/20 bg-emerald-500/[0.08] text-emerald-800 dark:text-emerald-300"
          }`}
        >
          {message.kind === "error" ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
          <span className="font-medium">{message.text}</span>
        </div>
      )}

      {/* AI Assistant Binding Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11161d]">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#0071e3]/10 text-[#0071e3]">
              <Bot size={22} />
            </div>
            <div>
              <h3 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                Assigned Conversational Voice Assistant
              </h3>
              <p className="mt-0.5 text-[12px] text-[#86868b]">
                This AI assistant will greet callers, answer questions, and execute voice workflows on your business line.
              </p>
            </div>
          </div>

          <div className="w-full sm:w-72">
            <select
              id="calling-agent"
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              disabled={!canWrite || loading}
              className="w-full rounded-xl border border-black/[0.08] bg-black/[0.02] px-3.5 py-2 text-[12px] font-medium text-[#1d1d1f] outline-none transition focus:border-[#0071e3] focus:bg-white disabled:opacity-40 dark:border-white/[0.12] dark:bg-white/[0.04] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
            >
              <option value="">Select a published voice assistant</option>
              {publishedAgents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {!agents.isLoading && publishedAgents.length === 0 && (
          <div className="mt-3.5 flex items-center gap-2 rounded-xl bg-amber-500/[0.08] p-3 text-[12px] text-amber-800 dark:text-amber-300">
            <AlertCircle size={14} className="shrink-0" />
            <span>
              No published AI assistant found. Visit the <strong>Agents</strong> module to publish an agent first.
            </span>
          </div>
        )}
      </div>

      {/* Active Numbers Card */}
      {assigned.length > 0 && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Assigned number", assigned[0]?.did_number || "—"],
              ["Balance", balance == null ? "—" : `₹${balance}`],
              ["Total calls", String(totalCalls ?? 0)],
              ["KYC status", kycStatus || "Verified"],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#11161d]">
                <p className="text-[11px] font-medium text-slate-500">{label}</p>
                <p className="mt-1 truncate text-[15px] font-semibold text-slate-950 dark:text-slate-100">{value}</p>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              DID details
            </h3>
            <span className="text-[12px] text-[#86868b]">
              {assigned.length} {assigned.length === 1 ? "Line" : "Lines"} Active
            </span>
          </div>

          <div className="grid gap-4">
            {assigned.map((number) => {
              const isNumberLinked =
                readiness.data?.checks.businessNumber &&
                readiness.data?.checks.providerRoutingActive &&
                readiness.data?.checks.assistantPublished;

              return (
                <div
                  key={number.id}
                  className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-[#11161d]"
                >
                  <div className="flex items-center gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                      <Phone size={22} />
                    </div>

                    <div>
                      <div className="flex items-center gap-2.5">
                        <span className="text-[20px] font-semibold tracking-[-0.02em] text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {number.did_number}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(number.did_number)}
                          className="rounded-full p-1 text-[#86868b] transition hover:bg-black/[0.04] hover:text-[#1d1d1f] active:scale-95 dark:hover:bg-white/[0.06] dark:hover:text-white"
                          title="Copy number"
                        >
                          <Copy size={13} />
                        </button>
                        {copiedNumber === number.did_number && (
                          <span className="text-[11px] font-medium text-emerald-600">Copied</span>
                        )}
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/[0.08] px-2.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
                          Live Carrier Trunk
                        </span>
                      </div>

                      <div className="mt-1 flex items-center gap-3 text-[12px] text-[#86868b]">
                        <span>Dedicated Tenant Line</span>
                        {number.expiry_date && (
                          <>
                            <span>•</span>
                            <span className="flex items-center gap-1">
                              <Calendar size={12} /> Renews {number.expiry_date}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={
                        busy ||
                        !canWrite ||
                        !agentId ||
                        !callingEnabled ||
                        Boolean(isNumberLinked && agentId === readiness.data?.assistant?.id)
                      }
                      onClick={() =>
                        void act(
                          () => voiceLinkApi.activate(number.id, agentId),
                          "Assigned AI assistant bound to telephone line.",
                        )
                      }
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0071e3] px-5 py-2 text-[12px] font-medium text-white shadow-[0_2px_8px_rgba(0,113,227,0.3)] transition-all duration-150 hover:bg-[#0077ED] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {busy ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : isNumberLinked ? (
                        <CheckCircle2 size={13} />
                      ) : (
                        <PhoneForwarded size={13} />
                      )}
                      {isNumberLinked
                        ? `Bound: ${readiness.data?.assistant?.name ?? "AI Assistant"}`
                        : "Bind Assistant to Line"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Number Lease & Acquisition Flow */}
      {!loading && assigned.length === 0 && (
        <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11161d]">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-black/[0.06] pb-5 dark:border-white/[0.08]">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0071e3]/10 text-[#0071e3]">
                <ShoppingCart size={18} />
              </div>
              <div>
                <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Lease Dedicated Business Number
                </h3>
                <p className="mt-0.5 text-[12px] text-[#86868b]">
                  Select duration term. No charge occurs until you review the exact carrier breakdown.
                </p>
              </div>
            </div>

            {/* Apple Segmented Duration Pills */}
            <div className="flex rounded-full border border-black/[0.06] bg-[#ebebed] p-1 text-[12px] dark:border-white/[0.08] dark:bg-[#1c1c1e]">
              {DURATION_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setMonths(opt.value);
                    setQuote(null);
                  }}
                  className={`rounded-full px-3.5 py-1 font-medium transition cursor-pointer active:scale-95 ${
                    months === opt.value
                      ? "bg-white text-[#1d1d1f] shadow-xs dark:bg-[#2c2c2e] dark:text-white"
                      : "text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* AI Recommended Number Card */}
          {recommendation.data && (
            <div className="relative overflow-hidden rounded-xl border border-blue-200 bg-blue-50 p-6 shadow-sm dark:border-blue-900/60 dark:bg-blue-950/30">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-4">
                  <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-gradient-to-b from-[#0077ED] to-[#0062C4] text-white shadow-[0_4px_12px_rgba(0,113,227,0.28)]">
                    <Sparkles size={22} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#0071e3]">
                        Recommended Allocation
                      </span>
                      <span className="rounded-full bg-[#0071e3]/10 px-2 py-0.5 text-[10px] font-semibold text-[#0071e3]">
                        {recommendation.data.type.name}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[24px] font-semibold tracking-[-0.03em] text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {recommendation.data.number.did_number}
                    </p>
                    <p className="text-[12px] text-[#86868b]">
                      Verified Indian DID · {months} Month{months > 1 ? "s" : ""} initial carrier term
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void reserveAndQuote(recommendation.data.number)}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0071e3] px-6 py-2.5 text-[13px] font-medium text-white shadow-[0_2px_8px_rgba(0,113,227,0.3)] transition-all duration-150 hover:bg-[#0077ED] active:scale-[0.97] disabled:opacity-40"
                >
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <CreditCard size={14} />}
                  Review Carrier Quote
                </button>
              </div>
            </div>
          )}

          {/* Full Catalog Accordion */}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setShowCatalog((prev) => !prev)}
              className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-medium text-[#0071e3] hover:underline"
            >
              <span>{showCatalog ? "Hide inventory catalog" : "Browse all available numbers"}</span>
              <ChevronDown
                size={14}
                className={`transition-transform duration-200 ${showCatalog ? "rotate-180" : ""}`}
              />
            </button>

            {showCatalog && (
              <div className="mt-4 space-y-4 rounded-2xl border border-black/[0.06] bg-[#fbfbfd] p-5 dark:border-white/[0.08] dark:bg-[#1c1c1e]">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex-1 min-w-[200px]">
                    <select
                      value={type}
                      onChange={(e) => {
                        setType(Number(e.target.value));
                        setQuote(null);
                      }}
                      className="w-full rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-[12px] font-medium text-[#1d1d1f] outline-none dark:border-white/[0.12] dark:bg-[#242426] dark:text-[#f5f5f7]"
                    >
                      <option value={0}>Filter by category</option>
                      {catalog.data
                        ?.filter((item) => !item.requires_request)
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={recommendation.isFetching}
                    onClick={() => void recommendation.refetch()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3.5 py-1.5 text-[12px] font-medium text-[#1d1d1f] hover:bg-black/[0.03] active:scale-95 dark:border-white/[0.12] dark:bg-[#242426] dark:text-[#f5f5f7]"
                  >
                    <RefreshCw size={12} className={recommendation.isFetching ? "animate-spin" : ""} />
                    Refresh Numbers
                  </button>
                </div>

                {inventory.isFetching && (
                  <div className="flex items-center justify-center py-6 text-[12px] text-[#86868b]">
                    <Loader2 size={16} className="mr-2 animate-spin text-[#0071e3]" />
                    Querying inventory…
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  {inventory.data?.data.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded-2xl border border-black/[0.06] bg-white p-4 dark:border-white/[0.08] dark:bg-[#242426]"
                    >
                      <div>
                        <p className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] text-[15px] tracking-tight">
                          {item.did_number}
                        </p>
                        <p className="text-[11px] text-[#86868b]">Standard Indian DID</p>
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void reserveAndQuote(item)}
                        className="rounded-full border border-black/[0.08] bg-[#fbfbfd] px-3.5 py-1 text-[12px] font-medium text-[#1d1d1f] transition hover:bg-black/[0.04] active:scale-95 dark:border-white/[0.12] dark:bg-[#1c1c1e] dark:text-white"
                      >
                        Reserve
                      </button>
                    </div>
                  ))}
                </div>

                {type > 0 && !inventory.isFetching && inventory.data?.data.length === 0 && (
                  <p className="rounded-xl bg-amber-500/[0.08] p-3 text-[12px] text-amber-800 dark:text-amber-300">
                    No numbers currently available under this category. Please select another category.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Apple Frosted Modal: Confirm Purchase */}
      {purchaseModalOpen && quote && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="telephone-lease-title"
          className="fixed inset-0 z-[100] flex min-h-[100dvh] w-screen items-start justify-center overflow-y-auto p-4 sm:items-center sm:p-8"
        >
          <div
            className="absolute inset-0 bg-black/35 backdrop-blur-md"
            onClick={() => setPurchaseModalOpen(false)}
          />

          <div className="relative z-10 my-auto flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-y-auto rounded-3xl border border-white/20 bg-white/95 p-5 shadow-[0_20px_50px_rgba(0,0,0,0.18)] backdrop-blur-2xl sm:p-8 dark:border-white/[0.12] dark:bg-[#1c1c1e]/95">
            <div className="flex items-start justify-between border-b border-black/[0.06] pb-4.5 dark:border-white/[0.08]">
              <div className="flex items-center gap-3.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0071e3]/10 text-[#0071e3]">
                  <CreditCard size={20} />
                </div>
                <div>
                  <h3 id="telephone-lease-title" className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    Confirm Telephone Line Lease
                  </h3>
                  <p className="text-[12px] text-[#86868b]">
                    Carrier Reference: {quote.id.slice(0, 12)}…
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPurchaseModalOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-black/[0.04] text-[#86868b] transition hover:bg-black/[0.08] dark:bg-white/[0.06]"
              >
                <X size={14} />
              </button>
            </div>

            <div className="mt-5 space-y-4 text-[13px]">
              <div className="rounded-2xl border border-black/[0.06] bg-[#fbfbfd] p-5 dark:border-white/[0.08] dark:bg-[#242426]">
                <div className="flex items-center justify-between">
                  <span className="text-[#86868b]">Selected Phone Number</span>
                  <span className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {quote.number}
                  </span>
                </div>
                <div className="mt-2.5 flex items-center justify-between text-[#86868b]">
                  <span>Lease Duration</span>
                  <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {months} Month{months > 1 ? "s" : ""}
                  </span>
                </div>
                {quote.subtotal && (
                  <div className="mt-2.5 flex items-center justify-between text-[#86868b]">
                    <span>Subtotal</span>
                    <span>₹{quote.subtotal}</span>
                  </div>
                )}
                <div className="mt-3.5 flex items-center justify-between border-t border-black/[0.06] pt-3.5 dark:border-white/[0.08]">
                  <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    Total Carrier Cost
                  </span>
                  <span className="text-[20px] font-bold tracking-tight text-[#0071e3]">
                    ₹{quote.total}
                  </span>
                </div>
                <p className="mt-3 rounded-xl bg-[#0071e3]/[0.06] px-3 py-2 text-[11px] leading-relaxed text-[#5f6b7a] dark:text-[#b8c5d6]">
                  This quote covers only the selected phone-number lease. Your VoiceLink calling plan, channel fee, and call usage are billed separately according to the plan selected by the platform administrator.
                </p>
              </div>

              {quote.walletBalance !== undefined && (
                <div className="flex items-center justify-between rounded-xl bg-black/[0.02] px-4 py-2.5 text-[12px] dark:bg-white/[0.04]">
                  <span className="text-[#86868b]">Organization calling balance:</span>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      ₹{quote.walletBalance}
                    </span>
                    <button
                      type="button"
                      onClick={() => void refreshQuote()}
                      disabled={busy}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#0071e3] hover:bg-[#0071e3]/10 disabled:opacity-50"
                    >
                      <RefreshCw size={12} className={busy ? "animate-spin" : ""} />
                      Refresh
                    </button>
                  </div>
                </div>
              )}

              {quote.walletBalance !== undefined &&
                Number(quote.walletBalance) < Number(quote.total) && (
                  <div className="flex items-center gap-2.5 rounded-2xl bg-rose-500/[0.08] p-3.5 text-[12px] text-rose-800 dark:text-rose-300">
                    <AlertCircle size={15} className="shrink-0 text-rose-500" />
                    <span>
                      Your organization&apos;s calling balance is below the number lease total. Add funds or contact Sonrat support, then refresh the balance.
                    </span>
                  </div>
                )}

              {!agentId && (
                <div className="flex items-center gap-2.5 rounded-2xl bg-amber-500/[0.08] p-3.5 text-[12px] text-amber-800 dark:text-amber-300">
                  <AlertCircle size={15} className="shrink-0 text-amber-500" />
                  <span>Please select a conversational AI assistant to handle this number.</span>
                </div>
              )}
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-black/[0.06] pt-4.5 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setPurchaseModalOpen(false)}
                className="rounded-full px-4 py-2 text-[13px] font-medium text-[#86868b] transition hover:text-[#1d1d1f]"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={
                  busy ||
                  !agentId ||
                  !callingEnabled
                }
                onClick={() => {
                  void act(async () => {
                    // Re-read the provider quote immediately before charging so
                    // a recharge/allocation made while this modal was open is
                    // not hidden behind stale client state.
                    const latest = await voiceLinkApi.summary(quote.id);
                    if (
                      latest.summary.wallet_balance !== undefined &&
                      Number(latest.summary.wallet_balance) < Number(latest.summary.total)
                    ) {
                      setQuote((current) =>
                        current
                          ? {
                              ...current,
                              total: latest.summary.total,
                              subtotal: latest.summary.subtotal,
                              walletBalance: latest.summary.wallet_balance,
                              number: latest.reservation.number,
                            }
                          : current,
                      );
                      throw new Error(
                        "The organization calling balance is still below the current lease total. Add funds or contact Sonrat support, then refresh and try again.",
                      );
                    }
                    await voiceLinkApi.confirmNumber(quote.id, latest.summary.total, agentId);
                    setPurchaseModalOpen(false);
                    setQuote(null);
                  }, "Telephone line leased and bound to AI agent.");
                }}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0071e3] px-6 py-2.5 text-[13px] font-medium text-white shadow-[0_2px_8px_rgba(0,113,227,0.3)] transition-all duration-150 hover:bg-[#0077ED] active:scale-[0.97] disabled:opacity-40"
              >
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                Confirm & Lease Line
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
