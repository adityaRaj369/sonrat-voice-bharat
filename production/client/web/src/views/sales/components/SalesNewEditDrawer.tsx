"use client";

import React, {
  memo,
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import {
  Save,
  Bot,
  Shield,
  Phone,
  Clock,
  CheckCircle2,
  AlertCircle,
  Users,
  Target,
  Upload,
  Search,
  Sparkles,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { campaignsApi } from "@/services/api/campaigns";
import { agentsApi } from "@/services/api/agents";
import { contactsApi } from "@/services/api/contacts";
import { companyAgentApi } from "@/services/api/company-agent";
import { useAgents } from "@/hooks/use-agents";
import { useCampaign, useCampaignContacts } from "@/hooks/use-campaigns";
import { usePhoneNumbers } from "@/hooks/use-settings";
import { useContacts } from "@/hooks/use-contacts";
import { parseLeadFile } from "@/lib/csv";
import type { Campaign, Contact } from "@/lib/types";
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

export type SalesNewEditDrawerProps = {
  campaign: Campaign | null;
  campaignId?: string | null;
  onClose?: (result?: { refresh?: boolean }) => void;
};

type TabKey = "details" | "audience" | "script" | "schedule" | "preflight";

const EDIT_STEPS: SalesStepDefinition[] = [
  {
    id: 0,
    key: "details",
    title: "Campaign & Agent",
    shortTitle: "Campaign",
    subtitle: "Identity, assigned agent, and caller ID",
  },
  {
    id: 1,
    key: "audience",
    title: "Target Audience",
    shortTitle: "Audience",
    subtitle: "Assigned leads and spreadsheet imports",
  },
  {
    id: 2,
    key: "script",
    title: "Objective & Script",
    shortTitle: "Script",
    subtitle: "Primary goal, objections, and callback rules",
  },
  {
    id: 3,
    key: "schedule",
    title: "Schedule & Rules",
    shortTitle: "Schedule",
    subtitle: "Calling hours, concurrency, and retry limits",
  },
  {
    id: 4,
    key: "preflight",
    title: "Readiness & Launch",
    shortTitle: "Readiness",
    subtitle: "Preflight validation checks and dialer state",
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

const SalesNewEditDrawer = memo(function SalesNewEditDrawer({
  campaign,
  campaignId,
  onClose,
}: SalesNewEditDrawerProps) {
  const detailQuery = useCampaign(campaign?.id || campaignId || "");
  const activeCampaign = detailQuery.data || campaign;

  const [activeTab, setActiveTab] = useState<TabKey>("details");
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [isDirty, setIsDirty] = useState(false);
  const [uploadingCsv, setUploadingCsv] = useState(false);
  const [contactSearch, setContactSearch] = useState("");
  const [recentlyUploaded, setRecentlyUploaded] = useState<Contact[]>([]);

  const canvasRef = useRef<HTMLDivElement>(null);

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
  const qc = useQueryClient();
  const agentsQuery = useAgents({ limit: 100 });
  const phonesQuery = usePhoneNumbers();
  const contactsQuery = useContacts({ limit: 300 });
  const productsQuery = useQuery({
    queryKey: ["company-products", "campaign-follow-up"],
    queryFn: () =>
      companyAgentApi.listProducts({ limit: 100, activeOnly: true }),
  });
  const campaignContactsQuery = useCampaignContacts(activeCampaign?.id || "", {
    limit: 500,
  });
  const refetchCampaignContacts = campaignContactsQuery.refetch;

  const rawAgents = useMemo(
    () =>
      (agentsQuery.data?.items || []).filter((agent) => {
        const purpose = agentPurposeFromConfig(agent.draftConfig);
        return purpose ? isOutboundCampaignAgentPurpose(purpose) : false;
      }),
    [agentsQuery.data?.items],
  );
  const rawPhones = phonesQuery.data?.items || [];
  const rawContacts = useMemo(() => {
    const serverContacts = contactsQuery.data?.items || [];
    const assignedContacts = (campaignContactsQuery.data?.items || [])
      .map((item: { contact?: Contact }) => item.contact)
      .filter((c): c is Contact => Boolean(c));
    const combined = [
      ...recentlyUploaded,
      ...assignedContacts,
      ...serverContacts,
    ];
    const seen = new Set<string>();
    return combined.filter((c) => {
      if (seen.has(c.id)) return false;
      seen.add(c.id);
      return true;
    });
  }, [
    recentlyUploaded,
    contactsQuery.data?.items,
    campaignContactsQuery.data?.items,
  ]);

  // Form states
  const [name, setName] = useState(activeCampaign?.name || "");
  const [description, setDescription] = useState(
    activeCampaign?.description || "",
  );
  const [agentId, setAgentId] = useState(activeCampaign?.agentId || "");
  const [phoneNumberId, setPhoneNumberId] = useState(
    activeCampaign?.phoneNumberId || "",
  );
  const [status, setStatus] = useState(activeCampaign?.status || "DRAFT");
  const [objective, setObjective] = useState(activeCampaign?.objective || "");
  const [salesInstructions, setSalesInstructions] = useState(
    activeCampaign?.salesInstructions || "",
  );
  const [campaignInstructions, setCampaignInstructions] = useState(
    activeCampaign?.campaignInstructions || "",
  );
  const [whatsappFollowUpEnabled, setWhatsappFollowUpEnabled] = useState(
    activeCampaign?.whatsappFollowUpEnabled || false,
  );
  const [whatsappFollowUpMessage, setWhatsappFollowUpMessage] = useState(
    activeCampaign?.whatsappFollowUpMessage || "",
  );
  const [whatsappProductIds, setWhatsappProductIds] = useState<string[]>(
    activeCampaign?.whatsappProductIds || [],
  );
  const [whatsappIncludeProductImages, setWhatsappIncludeProductImages] =
    useState(activeCampaign?.whatsappIncludeProductImages ?? true);
  const [callingHoursStart, setCallingHoursStart] = useState(
    activeCampaign?.callingHoursStart || "09:00",
  );
  const [callingHoursEnd, setCallingHoursEnd] = useState(
    activeCampaign?.callingHoursEnd || "18:00",
  );
  const [timezone, setTimezone] = useState(activeCampaign?.timezone || "UTC");
  const [language, setLanguage] = useState(activeCampaign?.language || "en");
  const [concurrencyLimit, setConcurrencyLimit] = useState(
    activeCampaign?.concurrencyLimit || 1,
  );
  const [maxAttempts, setMaxAttempts] = useState(
    activeCampaign?.maxAttempts || 1,
  );
  const [retryDelayMinutes, setRetryDelayMinutes] = useState(
    activeCampaign?.retryDelayMinutes || 60,
  );
  const [callTimeoutSeconds, setCallTimeoutSeconds] = useState(
    activeCampaign?.callTimeoutSeconds || 600,
  );
  const [priority, setPriority] = useState(activeCampaign?.priority || 5);
  const [callbackBehavior, setCallbackBehavior] = useState(
    activeCampaign?.callbackBehavior || "",
  );
  const [contactIds, setContactIds] = useState<string[]>([]);

  // Preflight state
  const [preflightData, setPreflightData] = useState<{
    ready: boolean;
    checks: Array<{
      id: string;
      label: string;
      ready: boolean;
      message: string;
    }>;
  } | null>(null);

  const timezoneOptions = useMemo(
    () => Array.from(new Set([...COMMON_TIMEZONES, timezone].filter(Boolean))),
    [timezone],
  );

  useEffect(() => {
    if (!activeCampaign) return;
    setName(activeCampaign.name || "");
    setDescription(activeCampaign.description || "");
    setAgentId(activeCampaign.agentId || "");
    setPhoneNumberId(activeCampaign.phoneNumberId || "");
    setStatus(activeCampaign.status || "DRAFT");
    setObjective(activeCampaign.objective || "");
    setSalesInstructions(activeCampaign.salesInstructions || "");
    setCampaignInstructions(activeCampaign.campaignInstructions || "");
    setWhatsappFollowUpEnabled(activeCampaign.whatsappFollowUpEnabled || false);
    setWhatsappFollowUpMessage(activeCampaign.whatsappFollowUpMessage || "");
    setWhatsappProductIds(activeCampaign.whatsappProductIds || []);
    setWhatsappIncludeProductImages(
      activeCampaign.whatsappIncludeProductImages ?? true,
    );
    setCallingHoursStart(activeCampaign.callingHoursStart || "09:00");
    setCallingHoursEnd(activeCampaign.callingHoursEnd || "18:00");
    setTimezone(activeCampaign.timezone || "UTC");
    setLanguage(activeCampaign.language || "en");
    setConcurrencyLimit(activeCampaign.concurrencyLimit || 1);
    setMaxAttempts(activeCampaign.maxAttempts || 1);
    setRetryDelayMinutes(activeCampaign.retryDelayMinutes || 60);
    setCallTimeoutSeconds(activeCampaign.callTimeoutSeconds || 600);
    setPriority(activeCampaign.priority || 5);
    setCallbackBehavior(activeCampaign.callbackBehavior || "");
    setIsDirty(false);

    campaignsApi
      .preflight(activeCampaign.id)
      .then(setPreflightData)
      .catch(() => {});
  }, [activeCampaign]);

  const initializedCampaignIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!activeCampaign?.id) return;
    // Only initialize contactIds when the drawer opens for this campaign
    if (initializedCampaignIdRef.current !== activeCampaign.id) {
      if (campaignContactsQuery.data?.items) {
        const assignedIds = (campaignContactsQuery.data.items || [])
          .map(
            (item: {
              contactId?: string;
              contact?: { id?: string };
              id?: string;
            }) => item.contactId || item.contact?.id || item.id,
          )
          .filter((id): id is string => Boolean(id));
        setContactIds(assignedIds);
        initializedCampaignIdRef.current = activeCampaign.id;
      }
    }
  }, [activeCampaign?.id, campaignContactsQuery.data?.items]);

  const markDirty = () => {
    if (!isDirty) setIsDirty(true);
  };

  const toggleContact = (contactId: string) => {
    setContactIds((prev) =>
      prev.includes(contactId)
        ? prev.filter((id) => id !== contactId)
        : [...prev, contactId],
    );
    markDirty();
  };

  const handleToggleRunning = async () => {
    if (!activeCampaign) return;
    try {
      setSaving(true);
      setGlobalError(null);
      if (status === "RUNNING") {
        await campaignsApi.pause(activeCampaign.id);
        setStatus("PAUSED");
        setToast("Campaign paused.");
      } else {
        if (isDirty) {
          setActiveTab("preflight");
          setGlobalError(
            "Save campaign changes before launching so the dialer uses the latest settings.",
          );
          return;
        }
        const preflight = await campaignsApi.preflight(activeCampaign.id);
        setPreflightData(preflight);
        if (!preflight.ready) {
          setActiveTab("preflight");
          setGlobalError(
            `Campaign is not ready to launch: ${preflight.checks
              .filter((check) => !check.ready)
              .map((check) => `${check.label} - ${check.message}`)
              .join("; ")}`,
          );
          return;
        }
        await campaignsApi.start(activeCampaign.id);
        setStatus("RUNNING");
        setToast("Campaign started & dialer launched.");
      }
      qc.invalidateQueries({ queryKey: ["campaigns"] });
    } catch (e: unknown) {
      setGlobalError(
        e instanceof Error ? e.message : "Failed to update campaign state.",
      );
    } finally {
      setSaving(false);
    }
  };

  const assignedContactIds = useMemo(
    () =>
      new Set(
        (campaignContactsQuery.data?.items || [])
          .map(
            (item: {
              contactId?: string;
              contact?: { id?: string };
              id?: string;
            }) => item.contactId || item.contact?.id || item.id,
          )
          .filter((id): id is string => Boolean(id)),
      ),
    [campaignContactsQuery.data?.items],
  );

  const onSave = useCallback(
    async ({ closeAfterSave }: { closeAfterSave: boolean }) => {
      if (!activeCampaign) return;
      setToast("");
      setGlobalError(null);
      setSaving(true);

      const nextErrors: Record<string, string> = {};
      if (!name.trim()) nextErrors["name"] = "Sale campaign name is required.";
      if (!agentId)
        nextErrors["agentId"] = "Please select an assigned AI voice agent.";
      if (!objective.trim())
        nextErrors["objective"] = "Primary sales objective is required.";

      if (Object.keys(nextErrors).length > 0) {
        setFieldErrors(nextErrors);
        if (nextErrors["name"] || nextErrors["agentId"]) {
          setActiveTab("details");
        } else if (nextErrors["objective"]) {
          setActiveTab("script");
        }
        focusFirstInvalid();
        setSaving(false);
        return;
      }

      try {
        await campaignsApi.update(activeCampaign.id, {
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
        });

        const newContactIds = contactIds.filter(
          (id) => !assignedContactIds.has(id),
        );
        if (newContactIds.length > 0) {
          await campaignsApi.addContacts(activeCampaign.id, newContactIds);
        }
        const removedContactIds = Array.from(assignedContactIds).filter(
          (id) => !contactIds.includes(String(id)),
        );
        if (removedContactIds.length > 0) {
          await Promise.all(
            removedContactIds.map((id) =>
              campaignsApi.removeContact(activeCampaign.id, String(id)),
            ),
          );
        }

        setToast("Sale campaign configuration saved successfully.");
        setIsDirty(false);
        setFieldErrors({});
        initializedCampaignIdRef.current = null;
        qc.invalidateQueries({ queryKey: ["campaigns"] });
        await refetchCampaignContacts();

        if (closeAfterSave) {
          onClose?.({ refresh: true });
        }
      } catch (err: unknown) {
        setGlobalError(
          err instanceof Error ? err.message : "Failed to update campaign",
        );
      } finally {
        setSaving(false);
      }
    },
    [
      activeCampaign,
      name,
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
      assignedContactIds,
      description,
      qc,
      refetchCampaignContacts,
      onClose,
      focusFirstInvalid,
    ],
  );

  const filteredContacts = useMemo(() => {
    if (!contactSearch.trim()) return rawContacts;
    const q = contactSearch.toLowerCase().trim();
    return rawContacts.filter((c) => {
      return (
        c.name?.toLowerCase().includes(q) ||
        c.normalizedPhone?.includes(q) ||
        c.rawPhone?.includes(q) ||
        c.company?.toLowerCase().includes(q)
      );
    });
  }, [rawContacts, contactSearch]);

  const allFilteredSelected = useMemo(() => {
    if (filteredContacts.length === 0) return false;
    return filteredContacts.every((c) => contactIds.includes(c.id));
  }, [filteredContacts, contactIds]);

  const handleToggleSelectAll = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredContacts.map((c) => c.id));
      setContactIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      const allIds = filteredContacts.map((c) => c.id);
      setContactIds((prev) => Array.from(new Set([...prev, ...allIds])));
    }
    markDirty();
  };

  const handleDeselectAll = () => {
    setContactIds([]);
    markDirty();
  };

  const handleResetContacts = () => {
    setContactIds(Array.from(assignedContactIds));
    markDirty();
  };

  if (!activeCampaign) {
    return (
      <div className="sonrat-form agent-config-form flex h-full min-h-0 flex-col">
        <div className="agent-canvas-surface flex flex-1 items-center justify-center text-xs font-medium text-muted-foreground">
          {detailQuery.isLoading
            ? "Loading sale campaign details…"
            : "Sale campaign details unavailable."}
        </div>
      </div>
    );
  }

  const activeStepIndex = Math.max(
    0,
    EDIT_STEPS.findIndex((s) => s.key === activeTab),
  );
  const selectedAgent = rawAgents.find((a) => a.id === agentId);

  const stepperTone: "saving" | "unsaved" | "saved" | "running" | "paused" =
    saving
      ? "saving"
      : isDirty
        ? "unsaved"
        : status === "RUNNING"
          ? "running"
          : status === "PAUSED"
            ? "paused"
            : "saved";
  const stepperStatusLabel = saving ? "Saving…" : isDirty ? "Unsaved" : status;

  return (
    <div className="sonrat-form agent-config-form flex h-full min-h-0 flex-col bg-transparent text-foreground">
      {/* Global API Error Notice (only for server/preflight errors, never for field validation) */}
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

      {/* Main Form Body (Left Step Rail + Active Canvas) */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        <SalesCampaignStepper
          headingLabel="Campaign Editor"
          steps={EDIT_STEPS}
          activeStepIndex={activeStepIndex}
          onSelectStep={(idx) => {
            const next = EDIT_STEPS[idx];
            if (!next) return;
            setActiveTab(next.key as TabKey);
            canvasRef.current?.scrollTo({ top: 0, behavior: "instant" });
          }}
          campaignName={name || activeCampaign.name}
          agentName={selectedAgent?.name}
          leadsCount={contactIds.length}
          callingWindow={`${callingHoursStart}–${callingHoursEnd}`}
          statusLabel={stepperStatusLabel}
          statusTone={stepperTone}
          isBusy={saving}
          dialerAction={{
            isRunning: status === "RUNNING",
            onToggle: () => void handleToggleRunning(),
            disabled: saving,
          }}
        />

        {/* Right Active Section Canvas */}
        <div
          ref={canvasRef}
          className="agent-canvas-surface min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-4 pb-6 sm:p-6 sm:pb-8"
        >
          <div className="mx-auto w-full max-w-4xl">
            <fieldset
              disabled={saving}
              className="m-0 min-w-0 border-0 bg-transparent p-0 shadow-none"
            >
              {/* TAB 1: CAMPAIGN & AGENT */}
              {activeTab === "details" && (
                <div className="w-full max-w-4xl space-y-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="space-y-1.5">
                      <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
                        Campaign Identity &amp; AI Agent
                      </h2>
                      <p className="text-[13px] leading-relaxed text-muted-foreground">
                        Update campaign details, assigned voice agent, and
                        outbound caller ID.
                      </p>
                    </div>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      ID: {activeCampaign.id.slice(0, 8)}
                    </span>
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
                          htmlFor="sales-edit-name"
                          className="flex items-center gap-1 text-[13px] font-medium text-foreground"
                        >
                          Sale Campaign Name{" "}
                          <span className="font-bold text-primary">*</span>
                        </label>
                        <input
                          id="sales-edit-name"
                          type="text"
                          className="w-full"
                          value={name}
                          onChange={(e) => {
                            setName(e.target.value);
                            if (fieldErrors["name"]) {
                              setFieldErrors((prev) => {
                                const copy = { ...prev };
                                delete copy["name"];
                                return copy;
                              });
                            }
                            markDirty();
                          }}
                          aria-invalid={Boolean(fieldErrors["name"])}
                          aria-describedby={
                            fieldErrors["name"]
                              ? "sales-edit-name-error"
                              : undefined
                          }
                        />
                        {fieldErrors["name"] && (
                          <p
                            id="sales-edit-name-error"
                            role="alert"
                            className="text-xs font-medium leading-normal text-destructive"
                          >
                            {fieldErrors["name"]}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="sales-edit-description"
                          className="text-[13px] font-medium text-foreground"
                        >
                          Description / Strategy Notes
                        </label>
                        <textarea
                          id="sales-edit-description"
                          className="min-h-[84px] w-full"
                          value={description}
                          onChange={(e) => {
                            setDescription(e.target.value);
                            markDirty();
                          }}
                          placeholder="Campaign strategy notes..."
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
                      onChange={(id) => {
                        setAgentId(id);
                        if (fieldErrors["agentId"]) {
                          setFieldErrors((prev) => {
                            const copy = { ...prev };
                            delete copy["agentId"];
                            return copy;
                          });
                        }
                        markDirty();
                      }}
                      required
                      error={fieldErrors["agentId"]}
                    />

                    <div className="space-y-1.5 border-t border-border/70 pt-3.5">
                      <label
                        htmlFor="sales-edit-caller-id"
                        className="text-[13px] font-medium text-foreground"
                      >
                        Outbound Caller ID (Telecom Trunk)
                      </label>
                      <select
                        id="sales-edit-caller-id"
                        value={phoneNumberId}
                        onChange={(e) => {
                          setPhoneNumberId(e.target.value);
                          markDirty();
                        }}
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

              {/* TAB 2: AUDIENCE & CONTACTS */}
              {activeTab === "audience" && (
                <div className="w-full max-w-4xl space-y-5">
                  <div className="space-y-1.5">
                    <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
                      Assigned Audience &amp; Leads
                    </h2>
                    <p className="text-[13px] leading-relaxed text-muted-foreground">
                      Manage campaign contacts or import additional leads via
                      spreadsheet.
                    </p>
                  </div>

                  {/* CSV Upload */}
                  <section className="agent-card-surface space-y-3.5 rounded-xl border p-4 shadow-2xs">
                    <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                        <Upload className="h-4 w-4" />
                      </div>
                      <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                        Import Additional Leads (CSV / Excel)
                      </h3>
                    </div>

                    <div className="agent-choice-card flex flex-col items-start justify-between gap-3 rounded-lg border border-dashed p-3.5 sm:flex-row sm:items-center">
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-[13px] font-medium text-foreground">
                          Import and attach new prospect records
                        </p>
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          Supports CSV, TXT, XLS, and XLSX with Name and Phone
                          columns.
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
                                  "No valid contacts found in CSV.",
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
                              const newIds = createdItems
                                .map((c) => c.id)
                                .filter(Boolean);
                              setContactIds((prev) =>
                                Array.from(new Set([...prev, ...newIds])),
                              );

                              if (activeCampaign?.id && newIds.length > 0) {
                                try {
                                  await campaignsApi.addContacts(
                                    activeCampaign.id,
                                    newIds,
                                  );
                                  await refetchCampaignContacts();
                                } catch (addErr: unknown) {
                                  setGlobalError(
                                    addErr instanceof Error
                                      ? addErr.message
                                      : "Imported contacts were saved, but could not be attached to this campaign. Save the campaign to retry.",
                                  );
                                  markDirty();
                                  return;
                                }
                              }

                              await qc.invalidateQueries({
                                queryKey: ["contacts"],
                              });
                              await qc.invalidateQueries({
                                queryKey: ["campaigns"],
                              });
                              await contactsQuery.refetch();
                              setToast(
                                `Imported & attached ${res.count} contacts from ${file.name}`,
                              );
                              setIsDirty(false);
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
                          {uploadingCsv ? "Importing…" : "Upload Leads CSV"}
                        </span>
                      </label>
                    </div>
                  </section>

                  {/* Contact Directory */}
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
                        {contactIds.length} selected · {assignedContactIds.size}{" "}
                        assigned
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
                        {contactIds.length > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={handleDeselectAll}
                              className="cursor-pointer font-medium text-muted-foreground hover:text-foreground"
                            >
                              Clear
                            </button>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={handleResetContacts}
                          className="cursor-pointer font-medium text-muted-foreground hover:text-foreground"
                        >
                          Reset
                        </button>
                      </div>
                    </div>

                    <div className="max-h-72 min-h-36 space-y-1.5 overflow-y-auto pr-0.5">
                      {contactsQuery.isLoading ||
                      campaignContactsQuery.isLoading ? (
                        <div className="agent-choice-card flex h-32 flex-col items-center justify-center gap-2 rounded-lg border text-muted-foreground">
                          <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                          <span className="text-xs font-medium">
                            Loading audience contacts…
                          </span>
                        </div>
                      ) : filteredContacts.length === 0 ? (
                        <div className="agent-choice-card flex h-32 flex-col items-center justify-center rounded-lg border p-4 text-center">
                          <p className="text-xs font-medium text-foreground">
                            No contacts found
                          </p>
                          <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
                            {contactSearch.trim()
                              ? `No contacts matching "${contactSearch}".`
                              : "Upload a CSV above or add contacts to your audience."}
                          </p>
                        </div>
                      ) : (
                        filteredContacts.map((contact) => {
                          const selected = contactIds.includes(contact.id);
                          const alreadyAssigned = assignedContactIds.has(
                            contact.id,
                          );
                          const campaignContact = (
                            campaignContactsQuery.data?.items || []
                          ).find(
                            (item: {
                              contactId?: string;
                              contact?: { id?: string };
                              status?: string;
                            }) =>
                              (item.contactId || item.contact?.id) ===
                              contact.id,
                          );
                          const inputId = `edit-contact-${contact.id}`;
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
                                    {contact.name || "Unnamed contact"}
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

                              <div className="flex shrink-0 items-center gap-2">
                                {campaignContact && (
                                  <span
                                    className={cn(
                                      "rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide leading-none",
                                      campaignContact.status === "CONNECTED"
                                        ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                        : campaignContact.status === "FAILED"
                                          ? "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                                          : campaignContact.status === "RINGING"
                                            ? "border-primary/35 bg-primary/10 text-primary"
                                            : "border-border text-muted-foreground",
                                    )}
                                  >
                                    {campaignContact.status}
                                  </span>
                                )}
                                <span className="font-mono text-[10px] font-medium text-muted-foreground">
                                  {alreadyAssigned
                                    ? "ASSIGNED"
                                    : contact.id.slice(0, 8)}
                                </span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </section>
                </div>
              )}

              {/* TAB 3: OBJECTIVE & SCRIPT */}
              {activeTab === "script" && (
                <div className="w-full max-w-4xl space-y-5">
                  <div className="space-y-1.5">
                    <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
                      Objective &amp; Script Guidelines
                    </h2>
                    <p className="text-[13px] leading-relaxed text-muted-foreground">
                      Define what the assistant pitches, how it handles
                      objections, and callback rules.
                    </p>
                  </div>

                  <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
                    <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                        <Target className="h-4 w-4" />
                      </div>
                      <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                        Pitch &amp; Guardrails
                      </h3>
                    </div>

                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="sales-edit-objective"
                          className="flex items-center gap-1 text-[13px] font-medium text-foreground"
                        >
                          Primary Sales Objective{" "}
                          <span className="font-bold text-primary">*</span>
                        </label>
                        <textarea
                          id="sales-edit-objective"
                          className="min-h-[104px] w-full"
                          value={objective}
                          onChange={(e) => {
                            setObjective(e.target.value);
                            if (fieldErrors["objective"]) {
                              setFieldErrors((prev) => {
                                const copy = { ...prev };
                                delete copy["objective"];
                                return copy;
                              });
                            }
                            markDirty();
                          }}
                          aria-invalid={Boolean(fieldErrors["objective"])}
                          aria-describedby={
                            fieldErrors["objective"]
                              ? "sales-edit-objective-error"
                              : undefined
                          }
                          placeholder="Describe what the agent should accomplish on each call..."
                        />
                        {fieldErrors["objective"] && (
                          <p
                            id="sales-edit-objective-error"
                            role="alert"
                            className="text-xs font-medium leading-normal text-destructive"
                          >
                            {fieldErrors["objective"]}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="sales-edit-script"
                          className="text-[13px] font-medium text-foreground"
                        >
                          Custom Script &amp; Objection Handling Guidelines
                        </label>
                        <textarea
                          id="sales-edit-script"
                          className="min-h-[110px] w-full"
                          value={salesInstructions}
                          onChange={(e) => {
                            setSalesInstructions(e.target.value);
                            markDirty();
                          }}
                          placeholder="Objection handling guidelines, key answers, competitor comparisons..."
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="sales-edit-notes"
                          className="text-[13px] font-medium text-foreground"
                        >
                          Campaign-Level Instructions
                        </label>
                        <textarea
                          id="sales-edit-notes"
                          className="min-h-[84px] w-full"
                          value={campaignInstructions}
                          onChange={(e) => {
                            setCampaignInstructions(e.target.value);
                            markDirty();
                          }}
                          placeholder="Operational notes, offer constraints, compliance reminders..."
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="sales-edit-callback"
                          className="text-[13px] font-medium text-foreground"
                        >
                          Callback Behavior
                        </label>
                        <input
                          id="sales-edit-callback"
                          type="text"
                          className="w-full"
                          value={callbackBehavior}
                          onChange={(e) => {
                            setCallbackBehavior(e.target.value);
                            markDirty();
                          }}
                          placeholder="Example: Offer a callback during business hours."
                        />
                      </div>

                      <div className="space-y-3 rounded-lg border border-border/70 p-3">
                        <label className="flex items-start gap-2 text-[13px] font-medium">
                          <input
                            type="checkbox"
                            className="mt-0.5"
                            checked={whatsappFollowUpEnabled}
                            onChange={(event) => {
                              setWhatsappFollowUpEnabled(event.target.checked);
                              markDirty();
                            }}
                          />
                          Offer WhatsApp follow-up to interested customers
                        </label>
                        {whatsappFollowUpEnabled && (
                          <>
                            <textarea
                              className="min-h-[76px] w-full"
                              value={whatsappFollowUpMessage}
                              onChange={(event) => {
                                setWhatsappFollowUpMessage(event.target.value);
                                markDirty();
                              }}
                              placeholder="Follow-up message and next-step instructions..."
                            />
                            <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-border/60 p-2">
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
                                      onChange={() => {
                                        setWhatsappProductIds((current) =>
                                          current.includes(product.id)
                                            ? current.filter(
                                                (id) => id !== product.id,
                                              )
                                            : [...current, product.id],
                                        );
                                        markDirty();
                                      }}
                                    />
                                    <span className="min-w-0 flex-1 truncate text-xs">
                                      {product.name}
                                    </span>
                                  </label>
                                ),
                              )}
                            </div>
                            <label className="flex items-center gap-2 text-xs">
                              <input
                                type="checkbox"
                                checked={whatsappIncludeProductImages}
                                onChange={(event) => {
                                  setWhatsappIncludeProductImages(
                                    event.target.checked,
                                  );
                                  markDirty();
                                }}
                              />
                              Include product images when Meta permits media
                              delivery
                            </label>
                          </>
                        )}
                      </div>
                    </div>
                  </section>
                </div>
              )}

              {/* TAB 4: SCHEDULE & RULES */}
              {activeTab === "schedule" && (
                <div className="w-full max-w-4xl space-y-5">
                  <div className="space-y-1.5">
                    <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
                      Schedule &amp; Dialer Limits
                    </h2>
                    <p className="text-[13px] leading-relaxed text-muted-foreground">
                      Adjust daily calling window, concurrency, and retry
                      thresholds.
                    </p>
                  </div>

                  <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
                    <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                        <Clock className="h-4 w-4" />
                      </div>
                      <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                        Calling Hours &amp; Schedule
                      </h3>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="space-y-1.5">
                        <label htmlFor="sales-edit-start">Window Start</label>
                        <input
                          id="sales-edit-start"
                          type="time"
                          className="w-full"
                          value={callingHoursStart}
                          onChange={(e) => {
                            setCallingHoursStart(e.target.value);
                            markDirty();
                          }}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="sales-edit-end">Window End</label>
                        <input
                          id="sales-edit-end"
                          type="time"
                          className="w-full"
                          value={callingHoursEnd}
                          onChange={(e) => {
                            setCallingHoursEnd(e.target.value);
                            markDirty();
                          }}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="sales-edit-timezone">Timezone</label>
                        <select
                          id="sales-edit-timezone"
                          className="w-full"
                          value={timezone}
                          onChange={(e) => {
                            setTimezone(e.target.value);
                            markDirty();
                          }}
                        >
                          {timezoneOptions.map((tz) => (
                            <option key={tz} value={tz}>
                              {tz}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="sales-edit-language">
                          Agent language
                        </label>
                        <select
                          id="sales-edit-language"
                          className="w-full"
                          value={language}
                          onChange={(e) => {
                            setLanguage(e.target.value);
                            markDirty();
                          }}
                        >
                          {AVAILABLE_LANGUAGES.map((item) => (
                            <option key={item.code} value={item.code}>
                              {item.name} ({item.native})
                            </option>
                          ))}
                        </select>
                        <p className="text-[11px] text-muted-foreground">
                          Default for this campaign; explicit customer
                          preferences remain customer-specific.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 border-t border-border/70 pt-3.5 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label htmlFor="sales-edit-concurrency">
                          Concurrency Limit (Simultaneous lines)
                        </label>
                        <input
                          id="sales-edit-concurrency"
                          type="number"
                          min={1}
                          max={10}
                          className="w-full"
                          value={concurrencyLimit}
                          onChange={(e) => {
                            setConcurrencyLimit(Number(e.target.value));
                            markDirty();
                          }}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="sales-edit-attempts">
                          Max Attempts Per Contact
                        </label>
                        <input
                          id="sales-edit-attempts"
                          type="number"
                          min={1}
                          max={5}
                          className="w-full"
                          value={maxAttempts}
                          onChange={(e) => {
                            setMaxAttempts(Number(e.target.value));
                            markDirty();
                          }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 border-t border-border/70 pt-3.5 sm:grid-cols-3">
                      <div className="space-y-1.5">
                        <label htmlFor="sales-edit-retry">
                          Retry Delay (minutes)
                        </label>
                        <input
                          id="sales-edit-retry"
                          type="number"
                          min={1}
                          max={1440}
                          className="w-full"
                          value={retryDelayMinutes}
                          onChange={(e) => {
                            setRetryDelayMinutes(Number(e.target.value));
                            markDirty();
                          }}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="sales-edit-timeout">
                          Max Call Duration (sec)
                        </label>
                        <input
                          id="sales-edit-timeout"
                          type="number"
                          min={30}
                          max={600}
                          className="w-full"
                          value={callTimeoutSeconds}
                          onChange={(e) => {
                            setCallTimeoutSeconds(Number(e.target.value));
                            markDirty();
                          }}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="sales-edit-priority">
                          Priority (1–10)
                        </label>
                        <input
                          id="sales-edit-priority"
                          type="number"
                          min={1}
                          max={10}
                          className="w-full"
                          value={priority}
                          onChange={(e) => {
                            setPriority(Number(e.target.value));
                            markDirty();
                          }}
                        />
                      </div>
                    </div>
                  </section>
                </div>
              )}

              {/* TAB 5: PREFLIGHT READINESS */}
              {activeTab === "preflight" && (
                <div className="w-full max-w-4xl space-y-5">
                  <div className="space-y-1.5">
                    <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
                      Readiness &amp; Launch Checks
                    </h2>
                    <p className="text-[13px] leading-relaxed text-muted-foreground">
                      Verify system prerequisites before launching outbound
                      dialing.
                    </p>
                  </div>

                  <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                          <Shield className="h-4 w-4" />
                        </div>
                        <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                          Readiness Preflight Checks
                        </h3>
                      </div>

                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-none",
                          preflightData?.ready
                            ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300",
                        )}
                      >
                        {preflightData?.ready
                          ? "All systems ready"
                          : "Action required"}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {preflightData?.checks?.map((check) => (
                        <div
                          key={check.id}
                          className="agent-choice-card flex items-start gap-3 rounded-lg border p-3 text-xs"
                        >
                          {check.ready ? (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                          ) : (
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                          )}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="font-semibold text-foreground">
                              {check.label}
                            </div>
                            <div className="leading-relaxed text-muted-foreground">
                              {check.message}
                            </div>
                            {check.id === "agent" &&
                              !check.ready &&
                              agentId && (
                                <button
                                  type="button"
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    try {
                                      await agentsApi.publish(agentId);
                                      setToast("Agent published successfully.");
                                      const pf = await campaignsApi.preflight(
                                        activeCampaign.id,
                                      );
                                      setPreflightData(pf);
                                    } catch (err: unknown) {
                                      setGlobalError(
                                        err instanceof Error
                                          ? err.message
                                          : "Failed to publish agent.",
                                      );
                                    }
                                  }}
                                  className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
                                >
                                  <Sparkles className="h-3 w-3" />
                                  Publish Agent Now
                                </button>
                              )}
                          </div>
                        </div>
                      )) || (
                        <div className="text-xs text-muted-foreground">
                          Running validation checks...
                        </div>
                      )}
                    </div>
                  </section>
                </div>
              )}
            </fieldset>
          </div>
        </div>
      </div>

      {/* Bottom Sticky Action Bar */}
      <footer className="agent-footer-surface flex shrink-0 items-center justify-between gap-2 border-t px-3 py-2.5 sm:px-5 sm:py-3">
        <div className="flex items-center gap-2">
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
          <span className="hidden text-xs font-medium text-muted-foreground sm:inline">
            {isDirty ? (
              <span className="font-semibold text-amber-600 dark:text-amber-300">
                ● Unsaved changes
              </span>
            ) : (
              <span>All changes saved</span>
            )}
          </span>
        </div>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void onSave({ closeAfterSave: false })}
            disabled={saving}
            className="h-10 gap-1 whitespace-nowrap !border-[hsl(var(--agent-field-border))] !bg-[hsl(var(--agent-card))] px-2.5 text-xs font-medium !text-foreground hover:!bg-[hsl(var(--agent-card-hover))] md:h-9 sm:px-3 sm:text-[13px]"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving…" : "Save"}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => void onSave({ closeAfterSave: true })}
            disabled={saving}
            loading={saving}
            className="h-10 gap-1 whitespace-nowrap px-3 text-xs font-semibold shadow-xs md:h-9 sm:gap-1.5 sm:px-3.5 sm:text-[13px]"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving…" : "Save & Close"}
          </Button>
        </div>
      </footer>
    </div>
  );
});

export default SalesNewEditDrawer;
