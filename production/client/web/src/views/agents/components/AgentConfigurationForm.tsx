"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Save, Trash2, AlertCircle } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  completeAgentConfigSchema,
  createDefaultAgentConfig,
  type AgentConfig,
} from "@sonrat/shared";
import { agentsApi } from "@/services/api/agents";
import { agentKeys } from "@/hooks/use-agents";
import { useAuth } from "@/hooks/use-auth";
import type { Agent } from "@/lib/types";
import { requestId } from "@/lib/request-id";
import { Button } from "@/components/ui/button";

import { AgentFormStepper, FORM_STEPS } from "./form/AgentFormStepper";
import { StepIdentity } from "./form/StepIdentity";
import { StepVoicePersona } from "./form/StepVoicePersona";
import { StepBehavior } from "./form/StepBehavior";
import { StepKnowledgeTools } from "./form/StepKnowledgeTools";
import { StepReview } from "./form/StepReview";

export type AgentConfigurationFormProps = {
  agent?: Agent;
  onClose?: (result?: {
    refresh?: boolean;
    openEdit?: boolean;
    agentId?: string;
  }) => void;
  onDelete?: (agent: Agent) => void;
};

function initialConfig(agent?: Agent): AgentConfig {
  const defaults = createDefaultAgentConfig();
  if (!agent) {
    defaults.general.name = "";
    defaults.company.companyName = "";
  }
  const draft = agent?.draftConfig || {};
  const result = { ...defaults, ...draft } as AgentConfig;

  for (const key of Object.keys(defaults) as (keyof AgentConfig)[]) {
    if (!Array.isArray(defaults[key]) && typeof defaults[key] === "object") {
      (result as unknown as Record<string, unknown>)[key] = {
        ...(defaults[key] as object),
        ...((draft[key] as object) || {}),
      };
    }
  }

  // Ensure defaultLanguage is present in supportedLanguages
  if (!result.languages.supportedLanguages.includes(result.languages.defaultLanguage)) {
    result.languages.supportedLanguages.unshift(result.languages.defaultLanguage);
  }
  result.voice.language = result.languages.defaultLanguage;
  result.general.purposes ??= [result.general.purpose];

  return result;
}

export function AgentConfigurationForm({
  agent,
  onClose,
  onDelete,
}: AgentConfigurationFormProps) {
  const [config, setConfig] = useState<AgentConfig>(() => initialConfig(agent));
  const [saved, setSaved] = useState<Agent | undefined>(agent);
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [busy, setBusy] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [dirty, setDirty] = useState<boolean>(!agent);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);
  const requestKey = useRef(requestId());
  const qc = useQueryClient();
  const { can } = useAuth();
  const isReadOnly = !can("agents.write");

  // Re-sync on agent prop change
  useEffect(() => {
    const fresh = initialConfig(agent);
    setConfig(fresh);
    setSaved(agent);
    setDirty(!agent);
    setCurrentStep(0);
    setFieldErrors({});
    setGlobalError(null);
    setSuccessNotice(null);
    setBusy(false);
  }, [agent]);

  // Prevent accidental navigation when form is dirty
  useEffect(() => {
    const prevent = (event: BeforeUnloadEvent) => {
      if (dirty) event.preventDefault();
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty]);

  const scrollCanvasTop = () => {
    requestAnimationFrame(() => {
      canvasRef.current?.scrollTo({ top: 0 });
    });
  };

  const focusFirstInvalid = () => {
    requestAnimationFrame(() => {
      const firstInvalid = canvasRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (firstInvalid) {
        firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
        firstInvalid.focus();
      }
    });
  };

  const handleConfigChange = (next: AgentConfig) => {
    setConfig(next);
    setDirty(true);
    setGlobalError(null);
    setSuccessNotice(null);
    setFieldErrors((prev) => {
      if (Object.keys(prev).length === 0) return prev;
      const updated = { ...prev };
      if (next.general.name?.trim()) delete updated["general.name"];
      if (next.general.role?.trim()) delete updated["general.role"];
      if (next.company.companyName?.trim()) delete updated["company.companyName"];
      if (next.voice.voiceId) delete updated["voice.voiceId"];
      if (next.languages.defaultLanguage) delete updated["languages.defaultLanguage"];
      if (next.callBehavior.greeting?.trim()) delete updated["callBehavior.greeting"];
      if (next.sales.primaryObjective?.trim()) delete updated["sales.primaryObjective"];
      return updated;
    });
  };

  const goToStep = (nextStep: number) => {
    setCurrentStep(nextStep);
    setFieldErrors({});
    scrollCanvasTop();
  };

  // Step validation
  const validateStep = (stepIndex: number): boolean => {
    const errors: Record<string, string> = {};

    if (stepIndex === 0) {
      if (!config.general.name?.trim()) {
        errors["general.name"] = "Agent name is required";
      }
      if (!config.general.role?.trim()) {
        errors["general.role"] = "Spoken role is required";
      }
      if (!config.company.companyName?.trim()) {
        errors["company.companyName"] = "Company name is required";
      }
    } else if (stepIndex === 1) {
      if (!config.voice.voiceId) {
        errors["voice.voiceId"] = "Voice model selection is required";
      }
      if (!config.languages.defaultLanguage) {
        errors["languages.defaultLanguage"] = "Default language is required";
      }
    } else if (stepIndex === 2) {
      if (!config.callBehavior.greeting?.trim()) {
        errors["callBehavior.greeting"] = "Opening greeting is required";
      }
      if (!config.sales.primaryObjective?.trim()) {
        errors["sales.primaryObjective"] = "Primary objective is required";
      }
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstInvalid();
      return false;
    }
    return true;
  };

  const handleNextStep = () => {
    if (validateStep(currentStep)) {
      goToStep(Math.min(currentStep + 1, FORM_STEPS.length - 1));
    }
  };

  const handlePrevStep = () => {
    goToStep(Math.max(currentStep - 1, 0));
  };

  // Document Upload
  const handleUploadDocument = async (file: File) => {
    let currentAgent = saved;

    // Create draft first if not yet persisted
    if (!currentAgent) {
      try {
        setBusy(true);
        currentAgent = await agentsApi.createDraft(config, requestKey.current);
        setSaved(currentAgent);
        setConfig(initialConfig(currentAgent));
        setDirty(false);
      } catch (err) {
        setGlobalError(err instanceof Error ? err.message : "Unable to create draft for upload");
        setBusy(false);
        return;
      }
    }

    if (currentAgent && dirty) {
      try {
        setBusy(true);
        currentAgent = await agentsApi.saveDraft(currentAgent.id, config, currentAgent.updatedAt);
        setSaved(currentAgent);
      } catch (err) {
        setGlobalError(err instanceof Error ? err.message : "Save the draft before uploading");
        setBusy(false);
        return;
      }
    }
    setIsUploading(true);
    setGlobalError(null);
    try {
      await agentsApi.uploadKnowledgeDocument(currentAgent.id, file);
      const refreshed = await agentsApi.get(currentAgent.id);
      setSaved(refreshed);
      setConfig(initialConfig(refreshed));
      setDirty(false);
      setSuccessNotice(`Document "${file.name}" indexed successfully.`);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : "Document upload failed");
    } finally {
      setIsUploading(false);
      setBusy(false);
    }
  };

  // Document Removal
  const handleRemoveDocument = async (documentId: string) => {
    if (!saved) return;
    setBusy(true);
    setGlobalError(null);
    try {
      if (dirty) {
        const persisted = await agentsApi.saveDraft(saved.id, config, saved.updatedAt);
        setSaved(persisted);
      }
      await agentsApi.removeKnowledgeDocument(saved.id, documentId);
      const refreshed = await agentsApi.get(saved.id);
      setSaved(refreshed);
      setConfig(initialConfig(refreshed));
      setDirty(false);
      setSuccessNotice("Document removed.");
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : "Failed to remove document");
    } finally {
      setBusy(false);
    }
  };

  // Save / Publish Pipeline
  const handleSave = async (publish = false) => {
    setFieldErrors({});
    setGlobalError(null);
    setSuccessNotice(null);

    const candidate = structuredClone(config);
    // Sanitize languages
    candidate.languages.supportedLanguages = Array.from(
      new Set(candidate.languages.supportedLanguages.map((l) => l.trim()).filter(Boolean)),
    );
    if (!candidate.languages.supportedLanguages.includes(candidate.languages.defaultLanguage)) {
      candidate.languages.supportedLanguages.unshift(candidate.languages.defaultLanguage);
    }
    candidate.voice.language = candidate.languages.defaultLanguage;

    // Validate with full schema
    const parsed = completeAgentConfigSchema.safeParse(candidate);
    if (!parsed.success) {
      const issues = parsed.error.issues;
      const errorMap: Record<string, string> = {};
      issues.forEach((issue) => {
        errorMap[issue.path.join(".")] = issue.message;
      });
      setFieldErrors(errorMap);


      // Jump to first step with error
      if (issues.some((i) => i.path[0] === "general" || i.path[0] === "company")) {
        setCurrentStep(0);
      } else if (issues.some((i) => i.path[0] === "voice" || i.path[0] === "languages" || i.path[0] === "personality")) {
        setCurrentStep(1);
      } else if (issues.some((i) => i.path[0] === "callBehavior" || i.path[0] === "sales" || i.path[0] === "safety")) {
        setCurrentStep(2);
      } else if (issues.some((i) => i.path[0] === "knowledge" || i.path[0] === "tools" || i.path[0] === "questions")) {
        setCurrentStep(3);
      }
      scrollCanvasTop();
      focusFirstInvalid();
      return;
    }

    setBusy(true);
    try {
      let result =
        saved && !dirty
          ? saved
          : saved
            ? await agentsApi.saveDraft(saved.id, parsed.data, saved.updatedAt)
            : await agentsApi.createDraft(parsed.data, requestKey.current);

      setSaved(result);
      setConfig(parsed.data);
      setDirty(false);

      if (publish) {
        result = await agentsApi.publish(result.id);
        setSaved(result);
      }

      qc.setQueryData(agentKeys.detail(result.id), result);
      await qc.invalidateQueries({ queryKey: agentKeys.all });

      setSuccessNotice(publish ? "Assistant published and live." : "Draft saved successfully.");
      if (publish) {
        onClose?.({ refresh: true, agentId: result.id });
      }
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : "Failed to save assistant");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sonrat-form agent-config-form flex h-full min-h-0 flex-col bg-transparent text-foreground">
      {/* Notifications Bar */}
      {globalError && (
        <div
          role="alert"
          className="flex shrink-0 items-center gap-2 border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-xs font-semibold text-destructive sm:px-5"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{globalError}</span>
        </div>
      )}

      {successNotice && (
        <div
          role="status"
          aria-live="polite"
          className="flex shrink-0 items-center gap-2 border-b border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 sm:px-5"
        >
          <Check className="h-4 w-4 shrink-0" />
          <span>{successNotice}</span>
        </div>
      )}

      {/* Main Form Body (Stepper Rail + Active Canvas) */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        {/* Left Stepper Rail */}
        <AgentFormStepper
          currentStep={currentStep}
          onSelectStep={(step) => {
            if (step === currentStep) return;
            if (step < currentStep || validateStep(currentStep)) {
              goToStep(step);
            }
          }}
          config={config}
          dirty={dirty}
          hasSavedDraft={Boolean(saved)}
          isSaving={busy}
        />

        {/* Right Active Step Canvas */}
        <div
          ref={canvasRef}
          className="agent-canvas-surface min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-4 pb-6 sm:p-6 sm:pb-8"
        >
          <div className="mx-auto w-full max-w-4xl">
            <fieldset disabled={busy || isReadOnly} className="m-0 min-w-0 border-0 bg-transparent p-0 shadow-none">
              {currentStep === 0 && (
                <StepIdentity
                  agentId={saved?.id}
                  config={config}
                  onChange={handleConfigChange}
                  errors={fieldErrors}
                />
              )}

              {currentStep === 1 && (
                <StepVoicePersona
                  config={config}
                  onChange={handleConfigChange}
                  errors={fieldErrors}
                />
              )}

              {currentStep === 2 && (
                <StepBehavior
                  config={config}
                  onChange={handleConfigChange}
                  errors={fieldErrors}
                />
              )}

              {currentStep === 3 && (
                <StepKnowledgeTools
                  config={config}
                  onChange={handleConfigChange}
                  errors={fieldErrors}
                  onUploadDocument={handleUploadDocument}
                  onRemoveDocument={handleRemoveDocument}
                  isUploading={isUploading}
                />
              )}

              {currentStep === 4 && (
                <StepReview
                  config={config}
                  saved={saved}
                  dirty={dirty}
                  onNavigateStep={(step) => goToStep(step)}
                />
              )}
            </fieldset>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Action Bar */}
      <footer className="agent-footer-surface flex shrink-0 flex-wrap items-center justify-between gap-1 border-t px-2.5 py-2.5 sm:flex-nowrap sm:gap-2 sm:px-5 sm:py-3">
        {/* Left: Discard / Close */}
        <div className="flex items-center gap-1 sm:gap-2">
          {saved && onDelete && !isReadOnly && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => onDelete(saved)}
              disabled={busy}
              className="h-10 gap-1.5 whitespace-nowrap px-2.5 text-xs md:h-9 sm:px-3 sm:text-[13px]"
              aria-label="Archive agent"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Archive</span>
            </Button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              if (!dirty || window.confirm("Discard unsaved changes?")) {
                onClose?.({ refresh: Boolean(saved) });
              }
            }}
            disabled={busy}
            className="h-10 whitespace-nowrap px-1.5 text-xs font-medium text-muted-foreground hover:text-foreground md:h-9 sm:px-3 sm:text-[13px]"
          >
            Cancel
          </Button>
        </div>

        {/* Right: Step Navigation & Commit Actions */}
        <div className="ml-auto flex items-center justify-end gap-1 sm:gap-2">
          {currentStep > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePrevStep}
              disabled={busy}
              className="h-10 gap-1 whitespace-nowrap !border-[hsl(var(--agent-field-border))] !bg-[hsl(var(--agent-card))] px-2 text-xs font-medium !text-foreground hover:!bg-[hsl(var(--agent-card-hover))] md:h-9 sm:gap-1.5 sm:px-3 sm:text-[13px]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </Button>
          )}

          {/* Save Draft */}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void handleSave(false)}
            disabled={busy || isReadOnly}
            loading={busy}
            className="h-10 gap-1 whitespace-nowrap !border-[hsl(var(--agent-field-border))] !bg-[hsl(var(--agent-card))] px-2 text-xs font-medium !text-foreground hover:!bg-[hsl(var(--agent-card-hover))] md:h-9 sm:px-3 sm:text-[13px]"
          >
            <Save className="h-3.5 w-3.5" />
            Save Draft
          </Button>

          {currentStep < FORM_STEPS.length - 1 ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleNextStep}
              disabled={busy}
              className="h-10 gap-1 whitespace-nowrap px-2.5 text-xs font-semibold shadow-xs md:h-9 sm:gap-1.5 sm:px-3.5 sm:text-[13px]"
            >
              Next Step <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          ) : (
            can("agents.publish") && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => void handleSave(true)}
                disabled={busy}
                loading={busy}
                className="h-10 gap-1 whitespace-nowrap !bg-emerald-600 px-2.5 text-xs font-semibold !text-white shadow-xs hover:!bg-emerald-700 focus-visible:ring-emerald-500/40 md:h-9 sm:px-3.5 sm:text-[13px]"
              >
                <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                Publish Agent
              </Button>
            )
          )}
        </div>
      </footer>
    </div>
  );
}
