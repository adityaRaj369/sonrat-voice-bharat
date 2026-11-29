"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Building,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  FileText,
  IdCard,
  Info,
  Loader2,
  Lock,
  MapPin,
  Phone,
  Shield,
  ShieldCheck,
  Upload,
  User,
} from "lucide-react";
import { voiceLinkApi, type KycProgress } from "@/services/api/voicelink";

type Runner = (action: () => Promise<unknown>, success: string) => void;
type StepKey =
  | "details"
  | "pan"
  | "pan_document"
  | "aadhaar"
  | "aadhaar_document"
  | "gst_document"
  | "gst"
  | "review";

function stepName(value?: string) {
  return (value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "_");
}

function completedSteps(progress: KycProgress, accountType: "individual" | "business") {
  const current = stepName(progress.current_step);
  const hasStarted = Boolean(
    current ||
      progress.pan_verified ||
      progress.aadhaar_verified ||
      progress.gst_verified ||
      Object.keys(progress.documents ?? {}).length,
  );
  const details =
    hasStarted && !current.includes("detail") && !current.includes("register");

  return {
    details,
    pan: Boolean(progress.pan_verified),
    pan_document: Boolean(progress.documents?.pan?.uploaded),
    aadhaar: Boolean(progress.aadhaar_verified),
    aadhaar_document: Boolean(progress.documents?.aadhaar?.uploaded),
    gst_document: accountType === "individual" || Boolean(progress.documents?.gst?.uploaded),
    gst: accountType === "individual" || Boolean(progress.gst_verified),
  };
}

function DocumentUpload({
  type,
  label,
  busy,
  run,
}: {
  type: "pan" | "aadhaar" | "gst";
  label: string;
  busy: boolean;
  run: Runner;
}) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  return (
    <form
      className="sonrat-form space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (selectedFile) {
          run(
            () => voiceLinkApi.upload(type, selectedFile),
            `${label} securely uploaded. VoiceLink verification status was refreshed.`,
          );
        }
      }}
    >
      <div className="relative rounded-3xl border-2 border-dashed border-black/[0.08] bg-[#fbfbfd] p-9 text-center transition-all duration-200 hover:border-[#0071e3]/40 hover:bg-[#0071e3]/[0.02] dark:border-white/[0.1] dark:bg-[#1c1c1e]">
        <input
          type="file"
          accept="image/jpeg,image/png,application/pdf"
          required
          onChange={(e) => {
            if (e.target.files?.[0]) setSelectedFile(e.target.files[0]);
          }}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />

        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0071e3]/10 text-[#0071e3]">
          <Upload size={22} />
        </div>

        <div className="mt-3.5">
          <p className="text-[14px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
            {selectedFile ? (
              <span className="font-semibold text-[#0071e3]">
                Selected: {selectedFile.name}
              </span>
            ) : (
              `Drop ${label} here, or browse files`
            )}
          </p>
          <p className="mt-1 text-[12px] text-[#86868b]">
            High-resolution JPG, PNG or PDF document · Maximum 10 MB
          </p>
        </div>

        {selectedFile && (
          <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-[12px] font-medium text-emerald-600 dark:text-emerald-400">
            <Check size={13} /> Ready for secure upload ({(selectedFile.size / 1024 / 1024).toFixed(2)} MB)
          </div>
        )}
      </div>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[11px] text-[#86868b]">
          <Lock size={12} className="text-[#86868b]" />
          <span>Encrypted and transmitted directly to regulatory telecom registry</span>
        </div>

        <button
          type="submit"
          disabled={busy || !selectedFile}
          className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0071e3] px-5 py-2 text-[13px] font-medium text-white shadow-[0_2px_8px_rgba(0,113,227,0.3)] transition-all duration-150 hover:bg-[#0077ED] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? (
            <>
              <Loader2 size={14} className="animate-spin" />
              Submitting…
            </>
          ) : (
            <>
              <FileCheck2 size={14} />
              Upload & Verify Document
            </>
          )}
        </button>
      </div>
    </form>
  );
}

export default function KycSetup({
  progress,
  busy,
  run,
}: {
  progress: KycProgress;
  busy: boolean;
  run: Runner;
}) {
  const providerType =
    progress.account_type === "individual" || progress.account_type === "business"
      ? progress.account_type
      : null;
  const [accountType, setAccountType] = useState<"individual" | "business" | null>(providerType);

  const done = useMemo(
    () => completedSteps(progress, accountType ?? "business"),
    [progress, accountType],
  );

  const active: StepKey = !done.details
    ? "details"
    : !done.pan
      ? "pan"
      : !done.pan_document
        ? "pan_document"
        : !done.aadhaar
          ? "aadhaar"
          : !done.aadhaar_document
            ? "aadhaar_document"
            : !done.gst_document
              ? "gst_document"
            : !done.gst
              ? "gst"
              : "review";

  const stepsList: Array<{ key: StepKey; label: string; desc: string }> = [
    { key: "details", label: "Entity Profile", desc: "Company registration" },
    { key: "pan", label: "PAN Check", desc: "Corporate / personal PAN" },
    { key: "pan_document", label: "PAN Copy", desc: "Official document" },
    { key: "aadhaar", label: "DigiLocker", desc: "Aadhaar e-KYC" },
    { key: "aadhaar_document", label: "Aadhaar Copy", desc: "Identity certificate" },
    ...(accountType === "business"
      ? [
          { key: "gst_document" as StepKey, label: "GST Copy", desc: "GST certificate" },
          { key: "gst" as StepKey, label: "GSTIN", desc: "Business registration" },
        ]
      : []),
    { key: "review", label: "Carrier Audit", desc: "VoiceLink compliance" },
  ];

  const currentStepIndex = stepsList.findIndex((s) => s.key === active);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (
      ![...url.searchParams.keys()].some(
        (key) =>
          key.toLowerCase().includes("aadhaar") ||
          key.toLowerCase().includes("digilocker") ||
          key === "request_id",
      )
    )
      return;

    run(
      voiceLinkApi.syncKyc,
      "DigiLocker verification confirmed. Regulatory compliance status updated.",
    );
    url.search = "";
    window.history.replaceState({}, "", url.toString());
  }, [run]);

  return (
    <div className="space-y-4">
      {/* Apple-style Step Overview Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11161d]">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0071e3]/10 text-[#0071e3]">
              <ShieldCheck size={24} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#0071e3]">
                  Regulatory Compliance Verification
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-black/[0.04] px-2.5 py-0.5 text-[10px] font-medium text-[#86868b] dark:bg-white/[0.06] dark:text-[#86868b]">
                  <Lock size={10} /> TRAI & DoT Mandate
                </span>
              </div>
              <h2 className="mt-1 text-[20px] font-semibold tracking-[-0.02em] text-[#1d1d1f] dark:text-[#f5f5f7]">
                Company & Signatory Identity
              </h2>
              <p className="mt-0.5 text-[12px] leading-relaxed text-[#86868b]">
                Indian Department of Telecommunications mandates verified identity checks before provisioning business phone numbers.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start rounded-full border border-black/[0.06] bg-[#fbfbfd] px-3.5 py-1.5 sm:self-center dark:border-white/[0.08] dark:bg-[#1c1c1e]">
            <Clock size={14} className="text-[#86868b]" />
            <div className="text-[12px]">
              <span className="text-[#86868b]">Progress: </span>
              <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                Step {currentStepIndex + 1} of {stepsList.length}
              </span>
            </div>
          </div>
        </div>

        {/* Minimalist Stepper Rail */}
        <div className="mt-6 border-t border-black/[0.06] pt-5 dark:border-white/[0.08]">
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7">
            {stepsList.map(({ key, label }, idx) => {
              const isCompleted = key === "review" ? false : done[key as keyof typeof done];
              const isCurrent = key === active;

              return (
                <div
                  key={key}
                  className={`flex items-center gap-2.5 rounded-2xl border p-2.5 transition-all duration-200 ${
                    isCurrent
                      ? "border-[#0071e3]/40 bg-[#0071e3]/[0.05] shadow-xs dark:border-[#0071e3]/60 dark:bg-[#0071e3]/[0.1]"
                      : isCompleted
                        ? "border-emerald-500/20 bg-emerald-500/[0.04] dark:border-emerald-500/20 dark:bg-emerald-500/[0.06]"
                        : "border-black/[0.04] bg-[#fbfbfd]/70 opacity-60 dark:border-white/[0.04] dark:bg-[#1c1c1e]"
                  }`}
                >
                  <div
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                      isCompleted
                        ? "bg-emerald-500 text-white"
                        : isCurrent
                          ? "bg-[#0071e3] text-white ring-2 ring-[#0071e3]/20"
                          : "bg-black/[0.06] text-[#86868b] dark:bg-white/[0.08]"
                    }`}
                  >
                    {isCompleted ? <Check size={12} className="stroke-[2.5]" /> : idx + 1}
                  </div>

                  <div className="min-w-0">
                    <p
                      className={`truncate text-[11px] font-medium tracking-tight ${
                        isCurrent
                          ? "font-semibold text-[#0071e3]"
                          : isCompleted
                            ? "text-emerald-700 dark:text-emerald-300"
                            : "text-[#86868b]"
                      }`}
                    >
                      {label}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Dynamic Step Content Container */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11161d]">
        {active === "details" && (
          <form
            className="sonrat-form space-y-6"
            onSubmit={(event) => {
              event.preventDefault();
              const values = Object.fromEntries(new FormData(event.currentTarget));
              run(
                () =>
                  voiceLinkApi.details({
                    ...values,
                    account_type: accountType,
                    term_and_condition: true,
                  }),
                "Organization profile saved with VoiceLink KYC service.",
              );
            }}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-black/[0.06] pb-5 dark:border-white/[0.08]">
              <div>
                <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Organization Legal Entity Profile
                </h3>
                <p className="mt-0.5 text-[12px] text-[#86868b]">
                  Enter entity details exactly as registered with the Ministry of Corporate Affairs or Income Tax records.
                </p>
              </div>

              {/* Apple Segmented Switch */}
              <div className="flex rounded-full border border-black/[0.06] bg-[#ebebed] p-1 text-[12px] dark:border-white/[0.08] dark:bg-[#1c1c1e]">
                <button
                  type="button"
                  onClick={() => setAccountType("business")}
                  className={`rounded-full px-3.5 py-1 font-medium transition cursor-pointer active:scale-95 ${
                    accountType === "business"
                      ? "bg-white text-[#1d1d1f] shadow-xs dark:bg-[#2c2c2e] dark:text-white"
                      : "text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
                  }`}
                >
                  Registered Company
                </button>
                <button
                  type="button"
                  onClick={() => setAccountType("individual")}
                  className={`rounded-full px-3.5 py-1 font-medium transition cursor-pointer active:scale-95 ${
                    accountType === "individual"
                      ? "bg-white text-[#1d1d1f] shadow-xs dark:bg-[#2c2c2e] dark:text-white"
                      : "text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
                  }`}
                >
                  Proprietor / Individual
                </button>
              </div>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              {accountType === "business" && (
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-[13px] font-medium text-slate-700 dark:text-slate-300">
                    Legal Business Name (as on Certificate of Incorporation / GST)
                  </label>
                  <input
                    name="business_name"
                    required
                    minLength={2}
                    placeholder="Acme Technologies Private Limited"
                    className="w-full h-11 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-2xs transition-colors"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-[13px] font-medium text-slate-700 dark:text-slate-300">
                  Authorized Signatory Full Name
                </label>
                <input
                  name="full_name"
                  required
                  minLength={2}
                  placeholder="Full name matching PAN card"
                  className="w-full h-11 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-2xs transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[13px] font-medium text-slate-700 dark:text-slate-300">
                  Primary Contact Mobile Number
                </label>
                <input
                  name="phone"
                  inputMode="tel"
                  placeholder="9876543210"
                  pattern="(?:\\+91|91)?[6-9][0-9]{9}"
                  required
                  className="w-full h-11 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-2xs transition-colors"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-[13px] font-medium text-slate-700 dark:text-slate-300">
                  Registered Official Address
                </label>
                <textarea
                  name="billing_address"
                  minLength={5}
                  required
                  rows={2}
                  placeholder="Suite number, building name, street address"
                  className="w-full min-h-[96px] px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-2xs transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[13px] font-medium text-slate-700 dark:text-slate-300">
                  City
                </label>
                <input
                  name="city"
                  required
                  placeholder="Mumbai"
                  className="w-full h-11 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-2xs transition-colors"
                />
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="text-[13px] font-medium text-slate-700 dark:text-slate-300">
                    State
                  </label>
                  <input
                    name="state"
                    required
                    placeholder="Maharashtra"
                    className="w-full h-11 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-2xs transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[13px] font-medium text-slate-700 dark:text-slate-300">
                    PIN Code
                  </label>
                  <input
                    name="pincode"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    placeholder="400001"
                    className="w-full h-11 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-2xs transition-colors"
                  />
                </div>
              </div>
            </div>

            <label className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 p-4 text-xs text-slate-600 dark:text-slate-400">
              <input type="checkbox" required className="mt-0.5 rounded border-slate-300 text-primary focus:ring-primary" />
              <span className="leading-relaxed">
                I confirm that all details provided are true and accurate, and authorize Sonrat to submit them directly to VoiceLink for mandatory telecom regulatory registration.
              </span>
            </label>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={busy || !accountType}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-5 h-10 text-sm font-medium text-white shadow-xs transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {busy ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                Save Profile & Continue
              </button>
            </div>
          </form>
        )}

        {active === "pan" && (
          <form
            className="sonrat-form max-w-xl space-y-6"
            onSubmit={(event) => {
              event.preventDefault();
              const body = Object.fromEntries(new FormData(event.currentTarget));
              run(() => voiceLinkApi.pan(body), "PAN verification submitted to VoiceLink.");
            }}
          >
            <div className="flex items-center gap-3.5 border-b border-black/[0.06] pb-4.5 dark:border-white/[0.08]">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0071e3]/10 text-[#0071e3]">
                <IdCard size={20} />
              </div>
              <div>
                <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Permanent Account Number (PAN) Verification
                </h3>
                <p className="mt-0.5 text-[12px] text-[#86868b]">
                  Instant electronic verification against the NSDL / Income Tax records.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[13px] font-medium text-slate-700 dark:text-slate-300">
                  PAN Number (10 alphanumeric characters)
                </label>
                <input
                  name="pan_number"
                  pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]"
                  maxLength={10}
                  required
                  placeholder="ABCDE1234F"
                  className="w-full uppercase tracking-wider h-11 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-2xs transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[13px] font-medium text-slate-700 dark:text-slate-300">
                  Name Printed on PAN Card
                </label>
                <input
                  name="pan_holder_name"
                  required
                  placeholder="Full name including middle names"
                  className="w-full h-11 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-2xs transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-5 h-10 text-sm font-medium text-white shadow-xs transition-colors hover:bg-primary/90 disabled:opacity-40"
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
              Verify PAN Online
            </button>
          </form>
        )}

        {active === "pan_document" && (
          <div className="max-w-xl space-y-4">
            <div>
              <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                Upload Physical PAN Card Document
              </h3>
              <p className="mt-0.5 text-[12px] text-[#86868b]">
                Provide a clear photograph or high-resolution scan of the entity&apos;s PAN card.
              </p>
            </div>
            <DocumentUpload type="pan" label="PAN card" busy={busy} run={run} />
          </div>
        )}

        {active === "aadhaar" && (
          <div className="max-w-xl space-y-6">
            <div className="flex items-center gap-3.5 border-b border-black/[0.06] pb-4.5 dark:border-white/[0.08]">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0071e3]/10 text-[#0071e3]">
                <Shield size={20} />
              </div>
              <div>
                <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Government DigiLocker Authentication
                </h3>
                <p className="mt-0.5 text-[12px] text-[#86868b]">
                  Instant paperless identity verification using UIDAI Aadhaar consent.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-[#0071e3]/15 bg-[#0071e3]/[0.04] p-5 text-[12px] text-[#1d1d1f] dark:text-[#f5f5f7]">
              <div className="flex items-start gap-3">
                <Info size={16} className="mt-0.5 shrink-0 text-[#0071e3]" />
                <div className="space-y-1 leading-relaxed">
                  <p className="font-semibold text-[#0071e3]">Security & Privacy Process:</p>
                  <p className="text-[#86868b]">
                    You will be redirected securely to DigiLocker to approve sharing your verified Aadhaar XML with VoiceLink. Upon completion, you will return back to Sonrat seamlessly.
                  </p>
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const result = await voiceLinkApi.aadhaar();
                  if (!result.redirectUrl) return;
                  const url = new URL(result.redirectUrl);
                  if (url.protocol !== "https:")
                    throw new Error("VoiceLink returned an insecure DigiLocker address");
                  window.location.assign(url.toString());
                }, "Redirecting to DigiLocker portal…")
              }
              className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0071e3] px-6 py-2.5 text-[13px] font-medium text-white shadow-[0_2px_8px_rgba(0,113,227,0.3)] transition-all duration-150 hover:bg-[#0077ED] active:scale-[0.97] disabled:opacity-40"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <ExternalLink size={14} />}
              Continue to DigiLocker
            </button>
          </div>
        )}

        {active === "aadhaar_document" && (
          <div className="max-w-xl space-y-4">
            <div>
              <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                Upload Aadhaar Copy
              </h3>
              <p className="mt-0.5 text-[12px] text-[#86868b]">
                Upload a scanned copy or official e-Aadhaar PDF of the authorized representative.
              </p>
            </div>
            <DocumentUpload type="aadhaar" label="Aadhaar card" busy={busy} run={run} />
          </div>
        )}

        {active === "gst_document" && (
          <div className="max-w-xl space-y-4">
            <div>
              <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                Upload GST Certificate
              </h3>
              <p className="mt-0.5 text-[12px] text-[#86868b]">
                VoiceLink requires the company GST certificate before it can verify the GSTIN.
              </p>
            </div>
            <DocumentUpload type="gst" label="GST certificate" busy={busy} run={run} />
          </div>
        )}

        {active === "gst" && (
          <form
            className="sonrat-form max-w-xl space-y-6"
            onSubmit={(event) => {
              event.preventDefault();
              const body = Object.fromEntries(new FormData(event.currentTarget));
              run(() => voiceLinkApi.gst(body), "GSTIN registration verified with VoiceLink.");
            }}
          >
            <div className="flex items-center gap-3.5 border-b border-black/[0.06] pb-4.5 dark:border-white/[0.08]">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0071e3]/10 text-[#0071e3]">
                <Building size={20} />
              </div>
              <div>
                <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Goods & Services Tax (GSTIN) Verification
                </h3>
                <p className="mt-0.5 text-[12px] text-[#86868b]">
                  Mandatory for commercial entities leasing Indian business numbers.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[13px] font-medium text-slate-700 dark:text-slate-300">
                15-character GSTIN
              </label>
              <input
                name="gst_number"
                pattern="[0-9A-Za-z]{15}"
                maxLength={15}
                required
                placeholder="27ABCDE1234F1Z5"
                className="w-full uppercase tracking-wider h-11 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-2xs transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-5 h-10 text-sm font-medium text-white shadow-xs transition-colors hover:bg-primary/90 disabled:opacity-40"
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
              Verify GSTIN
            </button>
          </form>
        )}

        {active === "review" && (
          <div className="space-y-6">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 size={24} />
              </div>
              <div>
                <h3 className="text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  VoiceLink verification status
                </h3>
                <p className="mt-1 text-[13px] leading-relaxed text-[#86868b]">
                  {progress.is_complete
                    ? "VoiceLink has marked this organisation as verified. You can continue to phone-number setup."
                    : progress.submitted
                      ? "VoiceLink has received the verification data. Final carrier approval is still pending."
                      : "The required verification steps are recorded, but VoiceLink has not marked the organisation as finally submitted yet."}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-black/[0.06] bg-[#fbfbfd] p-5 dark:border-white/[0.08] dark:bg-[#1c1c1e]">
              <h4 className="text-[12px] font-semibold uppercase tracking-wider text-[#1d1d1f] dark:text-[#f5f5f7]">
                Submitted Verification Artifacts:
              </h4>
              <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
                <div className="flex items-center gap-2.5 text-[12px] text-[#86868b]">
                  {done.details ? <CheckCircle2 size={15} className="text-emerald-500" /> : <Clock size={15} className="text-amber-500" />}
                  <span>Corporate Organization Profile</span>
                </div>
                <div className="flex items-center gap-2.5 text-[12px] text-[#86868b]">
                  {done.pan ? <CheckCircle2 size={15} className="text-emerald-500" /> : <Clock size={15} className="text-amber-500" />}
                  <span>Income Tax PAN Validated</span>
                </div>
                <div className="flex items-center gap-2.5 text-[12px] text-[#86868b]">
                  {done.pan_document ? <CheckCircle2 size={15} className="text-emerald-500" /> : <Clock size={15} className="text-amber-500" />}
                  <span>Physical PAN Card Scanned</span>
                </div>
                <div className="flex items-center gap-2.5 text-[12px] text-[#86868b]">
                  {done.aadhaar && done.aadhaar_document ? <CheckCircle2 size={15} className="text-emerald-500" /> : <Clock size={15} className="text-amber-500" />}
                  <span>DigiLocker Signatory Authorized</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-black/[0.06] pt-4.5 dark:border-white/[0.08]">
              <p className="text-[12px] text-[#86868b]">
                Click below to query VoiceLink for the latest approval status.
              </p>

              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(voiceLinkApi.syncKyc, "Checked VoiceLink carrier review status.")
                }
                className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-black/[0.08] bg-white px-4 py-2 text-[12px] font-medium text-[#1d1d1f] transition-all hover:bg-black/[0.03] active:scale-95 disabled:opacity-40 dark:border-white/[0.12] dark:bg-[#242426] dark:text-[#f5f5f7]"
              >
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Clock size={14} />}
                Poll Approval Status
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
