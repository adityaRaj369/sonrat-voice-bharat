"use client";

import React, {
  memo,
  useState,
  useCallback,
  useMemo,
  useEffect,
  useRef,
} from "react";
import {
  Save,
  ArrowRight,
  ArrowLeft,
  Bot,
  Users,
  Target,
  CheckCircle2,
  Phone,
  Clock,
  Upload,
  Search,
  AlertCircle,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { campaignsApi } from "@/services/api/campaigns";
import { contactsApi } from "@/services/api/contacts";
import { companyAgentApi } from "@/services/api/company-agent";
import { useAgents } from "@/hooks/use-agents";
import { usePhoneNumbers } from "@/hooks/use-settings";
import { useContacts } from "@/hooks/use-contacts";
import { parseLeadFile } from "@/lib/csv";
import type { Contact } from "@/lib/types";
import { Button } from "@/components/ui/button";
import AgentSelector from "./AgentSelector";
import {
  SalesCampaignStepper,
  type SalesStepDefinition,
} from "./SalesCampaignStepper";
import {
  agentPurposeFromConfig,
  isOutboundCampaignAgentPurpose,
} from "@sonrat/shared";
import { AVAILABLE_LANGUAGES } from "@/views/agents/components/form/agent-form-defaults";

export type SalesNewCreateDrawerProps = {
  onClose?: (result?: {
    refresh?: boolean;
    openEdit?: boolean;
    campaignId?: string;
  }) => void;
};

const CREATE_STEPS: SalesStepDefinition[] = [
  {
    id: 0,
    key: "basics",
    title: "Basics & Agent",
    shortTitle: "Basics",
    subtitle: "Campaign name, outbound agent, and caller ID",
  },
  {
    id: 1,
    key: "audience",
    title: "Target Audience",
    shortTitle: "Audience",
    subtitle: "Import leads CSV or select existing contacts",
  },
  {
    id: 2,
    key: "objective",
    title: "Objective & Rules",
    shortTitle: "Objective",
    subtitle: "Call objective, script notes, and schedule",
  },
  {
    id: 3,
    key: "review",
    title: "Review & Save",
    shortTitle: "Review",
    subtitle: "Verify setup and create campaign",
  },
];

const COMMON_TIMEZONES = [
  "Asia/Kolkata",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Paris",
  "Asia/Dubai",
  "Asia/Singapore",
  "UTC",
];

const SalesNewCreateDrawer = memo(function SalesNewCreateDrawer({
  onClose,
}: SalesNewCreateDrawerProps) {
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [uploadingCsv, setUploadingCsv] = useState(false);
  const [contactSearch, setContactSearch] = useState("");
  const [recentlyUploaded, setRecentlyUploaded] = useState<Contact[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [toast, setToast] = useState("");

  const canvasRef = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();
  const agentsQuery = useAgents({ limit: 100 });
  const phonesQuery = usePhoneNumbers();
  const contactsQuery = useContacts({ limit: 300 });
  const productsQuery = useQuery({
    queryKey: ["company-products", "campaign-follow-up"],
    queryFn: () =>
      companyAgentApi.listProducts({ limit: 100, activeOnly: true }),
  });

  const rawAgents = useMemo(
    () =>
      (agentsQuery.data?.items || []).filter((agent) => {
        const purpose = agentPurposeFromConfig(agent.draftConfig);
        return purpose ? isOutboundCampaignAgentPurpose(purpose) : false;
      }),
    [agentsQuery.data?.items],
  );
  const rawPhones = useMemo(
    () => phonesQuery.data?.items || [],
    [phonesQuery.data?.items],
  );

  // Step 0: Basics & Agent
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [agentId, setAgentId] = useState("");
  const [phoneNumberId, setPhoneNumberId] = useState("");

  // Step 1: Contacts
  const [contactIds, setContactIds] = useState<string[]>([]);

  // Step 2: Objective & Rules
  const [objective, setObjective] = useState("");
  const [salesInstructions, setSalesInstructions] = useState("");
  const [campaignInstructions, setCampaignInstructions] = useState("");
  const [whatsappFollowUpEnabled, setWhatsappFollowUpEnabled] = useState(false);
  const [whatsappFollowUpMessage, setWhatsappFollowUpMessage] = useState("");
  const [whatsappProductIds, setWhatsappProductIds] = useState<string[]>([]);
  const [whatsappIncludeProductImages, setWhatsappIncludeProductImages] =
    useState(true);
  const [callingHoursStart, setCallingHoursStart] = useState("09:00");
  const [callingHoursEnd, setCallingHoursEnd] = useState("18:00");
  const [timezone, setTimezone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
  );
  const [language, setLanguage] = useState("en");
  const [concurrencyLimit, setConcurrencyLimit] = useState(1);
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [retryDelayMinutes, setRetryDelayMinutes] = useState(60);
  const [callTimeoutSeconds, setCallTimeoutSeconds] = useState(600);
  const [priority, setPriority] = useState(5);
  const [callbackBehavior, setCallbackBehavior] = useState(
    "Offer a callback during business hours",
  );

  const timezoneOptions = useMemo(
    () => Array.from(new Set([...COMMON_TIMEZONES, timezone].filter(Boolean))),
    [timezone],
  );

  // Preselect first available agent and phone if none selected
  useEffect(() => {
    if (!agentId && rawAgents.length > 0 && rawAgents[0]) {
      setAgentId(rawAgents[0].id);
    }
  }, [rawAgents, agentId]);

  useEffect(() => {
    if (!phoneNumberId && rawPhones.length > 0 && rawPhones[0]) {
      setPhoneNumberId(rawPhones[0].id);
    }
  }, [rawPhones, phoneNumberId]);

  // Merged contact list (server + newly batch-created)
  const displayedContacts = useMemo(() => {
    const list = [...recentlyUploaded, ...(contactsQuery.data?.items || [])];
    const seen = new Set<string>();
    return list.filter((c) => {
      if (seen.has(c.id)) return false;
      seen.add(c.id);
      return true;
    });
  }, [recentlyUploaded, contactsQuery.data?.items]);

  const filteredContacts = useMemo(() => {
    if (!contactSearch.trim()) return displayedContacts;
    const q = contactSearch.toLowerCase().trim();
    return displayedContacts.filter((c) => {
      return (
        c.name?.toLowerCase().includes(q) ||
        c.normalizedPhone?.includes(q) ||
        c.rawPhone?.includes(q) ||
        c.company?.toLowerCase().includes(q)
      );
    });
  }, [displayedContacts, contactSearch]);

  const toggleContact = useCallback((contactId: string) => {
    setContactIds((prev) =>
      prev.includes(contactId)
        ? prev.filter((id) => id !== contactId)
        : [...prev, contactId],
    );
  }, []);

  const allFilteredSelected = useMemo(() => {
    if (filteredContacts.length === 0) return false;
    return filteredContacts.every((c) => contactIds.includes(c.id));
  }, [filteredContacts, contactIds]);

  const handleToggleSelectAll = useCallback(() => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredContacts.map((c) => c.id));
      setContactIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      const allIds = filteredContacts.map((c) => c.id);
      setContactIds((prev) => Array.from(new Set([...prev, ...allIds])));
    }
  }, [allFilteredSelected, filteredContacts]);

  const handleClearContacts = useCallback(() => {
    setContactIds([]);
  }, []);

  const focusFirstInvalid = useCallback(() => {
    requestAnimationFrame(() => {
      const firstInvalid = canvasRef.current?.querySelector<HTMLElement>(
        '[aria-invalid="true"]',
      );
      if (firstInvalid) {
        firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
        firstInvalid.focus();
      }
    });
  }, []);

  const validateStep = useCallback(
    (stepIndex: number): boolean => {
      const nextErrors: Record<string, string> = {};

      if (stepIndex === 0) {
        if (!name.trim()) {
          nextErrors["name"] = "Sale campaign name is required.";
        }
        if (!agentId) {
          nextErrors["agentId"] = "Please select an assigned AI voice agent.";
        }
      } else if (stepIndex === 1) {
        // Audience selection is flexible, but reviewed at final step
      } else if (stepIndex === 2) {
        if (!objective.trim()) {
          nextErrors["objective"] = "Primary sales objective is required.";
        }
      } else if (stepIndex === 3) {
        if (!name.trim()) {
          nextErrors["name"] = "Sale campaign name is required.";
        }
        if (!agentId) {
          nextErrors["agentId"] = "Please select an assigned AI voice agent.";
        }
        if (!objective.trim()) {
          nextErrors["objective"] = "Primary sales objective is required.";
        }
      }

      setFieldErrors(nextErrors);
      if (Object.keys(nextErrors).length > 0) {
        focusFirstInvalid();
        return false;
      }
      return true;
    },
    [name, agentId, objective, focusFirstInvalid],
  );

  const goToStep = useCallback((nextStep: number) => {
    setGlobalError(null);
    setFieldErrors({});
    setStep(nextStep);
    canvasRef.current?.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  const handleNextStep = useCallback(() => {
    if (validateStep(step)) {
      goToStep(step + 1);
    }
  }, [step, validateStep, goToStep]);

  const handleSelectStep = useCallback(
    (targetStep: number) => {
      if (targetStep === step) return;
      if (targetStep < step || validateStep(step)) {
        goToStep(targetStep);
      }
    },
    [step, validateStep, goToStep],
  );

  const handleNameChange = useCallback((val: string) => {
    setName(val);
    setFieldErrors((prev) => {
      if (!prev["name"]) return prev;
      const copy = { ...prev };
      delete copy["name"];
      return copy;
    });
  }, []);

  const handleAgentChange = useCallback((id: string) => {
    setAgentId(id);
    setFieldErrors((prev) => {
      if (!prev["agentId"]) return prev;
      const copy = { ...prev };
      delete copy["agentId"];
      return copy;
    });
  }, []);

  const handleObjectiveChange = useCallback((val: string) => {
    setObjective(val);
    setFieldErrors((prev) => {
      if (!prev["objective"]) return prev;
      const copy = { ...prev };
      delete copy["objective"];
      return copy;
    });
  }, []);

  const onCreate = useCallback(
    async ({ closeAfterSave }: { closeAfterSave: boolean }) => {
      setToast("");
      setGlobalError(null);
      setSaving(true);

      if (!validateStep(3)) {
        if (!name.trim() || !agentId) {
          goToStep(0);
          focusFirstInvalid();
        } else if (!objective.trim()) {
          goToStep(2);
          focusFirstInvalid();
        }
        setSaving(false);
        return;
      }

      try {
        const campaign = await campaignsApi.create({
          name: name.trim(),
          description: description.trim() || null,
          agentId,
          phoneNumberId: phoneNumberId || null,
          objective: objective.trim(),
          salesInstructions: salesInstructions.trim() || null,
          campaignInstructions: campaignInstructions.trim() || null,
          whatsappFollowUpEnabled,
          whatsappFollowUpMessage: whatsappFollowUpMessage.trim() || null,
          whatsappProductIds,
          whatsappIncludeProductImages,
          callingHoursStart,
          callingHoursEnd,
          timezone,
          language,
          concurrencyLimit: Number(concurrencyLimit),
          maxAttempts: Number(maxAttempts),
          retryDelayMinutes: Number(retryDelayMinutes),
          callTimeoutSeconds: Number(callTimeoutSeconds),
          priority: Number(priority),
          callbackBehavior: callbackBehavior.trim() || null,
          contactIds,
        });

        setToast("Sale campaign created successfully.");
        if (closeAfterSave) {
          onClose?.({ refresh: true });
        } else {
          onClose?.({ refresh: true, openEdit: true, campaignId: campaign.id });
        }
      } catch (e: unknown) {
        const msg =
          e instanceof Error ? e.message : "Create sale campaign failed";
        setGlobalError(msg);
      } finally {
        setSaving(false);
      }
    },
    [
      validateStep,
      goToStep,
      focusFirstInvalid,
      name,
      description,
      agentId,
      phoneNumberId,
      objective,
      salesInstructions,
      campaignInstructions,
      callingHoursStart,
      callingHoursEnd,
      timezone,
      language,
      concurrencyLimit,
      maxAttempts,
      retryDelayMinutes,
      callTimeoutSeconds,
      priority,
      callbackBehavior,
      contactIds,
      onClose,
    ],
  );

  const selectedAgent = rawAgents.find((a) => a.id === agentId);
  const selectedPhone = rawPhones.find((p) => p.id === phoneNumberId);

  return (
    <div className="sonrat-form agent-config-form flex h-full min-h-0 flex-col bg-transparent text-foreground">
      {/* Notifications Bar — Only for API / Network failures */}
      {globalError && (
        <div
          role="alert"
          className="flex shrink-0 items-center gap-2 border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-xs font-semibold text-destructive sm:px-5"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{globalError}</span>
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="flex shrink-0 items-center gap-2 border-b border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 sm:px-5"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Main Form Body (Left Rail + Scrollable Canvas) */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        <SalesCampaignStepper
          headingLabel="Campaign Setup"
          steps={CREATE_STEPS}
          activeStepIndex={step}
          onSelectStep={handleSelectStep}
          sequentialCompletion
          campaignName={name}
          agentName={selectedAgent?.name}
          leadsCount={contactIds.length}
          callingWindow={`${callingHoursStart}–${callingHoursEnd}`}
          statusLabel={saving ? "Saving…" : "New Draft"}
          statusTone={saving ? "saving" : "unsaved"}
          isBusy={saving}
        />

        {/* Right Active Step Canvas */}
        <div
          ref={canvasRef}
          className="agent-canvas-surface min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-4 pb-6 sm:p-6 sm:pb-8"
        >
          <div className="mx-auto w-full max-w-4xl">
            <fieldset
              disabled={saving}
              className="m-0 min-w-0 border-0 bg-transparent p-0 shadow-none"
            >
              {/* STEP 0: BASICS & AGENT */}
              {step === 0 && (
                <div className="w-full max-w-4xl space-y-5">
                  <div className="space-y-1.5">
                    <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
                      Campaign Identity &amp; AI Agent
                    </h2>
                    <p className="text-[13px] leading-relaxed text-muted-foreground">
                      Name your campaign, assign an outbound voice agent, and
                      select caller ID.
                    </p>
                  </div>

                  {/* Card 1: Campaign Details */}
                  <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
                    <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                        <Bot className="h-4 w-4" />
                      </div>
                      <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                        Campaign Details
                      </h3>
                    </div>

                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="sales-create-name"
                          className="flex items-center gap-1 text-[13px] font-medium text-foreground"
                        >
                          Sale Campaign Name{" "}
                          <span className="font-bold text-primary">*</span>
                        </label>
                        <input
                          id="sales-create-name"
                          type="text"
                          className="w-full"
                          value={name}
                          onChange={(e) => handleNameChange(e.target.value)}
                          placeholder="e.g. Q4 Enterprise SaaS Outreach Drive"
                          aria-invalid={Boolean(fieldErrors["name"])}
                          aria-describedby={
                            fieldErrors["name"]
                              ? "sales-create-name-error"
                              : "sales-create-name-help"
                          }
                        />
                        {fieldErrors["name"] ? (
                          <p
                            id="sales-create-name-error"
                            role="alert"
                            className="text-xs font-medium leading-normal text-destructive"
                          >
                            {fieldErrors["name"]}
                          </p>
                        ) : (
                          <p
                            id="sales-create-name-help"
                            className="text-xs leading-normal text-muted-foreground"
                          >
                            Internal reference name for dialing analytics.
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="sales-create-description"
                          className="text-[13px] font-medium text-foreground"
                        >
                          Description / Strategy Notes
                        </label>
                        <textarea
                          id="sales-create-description"
                          className="min-h-[84px] w-full"
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          placeholder="Target demographic, campaign context, or outbound strategy notes..."
                        />
                      </div>
                    </div>
                  </section>

                  {/* Card 2: Agent & Caller ID */}
                  <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
                    <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                        <Phone className="h-4 w-4" />
                      </div>
                      <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                        Voice Agent &amp; Caller ID
                      </h3>
                    </div>

                    <AgentSelector
                      agents={rawAgents}
                      value={agentId}
                      onChange={handleAgentChange}
                      required
                      error={fieldErrors["agentId"]}
                    />

                    <div className="space-y-1.5 border-t border-border/70 pt-3.5">
                      <label
                        htmlFor="sales-create-caller-id"
                        className="text-[13px] font-medium text-foreground"
                      >
                        Outbound Caller ID (Telecom Trunk)
                      </label>
                      <select
                        id="sales-create-caller-id"
                        value={phoneNumberId}
                        onChange={(e) => setPhoneNumberId(e.target.value)}
                        className="w-full"
                      >
                        <option value="">
                          Default Organization Number (Recommended)
                        </option>
                        {rawPhones.map((ph) => (
                          <option key={ph.id} value={ph.id}>
                            {ph.phoneNumber} {ph.label ? `(${ph.label})` : ""}
                          </option>
                        ))}
                      </select>
                      <p className="text-xs leading-normal text-muted-foreground">
                        Phone number displayed to recipients on outbound calls.
                      </p>
                    </div>
                  </section>
                </div>
              )}

              {/* STEP 1: TARGET AUDIENCE */}
              {step === 1 && (
                <div className="w-full max-w-4xl space-y-5">
                  <div className="space-y-1.5">
                    <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
                      Target Audience &amp; Leads
                    </h2>
                    <p className="text-[13px] leading-relaxed text-muted-foreground">
                      Import a CSV/Excel lead list or select contacts from your
                      database.
                    </p>
                  </div>

                  {/* Card 1: CSV Upload */}
                  <section className="agent-card-surface space-y-3.5 rounded-xl border p-4 shadow-2xs">
                    <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                        <Upload className="h-4 w-4" />
                      </div>
                      <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                        Import Leads (CSV / Excel)
                      </h3>
                    </div>

                    <div className="agent-choice-card flex flex-col items-start justify-between gap-3 rounded-lg border border-dashed p-3.5 sm:flex-row sm:items-center">
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-[13px] font-medium text-foreground">
                          Batch import prospect numbers
                        </p>
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          Supports CSV, TXT, XLS, and XLSX files with Name and
                          Phone columns.
                        </p>
                      </div>

                      <label className="relative shrink-0 cursor-pointer">
                        <input
                          type="file"
                          accept=".csv,.txt,.xls,.xlsx"
                          className="sr-only"
                          disabled={uploadingCsv}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            setUploadingCsv(true);
                            setGlobalError(null);
                            try {
                              const parsed = await parseLeadFile(file);
                              if (!parsed.length) {
                                setGlobalError(
                                  "No valid contacts found in spreadsheet.",
                                );
                                return;
                              }
                              const res = await contactsApi.batchCreate(parsed);
                              const createdItems = (res.items ||
                                []) as Contact[];
                              setRecentlyUploaded((prev) => [
                                ...createdItems,
                                ...prev,
                              ]);
                              setContactIds((prev) =>
                                Array.from(
                                  new Set([
                                    ...prev,
                                    ...createdItems.map((c) => c.id),
                                  ]),
                                ),
                              );
                              await qc.invalidateQueries({
                                queryKey: ["contacts"],
                              });
                              await contactsQuery.refetch();
                              setToast(
                                `Imported ${res.count} leads from ${file.name}`,
                              );
                            } catch (err: unknown) {
                              setGlobalError(
                                err instanceof Error
                                  ? err.message
                                  : "Upload failed",
                              );
                            } finally {
                              setUploadingCsv(false);
                              e.target.value = "";
                            }
                          }}
                        />
                        <span className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90">
                          <Upload className="h-3.5 w-3.5" />
                          {uploadingCsv ? "Importing…" : "Upload File"}
                        </span>
                      </label>
                    </div>
                  </section>

                  {/* Card 2: Contact Selection */}
                  <section className="agent-card-surface space-y-3.5 rounded-xl border p-4 shadow-2xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2.5">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                          <Users className="h-4 w-4" />
                        </div>
                        <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                          Contact Directory
                        </h3>
                      </div>

                      <span className="inline-flex shrink-0 items-center rounded-full border border-primary/40 px-2.5 py-0.5 text-[11px] font-medium leading-none text-primary">
                        {contactIds.length} selected
                      </span>
                    </div>

                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                      <input
                        type="text"
                        className="agent-input-icon-left w-full !pl-9"
                        placeholder="Search contacts by name, phone, or company..."
                        value={contactSearch}
                        onChange={(e) => setContactSearch(e.target.value)}
                      />
                    </div>

                    <div className="flex items-center justify-between px-0.5 text-xs text-muted-foreground">
                      <span>Showing {filteredContacts.length} contacts</span>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={handleToggleSelectAll}
                          className="cursor-pointer font-semibold text-primary hover:underline"
                        >
                          {allFilteredSelected ? "Deselect All" : "Select All"}
                        </button>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={handleClearContacts}
                          className="cursor-pointer font-medium text-muted-foreground hover:text-foreground"
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    <div className="max-h-72 min-h-36 space-y-1.5 overflow-y-auto pr-0.5">
                      {contactsQuery.isLoading ? (
                        <div className="agent-choice-card flex h-32 flex-col items-center justify-center gap-2 rounded-lg border text-muted-foreground">
                          <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                          <span className="text-xs font-medium">
                            Loading contacts…
                          </span>
                        </div>
                      ) : filteredContacts.length === 0 ? (
                        <div className="agent-choice-card flex h-32 flex-col items-center justify-center rounded-lg border p-4 text-center">
                          <p className="text-xs font-medium text-foreground">
                            No contacts available
                          </p>
                          <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
                            Upload a CSV file above or add contacts in your
                            Contacts directory.
                          </p>
                        </div>
                      ) : (
                        filteredContacts.map((contact) => {
                          const selected = contactIds.includes(contact.id);
                          const inputId = `create-contact-${contact.id}`;
                          return (
                            <div
                              key={contact.id}
                              role="checkbox"
                              aria-checked={selected}
                              tabIndex={0}
                              onClick={() => toggleContact(contact.id)}
                              onKeyDown={(e) => {
                                if (e.key === " " || e.key === "Enter") {
                                  e.preventDefault();
                                  toggleContact(contact.id);
                                }
                              }}
                              className={cn(
                                "agent-choice-card flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35",
                                selected && "agent-choice-selected",
                              )}
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <input
                                  id={inputId}
                                  type="checkbox"
                                  checked={selected}
                                  onChange={() => {}}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleContact(contact.id);
                                  }}
                                  className="cursor-pointer"
                                />
                                <div className="min-w-0">
                                  <p className="truncate text-[13px] font-medium leading-snug text-foreground">
                                    {contact.name || "Unnamed Contact"}
                                  </p>
                                  <p className="mt-0.5 truncate font-mono text-[11px] leading-normal text-muted-foreground">
                                    {contact.normalizedPhone ||
                                      contact.rawPhone}
                                    {contact.company
                                      ? ` · ${contact.company}`
                                      : ""}
                                  </p>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </section>
                </div>
              )}

              {/* STEP 2: OBJECTIVE & RULES */}
              {step === 2 && (
                <div className="w-full max-w-4xl space-y-5">
                  <div className="space-y-1.5">
                    <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
                      Sales Objective &amp; Dialing Rules
                    </h2>
                    <p className="text-[13px] leading-relaxed text-muted-foreground">
                      Configure the campaign goal, objection script, and calling
                      hours.
                    </p>
                  </div>

                  {/* Card 1: Objective & Script */}
                  <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
                    <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                        <Target className="h-4 w-4" />
                      </div>
                      <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                        Pitch Objective &amp; Instructions
                      </h3>
                    </div>

                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="sales-create-objective"
                          className="flex items-center gap-1 text-[13px] font-medium text-foreground"
                        >
                          Primary Sales Objective{" "}
                          <span className="font-bold text-primary">*</span>
                        </label>
                        <textarea
                          id="sales-create-objective"
                          className="min-h-[96px] w-full"
                          value={objective}
                          onChange={(e) =>
                            handleObjectiveChange(e.target.value)
                          }
                          placeholder="e.g. Pitch our annual enterprise CRM upgrade with 20% discount and book a 15-min demo..."
                          aria-invalid={Boolean(fieldErrors["objective"])}
                          aria-describedby={
                            fieldErrors["objective"]
                              ? "sales-create-objective-error"
                              : undefined
                          }
                        />
                        {fieldErrors["objective"] && (
                          <p
                            id="sales-create-objective-error"
                            role="alert"
                            className="text-xs font-medium leading-normal text-destructive"
                          >
                            {fieldErrors["objective"]}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="sales-create-script"
                          className="text-[13px] font-medium text-foreground"
                        >
                          Custom Script Guidelines (Objection Handling)
                        </label>
                        <textarea
                          id="sales-create-script"
                          className="min-h-[96px] w-full"
                          value={salesInstructions}
                          onChange={(e) => setSalesInstructions(e.target.value)}
                          placeholder="Instructions on tone, specific pricing offers, and how to handle common objections..."
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="sales-create-notes"
                          className="text-[13px] font-medium text-foreground"
                        >
                          Campaign-Level Instructions
                        </label>
                        <textarea
                          id="sales-create-notes"
                          className="min-h-[84px] w-full"
                          value={campaignInstructions}
                          onChange={(e) =>
                            setCampaignInstructions(e.target.value)
                          }
                          placeholder="Operational notes that apply to this campaign only..."
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="sales-create-callback"
                          className="text-[13px] font-medium text-foreground"
                        >
                          Callback Policy
                        </label>
                        <textarea
                          id="sales-create-callback"
                          className="min-h-[72px] w-full"
                          value={callbackBehavior}
                          onChange={(event) =>
                            setCallbackBehavior(event.target.value)
                          }
                          placeholder="Explain when and how the agent should offer a callback."
                        />
                        <p className="text-xs text-muted-foreground">
                          This instruction is included in the live campaign
                          conversation. A callback is recorded only after the
                          scheduling action succeeds.
                        </p>
                      </div>

                      <div className="space-y-3 rounded-lg border border-border/70 bg-background/40 p-3">
                        <label className="flex items-start gap-3 text-[13px] font-medium text-foreground">
                          <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4"
                            checked={whatsappFollowUpEnabled}
                            onChange={(event) =>
                              setWhatsappFollowUpEnabled(event.target.checked)
                            }
                          />
                          <span>
                            Offer WhatsApp follow-up to interested customers
                            <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                              The agent asks for consent and uses this
                              organization&apos;s connected Meta WhatsApp
                              number.
                            </span>
                          </span>
                        </label>

                        {whatsappFollowUpEnabled && (
                          <>
                            <div className="space-y-1.5">
                              <label htmlFor="sales-create-whatsapp-message">
                                Follow-up instructions
                              </label>
                              <textarea
                                id="sales-create-whatsapp-message"
                                className="min-h-[76px] w-full"
                                value={whatsappFollowUpMessage}
                                onChange={(event) =>
                                  setWhatsappFollowUpMessage(event.target.value)
                                }
                                placeholder="Thank the customer, share the discussed product details, price, and next step."
                              />
                            </div>

                            <div className="space-y-2">
                              <p className="text-[13px] font-medium text-foreground">
                                Products promoted by this campaign
                              </p>
                              <div className="max-h-44 space-y-1 overflow-y-auto rounded-md border border-border/60 p-2">
                                {(productsQuery.data?.items || []).map(
                                  (product) => (
                                    <label
                                      key={product.id}
                                      className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-muted/50"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={whatsappProductIds.includes(
                                          product.id,
                                        )}
                                        onChange={() =>
                                          setWhatsappProductIds((current) =>
                                            current.includes(product.id)
                                              ? current.filter(
                                                  (id) => id !== product.id,
                                                )
                                              : [...current, product.id],
                                          )
                                        }
                                      />
                                      <span className="min-w-0 flex-1 truncate text-xs">
                                        {product.name}
                                      </span>
                                      <span className="text-xs text-muted-foreground">
                                        {(
                                          product.priceMinor / 100
                                        ).toLocaleString(undefined, {
                                          style: "currency",
                                          currency: product.currency,
                                        })}
                                      </span>
                                    </label>
                                  ),
                                )}
                                {!productsQuery.isLoading &&
                                  !(productsQuery.data?.items || []).length && (
                                    <p className="p-2 text-xs text-muted-foreground">
                                      Add active products in Company Agent
                                      first.
                                    </p>
                                  )}
                              </div>
                            </div>

                            <label className="flex items-center gap-2 text-xs text-foreground">
                              <input
                                type="checkbox"
                                checked={whatsappIncludeProductImages}
                                onChange={(event) =>
                                  setWhatsappIncludeProductImages(
                                    event.target.checked,
                                  )
                                }
                              />
                              Include product images when available and
                              Meta&apos;s conversation window permits it
                            </label>
                          </>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* Card 2: Calling Hours & Limits */}
                  <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
                    <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                        <Clock className="h-4 w-4" />
                      </div>
                      <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                        Calling Hours &amp; Dialer Limits
                      </h3>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="space-y-1.5">
                        <label htmlFor="sales-create-start">Window Start</label>
                        <input
                          id="sales-create-start"
                          type="time"
                          className="w-full"
                          value={callingHoursStart}
                          onChange={(e) => setCallingHoursStart(e.target.value)}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="sales-create-end">Window End</label>
                        <input
                          id="sales-create-end"
                          type="time"
                          className="w-full"
                          value={callingHoursEnd}
                          onChange={(e) => setCallingHoursEnd(e.target.value)}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="sales-create-timezone">Timezone</label>
                        <select
                          id="sales-create-timezone"
                          className="w-full"
                          value={timezone}
                          onChange={(e) => setTimezone(e.target.value)}
                        >
                          {timezoneOptions.map((tz) => (
                            <option key={tz} value={tz}>
                              {tz}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="sales-create-language">
                          Agent language
                        </label>
                        <select
                          id="sales-create-language"
                          className="w-full"
                          value={language}
                          onChange={(e) => setLanguage(e.target.value)}
                        >
                          {AVAILABLE_LANGUAGES.map((item) => (
                            <option key={item.code} value={item.code}>
                              {item.name} ({item.native})
                            </option>
                          ))}
                        </select>
                        <p className="text-[11px] text-muted-foreground">
                          Used at the start of every sales call; customers can
                          explicitly switch languages.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 border-t border-border/70 pt-3.5 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label htmlFor="sales-create-concurrency">
                          Concurrency Limit (Simultaneous lines)
                        </label>
                        <input
                          id="sales-create-concurrency"
                          type="number"
                          min={1}
                          max={10}
                          className="w-full"
                          value={concurrencyLimit}
                          onChange={(e) =>
                            setConcurrencyLimit(Number(e.target.value))
                          }
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="sales-create-attempts">
                          Max Attempts Per Contact
                        </label>
                        <input
                          id="sales-create-attempts"
                          type="number"
                          min={1}
                          max={5}
                          className="w-full"
                          value={maxAttempts}
                          onChange={(e) =>
                            setMaxAttempts(Number(e.target.value))
                          }
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 border-t border-border/70 pt-3.5 sm:grid-cols-3">
                      <div className="space-y-1.5">
                        <label htmlFor="sales-create-retry">
                          Retry Delay (minutes)
                        </label>
                        <input
                          id="sales-create-retry"
                          type="number"
                          min={1}
                          max={1440}
                          className="w-full"
                          value={retryDelayMinutes}
                          onChange={(e) =>
                            setRetryDelayMinutes(Number(e.target.value))
                          }
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="sales-create-timeout">
                          Max Call Duration (sec)
                        </label>
                        <input
                          id="sales-create-timeout"
                          type="number"
                          min={30}
                          max={600}
                          className="w-full"
                          value={callTimeoutSeconds}
                          onChange={(e) =>
                            setCallTimeoutSeconds(Number(e.target.value))
                          }
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="sales-create-priority">
                          Priority (1–10)
                        </label>
                        <input
                          id="sales-create-priority"
                          type="number"
                          min={1}
                          max={10}
                          className="w-full"
                          value={priority}
                          onChange={(e) => setPriority(Number(e.target.value))}
                        />
                      </div>
                    </div>
                  </section>
                </div>
              )}

              {/* STEP 3: REVIEW & SAVE */}
              {step === 3 && (
                <div className="w-full max-w-4xl space-y-5">
                  <div className="space-y-1.5">
                    <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
                      Review &amp; Save Sale Campaign
                    </h2>
                    <p className="text-[13px] leading-relaxed text-muted-foreground">
                      Confirm campaign setup, assigned leads, and schedule
                      before saving.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {/* Card 1: Campaign & Agent */}
                    <section className="agent-card-surface space-y-3 rounded-xl border p-4 shadow-2xs">
                      <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                            <Bot className="h-3.5 w-3.5" />
                          </div>
                          <h3 className="text-sm font-semibold text-foreground">
                            Campaign &amp; Agent
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => goToStep(0)}
                          className="cursor-pointer text-xs font-semibold text-primary hover:underline"
                        >
                          Edit
                        </button>
                      </div>

                      <div className="space-y-1.5 text-xs leading-relaxed">
                        <p className="text-sm font-semibold text-foreground">
                          {name || "—"}
                        </p>
                        {description && (
                          <p className="line-clamp-2 text-muted-foreground">
                            {description}
                          </p>
                        )}
                        <div className="space-y-1 pt-1 text-foreground/90">
                          <p>
                            <span className="text-muted-foreground">
                              Agent:{" "}
                            </span>
                            <span className="font-semibold text-foreground">
                              {selectedAgent?.name || "None"}
                            </span>
                          </p>
                          <p>
                            <span className="text-muted-foreground">
                              Caller ID:{" "}
                            </span>
                            <span className="font-semibold text-foreground">
                              {selectedPhone?.phoneNumber ||
                                "Default Organization Number"}
                            </span>
                          </p>
                        </div>
                      </div>
                    </section>

                    {/* Card 2: Target Audience */}
                    <section className="agent-card-surface space-y-3 rounded-xl border p-4 shadow-2xs">
                      <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                            <Users className="h-3.5 w-3.5" />
                          </div>
                          <h3 className="text-sm font-semibold text-foreground">
                            Target Audience
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => goToStep(1)}
                          className="cursor-pointer text-xs font-semibold text-primary hover:underline"
                        >
                          Edit
                        </button>
                      </div>

                      <div className="space-y-2 text-xs leading-relaxed">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 px-2.5 py-0.5 font-semibold text-primary">
                          {contactIds.length}{" "}
                          {contactIds.length === 1 ? "lead" : "leads"} assigned
                        </span>

                        {contactIds.length === 0 ? (
                          <p className="text-amber-600 dark:text-amber-300">
                            Select at least one contact in Target Audience
                            before saving.
                          </p>
                        ) : (
                          <div className="space-y-0.5 text-muted-foreground">
                            {displayedContacts
                              .filter((c) => contactIds.includes(c.id))
                              .slice(0, 3)
                              .map((c) => (
                                <p key={c.id} className="truncate">
                                  · {c.name || "Contact"} (
                                  {c.normalizedPhone || c.rawPhone})
                                </p>
                              ))}
                            {contactIds.length > 3 && (
                              <p className="font-medium text-foreground/80">
                                + {contactIds.length - 3} more contacts
                              </p>
                            )}
                          </div>
                        )}
                        {fieldErrors["contacts"] && (
                          <p
                            role="alert"
                            className="text-xs font-medium leading-normal text-destructive"
                          >
                            {fieldErrors["contacts"]}
                          </p>
                        )}
                      </div>
                    </section>

                    {/* Card 3: Sales Objective */}
                    <section className="agent-card-surface space-y-3 rounded-xl border p-4 shadow-2xs">
                      <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                            <Target className="h-3.5 w-3.5" />
                          </div>
                          <h3 className="text-sm font-semibold text-foreground">
                            Sales Objective
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => goToStep(2)}
                          className="cursor-pointer text-xs font-semibold text-primary hover:underline"
                        >
                          Edit
                        </button>
                      </div>

                      <p className="agent-choice-card line-clamp-3 rounded-lg border p-2.5 text-xs leading-relaxed text-foreground/90">
                        {objective || "—"}
                      </p>
                    </section>

                    {/* Card 4: Schedule & Concurrency */}
                    <section className="agent-card-surface space-y-3 rounded-xl border p-4 shadow-2xs">
                      <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                            <Clock className="h-3.5 w-3.5" />
                          </div>
                          <h3 className="text-sm font-semibold text-foreground">
                            Schedule &amp; Concurrency
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => goToStep(2)}
                          className="cursor-pointer text-xs font-semibold text-primary hover:underline"
                        >
                          Edit
                        </button>
                      </div>

                      <div className="space-y-1.5 text-xs leading-relaxed text-foreground/90">
                        <p>
                          <span className="text-muted-foreground">
                            Calling Hours:{" "}
                          </span>
                          <span className="font-semibold text-foreground">
                            {callingHoursStart} – {callingHoursEnd} ({timezone})
                          </span>
                        </p>
                        <p>
                          <span className="text-muted-foreground">
                            Concurrency:{" "}
                          </span>
                          <span className="font-semibold text-foreground">
                            {concurrencyLimit} lines simultaneous
                          </span>
                        </p>
                        <p>
                          <span className="text-muted-foreground">
                            Max Retries:{" "}
                          </span>
                          <span className="font-semibold text-foreground">
                            {maxAttempts} attempts
                          </span>
                        </p>
                      </div>
                    </section>
                  </div>
                </div>
              )}
            </fieldset>
          </div>
        </div>
      </div>

      {/* Bottom Sticky Action Bar */}
      <footer className="agent-footer-surface flex shrink-0 items-center justify-between gap-2 border-t px-3 py-2.5 sm:px-5 sm:py-3">
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onClose?.()}
            disabled={saving}
            className="h-10 whitespace-nowrap px-2 text-xs font-medium text-muted-foreground hover:text-foreground md:h-9 sm:px-3 sm:text-[13px]"
          >
            Cancel
          </Button>
        </div>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          {step > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => goToStep(step - 1)}
              disabled={saving}
              className="h-10 gap-1 whitespace-nowrap !border-[hsl(var(--agent-field-border))] !bg-[hsl(var(--agent-card))] px-2.5 text-xs font-medium !text-foreground hover:!bg-[hsl(var(--agent-card-hover))] md:h-9 sm:gap-1.5 sm:px-3 sm:text-[13px]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </Button>
          )}

          {step < CREATE_STEPS.length - 1 ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={saving}
              onClick={handleNextStep}
              className="h-10 gap-1 whitespace-nowrap px-3 text-xs font-semibold shadow-xs md:h-9 sm:gap-1.5 sm:px-3.5 sm:text-[13px]"
            >
              Next Step
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => void onCreate({ closeAfterSave: true })}
              disabled={saving}
              loading={saving}
              className="h-10 gap-1 whitespace-nowrap px-3 text-xs font-semibold shadow-xs md:h-9 sm:gap-1.5 sm:px-3.5 sm:text-[13px]"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Saving…" : "Save Campaign"}
            </Button>
          )}
        </div>
      </footer>
    </div>
  );
});

export default SalesNewCreateDrawer;
