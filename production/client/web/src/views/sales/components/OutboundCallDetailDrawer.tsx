"use client";

import React, { useState } from "react";
import {
  Bot,
  User,
  Clock,
  Phone,
  Copy,
  Check,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ShieldAlert,
  Sparkles,
  Volume2,
  MessageSquare,
  ArrowRight,
  TrendingUp,
  Activity,
  Layers,
  X,
  PhoneCall,
  ClipboardCheck,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { useCall, useCallTranscript, useCallRecording } from "@/hooks/use-calls";
import { formatDate, formatDuration, cn } from "@/lib/utils";
import type { Call } from "@/lib/types";
import { Button } from "@/components/ui/button";

type Props = {
  callId: string | null;
  initialCall?: Call | null;
  onClose: () => void;
};

export interface DetailStepDefinition {
  id: number;
  key: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string; size?: number }>;
}

const DETAIL_STEPS: DetailStepDefinition[] = [
  {
    id: 0,
    key: "overview",
    title: "Overview & Intelligence",
    shortTitle: "Overview",
    subtitle: "Recorded outcome, heuristic insights, key metrics, and captured answers",
    icon: Sparkles,
  },
  {
    id: 1,
    key: "recording",
    title: "Audio Recording",
    shortTitle: "Audio",
    subtitle: "Available call recording from the configured telephony stream",
    icon: Volume2,
  },
  {
    id: 2,
    key: "transcript",
    title: "Conversation Transcript",
    shortTitle: "Transcript",
    subtitle: "Full turn-by-turn dialog between assistant and contact",
    icon: MessageSquare,
  },
  {
    id: 3,
    key: "telephony",
    title: "Telephony & Technical Log",
    shortTitle: "Telephony",
    subtitle: "Carrier routing, connection metadata, and UTC timestamps",
    icon: Activity,
  },
  {
    id: 4,
    key: "raw",
    title: "Raw JSON Payload",
    shortTitle: "Raw JSON",
    subtitle: "Combined call-detail and evidence data loaded by this screen",
    icon: Layers,
  },
];

function CallSummaryCard({
  contactName,
  toNumber,
  agentName,
  durationSeconds,
  outcome,
  status,
  onCopyPhone,
  copiedPhone,
}: {
  contactName: string;
  toNumber?: string | null;
  agentName?: string | null;
  durationSeconds?: number | null;
  outcome?: string | null;
  status?: string | null;
  onCopyPhone: (num: string) => void;
  copiedPhone: boolean;
}) {
  return (
    <div className="agent-card-surface rounded-lg border p-3 shadow-2xs">
      <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
        <span className="text-xs font-semibold text-foreground">Call Summary</span>
        <span
          className={cn(
            "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold leading-none",
            status === "COMPLETED" &&
              "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
            (status === "AI_ACTIVE" || status === "IN_PROGRESS") &&
              "border-primary/30 bg-primary/10 text-primary",
            status === "RINGING" &&
              "border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300",
            status === "FAILED" &&
              "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300",
            status !== "COMPLETED" &&
              status !== "AI_ACTIVE" &&
              status !== "IN_PROGRESS" &&
              status !== "RINGING" &&
              status !== "FAILED" &&
              "border-border bg-muted/40 text-muted-foreground",
          )}
        >
          {status === "COMPLETED"
            ? "Completed"
            : status === "AI_ACTIVE" || status === "IN_PROGRESS"
              ? "In Progress"
              : status === "RINGING"
                ? "Ringing"
                : status === "FAILED"
                  ? "Failed"
                  : status || "Pending"}
        </span>
      </div>

      <dl className="mt-2.5 space-y-1.5 text-xs">
        <div className="flex items-baseline justify-between gap-2">
          <dt className="shrink-0 text-muted-foreground">Contact</dt>
          <dd className="truncate text-right font-semibold text-foreground">
            {contactName}
          </dd>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <dt className="shrink-0 text-muted-foreground">Phone</dt>
          <dd className="flex items-center justify-end gap-1.5 font-mono text-foreground">
            <span className="truncate">{toNumber || "—"}</span>
            {toNumber && (
              <button
                type="button"
                onClick={() => onCopyPhone(toNumber)}
                className="shrink-0 text-primary hover:text-primary/80 transition-colors cursor-pointer"
                title="Copy phone"
              >
                {copiedPhone ? (
                  <Check className="h-3 w-3 text-emerald-500" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            )}
          </dd>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <dt className="shrink-0 text-muted-foreground">Agent</dt>
          <dd className="truncate text-right font-medium text-foreground">
            {agentName || "Ava (Default)"}
          </dd>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <dt className="shrink-0 text-muted-foreground">Duration</dt>
          <dd className="truncate text-right font-medium text-foreground font-mono">
            {formatDuration(durationSeconds)}
          </dd>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <dt className="shrink-0 text-muted-foreground">Outcome</dt>
          <dd className="truncate text-right font-medium text-foreground">
            {outcome ? outcome.replace(/_/g, " ") : "—"}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export default function OutboundCallDetailDrawer({
  callId,
  initialCall,
  onClose,
}: Props) {
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const [transcriptSearch, setTranscriptSearch] = useState("");

  const callQuery = useCall(callId || "");
  const call = callQuery.data || initialCall;
  const callIsActive = ["AI_ACTIVE", "RINGING", "IN_PROGRESS", "QUEUED"].includes(
    call?.status || "",
  );
  const transcriptQuery = useCallTranscript(
    callId || "",
    currentStep === 2 || currentStep === 4,
    callIsActive,
  );
  const recordingQuery = useCallRecording(
    callId || "",
    currentStep === 1 || currentStep === 4,
  );

  const turns = transcriptQuery.data?.turns || [];
  const answers = call?.answers || [];
  const answeredQuestions = answers.filter(
    (answer) => answer.response?.value !== undefined && answer.response?.value !== null,
  );
  const customerTurns = turns.filter((turn) => {
    const speaker = String(turn.speaker || turn.role || "").toLowerCase();
    return speaker === "customer" || speaker === "user" || speaker === "lead";
  });

  const rawPayload = {
    call,
    transcript: transcriptQuery.data || null,
    capturedAnswers: answers,
    customerResponses: customerTurns.map((turn) => ({
      id: turn.id,
      text: turn.text || turn.content || "",
      language: turn.language || null,
      createdAt: turn.createdAt || null,
    })),
  };

  const handleCopyId = () => {
    if (!call?.id) return;
    navigator.clipboard.writeText(call.id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1500);
  };

  const handleCopyPhone = (num: string) => {
    navigator.clipboard.writeText(num);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 1500);
  };

  const handleCopyTranscript = () => {
    if (!turns.length) return;
    const text = turns
      .map(
        (t) =>
          `[${t.speaker === "ai" || t.speaker === "assistant" ? call?.agent?.name || "AI Agent" : contactDisplayName}]: ${t.text || ""}`,
      )
      .join("\n\n");
    navigator.clipboard.writeText(text);
    setCopiedTranscript(true);
    setTimeout(() => setCopiedTranscript(false), 1500);
  };

  const filteredTurns = turns.filter((t) => {
    if (!transcriptSearch.trim()) return true;
    return (t.text || "").toLowerCase().includes(transcriptSearch.toLowerCase().trim());
  });

  if (!callId) return null;

  const contactDisplayName = call?.contact?.name || call?.toNumber || "Outbound Call";
  const outcome = call?.outcomeDetail?.outcome || call?.outcome;
  const summary = call?.summary || call?.outcomeDetail?.summary;
  const sentiment = call?.outcomeDetail?.sentiment;
  const interestLevel = call?.outcomeDetail?.interestLevel;

  const activeStepMeta: DetailStepDefinition = DETAIL_STEPS[currentStep] ?? DETAIL_STEPS[0]!;

  return (
    <div className="sonrat-form agent-config-form flex h-full min-h-0 flex-col bg-transparent text-foreground">
      {/* Main Body (Left Navigation Rail + Right Active Step Canvas) */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        {/* Left Navigation Rail */}
        <aside
          className={cn(
            "agent-rail-surface shrink-0 border-b border-border text-foreground md:flex md:w-[244px] md:flex-col md:justify-between md:overflow-y-auto md:border-b-0 md:border-r",
            mobileSummaryOpen && "max-h-[46vh] overflow-y-auto md:max-h-none",
          )}
        >
          {/* Mobile Compact Rail */}
          <div className="space-y-2.5 p-3 md:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-2">
                <span className="text-xs font-semibold text-foreground">
                  Section {currentStep + 1} of {DETAIL_STEPS.length}
                </span>
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold",
                    call?.status === "COMPLETED" &&
                      "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                    (call?.status === "AI_ACTIVE" || call?.status === "IN_PROGRESS") &&
                      "border-primary/30 bg-primary/10 text-primary",
                    call?.status === "RINGING" &&
                      "border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300",
                    call?.status === "FAILED" &&
                      "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300",
                  )}
                >
                  {call?.status === "COMPLETED" ? "Completed" : call?.status || "Pending"}
                </span>
              </div>

              <button
                type="button"
                aria-expanded={mobileSummaryOpen}
                onClick={() => setMobileSummaryOpen((prev) => !prev)}
                className="agent-pill-surface inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/50 focus-ring cursor-pointer"
              >
                <span>Summary</span>
                {mobileSummaryOpen ? (
                  <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                )}
              </button>
            </div>

            <nav aria-label="Call details sections" className="flex flex-wrap gap-1.5">
              {DETAIL_STEPS.map((step) => {
                const isActive = currentStep === step.id;
                const Icon = step.icon;
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => setCurrentStep(step.id)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors focus-ring cursor-pointer",
                      isActive
                        ? "border-primary bg-primary/15 text-foreground font-semibold"
                        : "border-border/60 bg-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-[11px] font-semibold",
                        isActive
                          ? "bg-primary !text-primary-foreground font-bold"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      <Icon className="h-3 w-3" />
                    </span>
                    <span>{step.shortTitle}</span>
                  </button>
                );
              })}
            </nav>

            {mobileSummaryOpen && (
              <div className="pt-1">
                <CallSummaryCard
                  contactName={contactDisplayName}
                  toNumber={call?.toNumber || call?.contact?.rawPhone}
                  agentName={call?.agent?.name}
                  durationSeconds={call?.durationSeconds}
                  outcome={outcome}
                  status={call?.status}
                  onCopyPhone={handleCopyPhone}
                  copiedPhone={copiedPhone}
                />
              </div>
            )}
          </div>

          {/* Desktop Left Rail */}
          <div className="hidden md:flex md:flex-1 md:flex-col md:justify-between md:gap-4 md:p-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Call Inspector
                </span>
                <span className="text-xs font-medium text-muted-foreground">
                  {currentStep + 1} / {DETAIL_STEPS.length}
                </span>
              </div>

              <nav aria-label="Call details sections" className="space-y-1">
                {DETAIL_STEPS.map((step) => {
                  const isActive = currentStep === step.id;
                  const Icon = step.icon;

                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => setCurrentStep(step.id)}
                      className={cn(
                        "group flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors focus-ring cursor-pointer",
                        isActive
                          ? "border-primary/45 bg-[hsl(var(--agent-card))] shadow-2xs"
                          : "border-transparent hover:border-border/70 hover:bg-[hsl(var(--agent-card)/0.6)]",
                      )}
                    >
                      <div
                        className={cn(
                          "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold transition-colors",
                          isActive
                            ? "bg-primary !text-primary-foreground font-bold shadow-2xs"
                            : "bg-muted text-muted-foreground group-hover:text-foreground",
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <span
                          className={cn(
                            "block truncate text-[13px] font-medium leading-tight",
                            isActive
                              ? "font-semibold text-foreground"
                              : "text-muted-foreground group-hover:text-foreground",
                          )}
                        >
                          {step.title}
                        </span>

                        {isActive && (
                          <p className="mt-1 text-xs text-muted-foreground leading-relaxed line-clamp-2">
                            {step.subtitle}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </nav>
            </div>

            <CallSummaryCard
              contactName={contactDisplayName}
              toNumber={call?.toNumber || call?.contact?.rawPhone}
              agentName={call?.agent?.name}
              durationSeconds={call?.durationSeconds}
              outcome={outcome}
              status={call?.status}
              onCopyPhone={handleCopyPhone}
              copiedPhone={copiedPhone}
            />
          </div>
        </aside>

        {/* Right Active Step Canvas */}
        <div className="agent-canvas-surface min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-4 pb-6 sm:p-6 sm:pb-8">
          <div className="mx-auto w-full max-w-4xl space-y-5">
            {/* Step Heading */}
            <div className="space-y-1.5">
              <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
                {activeStepMeta.title}
              </h2>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                {activeStepMeta.subtitle}
              </p>
            </div>

            {/* TAB 0: OVERVIEW & INTELLIGENCE */}
            {currentStep === 0 && (
              <div className="space-y-5 animate-in fade-in duration-150">
                {/* 4 Metric KPI Cards */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="agent-card-surface rounded-xl border p-4 shadow-2xs">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                      Duration
                    </span>
                    <span className="mt-1.5 flex items-center gap-1.5 text-base font-bold text-foreground font-mono">
                      <Clock className="h-4 w-4 text-muted-foreground" />
                      {formatDuration(call?.durationSeconds)}
                    </span>
                  </div>

                  <div className="agent-card-surface rounded-xl border p-4 shadow-2xs">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                      Assigned Agent
                    </span>
                    <span className="mt-1.5 flex items-center gap-1.5 text-sm font-bold text-foreground truncate">
                      <Bot className="h-4 w-4 text-primary shrink-0" />
                      <span className="truncate">{call?.agent?.name || "Ava (Default)"}</span>
                    </span>
                  </div>

                  <div className="agent-card-surface rounded-xl border p-4 shadow-2xs">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                      Campaign / Sale
                    </span>
                    <span className="mt-1.5 flex items-center gap-1.5 text-sm font-bold text-foreground truncate">
                      <TrendingUp className="h-4 w-4 text-primary shrink-0" />
                      <span className="truncate">
                        {call?.campaign?.name || "Direct Dial"}
                      </span>
                    </span>
                  </div>

                  <div className="agent-card-surface rounded-xl border p-4 shadow-2xs">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                      Outcome
                    </span>
                    <span className="mt-1.5 block text-sm font-bold text-foreground truncate">
                      {outcome ? (
                        <span className="inline-block rounded-md border border-border/80 bg-muted/60 px-2 py-0.5 text-xs font-semibold text-foreground">
                          {outcome.replace(/_/g, " ")}
                        </span>
                      ) : (
                        "—"
                      )}
                    </span>
                  </div>
                </div>

                {/* Primary Intelligence Card */}
                <section className="agent-card-surface space-y-4 rounded-xl border p-4 sm:p-5 shadow-2xs">
                  <div className="flex items-start gap-3 border-b border-border/70 pb-3.5">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                          AI Call Intelligence &amp; Outcome
                        </h3>

                        <div className="flex items-center gap-2">
                          {sentiment && (
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                                sentiment === "POSITIVE" &&
                                  "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                                sentiment === "NEGATIVE" &&
                                  "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300",
                                sentiment !== "POSITIVE" &&
                                  sentiment !== "NEGATIVE" &&
                                  "border-border bg-muted/40 text-muted-foreground",
                              )}
                            >
                              Sentiment: {sentiment}
                            </span>
                          )}
                          {interestLevel && (
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                                interestLevel === "HIGH" &&
                                  "border-primary/35 bg-primary/10 text-primary",
                                interestLevel !== "HIGH" &&
                                  "border-border bg-muted/40 text-muted-foreground",
                              )}
                            >
                              Interest: {interestLevel}
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Real-time AI evaluation, conversational summary, and customer feedback.
                      </p>
                    </div>
                  </div>

                  {/* Call Executive Summary */}
                  <div className="space-y-1.5">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">
                      Executive Summary
                    </span>
                    <p className="agent-choice-card rounded-lg border p-3.5 text-xs leading-relaxed text-foreground/90 font-medium">
                      {summary ||
                        "No executive summary generated yet. Summary is produced automatically following call termination."}
                    </p>
                  </div>

                  {/* Raw Customer Responses */}
                  <div className="space-y-1.5">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">
                      Raw Customer Responses
                    </span>
                    {customerTurns.length ? (
                      <div className="space-y-2 rounded-lg border border-border/70 bg-[hsl(var(--agent-field))] p-3 max-h-48 overflow-y-auto">
                        {customerTurns.map((turn, index) => (
                          <p
                            key={turn.id || index}
                            className="agent-choice-card rounded-md border p-2.5 text-xs font-medium leading-relaxed text-foreground"
                          >
                            {turn.text || turn.content || "—"}
                          </p>
                        ))}
                      </div>
                    ) : (
                      <p className="agent-choice-card rounded-lg border border-dashed p-3 text-xs font-medium text-muted-foreground">
                        No customer speech has been recorded for this call yet.
                      </p>
                    )}
                  </div>

                  {/* Captured Answers */}
                  <div className="space-y-1.5">
                    <div className="mb-1 flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Captured Answers
                      </span>
                      <span className="rounded-full border border-border/80 bg-muted/40 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                        {answeredQuestions.length}/{answers.length}
                      </span>
                    </div>

                    {answers.length ? (
                      <div className="overflow-hidden rounded-lg border border-border/70 bg-[hsl(var(--agent-field))] divide-y divide-border/60">
                        {answers.map((answer) => {
                          const value = answer.response?.value;
                          return (
                            <div
                              key={answer.key}
                              className="grid gap-2 p-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <ClipboardCheck className="h-3.5 w-3.5 shrink-0 text-primary" />
                                  <span className="truncate text-xs font-bold text-foreground">
                                    {answer.question}
                                  </span>
                                </div>
                                <p className="mt-1 text-[11px] font-semibold uppercase text-muted-foreground">
                                  {answer.key} · {answer.answerType}
                                  {answer.required ? " · required" : ""}
                                </p>
                              </div>
                              <div className="agent-choice-card min-w-0 rounded-md border p-2 text-xs font-medium text-foreground">
                                {value !== undefined && value !== null ? (
                                  String(value)
                                ) : (
                                  <span className="text-muted-foreground">Not captured</span>
                                )}
                                {answer.response?.rawText && (
                                  <p className="mt-1 truncate text-[11px] text-muted-foreground">
                                    {answer.response.rawText}
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="agent-choice-card rounded-lg border border-dashed p-3 text-xs font-medium text-muted-foreground">
                        This agent version did not define structured questions for the call.
                      </p>
                    )}
                  </div>

                  {/* Next Step */}
                  {call?.outcomeDetail?.nextAction && (
                    <div className="space-y-1.5">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">
                        Recommended Next Step
                      </span>
                      <div className="flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs font-semibold text-amber-700 dark:text-amber-300">
                        <ArrowRight className="h-4 w-4 text-amber-500 shrink-0" />
                        <span>{call.outcomeDetail.nextAction}</span>
                      </div>
                    </div>
                  )}

                  {/* Objections & Customer Questions Tags */}
                  {(call?.outcomeDetail?.objections?.length ||
                    call?.outcomeDetail?.customerQuestions?.length) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                      {call.outcomeDetail.objections &&
                        call.outcomeDetail.objections.length > 0 && (
                          <div className="space-y-1.5">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                              Objections Raised
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {call.outcomeDetail.objections.map((obj, i) => (
                                <span
                                  key={i}
                                  className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300"
                                >
                                  <ShieldAlert className="h-3 w-3" /> {obj}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                      {call.outcomeDetail.customerQuestions &&
                        call.outcomeDetail.customerQuestions.length > 0 && (
                          <div className="space-y-1.5">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                              Customer Questions
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {call.outcomeDetail.customerQuestions.map((q, i) => (
                                <span
                                  key={i}
                                  className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary"
                                >
                                  <HelpCircle className="h-3 w-3" /> {q}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* TAB 1: AUDIO RECORDING */}
            {currentStep === 1 && (
              <div className="space-y-5 animate-in fade-in duration-150">
                <section className="agent-card-surface space-y-4 rounded-xl border p-4 sm:p-5 shadow-2xs">
                  <div className="flex items-start gap-3 border-b border-border/70 pb-3.5">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                      <Volume2 className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between">
                        <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                          Call Audio Stream &amp; Playback
                        </h3>
                        {call?.durationSeconds ? (
                          <span className="font-mono text-xs font-semibold text-muted-foreground">
                            {formatDuration(call.durationSeconds)}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Dual-channel audio recording stream routed from telephony trunk.
                      </p>
                    </div>
                  </div>

                  <div className="agent-choice-card space-y-3 rounded-xl border p-4">
                    <audio
                      controls
                      className="w-full h-11 accent-primary"
                      preload="metadata"
                      src={`/api/v1/calls/${callId}/recording/stream`}
                    >
                      Your browser does not support the audio element.
                    </audio>
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground px-1 font-medium">
                      <span>Direct Dual-channel Telephony Feed</span>
                      <span>Provider: VoiceLink Telephony</span>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* TAB 2: CONVERSATION TRANSCRIPT */}
            {currentStep === 2 && (
              <div className="space-y-5 animate-in fade-in duration-150">
                <section className="agent-card-surface space-y-4 rounded-xl border p-4 sm:p-5 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3.5">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                        <MessageSquare className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                          Full AI Conversation Transcript
                        </h3>
                        <p className="text-xs text-muted-foreground font-medium">
                          {turns.length} conversation {turns.length === 1 ? "turn" : "turns"} recorded
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {turns.length > 0 && (
                        <>
                          <input
                            type="text"
                            placeholder="Search in transcript…"
                            value={transcriptSearch}
                            onChange={(e) => setTranscriptSearch(e.target.value)}
                            className="h-9 rounded-lg border border-border/80 bg-[hsl(var(--agent-field))] px-3 text-xs font-medium text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none shadow-2xs"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleCopyTranscript}
                            className="h-9 gap-1.5 whitespace-nowrap !border-[hsl(var(--agent-field-border))] !bg-[hsl(var(--agent-card))] px-3 text-xs font-medium !text-foreground hover:!bg-[hsl(var(--agent-card-hover))]"
                          >
                            {copiedTranscript ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-500" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" /> Copy Text
                              </>
                            )}
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {transcriptQuery.isLoading ? (
                    <div className="py-16 text-center text-xs font-semibold text-muted-foreground">
                      Loading conversation transcript…
                    </div>
                  ) : !turns.length ? (
                    <div className="agent-choice-card rounded-xl border border-dashed py-12 text-center">
                      <p className="text-xs font-bold text-foreground">
                        No conversation turns recorded
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {call?.status === "COMPLETED"
                          ? "This call completed without speech exchange or had zero connected duration."
                          : "Transcript turns appear in real-time as the AI agent speaks with the lead."}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3.5 max-h-[550px] overflow-y-auto pr-1">
                      {filteredTurns.map((turn, index) => {
                        const isAi =
                          turn.speaker === "ai" ||
                          turn.speaker === "assistant" ||
                          turn.speaker === "agent";
                        return (
                          <div
                            key={turn.id || index}
                            className={cn("flex gap-3", isAi ? "flex-row" : "flex-row-reverse")}
                          >
                            <div
                              className={cn(
                                "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold shadow-2xs",
                                isAi
                                  ? "border border-primary/25 bg-primary/10 text-primary"
                                  : "border border-border bg-muted/40 text-muted-foreground",
                              )}
                            >
                              {isAi ? <Bot className="h-4 w-4" /> : <User className="h-4 w-4" />}
                            </div>

                            <div
                              className={cn(
                                "max-w-[82%] rounded-xl p-3.5 shadow-2xs text-xs leading-relaxed border",
                                isAi
                                  ? "border-primary/25 bg-primary/5 text-foreground rounded-tl-sm"
                                  : "agent-choice-card rounded-tr-sm text-foreground",
                              )}
                            >
                              <div className="mb-1 flex items-center justify-between gap-4 text-[10px] font-bold text-muted-foreground">
                                <span>
                                  {isAi ? call?.agent?.name || "AI Agent" : contactDisplayName}
                                </span>
                                {turn.language && (
                                  <span className="uppercase tracking-wider font-mono">
                                    {turn.language}
                                  </span>
                                )}
                              </div>
                              <p className="font-medium whitespace-pre-wrap">
                                {turn.text || ""}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* TAB 3: TELEPHONY & TECHNICAL LOG */}
            {currentStep === 3 && (
              <div className="space-y-5 animate-in fade-in duration-150">
                <section className="agent-card-surface space-y-4 rounded-xl border p-4 sm:p-5 shadow-2xs">
                  <div className="flex items-start gap-3 border-b border-border/70 pb-3.5">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                      <Activity className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                        Telephony Protocol &amp; Connection Metadata
                      </h3>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Carrier trunk details, SIP session headers, and verified server timestamps.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="agent-choice-card rounded-lg border p-3">
                      <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">
                        Caller ID (From)
                      </span>
                      <span className="mt-1 font-mono font-semibold text-foreground block">
                        {call?.fromNumber || "Default Organization Number"}
                      </span>
                    </div>

                    <div className="agent-choice-card rounded-lg border p-3">
                      <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">
                        Recipient Number (To)
                      </span>
                      <span className="mt-1 font-mono font-semibold text-foreground block">
                        {call?.toNumber || call?.contact?.rawPhone || "—"}
                      </span>
                    </div>

                    <div className="agent-choice-card rounded-lg border p-3">
                      <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">
                        Direction
                      </span>
                      <span className="mt-1 font-semibold text-foreground block">
                        {call?.direction || "OUTBOUND"}
                      </span>
                    </div>

                    <div className="agent-choice-card rounded-lg border p-3">
                      <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">
                        Telephony Carrier
                      </span>
                      <span className="mt-1 font-semibold text-foreground block">
                        VoiceLink Trunk Service
                      </span>
                    </div>

                    <div className="agent-choice-card rounded-lg border p-3">
                      <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">
                        Call Started
                      </span>
                      <span className="mt-1 font-semibold text-foreground block">
                        {call?.startedAt ? formatDate(call.startedAt) : "—"}
                      </span>
                    </div>

                    <div className="agent-choice-card rounded-lg border p-3">
                      <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">
                        Call Ended
                      </span>
                      <span className="mt-1 font-semibold text-foreground block">
                        {call?.endedAt ? formatDate(call.endedAt) : "—"}
                      </span>
                    </div>

                    <div className="agent-choice-card rounded-lg border p-3">
                      <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">
                        Total Duration
                      </span>
                      <span className="mt-1 font-mono font-semibold text-foreground block">
                        {formatDuration(call?.durationSeconds)}
                      </span>
                    </div>

                    <div className="agent-choice-card rounded-lg border p-3">
                      <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">
                        Call ID
                      </span>
                      <span className="mt-1 font-mono font-semibold text-foreground block truncate">
                        {callId}
                      </span>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* TAB 4: RAW JSON */}
            {currentStep === 4 && (
              <div className="space-y-5 animate-in fade-in duration-150">
                <section className="agent-card-surface space-y-4 rounded-xl border p-4 sm:p-5 shadow-2xs">
                  <div className="flex items-center justify-between border-b border-border/70 pb-3.5">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                        <Layers className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                          Raw JSON Payload
                        </h3>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          Combined call-detail and evidence fields loaded by this screen; this is not the original carrier webhook payload.
                        </p>
                      </div>
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        navigator.clipboard.writeText(JSON.stringify(rawPayload, null, 2))
                      }
                      className="h-9 gap-1.5 whitespace-nowrap !border-[hsl(var(--agent-field-border))] !bg-[hsl(var(--agent-card))] px-3 text-xs font-medium !text-foreground hover:!bg-[hsl(var(--agent-card-hover))]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy JSON
                    </Button>
                  </div>

                  <pre className="max-h-[560px] overflow-auto rounded-xl border border-border/70 bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-100">
                    {JSON.stringify(rawPayload, null, 2)}
                  </pre>
                </section>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sticky Bottom Action Bar */}
      <footer className="agent-footer-surface flex shrink-0 items-center justify-between gap-2 border-t px-3 py-2.5 sm:px-5 sm:py-3">
        {/* Left: Status Pill */}
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-none",
              call?.status === "COMPLETED" &&
                "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
              (call?.status === "AI_ACTIVE" || call?.status === "IN_PROGRESS") &&
                "border-primary/30 bg-primary/10 text-primary animate-pulse",
              call?.status === "RINGING" &&
                "border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300",
              call?.status === "FAILED" &&
                "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300",
              call?.status !== "COMPLETED" &&
                call?.status !== "AI_ACTIVE" &&
                call?.status !== "IN_PROGRESS" &&
                call?.status !== "RINGING" &&
                call?.status !== "FAILED" &&
                "border-border bg-muted/40 text-muted-foreground",
            )}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {call?.status === "COMPLETED"
              ? `Completed · ${formatDuration(call?.durationSeconds)}`
              : call?.status === "AI_ACTIVE" || call?.status === "IN_PROGRESS"
                ? "In progress"
                : call?.status === "RINGING"
                  ? "Ringing"
                  : call?.status === "FAILED"
                    ? "Failed"
                    : call?.status || "Pending"}
          </span>
          <span className="hidden font-mono text-xs text-muted-foreground sm:inline">
            ID: {callId.slice(0, 10)}…
          </span>
        </div>

        {/* Right: Actions */}
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopyId}
            className="h-10 gap-1 whitespace-nowrap !border-[hsl(var(--agent-field-border))] !bg-[hsl(var(--agent-card))] px-2.5 text-xs font-medium !text-foreground hover:!bg-[hsl(var(--agent-card-hover))] md:h-9 sm:px-3 sm:text-[13px]"
          >
            {copiedId ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copiedId ? "Copied ID" : "Copy ID"}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopyTranscript}
            disabled={!turns.length}
            className="h-10 gap-1 whitespace-nowrap !border-[hsl(var(--agent-field-border))] !bg-[hsl(var(--agent-card))] px-2.5 text-xs font-medium !text-foreground hover:!bg-[hsl(var(--agent-card-hover))] md:h-9 sm:px-3 sm:text-[13px]"
          >
            {copiedTranscript ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <MessageSquare className="h-3.5 w-3.5" />
            )}
            {copiedTranscript ? "Copied Transcript" : "Copy Transcript"}
          </Button>

          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={onClose}
            className="h-10 gap-1 whitespace-nowrap px-3 text-xs font-semibold shadow-xs md:h-9 sm:gap-1.5 sm:px-3.5 sm:text-[13px]"
          >
            <X className="h-3.5 w-3.5" />
            Close
          </Button>
        </div>
      </footer>
    </div>
  );
}
