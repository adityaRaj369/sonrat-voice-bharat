"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";

export type LegalDocument = "terms" | "privacy";

const content = {
  terms: {
    title: "Terms of Service",
    sections: [
      ["Using Sonrat", "You may use Sonrat only for lawful business communications and with all required customer consent. You are responsible for your users, agents, campaigns, uploaded data, and telephony usage."],
      ["Account security", "Keep credentials confidential, provide accurate company information, and notify support immediately if you suspect unauthorized access."],
      ["Voice and AI services", "AI output may require human review. You must follow telemarketing, recording, privacy, do-not-call, and consumer protection laws applicable to every call."],
      ["Billing and availability", "Paid services, provider charges, limits, and availability depend on your plan and third-party providers. We may suspend abusive, fraudulent, unsafe, or unpaid accounts."],
      ["Acceptable use", "Do not use Sonrat for harassment, deception, spam, unlawful surveillance, credential theft, harmful content, or attempts to bypass platform safeguards."],
      ["Contact", "Questions about these terms can be sent to support@sonrat.com."],
    ],
  },
  privacy: {
    title: "Privacy Policy",
    sections: [
      ["Data we process", "We process account, organization, contact, call, configuration, audit, payment, and support data needed to provide and secure the service."],
      ["How data is used", "Data is used to authenticate users, operate AI voice workflows, provide analytics, prevent abuse, process payments, support customers, and meet legal obligations."],
      ["Service providers", "Authorized infrastructure, email, AI, telephony, storage, analytics, and payment providers may process limited data under contractual safeguards."],
      ["Retention and security", "Data is retained according to organization settings, legal requirements, and security needs. We apply access controls, audit logging, encryption in transit, and tenant isolation."],
      ["Your choices", "Authorized organization administrators can manage users, permissions, retention, and supported data requests. Contact support@sonrat.com for privacy assistance."],
    ],
  },
} as const;

export function LegalPolicyModal({
  document,
  onCancel,
  onAccept,
}: {
  document: LegalDocument;
  onCancel: () => void;
  onAccept: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const policy = content[document];
  useEffect(() => {
    closeRef.current?.focus();
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
      if (event.key !== "Tab") return;
      const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>("button, a, input, select, textarea, [tabindex]:not([tabindex='-1'])") || []);
      if (!focusable.length) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (event.shiftKey && window.document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && window.document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-md" role="presentation">
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="legal-policy-title" className="flex max-h-[88svh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-950/95 text-slate-100 shadow-2xl">
        <header className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div><p className="text-[10px] font-bold uppercase tracking-[0.22em] text-violet-300">Sonrat legal</p><h2 id="legal-policy-title" className="mt-1 text-xl font-bold">{policy.title}</h2></div>
          <button ref={closeRef} type="button" onClick={onCancel} aria-label={`Close ${policy.title}`} className="grid size-10 place-items-center rounded-lg border border-white/10 text-slate-300 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300"><X size={18} /></button>
        </header>
        <div className="space-y-5 overflow-y-auto px-5 py-5 text-sm leading-6 text-slate-300">
          <p>Effective 16 November 2026. Please read this document before accepting.</p>
          {policy.sections.map(([title, body]) => <section key={title}><h3 className="font-bold text-white">{title}</h3><p className="mt-1">{body}</p></section>)}
        </div>
        <footer className="flex justify-end gap-2 border-t border-white/10 px-5 py-4">
          <button type="button" onClick={onCancel} className="h-10 rounded-lg border border-white/15 px-4 text-sm font-semibold hover:bg-white/10">Cancel</button>
          <button type="button" onClick={onAccept} className="h-10 rounded-lg bg-violet-600 px-4 text-sm font-semibold text-white hover:bg-violet-500">Accept</button>
        </footer>
      </section>
    </div>
  );
}
