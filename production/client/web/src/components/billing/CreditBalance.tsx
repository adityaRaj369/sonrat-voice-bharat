"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CreditCard, Crown, Loader2, PhoneCall, ShieldCheck, Sparkles, Wallet, Zap } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import Modal from "@/components/ui/Modal";
import { voiceLinkApi, type CreditCatalog } from "@/services/api/voicelink";

type CashfreeSdk = {
  subscriptionsCheckout: (input: { subsSessionId: string; redirectTarget: string }) => Promise<{ error?: { message?: string } }>;
  checkout: (input: { paymentSessionId: string; redirectTarget: string }) => Promise<{ error?: { message?: string } }>;
};
type Plan = CreditCatalog["plans"][number];
const copy: Record<string, { summary: string; icon: typeof Zap; glow: string }> = {
  LAUNCH: { summary: "Essential capacity for small teams getting started.", icon: Zap, glow: "from-sky-500/20" },
  GROWTH: { summary: "More conversations and channels for growing teams.", icon: Sparkles, glow: "from-violet-500/25" },
  BUSINESS: { summary: "Higher capacity for established customer operations.", icon: Crown, glow: "from-fuchsia-500/20" },
};

async function getCashfree(mode: "sandbox" | "production"): Promise<CashfreeSdk> {
  const browser = window as unknown as { Cashfree?: (input: { mode: "sandbox" | "production" }) => CashfreeSdk };
  if (!browser.Cashfree) await new Promise<void>((resolve, reject) => {
    const old = document.querySelector<HTMLScriptElement>('script[src="https://sdk.cashfree.com/js/v3/cashfree.js"]');
    if (old) {
      old.addEventListener("load", () => resolve(), { once: true });
      old.addEventListener("error", () => reject(new Error("Cashfree could not be loaded")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Cashfree could not be loaded"));
    document.body.appendChild(script);
  });
  if (!browser.Cashfree) throw new Error("Cashfree checkout is unavailable");
  return browser.Cashfree({ mode });
}

const inr = (minor: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(minor / 100);
function friendlyError(cause: unknown) {
  const message = cause instanceof Error ? cause.message : "Checkout failed";
  return /profile is inactive/i.test(message)
    ? "Cashfree has not activated Sonrat's live merchant profile yet. Checkout will work after Cashfree completes merchant activation."
    : message;
}

function PlanCard({ plan, loading, choose }: { plan: Plan; loading: boolean; choose: () => void }) {
  const featured = plan.planKey === "GROWTH";
  const detail = copy[plan.planKey] ?? copy.LAUNCH!;
  const Icon = detail.icon;
  return (
    <article className={`relative flex min-h-[420px] flex-col overflow-hidden rounded-[24px] border p-6 sm:p-7 ${featured ? "border-violet-400/70 bg-[#15131f] shadow-[0_24px_70px_rgba(124,58,237,.22)]" : "border-white/10 bg-[#10121a] hover:border-white/20"}`}>
      <div className={`pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b ${detail.glow} to-transparent`} />
      {featured && <span className="absolute right-5 top-5 rounded-full border border-violet-300/30 bg-violet-400/15 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-violet-200">Most popular</span>}
      <div className="relative flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[.06] text-violet-300"><Icon size={20} /></div>
      <h4 className="relative mt-5 text-xl font-black text-white">{plan.displayName}</h4>
      <p className="relative mt-2 min-h-10 text-sm leading-5 text-slate-400">{detail.summary}</p>
      <div className="relative mt-6 flex items-end gap-1"><strong className="text-4xl font-black tracking-tight text-white">{inr(plan.monthlyPriceMinor)}</strong><span className="pb-1 text-sm font-semibold text-slate-400">/month</span></div>
      <div className="relative my-6 h-px bg-white/10" />
      <ul className="relative space-y-4 text-sm text-slate-200">
        <li className="flex items-center gap-3"><Check className="text-emerald-400" size={17} /><strong>{Number(plan.includedCredits).toLocaleString("en-IN")}</strong> credits monthly</li>
        <li className="flex items-center gap-3"><PhoneCall className="text-sky-400" size={17} /><strong>{plan.channelEntitlement}</strong> concurrent channel{plan.channelEntitlement === 1 ? "" : "s"}</li>
        <li className="flex items-center gap-3"><ShieldCheck className="text-violet-400" size={17} /><strong>{plan.didEntitlement}</strong> business number entitlement</li>
      </ul>
      <button type="button" disabled={loading} onClick={choose} className={`relative mt-auto flex h-12 items-center justify-center gap-2 rounded-xl text-sm font-black transition disabled:opacity-60 ${featured ? "bg-gradient-to-r from-blue-600 via-violet-600 to-fuchsia-600 text-white hover:brightness-110" : "border border-white/15 bg-white/[.06] text-white hover:bg-white/[.1]"}`}>
        {loading ? <Loader2 className="animate-spin" size={16} /> : <CreditCard size={16} />} Choose {plan.displayName}
      </button>
    </article>
  );
}

export default function CreditBalance() {
  const { data: auth, can } = useAuth();
  const orgId = auth?.organization?.id;
  const cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [pending, setPending] = useState<{ kind: "plan" | "topup"; key: string } | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const credits = useQuery({ queryKey: ["billing", orgId, "credits"], queryFn: voiceLinkApi.creditSummary, enabled: Boolean(orgId && can("billing.read")), refetchInterval: 30_000, retry: false });
  const catalog = useQuery({ queryKey: ["billing", "catalog"], queryFn: voiceLinkApi.creditCatalog, enabled: open, staleTime: 300_000 });
  const status = useQuery({ queryKey: ["billing", orgId, "cashfree"], queryFn: voiceLinkApi.cashfreeStatus, enabled: open });

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener("sonrat:open-billing", show);
    return () => window.removeEventListener("sonrat:open-billing", show);
  }, []);
  useEffect(() => {
    const saved = status.data?.subscription?.billingContactPhone;
    if (saved && !phone) setPhone(saved);
  }, [phone, status.data?.subscription?.billingContactPhone]);

  if (!orgId || !can("billing.read")) return null;
  const run = async (kind: "plan" | "topup", key: string, mobile: string) => {
    setBusy(`${kind}:${key}`); setError("");
    try {
      const sdk = await getCashfree(status.data?.environment ?? "sandbox");
      const result = kind === "plan" ? await voiceLinkApi.createCashfreeSubscription(mobile, key) : await voiceLinkApi.createCashfreeTopUp(mobile, key);
      const response = kind === "plan"
        ? await sdk.subscriptionsCheckout({ subsSessionId: "subscriptionSessionId" in result ? result.subscriptionSessionId : "", redirectTarget: "_modal" })
        : await sdk.checkout({ paymentSessionId: "paymentSessionId" in result ? result.paymentSessionId : "", redirectTarget: "_modal" });
      if (response.error?.message) throw new Error(response.error.message);
      setPending(null);
      await Promise.all([cache.invalidateQueries({ queryKey: ["billing", orgId] }), cache.invalidateQueries({ queryKey: ["voicelink", orgId] })]);
    } catch (cause) { setError(friendlyError(cause)); } finally { setBusy(""); }
  };
  const choose = (kind: "plan" | "topup", key: string) => {
    const saved = status.data?.subscription?.billingContactPhone?.trim();
    if (saved) void run(kind, key, saved);
    else { setError(""); setPending({ kind, key }); }
  };
  const account = credits.data?.account;
  const subscribed = Boolean(credits.data?.subscription?.providerSubscriptionId);

  return <>
    <button type="button" onClick={() => setOpen(true)} className="inline-flex h-7 items-center gap-2 rounded-md border border-border/80 bg-card px-3 text-[11px] font-bold text-foreground transition hover:bg-muted/70" aria-label="View and purchase credits">
      <Wallet size={13} /><span>{Number(account?.availableCredits ?? 0).toLocaleString("en-IN")}</span><span className="hidden text-muted-foreground sm:inline">/ {Number(account?.lifetimeGranted ?? 0).toLocaleString("en-IN")}</span><span className="rounded bg-primary/15 px-1.5 py-0.5 text-[9px] uppercase text-primary">Purchase</span>
    </button>
    <Modal open={open} onClose={() => !busy && setOpen(false)} title="Choose the plan that fits your calls" subtitle="Monthly credits, business number entitlement, and concurrent calling capacity in one plan." panelClassName="max-w-[1180px] border-violet-400/20 bg-[#090b12]" bodyClassName="bg-[radial-gradient(circle_at_50%_0%,rgba(124,58,237,.13),transparent_42%)] px-4 sm:px-8">
      <div className="mb-6 grid grid-cols-3 gap-2 sm:gap-3">{[["Available", account?.availableCredits ?? "0"], ["In active calls", account?.reservedCredits ?? "0"], ["Used", account?.lifetimeConsumed ?? "0"]].map(([label, value]) => <div key={label} className="rounded-xl border border-white/10 bg-white/[.035] p-3 sm:p-4"><p className="text-[9px] font-black uppercase tracking-widest text-slate-500 sm:text-[10px]">{label}</p><p className="mt-1 text-base font-black text-white sm:text-xl">{Number(value).toLocaleString("en-IN")}</p></div>)}</div>
      {error && <p role="alert" className="mb-5 rounded-xl border border-rose-400/25 bg-rose-500/10 p-4 text-sm font-medium text-rose-200">{error}</p>}
      {!subscribed ? <section><div className="mb-5 flex items-end justify-between gap-4"><div><h4 className="text-lg font-black text-white">Monthly plans</h4><p className="mt-1 text-sm text-slate-400">Simple monthly pricing based on credits and concurrent channels.</p></div><span className="hidden items-center gap-2 text-xs font-bold text-slate-400 sm:flex"><ShieldCheck size={15} className="text-emerald-400" />Secure Cashfree checkout</span></div><div className="grid gap-4 lg:grid-cols-3">{catalog.data?.plans.filter((plan) => plan.monthlyPriceMinor > 0).map((plan) => <PlanCard key={plan.planKey} plan={plan} loading={busy === `plan:${plan.planKey}`} choose={() => choose("plan", plan.planKey)} />)}</div></section>
      : <section><h4 className="text-lg font-black text-white">Add more credits</h4><p className="mb-5 mt-1 text-sm text-slate-400">Top up your active subscription when you need extra call capacity.</p><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{catalog.data?.topUps.map((pack) => <button key={pack.key} type="button" disabled={Boolean(busy)} onClick={() => choose("topup", pack.key)} className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[.035] p-5 text-left hover:border-violet-400/50"><span><strong className="block text-lg text-white">{Number(pack.credits).toLocaleString("en-IN")}</strong><span className="text-xs text-slate-400">credits</span></span><span className="flex items-center gap-2 text-sm font-black text-violet-300">{busy === `topup:${pack.key}` ? <Loader2 className="animate-spin" size={15} /> : <CreditCard size={15} />}{inr(pack.amountMinor)}</span></button>)}</div></section>}
      {pending && !status.data?.subscription?.billingContactPhone && <div className="fixed inset-0 z-10 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"><form onSubmit={(event) => { event.preventDefault(); if (phone.replace(/\D/g, "").length < 10) { setError("Enter a valid mobile number for payment verification."); return; } void run(pending.kind, pending.key, phone.trim()); }} className="w-full max-w-md rounded-[24px] border border-white/10 bg-[#121520] p-6 shadow-2xl"><CreditCard className="text-violet-300" /><h4 className="mt-4 text-xl font-black text-white">Verify payment contact</h4><p className="mt-2 text-sm leading-6 text-slate-400">Cashfree requires a mobile number to verify this payment. It is stored securely for future billing and is not shown on your public profile.</p><label className="mt-5 block text-xs font-black uppercase tracking-wider text-slate-300">Mobile number for Cashfree verification<input autoFocus inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="98765 43210" className="mt-2 h-12 w-full rounded-xl border border-white/10 bg-black/20 px-4 text-base text-white outline-none focus:border-violet-400" /></label><div className="mt-6 flex gap-3"><button type="button" onClick={() => setPending(null)} className="h-11 flex-1 rounded-xl border border-white/10 text-sm font-bold text-slate-300">Back</button><button type="submit" disabled={Boolean(busy)} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-violet-600 text-sm font-black text-white disabled:opacity-50">{busy && <Loader2 className="animate-spin" size={15} />}Continue</button></div></form></div>}
    </Modal>
  </>;
}
