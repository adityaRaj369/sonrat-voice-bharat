"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  Globe2,
  HeartPulse,
  KeyRound,
  MessageCircle,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
  Zap,
} from "lucide-react";
import { agentsApi } from "@/services/api/agents";
import { whatsappApi } from "@/services/api/whatsapp";
import { friendlyApiError } from "@/services/api/http";
import { CustomSelect, useToast } from "@/components/ui";
import { WhatsAppIcon } from "@/components/ui/WhatsAppIcon";

const inputClass =
  "w-full rounded-xl border border-border/80 bg-background px-3.5 py-2.5 text-xs text-foreground placeholder:text-muted-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15";
const labelClass = "block text-xs font-semibold text-foreground mb-1";

// Clean phone formatting
function formatPhone(phone: string | null | undefined): string {
  if (!phone) return "—";
  const cleaned = phone.replace(/\D/g, "");
  if (cleaned.length === 12 && cleaned.startsWith("91")) {
    return `+91 ${cleaned.slice(2, 7)} ${cleaned.slice(7)}`;
  }
  if (cleaned.length === 11 && cleaned.startsWith("1")) {
    return `+1 (${cleaned.slice(1, 4)}) ${cleaned.slice(4, 7)}-${cleaned.slice(7)}`;
  }
  if (cleaned.length === 10) {
    return `+91 ${cleaned.slice(0, 5)} ${cleaned.slice(5)}`;
  }
  return phone.startsWith("+") ? phone : `+${phone}`;
}

export default function WhatsAppPage() {
  const client = useQueryClient();
  const { toast } = useToast();

  const connection = useQuery({
    queryKey: ["whatsapp", "connection"],
    queryFn: whatsappApi.connection,
    retry: false,
  });

  const templates = useQuery({
    queryKey: ["whatsapp", "templates"],
    queryFn: whatsappApi.templates,
    retry: false,
    enabled: Boolean(connection.data?.connection),
  });

  const agents = useQuery({
    queryKey: ["agents", "whatsapp-selector"],
    queryFn: () => agentsApi.list({ limit: 100 }),
    retry: false,
  });

  const [setup, setSetup] = useState({
    wabaId: "",
    phoneNumberId: "",
    accessToken: "",
    appSecret: "",
    displayPhoneNumber: "",
    agentId: "",
    orderTemplateName: "",
    ticketTemplateName: "",
    genericTemplateName: "",
  });

  const [optIn, setOptIn] = useState({
    phone: "",
    source: "",
  });

  const [verifyToken, setVerifyToken] = useState("");
  const [accessTokenDraft, setAccessTokenDraft] = useState("");
  const [tokenEditorOpen, setTokenEditorOpen] = useState(false);
  const [appSecretDraft, setAppSecretDraft] = useState("");
  const [appSecretEditorOpen, setAppSecretEditorOpen] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [showVerifyToken, setShowVerifyToken] = useState(false);

  const notify = (
    title: string,
    variant: "success" | "destructive" = "success",
  ) => toast({ title, variant });

  const connect = useMutation({
    mutationFn: () =>
      whatsappApi.connect({
        ...setup,
        displayPhoneNumber: setup.displayPhoneNumber || undefined,
        agentId: setup.agentId,
      }),
    onSuccess: (result) => {
      setVerifyToken(result.connection.webhookVerifyToken || "");
      setSetup((value) => ({ ...value, accessToken: "", appSecret: "" }));
      void client.invalidateQueries({ queryKey: ["whatsapp"] });
      notify("WhatsApp connected for this organization");
    },
    onError: (error) => notify(friendlyApiError(error), "destructive"),
  });

  const disconnect = useMutation({
    mutationFn: whatsappApi.disconnect,
    onSuccess: () => {
      setVerifyToken("");
      void client.invalidateQueries({ queryKey: ["whatsapp"] });
      notify("WhatsApp disconnected");
    },
    onError: (error) => notify(friendlyApiError(error), "destructive"),
  });

  const health = useMutation({
    mutationFn: whatsappApi.health,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["whatsapp"] });
      notify("Meta connection is healthy");
    },
    onError: (error) => notify(friendlyApiError(error), "destructive"),
  });

  const updateAccessToken = useMutation({
    mutationFn: () => whatsappApi.updateAccessToken(accessTokenDraft),
    onSuccess: () => {
      setAccessTokenDraft("");
      setTokenEditorOpen(false);
      void client.invalidateQueries({ queryKey: ["whatsapp"] });
      notify("Meta access token updated without disconnecting WhatsApp");
    },
    onError: (error) => notify(friendlyApiError(error), "destructive"),
  });

  const updateAppSecret = useMutation({
    mutationFn: () => whatsappApi.updateAppSecret(appSecretDraft),
    onSuccess: () => {
      setAppSecretDraft("");
      setAppSecretEditorOpen(false);
      void client.invalidateQueries({ queryKey: ["whatsapp"] });
      notify("Meta App Secret updated for this organization");
    },
    onError: (error) => notify(friendlyApiError(error), "destructive"),
  });

  const rotateWebhookToken = useMutation({
    mutationFn: whatsappApi.rotateWebhookToken,
    onSuccess: (result) => {
      setVerifyToken(result.webhookVerifyToken);
      setShowVerifyToken(true);
      setCopiedToken(false);
      notify("New organization webhook token generated");
    },
    onError: (error) => notify(friendlyApiError(error), "destructive"),
  });

  const updateSettings = useMutation({
    mutationFn: () =>
      whatsappApi.updateSettings({
        agentId: setup.agentId || undefined,
        orderTemplateName: setup.orderTemplateName || null,
        ticketTemplateName: setup.ticketTemplateName || null,
        genericTemplateName: setup.genericTemplateName || null,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["whatsapp"] });
      notify("WhatsApp messaging settings saved");
    },
    onError: (error) => notify(friendlyApiError(error), "destructive"),
  });

  const subscribe = useMutation({
    mutationFn: whatsappApi.subscribe,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["whatsapp"] });
      notify("Meta webhook subscription completed");
    },
    onError: (error) => notify(friendlyApiError(error), "destructive"),
  });

  const addOptIn = useMutation({
    mutationFn: () =>
      whatsappApi.optIn({
        phone: optIn.phone,
        source: optIn.source.trim() || "Dashboard consent",
      }),
    onSuccess: () => {
      setOptIn({ phone: "", source: "" });
      notify("Customer opt-in recorded");
    },
    onError: (error) => notify(friendlyApiError(error), "destructive"),
  });

  const connected = connection.data?.connection;
  useEffect(() => {
    if (!connected) return;
    setSetup((current) => ({
      ...current,
      agentId: connected.agentId ?? "",
      orderTemplateName: connected.orderTemplateName ?? "",
      ticketTemplateName: connected.ticketTemplateName ?? "",
      genericTemplateName: connected.genericTemplateName ?? "",
    }));
  }, [connected]);

  const publishedAgents = useMemo(
    () =>
      (agents.data?.items ?? []).filter(
        (agent) => agent.status === "PUBLISHED",
      ),
    [agents.data?.items],
  );
  const approvedTemplates = useMemo(
    () =>
      (templates.data?.items ?? []).filter(
        (template) => template.status === "APPROVED",
      ),
    [templates.data?.items],
  );
  const isLocalWebhook = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(
    connected?.webhookUrl || "",
  );
  const hasMessagingChanges = Boolean(
    connected &&
    (setup.agentId !== (connected.agentId ?? "") ||
      setup.orderTemplateName !== (connected.orderTemplateName ?? "") ||
      setup.ticketTemplateName !== (connected.ticketTemplateName ?? "") ||
      setup.genericTemplateName !== (connected.genericTemplateName ?? "")),
  );

  return (
    <div className="h-full min-h-0 overflow-y-auto overscroll-contain bg-background px-4 py-4 text-foreground sm:px-6">
      <main className="mx-auto w-full max-w-7xl space-y-4 pb-8">
        {/* Clean Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
          <div className="flex items-center gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
              <WhatsAppIcon size={20} />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-foreground">
                WhatsApp Settings
              </h1>
              <p className="text-xs text-muted-foreground">
                Configure Meta Cloud API connection, AI routing, and templates
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/whatsapp/inbox"
              className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2 text-xs font-semibold text-primary hover:bg-primary/20 transition cursor-pointer"
            >
              <MessageSquare size={14} />
              <span>Open Customer Inbox</span>
            </Link>
            <button
              type="button"
              onClick={() => {
                void connection.refetch();
                void templates.refetch();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border/70 bg-card/70 px-3 py-2 text-xs font-semibold text-muted-foreground transition hover:bg-accent hover:text-foreground cursor-pointer"
            >
              <RefreshCw
                size={13}
                className={
                  connection.isFetching ? "animate-spin text-primary" : ""
                }
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Top Grid: Connection & Messaging Settings */}
        <div className="grid items-start gap-4 lg:grid-cols-[0.95fr_1.05fr]">
          {/* Card 1: Meta Cloud API Connection */}
          <section className="space-y-3.5 rounded-2xl border border-border/70 bg-card/80 p-4 shadow-2xs">
            <div className="flex items-center justify-between gap-3 border-b border-border/60 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                  <KeyRound size={16} />
                </div>
                <h2 className="text-sm font-semibold text-foreground">
                  Meta Cloud API
                </h2>
              </div>

              {connected ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Connected
                </span>
              ) : (
                <span className="rounded-full bg-amber-500/10 border border-amber-500/20 px-2.5 py-0.5 text-xs font-semibold text-amber-400">
                  Not Connected
                </span>
              )}
            </div>

            {connected ? (
              <div className="space-y-3">
                {/* Connection Specs */}
                <div className="grid overflow-hidden rounded-xl border border-border/60 bg-background/50 grid-cols-2 divide-x divide-border/60">
                  <div className="p-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Phone Number
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-foreground">
                      {formatPhone(
                        connected.displayPhoneNumber || connected.phoneNumberId,
                      )}
                    </p>
                  </div>

                  <div className="p-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Webhook Status
                    </p>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          connected.subscriptionStatus === "subscribed"
                            ? "bg-emerald-400"
                            : isLocalWebhook
                              ? "bg-amber-400"
                              : "bg-muted-foreground"
                        }`}
                      />
                      <span className="text-xs font-semibold text-foreground">
                        {connected.subscriptionStatus === "subscribed"
                          ? "Subscribed"
                          : isLocalWebhook
                            ? "Localhost"
                            : "Pending Setup"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Webhook URL */}
                <div className="space-y-1.5 rounded-xl border border-border/60 bg-background/50 p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Webhook Endpoint
                    </span>
                    <Globe2 size={13} className="text-muted-foreground" />
                  </div>
                  <div className="flex min-w-0 items-stretch overflow-hidden rounded-lg border border-border/60 bg-card">
                    <code className="min-w-0 flex-1 truncate p-2 text-[11px] text-foreground font-mono">
                      {connected.webhookUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(
                          connected.webhookUrl || "",
                        );
                        setCopiedWebhook(true);
                        setTimeout(() => setCopiedWebhook(false), 2000);
                      }}
                      className="inline-flex shrink-0 items-center gap-1 border-l border-border/60 px-2.5 text-[11px] font-semibold text-primary transition hover:bg-primary/10 cursor-pointer"
                    >
                      <Copy size={11} />
                      <span>{copiedWebhook ? "Copied!" : "Copy"}</span>
                    </button>
                  </div>
                  {isLocalWebhook && (
                    <div className="flex items-center gap-1.5 text-[11px] text-amber-400/90 pt-0.5">
                      <AlertTriangle
                        size={12}
                        className="shrink-0 text-amber-400"
                      />
                      <span>
                        Local URL: Use a public HTTPS URL (e.g. ngrok) for live
                        Meta events.
                      </span>
                    </div>
                  )}
                </div>

                {/* Organization Verify Token */}
                {connected && (
                  <div className="rounded-xl border border-primary/30 bg-primary/5 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                        Verify Token
                      </span>
                      <div className="flex items-center gap-2">
                        {verifyToken && (
                          <button
                            type="button"
                            onClick={() =>
                              setShowVerifyToken((value) => !value)
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                          >
                            {showVerifyToken ? (
                              <EyeOff size={11} />
                            ) : (
                              <Eye size={11} />
                            )}
                            <span>{showVerifyToken ? "Hide" : "Show"}</span>
                          </button>
                        )}
                        {verifyToken && (
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(verifyToken);
                              setCopiedToken(true);
                              setTimeout(() => setCopiedToken(false), 2000);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                          >
                            <Copy size={11} />
                            <span>{copiedToken ? "Copied!" : "Copy"}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => rotateWebhookToken.mutate()}
                          disabled={rotateWebhookToken.isPending}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline disabled:opacity-50 cursor-pointer"
                        >
                          <KeyRound size={11} />
                          <span>
                            {rotateWebhookToken.isPending
                              ? "Generating…"
                              : verifyToken
                                ? "Rotate"
                                : "Generate"}
                          </span>
                        </button>
                      </div>
                    </div>
                    <code className="block truncate text-[11px] text-foreground font-mono bg-card px-2 py-1.5 rounded-lg border border-border/50">
                      {verifyToken
                        ? showVerifyToken
                          ? verifyToken
                          : "•".repeat(Math.min(verifyToken.length, 24))
                        : "Generate a token to verify this organization in Meta"}
                    </code>
                    <p className="text-[10px] text-muted-foreground">
                      Generate this organization’s token, then paste it into the
                      Meta App webhook Verify Token field. This endpoint is only
                      for Meta WhatsApp Cloud API—never enter it in VoiceLink.
                    </p>
                  </div>
                )}

                {/* Action Controls */}
                <div className="flex flex-wrap items-center gap-2 border-t border-border/50 pt-2.5">
                  <button
                    type="button"
                    onClick={() => health.mutate()}
                    disabled={health.isPending}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border/80 bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent transition cursor-pointer"
                  >
                    <HeartPulse size={13} className="text-emerald-400" />
                    <span>{health.isPending ? "Testing…" : "Test Health"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTokenEditorOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border/80 bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent transition cursor-pointer"
                  >
                    <KeyRound size={13} className="text-primary" />
                    <span>{tokenEditorOpen ? "Close" : "Update Token"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAppSecretEditorOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border/80 bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent transition cursor-pointer"
                  >
                    <ShieldCheck size={13} className="text-primary" />
                    <span>
                      {appSecretEditorOpen
                        ? "Close Secret"
                        : connected.hasAppSecret
                          ? "Update App Secret"
                          : "Add App Secret"}
                    </span>
                  </button>

                  {connected.subscriptionStatus !== "subscribed" &&
                    !isLocalWebhook && (
                      <button
                        type="button"
                        onClick={() => subscribe.mutate()}
                        disabled={subscribe.isPending}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 transition cursor-pointer"
                      >
                        <span>
                          {subscribe.isPending ? "Subscribing…" : "Subscribe"}
                        </span>
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() => {
                      if (
                        confirm(
                          "Are you sure you want to disconnect this WhatsApp number?",
                        )
                      ) {
                        disconnect.mutate();
                      }
                    }}
                    disabled={disconnect.isPending}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-destructive/30 bg-destructive/5 px-2.5 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/15 transition cursor-pointer ml-auto"
                  >
                    <Trash2 size={13} />
                    <span>Disconnect</span>
                  </button>
                </div>

                {/* Token Update Drawer */}
                {tokenEditorOpen && (
                  <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-2.5">
                    <p className="text-xs font-semibold text-foreground">
                      Update Meta Permanent Access Token
                    </p>
                    <input
                      type="password"
                      value={accessTokenDraft}
                      onChange={(e) => setAccessTokenDraft(e.target.value)}
                      placeholder="Paste EAAB... token"
                      className={inputClass}
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setTokenEditorOpen(false)}
                        className="rounded-xl border border-border/80 px-3 py-1 text-xs font-semibold text-foreground hover:bg-accent"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={
                          !accessTokenDraft.trim() ||
                          updateAccessToken.isPending
                        }
                        onClick={() => updateAccessToken.mutate()}
                        className="rounded-xl bg-primary px-3.5 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
                      >
                        {updateAccessToken.isPending
                          ? "Updating…"
                          : "Save Token"}
                      </button>
                    </div>
                  </div>
                )}

                {appSecretEditorOpen && (
                  <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-2.5">
                    <p className="text-xs font-semibold text-foreground">
                      Organization Meta App Secret
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Paste the App Secret from this organization’s Meta App. It
                      is encrypted and never displayed after saving.
                    </p>
                    <input
                      type="password"
                      value={appSecretDraft}
                      onChange={(e) => setAppSecretDraft(e.target.value)}
                      placeholder="Meta App Secret"
                      className={inputClass}
                      autoComplete="new-password"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setAppSecretEditorOpen(false)}
                        className="rounded-xl border border-border/80 px-3 py-1 text-xs font-semibold text-foreground hover:bg-accent"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={
                          appSecretDraft.trim().length < 16 ||
                          updateAppSecret.isPending
                        }
                        onClick={() => updateAppSecret.mutate()}
                        className="rounded-xl bg-primary px-3.5 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
                      >
                        {updateAppSecret.isPending
                          ? "Saving…"
                          : "Save App Secret"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Connect WhatsApp Onboarding Form */
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  connect.mutate();
                }}
                className="space-y-3 pt-1"
              >
                <div>
                  <label className={labelClass}>Phone Number ID *</label>
                  <input
                    required
                    value={setup.phoneNumberId}
                    onChange={(e) =>
                      setSetup({ ...setup, phoneNumberId: e.target.value })
                    }
                    placeholder="e.g. 104928374619283"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>
                    Permanent Meta Access Token *
                  </label>
                  <input
                    required
                    type="password"
                    value={setup.accessToken}
                    onChange={(e) =>
                      setSetup({ ...setup, accessToken: e.target.value })
                    }
                    placeholder="System user permanent access token"
                    className={inputClass}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>
                      WhatsApp Business Account ID *
                    </label>
                    <input
                      required
                      value={setup.wabaId}
                      onChange={(e) =>
                        setSetup({ ...setup, wabaId: e.target.value })
                      }
                      placeholder="WhatsApp Business Account ID"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>
                      Display Phone Number (Optional)
                    </label>
                    <input
                      value={setup.displayPhoneNumber}
                      onChange={(e) =>
                        setSetup({
                          ...setup,
                          displayPhoneNumber: e.target.value,
                        })
                      }
                      placeholder="+1 (555) 649-0661"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <label className={labelClass}>Meta App Secret *</label>
                  <input
                    required
                    type="password"
                    autoComplete="new-password"
                    value={setup.appSecret}
                    onChange={(e) =>
                      setSetup({ ...setup, appSecret: e.target.value })
                    }
                    placeholder="App Dashboard → App settings → Basic → App secret"
                    className={inputClass}
                  />
                  <p className="mt-1 text-[10px] text-muted-foreground">
                    Used only to verify Meta’s X-Hub-Signature-256 webhook
                    signature. It is encrypted and never displayed again.
                  </p>
                </div>

                <div>
                  <label className={labelClass}>
                    Published WhatsApp Agent *
                  </label>
                  <CustomSelect
                    value={setup.agentId}
                    onChange={(value) => setSetup({ ...setup, agentId: value })}
                    options={publishedAgents.map((agent) => ({
                      value: agent.id,
                      label: agent.name,
                      description: agent.description || "Published AI agent",
                    }))}
                    placeholder={
                      publishedAgents.length
                        ? "Select the agent for this number"
                        : "Publish an AI agent first"
                    }
                  />
                  <p className="mt-1 text-[10px] text-muted-foreground">
                    Incoming messages from this company-owned number are routed
                    only to this organization and its selected agent.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={
                    !setup.phoneNumberId.trim() ||
                    !setup.wabaId.trim() ||
                    !setup.accessToken.trim() ||
                    setup.appSecret.trim().length < 16 ||
                    !setup.agentId ||
                    connect.isPending
                  }
                  className="w-full rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-40 transition cursor-pointer"
                >
                  {connect.isPending
                    ? "Connecting…"
                    : "Connect WhatsApp Account"}
                </button>
              </form>
            )}
          </section>

          {/* Card 2: Automated Messaging & Agent Routing */}
          <section className="space-y-3.5 rounded-2xl border border-border/70 bg-card/80 p-4 shadow-2xs">
            <div className="flex items-center justify-between gap-3 border-b border-border/60 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary/15 text-primary border border-primary/25">
                  <Bot size={16} />
                </div>
                <h2 className="text-sm font-semibold text-foreground">
                  AI Routing & Templates
                </h2>
              </div>

              {connected && (
                <div>
                  {hasMessagingChanges ? (
                    <button
                      type="button"
                      disabled={updateSettings.isPending}
                      onClick={() => updateSettings.mutate()}
                      className="rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 transition cursor-pointer"
                    >
                      {updateSettings.isPending ? "Saving…" : "Save Changes"}
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground/80">
                      <Check size={13} className="text-emerald-400" />
                      Saved
                    </span>
                  )}
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateSettings.mutate();
              }}
              className="space-y-3.5"
            >
              <div>
                <label className={labelClass}>Inbound AI Agent</label>
                <CustomSelect
                  value={setup.agentId}
                  onChange={(val) => setSetup({ ...setup, agentId: val })}
                  options={[
                    ...publishedAgents.map((agent) => ({
                      value: agent.id,
                      label: agent.name,
                      description: agent.description || "Published Voice Agent",
                    })),
                  ]}
                  placeholder="Select an agent..."
                />
                <p className="mt-1 text-[10px] text-muted-foreground">
                  A published agent is mandatory. It can access only this
                  organization&apos;s conversations, products, orders, and
                  tickets.
                </p>
              </div>

              <div className="space-y-2 border-t border-border/50 pt-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Default Event Templates
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className={labelClass}>Order Updates</label>
                    <CustomSelect
                      value={setup.orderTemplateName}
                      onChange={(value) =>
                        setSetup({ ...setup, orderTemplateName: value })
                      }
                      options={[
                        { value: "", label: "None" },
                        ...approvedTemplates.map((template) => ({
                          value: template.name,
                          label: template.name,
                          description: `${template.language} · ${template.category}`,
                        })),
                      ]}
                      placeholder="Select template"
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Support Tickets</label>
                    <CustomSelect
                      value={setup.ticketTemplateName}
                      onChange={(value) =>
                        setSetup({ ...setup, ticketTemplateName: value })
                      }
                      options={[
                        { value: "", label: "None" },
                        ...approvedTemplates.map((template) => ({
                          value: template.name,
                          label: template.name,
                          description: `${template.language} · ${template.category}`,
                        })),
                      ]}
                      placeholder="Select template"
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Re-engagement</label>
                    <CustomSelect
                      value={setup.genericTemplateName}
                      onChange={(value) =>
                        setSetup({ ...setup, genericTemplateName: value })
                      }
                      options={[
                        { value: "", label: "None" },
                        ...approvedTemplates.map((template) => ({
                          value: template.name,
                          label: template.name,
                          description: `${template.language} · ${template.category}`,
                        })),
                      ]}
                      placeholder="Select template"
                    />
                  </div>
                </div>
              </div>
            </form>
          </section>
        </div>

        {/* Card 3: Customer Consent & Opt-In */}
        <section className="rounded-2xl border border-border/70 bg-card/80 p-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary/15 text-primary border border-primary/25">
                <ShieldCheck size={16} />
              </div>
              <h2 className="text-sm font-semibold text-foreground">
                Customer Consent & Opt-In
              </h2>
            </div>
            <span className="text-[11px] text-muted-foreground">
              Required by Meta prior to proactive outreach
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              addOptIn.mutate();
            }}
            className="pt-3"
          >
            <div className="grid gap-3 sm:grid-cols-[1.2fr_1.5fr_auto] sm:items-end">
              <div>
                <label className={labelClass}>Customer Phone</label>
                <input
                  required
                  value={optIn.phone}
                  onChange={(e) =>
                    setOptIn({ ...optIn, phone: e.target.value })
                  }
                  placeholder="+1 555 000 0000 or +91 98765 43210"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Consent Source</label>
                <input
                  value={optIn.source}
                  onChange={(e) =>
                    setOptIn({ ...optIn, source: e.target.value })
                  }
                  placeholder="e.g. Website checkout, support call"
                  className={inputClass}
                />
              </div>

              <div>
                <button
                  type="submit"
                  disabled={
                    !connected || !optIn.phone.trim() || addOptIn.isPending
                  }
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-40 transition cursor-pointer"
                >
                  <Plus size={14} />
                  <span>
                    {addOptIn.isPending ? "Recording…" : "Record Opt-In"}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </section>
      </main>
    </div>
  );
}
