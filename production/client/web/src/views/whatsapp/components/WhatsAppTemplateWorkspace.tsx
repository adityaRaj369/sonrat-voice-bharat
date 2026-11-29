"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Eye,
  ExternalLink,
  FilePlus2,
  Library,
  RefreshCw,
  Search,
} from "lucide-react";
import type { WhatsAppTemplate } from "@/services/api/whatsapp";
import { CustomSelect } from "@/components/ui";

type TemplateRequest = {
  name: string;
  language: string;
  category: "UTILITY" | "MARKETING" | "AUTHENTICATION";
  body: string;
  variables?: string[];
};

type TemplateTab = "preview" | "request" | "library";

type Props = {
  connected: boolean;
  templates: WhatsAppTemplate[];
  loading?: boolean;
  syncing?: boolean;
  saving?: boolean;
  onSync: () => void;
  onCreate: (request: TemplateRequest) => Promise<unknown>;
};

const inputClass =
  "w-full rounded-xl border border-border/80 bg-background px-3.5 py-2.5 text-xs text-foreground placeholder:text-muted-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15";
const labelClass = "mb-1 block text-xs font-semibold text-foreground";

function templateVariableNames(body: string): string[] {
  const named = Array.from(
    body.matchAll(/\{\{([a-z][a-z0-9_]*)\}\}/gi),
    (match) => match[1]!.toLowerCase(),
  );
  if (named.length) return Array.from(new Set(named));
  let highestPosition = 0;
  for (const match of body.matchAll(/\{\{(\d+)\}\}/g)) {
    highestPosition = Math.max(highestPosition, Number(match[1]));
  }
  return Array.from({ length: highestPosition }, (_, index) =>
    String(index + 1),
  );
}

function variableLabel(name: string): string {
  if (name === "customer_name") return "Customer name (automatic)";
  return name.replace(/_/g, " ").replace(/^./, (value) => value.toUpperCase());
}

function renderTemplate(body: string, values: string[]): React.ReactNode[] {
  const names = templateVariableNames(body);
  const parts = body.split(/(\{\{(?:\d+|[a-z][a-z0-9_]*)\}\})/gi);
  return parts.map((part, index) => {
    const match = part.match(/^\{\{(\d+|[a-z][a-z0-9_]*)\}\}$/i);
    if (!match)
      return <React.Fragment key={`${part}-${index}`}>{part}</React.Fragment>;
    const position = names.indexOf(match[1]!.toLowerCase());
    const value = values[position]?.trim();
    return (
      <React.Fragment key={`${part}-${index}`}>{value || part}</React.Fragment>
    );
  });
}

function statusClass(status: string) {
  if (status === "APPROVED")
    return "border-emerald-500/25 bg-emerald-500/10 text-emerald-400";
  if (status === "REJECTED")
    return "border-destructive/25 bg-destructive/10 text-destructive";
  return "border-amber-500/25 bg-amber-500/10 text-amber-400";
}

function formatPreviewTime(value: Date): string {
  return value.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function previewActionLabel(name: string, body: string): string {
  const context = `${name} ${body}`.toLowerCase();
  if (/(ticket|support|complaint|resolution)/.test(context))
    return "View ticket";
  if (/(order|delivery|shipment|purchase)/.test(context)) return "View order";
  if (/(invoice|payment|receipt)/.test(context)) return "View invoice";
  if (/(appointment|clinic|doctor|booking)/.test(context))
    return "View appointment";
  if (/(verify|authentication|otp|code)/.test(context)) return "Verify now";
  return "View details";
}

function TemplatePreviewCard({
  title,
  templateName,
  body,
  values,
  previewTime,
  emptyText,
}: {
  title: string;
  templateName: string;
  body: string;
  values: string[];
  previewTime: Date;
  emptyText: string;
}) {
  const time = formatPreviewTime(previewTime);
  const actionLabel = previewActionLabel(templateName, body);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 bg-white px-5 py-4">
        <h3 className="text-base font-bold text-slate-950">{title}</h3>
      </div>
      <div
        className="flex min-h-72 items-center p-5 sm:p-6"
        style={{
          backgroundColor: "#efeae2",
          backgroundImage:
            "radial-gradient(circle at 12px 12px, rgba(125,112,96,.08) 1.5px, transparent 1.6px), radial-gradient(circle at 34px 30px, rgba(125,112,96,.06) 2px, transparent 2.1px)",
          backgroundSize: "44px 44px",
        }}
      >
        <div className="relative w-full rounded-lg rounded-tl-sm bg-white text-slate-950 shadow-sm before:absolute before:-left-2 before:top-0 before:h-4 before:w-4 before:bg-white before:[clip-path:polygon(100%_0,100%_100%,0_0)]">
          <div className="px-4 pb-2 pt-3 text-[13px] leading-[1.5]">
            <p className="whitespace-pre-wrap break-words">
              {body ? renderTemplate(body, values) : emptyText}
            </p>
            <div
              className="mt-1 text-right text-[10px] leading-none text-slate-500"
              aria-label={`Preview time ${time}`}
            >
              {time}
            </div>
          </div>
          <div className="border-t border-slate-200 px-3 py-3">
            <div className="flex items-center justify-center gap-2 text-[13px] font-medium text-emerald-600">
              <ExternalLink size={15} aria-hidden="true" />
              <span>{actionLabel}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const tabs: Array<{ id: TemplateTab; label: string; icon: typeof Eye }> = [
  { id: "preview", label: "Template Preview", icon: Eye },
  { id: "request", label: "New Request", icon: FilePlus2 },
  { id: "library", label: "Template Library", icon: Library },
];

export default function WhatsAppTemplateWorkspace({
  connected,
  templates,
  loading = false,
  syncing = false,
  saving = false,
  onSync,
  onCreate,
}: Props) {
  const [activeTab, setActiveTab] = useState<TemplateTab>("preview");
  const [selectedId, setSelectedId] = useState("");
  const [previewTime, setPreviewTime] = useState(() => new Date());
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [previewValues, setPreviewValues] = useState<string[]>([
    "Aarav",
    "confirmed",
    "https://app.sonrat.com/share/example",
  ]);
  const [request, setRequest] = useState<TemplateRequest>({
    name: "",
    language: "en_US",
    category: "UTILITY",
    body: "",
    variables: [],
  });

  const selected = useMemo(
    () =>
      templates.find((item) => item.id === selectedId) ?? templates[0] ?? null,
    [selectedId, templates],
  );
  const selectedVariables = templateVariableNames(selected?.body ?? "");
  const requestVariables = templateVariableNames(request.body);
  const approvedCount = templates.filter(
    (item) => item.status === "APPROVED",
  ).length;
  const filteredTemplates = useMemo(() => {
    const query = search.trim().toLowerCase();
    return templates.filter((item) => {
      const matchesStatus =
        statusFilter === "ALL" || item.status === statusFilter;
      const matchesSearch =
        !query ||
        item.name.toLowerCase().includes(query) ||
        item.body.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [search, statusFilter, templates]);

  useEffect(() => {
    const updateTime = () => setPreviewTime(new Date());
    updateTime();
    const timer = window.setInterval(updateTime, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const updatePreviewValue = (index: number, value: string) => {
    setPreviewValues((current) => {
      const next = [...current];
      next[index] = value;
      return next;
    });
  };

  const openPreview = (item: WhatsAppTemplate) => {
    setSelectedId(item.id);
    setActiveTab("preview");
  };

  const submitRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await onCreate({ ...request, variables: requestVariables });
      setRequest({
        name: "",
        language: "en_US",
        category: "UTILITY",
        body: "",
        variables: [],
      });
      setActiveTab("library");
    } catch {
      // The parent mutation displays the API error and the form remains intact.
    }
  };

  return (
    <section className="rounded-2xl border border-border/70 bg-card p-5 shadow-2xs lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-4">
        <div className="flex items-center gap-3">
          <div className="grid h-8 w-8 place-items-center rounded-lg border border-emerald-500/25 bg-emerald-500/15 text-emerald-400">
            <Library size={16} />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              WhatsApp Template Workspace
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Preview messages, prepare Meta requests, and manage synchronized
              templates.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[11px]">
          <span className="rounded-full border border-border bg-background px-2.5 py-1 text-muted-foreground">
            {templates.length} total
          </span>
          <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 font-semibold text-emerald-400">
            {approvedCount} approved
          </span>
        </div>
      </div>

      <nav
        aria-label="WhatsApp template sections"
        className="mt-4 flex flex-wrap gap-2"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition focus-ring ${
                active
                  ? "border-primary/45 bg-primary/10 text-primary"
                  : "border-border/70 bg-background/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon size={14} />
              {tab.label}
            </button>
          );
        })}
      </nav>

      {activeTab === "preview" && (
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-4">
            <div>
              <label className={labelClass}>Choose a template</label>
              <CustomSelect
                value={selected?.id ?? ""}
                onChange={setSelectedId}
                options={templates.map((item) => ({
                  value: item.id,
                  label: item.name,
                  description: `${item.status} · ${item.category} · ${item.language}`,
                }))}
                placeholder={
                  loading
                    ? "Loading templates…"
                    : "Select a synchronized template"
                }
              />
            </div>

            {selected ? (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-border/60 bg-background/50 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Status
                    </p>
                    <span
                      className={`mt-2 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusClass(selected.status)}`}
                    >
                      {selected.status}
                    </span>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-background/50 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Category
                    </p>
                    <p className="mt-2 text-xs font-semibold text-foreground">
                      {selected.category}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-background/50 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Language
                    </p>
                    <p className="mt-2 text-xs font-semibold text-foreground">
                      {selected.language}
                    </p>
                  </div>
                </div>

                {selectedVariables.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-foreground">
                      Preview values
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {selectedVariables.map((name, index) => (
                        <label key={name} className="space-y-1">
                          <span className="text-[11px] text-muted-foreground">
                            {variableLabel(name)} {`{{${name}}}`}
                          </span>
                          <input
                            value={previewValues[index] ?? ""}
                            onChange={(event) =>
                              updatePreviewValue(index, event.target.value)
                            }
                            placeholder={`Example value ${index + 1}`}
                            className={inputClass}
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                Sync or create a template to preview it here.
              </div>
            )}
          </div>

          <TemplatePreviewCard
            title="Your template"
            templateName={selected?.name ?? "template"}
            body={selected?.body ?? ""}
            values={previewValues}
            previewTime={previewTime}
            emptyText="Your template preview will appear here."
          />
        </div>
      )}

      {activeTab === "request" && (
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <form
            onSubmit={(event) => void submitRequest(event)}
            className="space-y-4"
          >
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-[11px] leading-relaxed text-amber-200">
              This saves a request draft in Sonrat. Submit the same template in
              Meta Business Manager for review, then use{" "}
              <strong>Sync from Meta</strong> after approval.
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Template name *</label>
                <input
                  required
                  value={request.name}
                  onChange={(event) =>
                    setRequest({
                      ...request,
                      name: event.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9_]/g, "_"),
                    })
                  }
                  placeholder="order_status_update"
                  className={`${inputClass} font-mono`}
                />
                <p className="mt-1 text-[10px] text-muted-foreground">
                  Lowercase letters, numbers, and underscores.
                </p>
              </div>
              <div>
                <label className={labelClass}>Language</label>
                <CustomSelect
                  value={request.language}
                  onChange={(language) => setRequest({ ...request, language })}
                  options={[
                    { value: "en_US", label: "English (US)" },
                    { value: "en_GB", label: "English (UK)" },
                    { value: "hi", label: "Hindi" },
                    { value: "es", label: "Spanish" },
                  ]}
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>Category</label>
              <CustomSelect
                value={request.category}
                onChange={(category) =>
                  setRequest({
                    ...request,
                    category: category as TemplateRequest["category"],
                  })
                }
                options={[
                  {
                    value: "UTILITY",
                    label: "Utility",
                    description: "Orders, tickets, account and service updates",
                  },
                  {
                    value: "MARKETING",
                    label: "Marketing",
                    description: "Offers, discovery and promotions",
                  },
                  {
                    value: "AUTHENTICATION",
                    label: "Authentication",
                    description: "Verification and one-time codes",
                  },
                ]}
              />
            </div>
            <div>
              <label className={labelClass}>Message body *</label>
              <textarea
                required
                rows={5}
                maxLength={1024}
                value={request.body}
                onChange={(event) =>
                  setRequest({ ...request, body: event.target.value })
                }
                placeholder={
                  "Hello {{customer_name}}, your order status is now {{status}}. View details: {{details_url}}"
                }
                className={inputClass}
              />
              <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
                <span>
                  {requestVariables.length} variable
                  {requestVariables.length === 1 ? "" : "s"} detected
                </span>
                <span>{request.body.length}/1024</span>
              </div>
            </div>
            {requestVariables.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-2">
                {requestVariables.map((name, index) => (
                  <label key={name} className="space-y-1">
                    <span className="text-[11px] font-medium text-foreground">
                      Example for {`{{${name}}}`}
                    </span>
                    <input
                      value={previewValues[index] ?? ""}
                      onChange={(event) =>
                        updatePreviewValue(index, event.target.value)
                      }
                      className={inputClass}
                    />
                  </label>
                ))}
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={
                  !connected ||
                  saving ||
                  !request.name.trim() ||
                  !request.body.trim()
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-40"
              >
                <FilePlus2 size={14} />
                {saving ? "Saving…" : "Save Request Draft"}
              </button>
            </div>
          </form>

          <TemplatePreviewCard
            title="Your template"
            templateName={request.name || request.category}
            body={request.body}
            values={previewValues}
            previewTime={previewTime}
            emptyText="Write the message body to preview it."
          />
        </div>
      )}

      {activeTab === "library" && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-56 flex-1">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name, body, or category"
                className={`${inputClass} pl-9`}
              />
            </label>
            <CustomSelect
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: "ALL", label: "All statuses" },
                { value: "APPROVED", label: "Approved" },
                { value: "PENDING", label: "Pending" },
                { value: "DRAFT", label: "Draft" },
                { value: "REJECTED", label: "Rejected" },
              ]}
            />
            <button
              type="button"
              onClick={onSync}
              disabled={!connected || syncing}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground transition hover:bg-accent disabled:opacity-40"
            >
              <RefreshCw size={13} className={syncing ? "animate-spin" : ""} />
              {syncing ? "Syncing…" : "Sync from Meta"}
            </button>
          </div>

          {!connected && (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
              Connect your WhatsApp account before synchronizing templates.
            </div>
          )}
          {connected && !loading && filteredTemplates.length === 0 && (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
              No templates match the selected filters.
            </div>
          )}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filteredTemplates.map((item) => (
              <article
                key={item.id}
                className="rounded-xl border border-border/60 bg-background/50 p-4 transition hover:border-primary/35"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate font-mono text-xs font-semibold text-foreground">
                      {item.name}
                    </h3>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {item.category} · {item.language}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusClass(item.status)}`}
                  >
                    {item.status}
                  </span>
                </div>
                <p className="mt-3 line-clamp-3 min-h-12 text-[11px] leading-relaxed text-muted-foreground">
                  {item.body || "No body returned by Meta."}
                </p>
                <div className="mt-3 flex items-center justify-between border-t border-border/50 pt-3">
                  <span className="text-[10px] text-muted-foreground">
                    {templateVariableNames(item.body).length} variables
                  </span>
                  <button
                    type="button"
                    onClick={() => openPreview(item)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                  >
                    <Eye size={12} /> Preview
                  </button>
                </div>
              </article>
            ))}
          </div>

          {approvedCount > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-[11px] text-emerald-300">
              <CheckCircle2 size={14} />
              Approved templates can be assigned to order, support, and generic
              automation above.
            </div>
          )}
        </div>
      )}
    </section>
  );
}
