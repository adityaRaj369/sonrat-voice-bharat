"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  History,
  IdCard,
  Layers,
  Loader2,
  Lock,
  Pause,
  Phone,
  PhoneCall,
  PhoneForwarded,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { voiceLinkApi } from "@/services/api/voicelink";
import { friendlyApiError } from "@/services/api/http";
import NumberSetup from "./NumberSetup";
import KycSetup from "./KycSetup";
import CallingReadiness from "./CallingReadiness";

type ActiveTab = "overview" | "numbers" | "kyc" | "billing" | "admin";

export default function CallingSetupPage() {
  const { data: auth, can } = useAuth();
  const orgId = auth?.organization?.id;
  const orgName = auth?.organization?.name ?? "Organization";
  const cache = useQueryClient();
  const currentOrg = useRef(orgId);
  currentOrg.current = orgId;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeTab, setActiveTab] = useState<ActiveTab>("kyc");
  const [adminPage, setAdminPage] = useState(1);
  const [adminSearch, setAdminSearch] = useState("");

  // Apple-grade Modal state
  const [allocateModalOrg, setAllocateModalOrg] = useState<{ id: string; name: string } | null>(null);
  const [allocateAmount, setAllocateAmount] = useState("");
  const [allocateReason, setAllocateReason] = useState("");

  const [suspendModalOrg, setSuspendModalOrg] = useState<{ id: string; name: string } | null>(null);
  const [suspendReason, setSuspendReason] = useState("");

  const status = useQuery({
    queryKey: ["voicelink", orgId, "status"],
    queryFn: voiceLinkApi.status,
    enabled: Boolean(orgId),
    retry: false,
    refetchInterval: (query) =>
      ["CLIENT_CREATING", "CLIENT_REVIEW_REQUIRED"].includes(query.state.data?.account?.state ?? "") ? 3000 : false,
  });

  const onboarding = useQuery({
    queryKey: ["voicelink", orgId, "onboarding"],
    queryFn: voiceLinkApi.onboarding,
    enabled: Boolean(orgId),
    retry: false,
    refetchInterval: (query) =>
      ["ACCOUNT_CREATING", "ACCOUNT_REVIEW"].includes(query.state.data?.step ?? "") ? 3000 : false,
  });

  const connected = Boolean(status.data?.account);

  const billing = useQuery({
    queryKey: ["voicelink", orgId, "billing"],
    queryFn: voiceLinkApi.billing,
    enabled: Boolean(connected && can("billing.read")),
    retry: false,
  });

  const billingHistory = useQuery({
    queryKey: ["voicelink", orgId, "billing-history"],
    queryFn: () => voiceLinkApi.billingHistory(),
    enabled: Boolean(connected && can("billing.read")),
    retry: false,
  });

  const cashfree = useQuery({
    queryKey: ["billing", orgId, "cashfree"],
    queryFn: voiceLinkApi.cashfreeStatus,
    enabled: Boolean(orgId && can("billing.read")),
    retry: false,
  });

  const isAdmin = auth?.platformRole === "SUPER_ADMIN";

  const admin = useQuery({
    queryKey: ["voicelink", "admin", adminPage],
    queryFn: () => voiceLinkApi.admin(adminPage),
    enabled: Boolean(isAdmin && status.data?.enabled),
    retry: false,
  });

  useEffect(() => {
    setError("");
    setNotice("");
  }, [orgId]);

  useEffect(() => {
    const onSync = () => void cache.invalidateQueries({ queryKey: ["voicelink"] });
    window.addEventListener("sonrat-sync-calling", onSync);
    return () => window.removeEventListener("sonrat-sync-calling", onSync);
  }, [cache]);

  const perform = useCallback(
    async (action: () => Promise<unknown>, successMessage: string) => {
      if (busy) return;
      const startedOrg = currentOrg.current;
      setBusy(true);
      setError("");
      setNotice("");
      try {
        await action();
        if (currentOrg.current === startedOrg) setNotice(successMessage);
        await cache.invalidateQueries({ queryKey: ["voicelink"] });
      } catch (cause) {
        if (currentOrg.current === startedOrg)
          setError(cause instanceof Error ? cause.message : "Unable to complete this action");
      } finally {
        setBusy(false);
      }
    },
    [busy, cache],
  );

  const data = status.data;
  const progress = data?.account?.kycProgress;
  const enabled = Boolean(data?.enabled);
  const canEdit = enabled && can("settings.write") && !busy;
  const suspended = Boolean(data?.account?.suspendedAt);
  const accountState = data?.account?.state;
  const clientCreating = ["CLIENT_CREATING", "CLIENT_REVIEW_REQUIRED"].includes(accountState ?? "");
  const clientReviewRequired = accountState === "CLIENT_REVIEW_REQUIRED";
  const isKycComplete = Boolean(data?.account?.kycComplete);
  const onboardingStep = onboarding.data?.step;
  const canConfigureNumbers = ["NUMBER", "ROUTING", "READY"].includes(onboardingStep ?? "");
  const flowReady = onboardingStep === "READY";
  const nextTab: ActiveTab = !isKycComplete
    ? "kyc"
    : ["NUMBER", "ROUTING"].includes(onboardingStep ?? "")
      ? "numbers"
      : "overview";

  // Keep the first screen aligned with the next required provider step. Users
  // can still revisit completed sections, but never land on diagnostics or
  // billing while setup is incomplete.
  useEffect(() => {
    if (connected) setActiveTab(nextTab);
  }, [connected, nextTab]);

  const automaticProvisioningAttempt = useRef<string | null>(null);
  useEffect(() => {
    if (
      !orgId ||
      !enabled ||
      !["CLIENT_CREATING", "CLIENT_REVIEW_REQUIRED"].includes(accountState ?? "") ||
      automaticProvisioningAttempt.current === orgId
    )
      return;
    automaticProvisioningAttempt.current = orgId;
    void perform(
      () =>
        voiceLinkApi.createAccount({
          acceptTerms: true,
          confirmLawfulUse: true,
          confirmConsentResponsibility: true,
        }),
      "Calling tenant provisioning is continuing automatically.",
    );
  }, [accountState, enabled, orgId, perform]);

  const filteredOrgs = useMemo(() => {
    if (!admin.data?.organizations) return [];
    if (!adminSearch) return admin.data.organizations;
    const q = adminSearch.toLowerCase();
    return admin.data.organizations.filter(
      (o) =>
        o.organization.name.toLowerCase().includes(q) ||
        o.organizationId.toLowerCase().includes(q) ||
        o.state.toLowerCase().includes(q),
    );
  }, [admin.data?.organizations, adminSearch]);

  return (
    <div
      key={orgId}
      className="calling-theme flex h-full min-h-0 w-full flex-col overflow-y-auto bg-background text-foreground antialiased selection:bg-primary/15 selection:text-primary"
    >
      <header className="sticky top-0 z-30 shrink-0 border-b border-border bg-card px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm ring-1 ring-blue-700/20 transition-transform duration-200 active:scale-95">
              <Phone size={20} className="stroke-[2.2]" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-[17px] font-semibold tracking-[-0.015em] text-slate-950 dark:text-slate-100">
                  Business Calling
                </h1>
                {connected && !suspended && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/[0.08] px-2.5 py-0.5 text-[11px] font-medium tracking-tight text-emerald-600 dark:border-emerald-400/20 dark:text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
                    Calling Active
                  </span>
                )}
                {suspended && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/20 bg-rose-500/[0.08] px-2.5 py-0.5 text-[11px] font-medium tracking-tight text-rose-600 dark:border-rose-400/20 dark:text-rose-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                    Suspended
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[12px] font-normal tracking-tight text-slate-500 dark:text-slate-400">
                Manage your business number, verification progress, calling balance, and AI voice availability.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            
          </div>
        </div>

        {/* Apple-style floating toast notifications */}
        {error && (
          <div className="mx-auto mt-3.5 flex max-w-[1440px] items-start justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-[13px] text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300 sm:items-center">
            <div className="flex items-center gap-2.5">
              <AlertCircle size={16} className="shrink-0 text-rose-500" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError("")}
              className="rounded-full p-1 text-rose-500/70 hover:bg-rose-500/10 hover:text-rose-700"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {notice && (
          <div className="mx-auto mt-3.5 flex max-w-[1440px] items-start justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300 sm:items-center">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 size={16} className="shrink-0 text-emerald-500" />
              <span>{notice}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice("")}
              className="rounded-full p-1 text-emerald-500/70 hover:bg-emerald-500/10 hover:text-emerald-700"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {suspended && (
          <div className="mx-auto mt-3.5 flex max-w-[1440px] items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle size={17} className="shrink-0 text-amber-500" />
            <div className="space-y-0.5">
              <span className="font-semibold">Telephony Tenant Suspended</span>
              <p className="text-[12px] opacity-90">
                {data?.account?.suspendedReason || "Action suspended by platform administrator."}
              </p>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-[1440px] space-y-4 px-4 py-4 sm:px-6 lg:px-8">
        {/* State 1: Disabled */}
        {data && !enabled && (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-[#11161d] sm:p-12">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-black/[0.03] text-[#86868b] dark:bg-white/[0.05]">
              <Lock size={24} />
            </div>
            <h3 className="mt-4 text-[16px] font-semibold text-foreground">
              VoiceLink Telephony Disabled
            </h3>
            <p className="mx-auto mt-1 max-w-md text-[13px] text-[#86868b]">
              VoiceLink cloud telephony has not been activated for this workspace deployment. Contact your platform administrator to enable calling.
            </p>
          </div>
        )}

        {/* State 2: Background Provisioning */}
        {enabled && !connected && clientCreating && (
          <div className="relative overflow-hidden rounded-xl border border-blue-200 bg-white p-10 text-center shadow-sm dark:border-blue-900/60 dark:bg-[#11161d]">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0071e3]/10 text-[#0071e3] shadow-inner">
              <Loader2 size={26} className="animate-spin stroke-[2.2]" />
            </div>
            <h3 className="mt-4 text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              Configuring Dedicated Telephony Tenant
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-[#86868b]">
              Sonrat is provisioning your organization&apos;s isolated VoiceLink account with dedicated trunking, encrypted media streams, and independent billing.
            </p>
            <div className="mt-6">
              <button
                type="button"
                disabled={status.isFetching}
                onClick={() => void cache.invalidateQueries({ queryKey: ["voicelink"] })}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0071e3] px-5 py-2 text-[13px] font-medium text-white shadow-[0_2px_8px_rgba(0,113,227,0.3)] transition-transform duration-150 hover:bg-[#0077ED] active:scale-[0.97]"
              >
                <RefreshCw size={14} className={status.isFetching ? "animate-spin" : ""} />
                Check Status
              </button>
            </div>
          </div>
        )}

        {/* State 3: Admin Review Required */}
        {enabled && !connected && clientReviewRequired && !clientCreating && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-8 shadow-sm dark:border-amber-900/70 dark:bg-amber-950/30">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <AlertTriangle size={24} />
              </div>
              <div className="space-y-1">
                <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Carrier Onboarding Pending Administrator Reconciliation
                </h3>
                <p className="text-[13px] leading-relaxed text-[#86868b]">
                  VoiceLink did not return an immediate definite status during tenant provisioning. Sonrat halted automatically to prevent duplicate client creation or orphaned charges.
                </p>
                <p className="mt-2 text-[12px] font-medium text-amber-700 dark:text-amber-300">
                  An authorised organisation admin can reconcile this provider state before setup continues. This prevents duplicate VoiceLink clients or charges.
                </p>
                <button
                  type="button"
                  disabled={!canEdit || onboarding.isFetching}
                  onClick={() =>
                    void perform(
                      voiceLinkApi.reconcileOnboarding,
                      "VoiceLink was checked. If no client was found, retry provisioning below.",
                    )
                  }
                  className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-full bg-amber-600 px-5 py-2 text-[12px] font-medium text-white transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {onboarding.isFetching ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                  Reconcile VoiceLink setup
                </button>
                <button
                  type="button"
                  disabled={!canEdit || onboarding.isFetching}
                  onClick={() =>
                    void perform(
                      () =>
                        voiceLinkApi.createAccount({
                          acceptTerms: true,
                          confirmLawfulUse: true,
                          confirmConsentResponsibility: true,
                        }),
                      "VoiceLink tenant provisioning started. The next step will appear when the provider accepts it.",
                    )
                  }
                  className="mt-3 ml-2 inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#0071e3]/30 bg-[#0071e3]/[0.08] px-5 py-2 text-[12px] font-medium text-[#0071e3] transition hover:bg-[#0071e3]/[0.14] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {busy ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />}
                  Retry tenant provisioning
                </button>
              </div>
            </div>
          </div>
        )}

        {enabled && !connected && onboardingStep === "PAYMENT_REQUIRED" && (
          <div className="rounded-xl border border-violet-200 bg-white p-8 shadow-sm dark:border-violet-900/60 dark:bg-[#11161d]">
            <div className="mx-auto max-w-xl text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-600"><CreditCard size={26} /></div>
              <h2 className="mt-4 text-[21px] font-semibold">Authorize your Sonrat subscription</h2>
              <p className="mt-2 text-[13px] text-[#86868b]">Payment authorization is required before telecom KYC. In sandbox mode no real money is charged.</p>
              <button
                type="button"
                disabled={busy || !cashfree.data?.enabled}
                onClick={() => window.dispatchEvent(new CustomEvent("sonrat:open-billing"))}
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-violet-600 px-6 py-2.5 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                <CreditCard size={14} />
                Choose a plan
              </button>
              {!cashfree.isLoading && !cashfree.data?.enabled && <p className="mt-3 text-[12px] text-amber-600">Cashfree sandbox credentials are not configured yet.</p>}
            </div>
          </div>
        )}

        {/* State 4: Onboarding Welcome Screen */}
        {enabled && !connected && !clientCreating && !clientReviewRequired && onboardingStep !== "PAYMENT_REQUIRED" && (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#11161d]">
            {/* Top Banner */}
            <div className="border-b border-slate-200 bg-slate-50 p-8 dark:border-slate-800 dark:bg-[#151b23]">
              <div className="max-w-2xl space-y-3">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0071e3]/20 bg-[#0071e3]/[0.08] px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#0071e3]">
                  <Sparkles size={12} /> Telecom Onboarding
                </span>
                <h2 className="text-[26px] font-semibold tracking-[-0.025em] text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Activate Enterprise Voice for {orgName}
                </h2>
                <p className="text-[14px] leading-relaxed text-[#86868b]">
                  Equip your organization with dedicated Indian phone numbers, seamless AI agent answering, and regulatory-approved outbound calling with direct VoiceLink carrier connectivity.
                </p>
              </div>
            </div>

            <div className="space-y-8 p-10">
              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-white p-5 transition-all duration-200 hover:border-slate-300 hover:shadow-sm dark:border-slate-800 dark:bg-[#151b23] dark:hover:border-slate-700">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0071e3]/10 text-[#0071e3]">
                    <ShieldCheck size={20} />
                  </div>
                  <h3 className="mt-3.5 text-[15px] font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
                    Dedicated Tenant Isolation
                  </h3>
                  <p className="mt-1 text-[12px] leading-relaxed text-[#86868b]">
                    A single, isolated carrier account for your organization. Wallet balances, numbers, and call logs are segregated and secured.
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-5 transition-all duration-200 hover:border-slate-300 hover:shadow-sm dark:border-slate-800 dark:bg-[#151b23] dark:hover:border-slate-700">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0071e3]/10 text-[#0071e3]">
                    <Bot size={20} />
                  </div>
                  <h3 className="mt-3.5 text-[15px] font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
                    AI Voice Agent Binding
                  </h3>
                  <p className="mt-1 text-[12px] leading-relaxed text-[#86868b]">
                    Instantly connect published Sonrat voice assistants to answer inbound customer calls and execute dynamic outbound campaigns.
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-5 transition-all duration-200 hover:border-slate-300 hover:shadow-sm dark:border-slate-800 dark:bg-[#151b23] dark:hover:border-slate-700">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0071e3]/10 text-[#0071e3]">
                    <Shield size={20} />
                  </div>
                  <h3 className="mt-3.5 text-[15px] font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
                    TRAI & DoT Compliance
                  </h3>
                  <p className="mt-1 text-[12px] leading-relaxed text-[#86868b]">
                    Compliant corporate onboarding with integrated DigiLocker Aadhaar & PAN verification. Clean, lawful carrier registration.
                  </p>
                </div>
              </div>

              {/* Responsibility Note */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 text-[12px] leading-relaxed text-slate-500 dark:border-slate-800 dark:bg-[#151b23] dark:text-slate-400">
                <h4 className="font-semibold uppercase tracking-wider text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Compliance & Use Agreement
                </h4>
                <ul className="mt-2.5 space-y-2">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[#0071e3]" />
                    <span>Your organization must obtain verifiable prior consent before placing automated outbound calls.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[#0071e3]" />
                    <span>Your organization is solely responsible for call lists, speech prompt guidelines, and conversational output.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[#0071e3]" />
                    <span>Unsolicited commercial marketing, spam, spoofing, and unlawful automated calling are strictly prohibited.</span>
                  </li>
                </ul>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() =>
                    void perform(
                      () =>
                        voiceLinkApi.createAccount({
                          acceptTerms: true,
                          confirmLawfulUse: true,
                          confirmConsentResponsibility: true,
                        }),
                      "Calling account created. Continue with company KYC verification.",
                    )
                  }
                  className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0071e3] px-7 py-3 text-[14px] font-medium text-white shadow-[0_2px_12px_rgba(0,113,227,0.3)] transition-all duration-150 hover:bg-[#0077ED] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {busy ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                  Accept & Activate Tenant
                </button>
              </div>
            </div>
          </div>
        )}

        {/* State 5: Active Management Workspace */}
        {enabled && connected && (
          <div className="space-y-7">
            {/* Apple-style Metric Cards */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-all duration-200 hover:border-slate-300 hover:shadow-md dark:border-slate-800 dark:bg-[#11161d] dark:hover:border-slate-700">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium tracking-tight text-[#86868b]">Tenant Account</span>
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 size={15} />
                  </div>
                </div>
                <p className="mt-2 text-[17px] font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Connected
                </p>
                <p className="mt-0.5 text-[11px] text-[#86868b]">
                  {orgName} calling account
                </p>
              </div>

              <div className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-all duration-200 hover:border-slate-300 hover:shadow-md dark:border-slate-800 dark:bg-[#11161d] dark:hover:border-slate-700">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium tracking-tight text-[#86868b]">Regulatory KYC</span>
                  <div
                    className={`flex h-7 w-7 items-center justify-center rounded-full ${
                      isKycComplete
                        ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                        : "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {isKycComplete ? <ShieldCheck size={15} /> : <Clock size={15} />}
                  </div>
                </div>
                <p className="mt-2 text-[17px] font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isKycComplete ? "TRAI Approved" : (progress?.kyc_status_label ?? "Action Needed")}
                </p>
                <p className="mt-0.5 text-[11px] text-[#86868b]">
                  {isKycComplete ? "Ready for Indian DIDs" : "Click KYC tab to complete"}
                </p>
              </div>

              <div className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-all duration-200 hover:border-slate-300 hover:shadow-md dark:border-slate-800 dark:bg-[#11161d] dark:hover:border-slate-700">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium tracking-tight text-[#86868b]">Reseller Wallet</span>
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0071e3]/10 text-[#0071e3]">
                    <Wallet size={15} />
                  </div>
                </div>
                <p className="mt-2 text-[26px] font-semibold tracking-[-0.03em] text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {billing.data?.balance == null ? "—" : `₹${billing.data.balance}`}
                </p>
                <p className="mt-0.5 text-[11px] text-[#86868b]">VoiceLink prepaid balance</p>
              </div>

              <div className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-all duration-200 hover:border-slate-300 hover:shadow-md dark:border-slate-800 dark:bg-[#11161d] dark:hover:border-slate-700">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium tracking-tight text-[#86868b]">Total Call Volume</span>
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400">
                    <PhoneCall size={15} />
                  </div>
                </div>
                <p className="mt-2 text-[17px] font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {billing.data?.callCount ?? 0} Calls
                </p>
                <p className="mt-0.5 text-[11px] text-[#86868b]">
                  {billing.data ? (billing.data.durationSeconds / 60).toFixed(1) : 0} Minutes connected
                </p>
              </div>
            </div>

            {/* Apple Segmented Control Navigation */}
            <div className="flex items-center justify-start border-b border-slate-200 pb-1 dark:border-slate-800">
              <nav
                role="tablist"
                aria-label="Telephony sections"
                className="inline-flex max-w-full overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-1 shadow-inner dark:border-slate-800 dark:bg-[#151b23]"
              >
                {[
                  { id: "overview", label: "Calling Status", icon: Activity, disabled: !flowReady },
                  {
                    id: "numbers",
                    label: "Phone Numbers",
                    icon: Phone,
                    disabled: !canConfigureNumbers,
                  },
                  {
                    id: "kyc",
                    label: "KYC & Verification",
                    icon: IdCard,
                    badge: !isKycComplete ? "Action" : undefined,
                  },
                  { id: "billing", label: "Balance & Usage", icon: Wallet, disabled: !flowReady },
                  ...(isAdmin ? [{ id: "admin", label: "Platform Admin", icon: Sliders }] : []),
                ].map((tab) => {
                  const isActive = activeTab === tab.id;
                  const Icon = tab.icon;

                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-disabled={tab.disabled}
                      onClick={() => {
                        if (tab.disabled) {
                          setNotice(
                            !isKycComplete
                              ? "Complete KYC first. The next step is shown automatically."
                              : "Complete phone-number setup before opening diagnostics or usage.",
                          );
                          setActiveTab(nextTab);
                          return;
                        }
                        setActiveTab(tab.id as ActiveTab);
                      }}
                        className={`relative flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-[12px] font-medium tracking-tight transition-all duration-200 active:scale-95 ${
                        isActive
                          ? "bg-white text-slate-950 shadow-sm dark:bg-slate-800 dark:text-slate-100"
                          : tab.disabled
                            ? "cursor-not-allowed text-[#b5b5ba] dark:text-[#5f5f63]"
                            : "text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7]"
                      }`}
                    >
                      <Icon size={14} className="stroke-[2.2]" />
                      <span>{tab.label}</span>
                      {tab.badge && (
                        <span className="rounded-full bg-amber-500/20 px-1.5 py-0.2 text-[9px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Tab 1: Live Diagnostics */}
            {activeTab === "overview" && (
              <CallingReadiness
                enabled={Boolean(data?.account?.kycComplete || connected)}
                canTest={can("phone_numbers.write")}
              />
            )}

            {/* Tab 2: Numbers */}
            {activeTab === "numbers" && orgId && (
              <NumberSetup
                organizationId={orgId}
                canWrite={can("phone_numbers.write")}
                verified={canConfigureNumbers && isKycComplete}
                callingEnabled={Boolean(data?.capabilities?.calling)}
                balance={billing.data?.balance}
                totalCalls={billing.data?.callCount}
                kycStatus={progress?.kyc_status_label || "Verified"}
              />
            )}

            {/* Tab 3: KYC */}
            {activeTab === "kyc" && (
              <div className="space-y-4">
                {isKycComplete ? (
                  <div className="rounded-3xl border border-black/[0.06] bg-white p-8 shadow-[0_2px_16px_rgba(0,0,0,0.02)] dark:border-white/[0.08] dark:bg-[#161618]">
                    <div className="flex items-center gap-4">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                        <ShieldCheck size={24} />
                      </div>
                      <div>
                        <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          Corporate Identity & KYC Verified
                        </h3>
                        <p className="mt-0.5 text-[13px] text-[#86868b]">
                          Your organization verification is complete. You can select a business number and begin calling.
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <KycSetup
                    progress={progress ?? {}}
                    busy={!canEdit}
                    run={(action, msg) => void perform(action, msg)}
                  />
                )}
              </div>
            )}

            {/* Tab 4: Usage & Ledger */}
            {activeTab === "billing" && (
              <div className="space-y-6">
                <div className="rounded-3xl border border-violet-200 bg-violet-50 p-6 dark:border-violet-900/50 dark:bg-violet-950/20">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">Sonrat subscription</h3>
                      <p className="mt-1 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        Secure recurring billing is handled by Cashfree. Your payment details never reach Sonrat.
                      </p>
                      {cashfree.data?.subscription?.providerSubscriptionId && (
                        <p className="mt-2 text-[12px] text-emerald-700 dark:text-emerald-300">
                          Status: {cashfree.data.subscription.status}
                        </p>
                      )}
                    </div>
                    {!cashfree.data?.subscription?.providerSubscriptionId && cashfree.data?.enabled && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void perform(async () => {
                          throw new Error("Subscription setup is completed during onboarding");
                        }, "Subscription setup is already part of onboarding.")}
                        className="inline-flex items-center gap-2 rounded-full bg-[#6d28d9] px-4 py-2 text-[12px] font-semibold text-white hover:bg-[#5b21b6] disabled:opacity-50"
                      >
                        <CreditCard size={14} /> Configure subscription
                      </button>
                    )}
                    {!cashfree.isLoading && !cashfree.data?.enabled && (
                      <span className="text-[12px] font-medium text-amber-700 dark:text-amber-300">Online billing is being configured</span>
                    )}
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-3xl border border-black/[0.06] bg-white p-6 shadow-[0_2px_12px_rgba(0,0,0,0.02)] dark:border-white/[0.08] dark:bg-[#161618]">
                    <span className="text-[12px] font-medium text-[#86868b]">Calls Finalized</span>
                    <p className="mt-2 text-[26px] font-semibold tracking-[-0.03em] text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {billing.data?.callCount ?? "—"}
                    </p>
                  </div>
                  <div className="rounded-3xl border border-black/[0.06] bg-white p-6 shadow-[0_2px_12px_rgba(0,0,0,0.02)] dark:border-white/[0.08] dark:bg-[#161618]">
                    <span className="text-[12px] font-medium text-[#86868b]">Connected Duration</span>
                    <p className="mt-2 text-[26px] font-semibold tracking-[-0.03em] text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {billing.data ? `${(billing.data.durationSeconds / 60).toFixed(1)}m` : "—"}
                    </p>
                  </div>
                  <div className="rounded-3xl border border-black/[0.06] bg-white p-6 shadow-[0_2px_12px_rgba(0,0,0,0.02)] dark:border-white/[0.08] dark:bg-[#161618]">
                    <span className="text-[12px] font-medium text-[#86868b]">Call Usage Cost</span>
                    <p className="mt-2 text-[26px] font-semibold tracking-[-0.03em] text-[#1d1d1f] dark:text-[#f5f5f7]">
                      ₹{billing.data?.finalizedCallCost ?? "—"}
                    </p>
                  </div>
                  <div className="rounded-3xl border border-black/[0.06] bg-white p-6 shadow-[0_2px_12px_rgba(0,0,0,0.02)] dark:border-white/[0.08] dark:bg-[#161618]">
                    <span className="text-[12px] font-medium text-[#86868b]">Phone Numbers Cost</span>
                    <p className="mt-2 text-[26px] font-semibold tracking-[-0.03em] text-[#1d1d1f] dark:text-[#f5f5f7]">
                      ₹{billing.data?.numberPurchaseCost ?? "—"}
                    </p>
                  </div>
                </div>

                {/* Ledger Card */}
                <div className="rounded-3xl border border-black/[0.06] bg-white shadow-[0_2px_16px_rgba(0,0,0,0.02)] dark:border-white/[0.08] dark:bg-[#161618]">
                  <div className="flex items-center justify-between border-b border-black/[0.06] px-8 py-5 dark:border-white/[0.08]">
                    <div>
                      <h3 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        Carrier Usage & Deduction Ledger
                      </h3>
                      <p className="mt-0.5 text-[12px] text-[#86868b]">
                        Calling and number charges recorded for this organization.
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={billing.isFetching || !can("billing.read")}
                      onClick={() =>
                        void perform(
                          voiceLinkApi.syncBalance,
                          "Calling balance refreshed from VoiceLink.",
                        )
                      }
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-black/[0.08] bg-white px-3.5 py-1.5 text-[12px] font-medium text-[#1d1d1f] transition-all duration-150 hover:bg-black/[0.03] active:scale-[0.97] dark:border-white/[0.12] dark:bg-[#242426] dark:text-[#f5f5f7]"
                    >
                      <RefreshCw size={12} className={billing.isFetching ? "animate-spin" : ""} />
                      Sync Balance
                    </button>
                  </div>

                  <div className="p-8">
                    {billingHistory.isLoading && (
                      <div className="flex items-center justify-center py-10 text-[13px] text-[#86868b]">
                        <Loader2 size={16} className="mr-2 animate-spin text-[#0071e3]" />
                        Loading transaction history…
                      </div>
                    )}

                    {!billingHistory.isLoading && billingHistory.data?.entries.length === 0 && (
                      <div className="py-10 text-center text-[13px] text-[#86868b]">
                        No carrier deductions recorded yet.
                      </div>
                    )}

                    {Boolean(billingHistory.data?.entries.length) && (
                      <div className="divide-y divide-border">
                        {billingHistory.data?.entries.map((entry) => (
                          <div
                            key={`${entry.type}:${entry.id}`}
                            className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between text-[13px]"
                          >
                            <div className="flex items-center gap-3.5">
                              <div
                                className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                                  entry.type === "CALL"
                                    ? "bg-sky-500/10 text-sky-600 dark:text-sky-400"
                                    : "bg-[#0071e3]/10 text-[#0071e3]"
                                }`}
                              >
                                {entry.type === "CALL" ? <PhoneCall size={16} /> : <Phone size={16} />}
                              </div>
                              <div>
                                <p className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                                  {entry.description}
                                </p>
                                <p className="text-[11px] text-[#86868b]">
                                  {new Date(entry.occurredAt).toLocaleString("en-IN")}
                                </p>
                              </div>
                            </div>

                            <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                              -₹{entry.amount}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 5: Platform Admin */}
            {activeTab === "admin" && isAdmin && (
              <div className="space-y-6">
                <div className="rounded-3xl border border-black/[0.06] bg-white p-8 shadow-[0_2px_16px_rgba(0,0,0,0.02)] dark:border-white/[0.08] dark:bg-[#161618]">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-black/[0.06] pb-5 dark:border-white/[0.08]">
                    <div>
                      <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        Platform Telephony Administration
                      </h3>
                      <p className="mt-0.5 text-[12px] text-[#86868b]">
                        Monitor company tenants, allocate prepaid wallet balances, and manage immediate suspensions.
                      </p>
                    </div>

                    <div className="relative w-full sm:w-72">
                      <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search by organization…"
                        value={adminSearch}
                        onChange={(e) => setAdminSearch(e.target.value)}
                        className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-2 pl-9 pr-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                      />
                    </div>
                  </div>

                  {(admin.data?.reviewRequired?.length ?? 0) > 0 && (
                    <div className="mt-6 rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-5 dark:bg-amber-500/[0.08]">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <h4 className="text-[13px] font-semibold text-amber-800 dark:text-amber-200">
                            Provider operations needing reconciliation
                          </h4>
                          <p className="mt-1 text-[12px] text-amber-700 dark:text-amber-300">
                            These operations stopped safely after an uncertain provider response. Reconcile before retrying.
                          </p>
                        </div>
                        <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                          {admin.data?.reviewRequired?.length}
                        </span>
                      </div>
                      <div className="mt-4 space-y-2">
                        {admin.data?.reviewRequired?.slice(0, 10).map((operation) => (
                          <div key={operation.id} className="flex flex-col gap-2 rounded-xl border border-amber-500/15 bg-white/60 p-3 text-[12px] dark:bg-black/10 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">{operation.kind}</span>
                              <span className="ml-2 text-[#86868b]">Organisation {operation.organizationId}</span>
                            </div>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void perform(
                                  () => voiceLinkApi.adminReconcileOnboarding(operation.organizationId),
                                  `Reconciled ${operation.kind} for organisation ${operation.organizationId}`,
                                )
                              }
                              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-amber-600 px-3 py-1.5 font-medium text-white transition hover:bg-amber-700 disabled:opacity-40"
                            >
                              <RefreshCw size={12} /> Reconcile
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-[12px]">
                      <thead>
                        <tr className="border-b border-border text-muted-foreground">
                          <th className="py-3 font-medium">Organization</th>
                          <th className="font-medium">Tenant State</th>
                          <th className="font-medium">KYC</th>
                          <th className="font-medium">Reseller Balance</th>
                          <th className="font-medium">Calls</th>
                          <th className="font-medium">Carrier Cost</th>
                          <th className="font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/[0.04] dark:divide-white/[0.06]">
                        {filteredOrgs.map((org) => {
                          const isOrgSuspended = org.state === "SUSPENDED";

                          return (
                            <tr key={org.organizationId} className="hover:bg-muted/40 transition-colors">
                              <td className="py-3.5 font-medium text-foreground">
                                {org.organization.name}
                              </td>
                              <td>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                    isOrgSuspended
                                      ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                                      : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                  }`}
                                >
                                  {org.state}
                                </span>
                              </td>
                              <td>
                                <span className={org.kycComplete ? "text-emerald-600 font-medium" : "text-amber-600"}>
                                  {org.kycComplete ? "Verified" : "Pending"}
                                </span>
                              </td>
                              <td className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                                ₹{org.financials.balance ?? "—"}
                              </td>
                              <td>{org.financials.callCount}</td>
                              <td>₹{org.financials.trackedProviderCost}</td>
                              <td className="text-right">
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    disabled={busy || isOrgSuspended}
                                    onClick={() => {
                                      setAllocateModalOrg({
                                        id: org.organizationId,
                                        name: org.organization.name,
                                      });
                                      setAllocateAmount("1000");
                                      setAllocateReason("Prepaid balance allocation");
                                    }}
                                    className="rounded-full border border-border bg-card px-3 py-1 font-medium text-foreground shadow-xs transition hover:bg-muted/50 active:scale-95 disabled:opacity-40"
                                  >
                                    Allocate
                                  </button>

                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                      if (isOrgSuspended) {
                                        void perform(
                                          () => voiceLinkApi.adminResume(org.organizationId),
                                          `Resumed calling for ${org.organization.name}`,
                                        );
                                      } else {
                                        setSuspendModalOrg({
                                          id: org.organizationId,
                                          name: org.organization.name,
                                        });
                                        setSuspendReason("");
                                      }
                                    }}
                                    className={`rounded-full px-3 py-1 font-medium transition active:scale-95 ${
                                      isOrgSuspended
                                        ? "bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20"
                                        : "bg-rose-500/10 text-rose-600 hover:bg-rose-500/20"
                                    }`}
                                  >
                                    {isOrgSuspended ? "Resume" : "Suspend"}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-border pt-4 text-[12px] text-muted-foreground">
                    <button
                      type="button"
                      disabled={adminPage <= 1}
                      onClick={() => setAdminPage((p) => Math.max(1, p - 1))}
                      className="rounded-full border border-black/[0.08] px-3.5 py-1 font-medium transition hover:bg-black/[0.03] disabled:opacity-40 dark:border-white/[0.12]"
                    >
                      Previous
                    </button>
                    <span>
                      Page {adminPage} · {admin.data?.total ?? 0} Organizations
                    </span>
                    <button
                      type="button"
                      disabled={adminPage * 50 >= (admin.data?.total ?? 0)}
                      onClick={() => setAdminPage((p) => p + 1)}
                      className="rounded-full border border-black/[0.08] px-3.5 py-1 font-medium transition hover:bg-black/[0.03] disabled:opacity-40 dark:border-white/[0.12]"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Apple-style Frosted Modal: Allocate Balance */}
      {allocateModalOrg && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-xs transition-opacity"
            onClick={() => setAllocateModalOrg(null)}
          />
          <div className="relative w-full max-w-md scale-100 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl transition-all">
            <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Allocate Calling Balance
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Deposit credit to {allocateModalOrg.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAllocateModalOrg(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
              >
                <X size={16} />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label className="text-[13px] font-medium text-slate-700 dark:text-slate-300">Amount (INR)</label>
                <div className="relative mt-1.5">
                  <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 font-semibold text-slate-400">
                    ₹
                  </span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={allocateAmount}
                    onChange={(e) => setAllocateAmount(e.target.value)}
                    className="h-11 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-2.5 pl-8 pr-3.5 text-sm font-semibold text-slate-900 dark:text-slate-100 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <div className="mt-2.5 flex gap-1.5">
                  {["500", "1000", "2500", "5000"].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAllocateAmount(preset)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 transition hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95"
                    >
                      +₹{preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[13px] font-medium text-slate-700 dark:text-slate-300">Reference Note</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Monthly allocation or Invoice #1023"
                  value={allocateReason}
                  onChange={(e) => setAllocateReason(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2.5 border-t border-slate-100 dark:border-slate-800 pt-4">
              <button
                type="button"
                onClick={() => setAllocateModalOrg(null)}
                className="h-10 rounded-lg border border-slate-200 dark:border-slate-700 px-4 text-sm font-medium text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!allocateAmount || !allocateReason || busy}
                onClick={() => {
                  const org = allocateModalOrg;
                  setAllocateModalOrg(null);
                  void perform(
                    () =>
                      voiceLinkApi.adminAllocateBalance(
                        org.id,
                        allocateAmount,
                        allocateReason,
                      ),
                    `Allocated ₹${allocateAmount} to ${org.name}`,
                  );
                }}
                className="h-10 rounded-lg bg-primary px-5 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 active:scale-[0.98] disabled:opacity-40"
              >
                Confirm Allocation
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Standard Modal: Suspend Organization */}
      {suspendModalOrg && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-xs"
            onClick={() => setSuspendModalOrg(null)}
          />
          <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-2.5">
                <AlertTriangle size={18} className="text-rose-500" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Suspend Organization
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSuspendModalOrg(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
              >
                <X size={16} />
              </button>
            </div>

            <div className="mt-4 space-y-3.5 text-sm">
              <p className="text-slate-500 dark:text-slate-400">
                Suspending <strong>{suspendModalOrg.name}</strong> will instantly disable all active inbound and outbound carrier calling on their phone numbers.
              </p>
              <div>
                <label className="text-[13px] font-medium text-slate-700 dark:text-slate-300">
                  Reason for suspension
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder="e.g. Non-payment, regulatory audit, or abuse complaint"
                  value={suspendReason}
                  onChange={(e) => setSuspendReason(e.target.value)}
                  className="mt-1.5 min-h-[88px] w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none transition focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2.5 border-t border-slate-100 dark:border-slate-800 pt-4">
              <button
                type="button"
                onClick={() => setSuspendModalOrg(null)}
                className="h-10 rounded-lg border border-slate-200 dark:border-slate-700 px-4 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!suspendReason || busy}
                onClick={() => {
                  const org = suspendModalOrg;
                  setSuspendModalOrg(null);
                  void perform(
                    () => voiceLinkApi.adminSuspend(org.id, suspendReason),
                    `Suspended calling for ${org.name}`,
                  );
                }}
                className="h-10 rounded-lg bg-rose-600 px-5 text-sm font-medium text-white shadow-xs transition hover:bg-rose-700 active:scale-[0.98] disabled:opacity-40"
              >
                Suspend Organization
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
