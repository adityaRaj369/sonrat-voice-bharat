"use client";

import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
  Activity,
  Bot,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Globe2,
  HelpCircle,
  Loader2,
  Phone,
  PhoneCall,
  Radio,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { friendlyApiError } from "@/services/api/http";
import { voiceLinkApi } from "@/services/api/voicelink";

type CheckKey = keyof Awaited<
  ReturnType<typeof voiceLinkApi.readiness>
>["checks"];

interface CheckItem {
  key: CheckKey;
  title: string;
  description: string;
  category: "account" | "telephony" | "system";
}

const CHECKS_CONFIG: CheckItem[] = [
  {
    key: "organizationAccount",
    title: "Dedicated Tenant Account",
    description:
      "VoiceLink client provisioned exclusively for this organization.",
    category: "account",
  },
  {
    key: "kycApproved",
    title: "Telecom KYC Verification",
    description: "Company identity, PAN & regulatory verification approved.",
    category: "account",
  },
  {
    key: "businessNumber",
    title: "Active Business Line",
    description:
      "Dedicated phone number active, paid, and assigned to this tenant.",
    category: "telephony",
  },
  {
    key: "providerRoutingActive",
    title: "Inbound & Outbound Route",
    description:
      "VoiceLink routes both directions to this organisation's AI bot.",
    category: "telephony",
  },
  {
    key: "assistantPublished",
    title: "AI Voice Agent Linked",
    description:
      "A published conversational AI assistant is assigned to answer calls.",
    category: "telephony",
  },
  {
    key: "callbacksConfigured",
    title: "Secure Webhook Tunnel",
    description: "Public HTTPS & WSS audio streaming endpoints configured.",
    category: "system",
  },
  {
    key: "liveProviderSelected",
    title: "Live VoiceLink Telephony",
    description:
      "Real-time production routing enabled (mock telephony disabled).",
    category: "system",
  },
];

export default function CallingReadiness({
  enabled,
  canTest,
}: {
  enabled: boolean;
  canTest: boolean;
}) {
  const readiness = useQuery({
    queryKey: ["voicelink", "readiness"],
    queryFn: voiceLinkApi.readiness,
    enabled,
    retry: false,
  });
  const capacity = useQuery({
    queryKey: ["voicelink", "capacity"],
    queryFn: voiceLinkApi.capacity,
    enabled,
    retry: false,
  });

  const [calling, setCalling] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [consentGiven, setConsentGiven] = useState(false);
  const [copiedNumber, setCopiedNumber] = useState(false);
  const [result, setResult] = useState<{
    kind: "success" | "error";
    text: string;
    callId?: string;
  } | null>(null);

  const operationKey = useRef(crypto.randomUUID());

  if (!enabled) return null;

  const checks = readiness.data?.checks;
  const passedCount = checks ? Object.values(checks).filter(Boolean).length : 0;
  const totalCount = CHECKS_CONFIG.length;
  const isAllReady = readiness.data?.ready ?? false;
  const progressPercent = Math.round((passedCount / totalCount) * 100);

  const handleCopy = (text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedNumber(true);
    setTimeout(() => setCopiedNumber(false), 2000);
  };

  const handleTestCall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneNumber || !consentGiven) return;

    setCalling(true);
    setResult(null);

    try {
      const call = await voiceLinkApi.testCall(
        phoneNumber,
        operationKey.current,
      );
      operationKey.current = crypto.randomUUID();
      setResult({
        kind: "success",
        text: "Real test call placed successfully. Your phone should ring shortly.",
        callId: call.id,
      });
      setPhoneNumber("");
      setConsentGiven(false);
    } catch (error) {
      setResult({ kind: "error", text: friendlyApiError(error) });
    } finally {
      setCalling(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Apple-style Diagnostics Hero Banner */}
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white p-6 shadow-sm transition-all dark:border-slate-800 dark:bg-[#11161d]">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div
              className={`flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl transition-transform active:scale-95 ${
                isAllReady
                  ? "bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400"
                  : "bg-amber-500/10 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400"
              }`}
            >
              {isAllReady ? (
                <PhoneCall size={24} className="stroke-[2.2]" />
              ) : (
                <Activity size={24} />
              )}
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#86868b]">
                  Carrier Health & Telemetry
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium tracking-tight ${
                    isAllReady
                      ? "border border-emerald-500/20 bg-emerald-500/[0.08] text-emerald-600 dark:text-emerald-400"
                      : "border border-amber-500/20 bg-amber-500/[0.08] text-amber-600 dark:text-amber-400"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isAllReady
                        ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]"
                        : "bg-amber-500"
                    }`}
                  />
                  {isAllReady ? "All Systems Operational" : "Setup Incomplete"}
                </span>
              </div>

              <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[#1d1d1f] dark:text-[#f5f5f7]">
                {isAllReady
                  ? "Telephony Stack Live & Operational"
                  : `${passedCount} of ${totalCount} Readiness Checks Passed`}
              </h2>

              <p className="max-w-2xl text-[12px] leading-relaxed text-[#86868b]">
                Continuous end-to-end verification of tenant credentials,
                regulatory compliance, telephone trunking, AI model bindings,
                and bidirectional media streaming.
              </p>
            </div>
          </div>

          {/* Apple Circular Progress Widget */}
          <div className="flex shrink-0 items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#151b23]">
            <div className="space-y-0.5 text-right">
              <p className="text-[11px] font-medium text-[#86868b]">
                Readiness Score
              </p>
              <p className="text-[22px] font-semibold tracking-[-0.03em] text-[#1d1d1f] dark:text-[#f5f5f7]">
                {progressPercent}%
              </p>
            </div>
            <div className="relative h-12 w-12 shrink-0">
              <svg
                className="h-full w-full -rotate-90 transform"
                viewBox="0 0 36 36"
              >
                <path
                  className="text-black/[0.06] dark:text-white/[0.08]"
                  strokeWidth="3.2"
                  stroke="currentColor"
                  fill="none"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
                <path
                  className={isAllReady ? "text-emerald-500" : "text-amber-500"}
                  strokeDasharray={`${progressPercent}, 100`}
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  stroke="currentColor"
                  fill="none"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center">
                {isAllReady ? (
                  <CheckCircle2 size={16} className="text-emerald-500" />
                ) : (
                  <Clock size={16} className="text-amber-500" />
                )}
              </div>
            </div>
          </div>
        </div>

        {readiness.error && (
          <div className="mt-4 rounded-xl border border-rose-500/20 bg-rose-500/[0.08] p-3 text-[12px] text-rose-700 dark:text-rose-300">
            <strong>Diagnostic Error:</strong>{" "}
            {friendlyApiError(readiness.error)}
          </div>
        )}
        {readiness.data?.providerError && (
          <div className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/[0.08] p-3 text-[12px] text-amber-700 dark:text-amber-300">
            <strong>VoiceLink verification:</strong>{" "}
            {readiness.data.providerError}. Calls remain blocked until the
            provider state can be verified.
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Calling plan", capacity.data?.plan ?? "—"],
          ["Verified simultaneous calls", capacity.data?.verifiedLimit ?? "—"],
          ["Reserved for inbound", capacity.data?.reservedInboundCalls ?? "—"],
          ["Outbound starts / second", capacity.data?.maxOutboundCps ?? "—"],
        ].map(([label, value]) => (
          <div
            key={label}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#11161d]"
          >
            <p className="text-[11px] font-medium text-slate-500">{label}</p>
            <p className="mt-1 text-xl font-semibold text-slate-950 dark:text-slate-100">
              {value}
            </p>
          </div>
        ))}
      </div>
      {capacity.data?.status === "PROVIDER_CHANNEL_LIMIT" && (
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.08] p-3 text-[12px] text-amber-700 dark:text-amber-300">
          Your VoiceLink channel allocation is lower than the dashboard limit.
          Calls are safely capped at {capacity.data.verifiedLimit}; increasing a
          dashboard setting alone will not create carrier capacity.
        </div>
      )}

      {/* Grid of 6 Diagnostic Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {CHECKS_CONFIG.map(({ key, title, description }) => {
          const isPassed = Boolean(checks?.[key]);
          return (
            <div
              key={key}
              className={`group relative flex flex-col justify-between rounded-lg border p-4 transition-all duration-200 ${
                isPassed
                  ? "border-black/[0.06] bg-white hover:shadow-[0_2px_12px_rgba(0,0,0,0.03)] dark:border-white/[0.08] dark:bg-[#161618]"
                  : "border-black/[0.04] bg-[#fbfbfd]/70 dark:border-white/[0.04] dark:bg-[#161618]/50"
              }`}
            >
              <div className="flex items-start gap-3.5">
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                    isPassed
                      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      : "bg-black/[0.04] text-[#86868b] dark:bg-white/[0.06]"
                  }`}
                >
                  {isPassed ? (
                    <CheckCircle2 size={17} />
                  ) : (
                    <ShieldAlert size={17} />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <h3 className="truncate text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {title}
                    </h3>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.2 text-[10px] font-semibold tracking-tight ${
                        isPassed
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                      }`}
                    >
                      {isPassed ? "Pass" : "Pending"}
                    </span>
                  </div>

                  <p className="mt-1 text-[11px] leading-relaxed text-[#86868b]">
                    {description}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Primary Caller ID Card */}
      {readiness.data?.number && (
        <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-[#11161d]">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0071e3]/10 text-[#0071e3]">
              <Phone size={22} />
            </div>
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#86868b]">
                Primary Outbound Caller ID
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[20px] font-semibold tracking-[-0.02em] text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {readiness.data.number}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(readiness.data?.number ?? "")}
                  className="rounded-full p-1 text-[#86868b] transition hover:bg-black/[0.04] hover:text-[#1d1d1f] active:scale-95 dark:hover:bg-white/[0.06] dark:hover:text-white"
                  title="Copy number"
                >
                  <Copy size={13} />
                </button>
                {copiedNumber && (
                  <span className="text-[11px] font-medium text-emerald-600">
                    Copied
                  </span>
                )}
              </div>
            </div>
          </div>

          {readiness.data.assistant && (
            <div className="flex items-center gap-2.5 rounded-full border border-black/[0.06] bg-[#fbfbfd] px-4 py-2 dark:border-white/[0.08] dark:bg-[#1c1c1e]">
              <Bot size={15} className="text-[#0071e3]" />
              <div className="text-[12px]">
                <span className="text-[#86868b]">Connected Agent: </span>
                <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {readiness.data.assistant.name}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Interactive Outbound Test Call Sandbox */}
      {canTest && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11161d]">
          <div className="flex items-start gap-3.5 border-b border-black/[0.06] pb-4.5 dark:border-white/[0.08]">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0071e3]/10 text-[#0071e3]">
              <Zap size={18} />
            </div>
            <div>
              <h3 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                Live Outbound Call Sandbox
              </h3>
              <p className="mt-0.5 text-[12px] text-[#86868b]">
                Trigger an immediate real test call to your mobile phone to
                experience sub-second speech latency and caller ID presentation.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleTestCall}
            className="sonrat-form mt-6 space-y-5"
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="test-phone-input"
                  className="block text-[13px] font-medium text-slate-700 dark:text-slate-300"
                >
                  Destination Indian Mobile Number
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-sm font-semibold text-slate-400">
                    +91
                  </span>
                  <input
                    id="test-phone-input"
                    type="tel"
                    inputMode="tel"
                    required
                    placeholder="9876543210"
                    pattern="(?:\\+91|91)?[6-9][0-9]{9}"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    disabled={calling || !isAllReady}
                    className="h-11 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-2.5 pl-12 pr-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-40"
                  />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Must be an active Indian mobile number with explicit consent.
                </p>
              </div>

              <div className="flex flex-col justify-end">
                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 p-3.5 text-xs text-slate-600 dark:text-slate-300 transition hover:bg-slate-100/50 dark:hover:bg-slate-800/60">
                  <input
                    type="checkbox"
                    checked={consentGiven}
                    onChange={(e) => setConsentGiven(e.target.checked)}
                    disabled={calling || !isAllReady}
                    className="mt-0.5 rounded border-slate-300 text-primary focus:ring-primary"
                    required
                  />
                  <span className="leading-relaxed">
                    I confirm this number belongs to a consenting tester.
                    Standard VoiceLink carrier minute rates apply.
                  </span>
                </label>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <div className="text-xs text-slate-500">
                {!isAllReady && (
                  <span className="text-amber-600 dark:text-amber-400">
                    Complete the remaining readiness checks before placing test
                    calls.
                  </span>
                )}
              </div>

              <button
                type="submit"
                disabled={
                  calling || !isAllReady || !consentGiven || !phoneNumber
                }
                className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 sm:h-10"
              >
                {calling ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Placing Carrier Call…
                  </>
                ) : (
                  <>
                    <Radio size={14} />
                    Place Real Test Call
                  </>
                )}
              </button>
            </div>

            {result && (
              <div
                className={`mt-4 rounded-2xl border p-4 text-[13px] ${
                  result.kind === "success"
                    ? "border-emerald-500/20 bg-emerald-500/[0.08] text-emerald-800 dark:text-emerald-300"
                    : "border-rose-500/20 bg-rose-500/[0.08] text-rose-800 dark:text-rose-300"
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {result.kind === "success" ? (
                    <CheckCircle2 size={16} className="text-emerald-500" />
                  ) : (
                    <ShieldAlert size={16} className="text-rose-500" />
                  )}
                  <span>
                    {result.kind === "success"
                      ? "Call Initiated"
                      : "Call Failed"}
                  </span>
                </div>
                <p className="mt-1 text-[12px]">{result.text}</p>
                {result.callId && (
                  <p className="mt-1.5 font-mono text-[11px] text-[#86868b]">
                    Call Reference ID: {result.callId}
                  </p>
                )}
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
