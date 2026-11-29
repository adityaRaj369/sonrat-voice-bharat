"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, Database, Loader2, Save, ShieldCheck } from "lucide-react";
import { settingsApi, type EnvironmentInfo } from "@/services/api/settings";
import type { OrganizationSettings } from "@/lib/types";
import { friendlyApiError } from "@/services/api/http";

export default function OrganizationGovernance({ canWrite }: { canWrite: boolean }) {
  const [settings, setSettings] = useState<OrganizationSettings | null>(null);
  const [environment, setEnvironment] = useState<EnvironmentInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [organization, runtime] = await Promise.all([
        settingsApi.getOrganization(),
        settingsApi.getEnvironment(),
      ]);
      setSettings(organization);
      setEnvironment(runtime);
    } catch (cause) {
      setError(friendlyApiError(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => void load(), [load]);

  const save = async () => {
    if (!settings || !canWrite) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const updated = await settingsApi.updateOrganization({
        name: settings.name.trim(),
      });
      setSettings(updated);
      setMessage("Organization name updated and recorded in the audit log.");
    } catch (cause) {
      setError(friendlyApiError(cause));
    } finally {
      setSaving(false);
    }
  };

  if (loading)
    return <div role="status" className="flex items-center gap-2 p-8 text-sm text-muted-foreground"><Loader2 className="animate-spin" size={16} /> Loading organization governance…</div>;

  if (!settings)
    return <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-700">{error || "Organization settings are unavailable."}</div>;

  return (
    <section aria-labelledby="organization-governance-title" className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-primary/10 p-2.5 text-primary"><Building2 size={20} /></div>
            <div>
              <h2 id="organization-governance-title" className="text-base font-semibold text-foreground">Organization governance</h2>
              <p className="mt-1 text-sm text-muted-foreground">View organization configuration. Only the organization name can be changed here.</p>
            </div>
          </div>
          <button type="button" onClick={save} disabled={!canWrite || saving} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            {saving ? <Loader2 className="animate-spin" size={15} /> : <Save size={15} />} Save changes
          </button>
        </div>

        {error ? <p role="alert" className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-700">{error}</p> : null}
        {message ? <p role="status" className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700">{message}</p> : null}

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <label className="text-sm font-medium text-foreground">Organization name
            <input value={settings.name} disabled={!canWrite} onChange={(event) => setSettings((value) => value ? { ...value, name: event.target.value } : value)} className="mt-1.5 h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary/40" />
          </label>
          <label className="text-sm font-medium text-foreground">Organization slug
            <input value={settings.slug} disabled className="mt-1.5 h-11 w-full rounded-lg border border-border bg-muted px-3 text-sm text-muted-foreground" />
          </label>
          <label className="text-sm font-medium text-foreground">Timezone
            <input value={settings.timezone} disabled className="mt-1.5 h-11 w-full rounded-lg border border-border bg-muted px-3 text-sm text-muted-foreground" />
          </label>
          <label className="text-sm font-medium text-foreground">Data retention (days)
            <input type="number" value={settings.retentionDays} disabled className="mt-1.5 h-11 w-full rounded-lg border border-border bg-muted px-3 text-sm text-muted-foreground" />
          </label>
          <label className="text-sm font-medium text-foreground">Requested concurrent-call limit
            <input type="number" value={settings.maxConcurrentCalls} disabled className="mt-1.5 h-11 w-full rounded-lg border border-border bg-muted px-3 text-sm text-muted-foreground" />
            <span className="mt-1 block text-xs font-normal text-muted-foreground">Actual calls remain capped by verified provider channels.</span>
          </label>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center gap-2"><ShieldCheck size={18} className="text-emerald-600" /><h3 className="font-semibold">Runtime safeguards</h3></div>
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Environment</dt><dd className="font-medium">{environment?.nodeEnv ?? "—"}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">AI provider</dt><dd className="font-medium">{environment?.aiProvider ?? "—"}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Telephony</dt><dd className="font-medium">{environment?.telephonyProvider ?? "—"}</dd></div>
          </dl>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center gap-2"><Database size={18} className="text-primary" /><h3 className="font-semibold">Retention policy</h3></div>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">Retention changes are audited. Deletion execution should run through the platform retention worker; this screen controls the organization policy only.</p>
        </div>
      </div>

    </section>
  );
}
