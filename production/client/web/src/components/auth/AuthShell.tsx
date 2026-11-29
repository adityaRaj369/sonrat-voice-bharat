"use client";
import type { ReactNode } from "react";
import { useState } from "react";
import { LegalPolicyModal, type LegalDocument } from "./LegalPolicyModal";
import { cn } from "@/lib/utils";

const footerControlClass =
  "auth-footer-control inline-flex items-center rounded-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93c5fd]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0d14]";

interface AuthShellProps {
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
}

export function AuthShell({
  title,
  description,
  children,
  footer,
  className,
}: AuthShellProps) {
  const [policy, setPolicy] = useState<LegalDocument | null>(null);
  return (
    <main
      className={cn(
        "relative flex min-h-[100dvh] items-stretch justify-center overflow-x-hidden overflow-y-auto bg-[#080a10] px-0 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-foreground sm:min-h-[100svh] sm:items-center sm:bg-[#171b29] sm:px-6 sm:py-8",
        className,
      )}
    >
      <a
        href="#auth-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-30 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:text-slate-900"
      >
        Skip to form
      </a>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_22%,rgba(116,65,194,0.24),transparent_34%),radial-gradient(circle_at_86%_78%,rgba(25,91,105,0.18),transparent_36%)]" />

      <section
        id="auth-content"
        className="auth-shell relative z-10 grid w-full max-w-[1160px] overflow-hidden border-white/[0.08] bg-[#080808] text-zinc-100 sm:rounded-[1.1rem] sm:border sm:shadow-[0_30px_100px_rgba(0,0,0,0.42)] lg:grid-cols-[minmax(0,1fr)_minmax(470px,0.86fr)]"
      >
        <aside className="relative hidden overflow-hidden border-r border-white/[0.08] bg-black lg:flex lg:flex-col lg:justify-between lg:p-12">
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(64,20,116,0.82),rgba(11,4,20,0.97)_58%,#000_100%)]" />
          <div className="relative flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/sonrat-logo.png"
              alt="Sonrat"
              className="h-10 w-auto object-contain"
            />
            <span className="auth-text-secondary border-l border-white/20 pl-3 text-sm font-semibold tracking-wide">
              AI voice workspace
            </span>
          </div>

          <div className="relative mx-auto w-full max-w-[360px] py-10">
            <p className="auth-line auth-line-delay-1 auth-text-secondary text-base font-semibold leading-7 tracking-[-0.01em]">
              Built for the way your business speaks.
            </p>
            <h2 className="mt-4 max-w-[11ch] text-4xl font-bold leading-[1.02] tracking-[-0.055em] text-white lg:text-5xl">
              <span className="auth-word auth-word-delay-1">Build</span>{" "}
              <span className="auth-word auth-word-delay-2">your</span>{" "}
              <span className="auth-word auth-word-delay-3 text-fuchsia-200">
                own
              </span>{" "}
              <span className="auth-word auth-word-delay-4 text-fuchsia-200">
                voice
              </span>{" "}
              <span className="auth-word auth-word-delay-5 text-fuchsia-200">
                agents.
              </span>
            </h2>
            <p className="auth-text-secondary mt-5 max-w-[34ch] text-base font-medium leading-7 tracking-[-0.01em]">
              <span className="auth-word auth-word-delay-6">Create</span>{" "}
              <span className="auth-word auth-word-delay-7">natural</span>{" "}
              <span className="auth-word auth-word-delay-8">conversations</span>{" "}
              <span className="auth-word auth-word-delay-9">that</span>{" "}
              <span className="auth-word auth-word-delay-10">move</span>{" "}
              <span className="auth-word auth-word-delay-11">your</span>{" "}
              <span className="auth-word auth-word-delay-12">business</span>{" "}
              <span className="auth-word auth-word-delay-13">forward.</span>
            </p>
          </div>

          <p className="auth-text-muted relative text-sm">
            Secure business voice, designed for real teams.
          </p>
        </aside>

        <div className="auth-form-panel flex min-h-[100dvh] flex-col justify-center px-5 py-6 sm:min-h-0 sm:px-8 sm:py-8 lg:px-12 lg:py-9">
          <div className="mx-auto w-full max-w-[480px]">
          <div className="mb-6 lg:hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/sonrat-logo.png"
              alt="Sonrat"
              className="h-9 w-auto object-contain"
            />
          </div>
          <div className="auth-heading-block mb-6">
            <h1 className="auth-text-primary text-2xl font-bold tracking-tight sm:text-3xl">
              {title}
            </h1>
            {description ? (
              <p className="auth-text-secondary mt-2 text-sm leading-relaxed">
                {description}
              </p>
            ) : null}
          </div>

          {children}

          {footer ? (
            <div className="auth-secondary-footer mt-6 border-t border-white/[0.08] pt-4">
              {footer}
            </div>
          ) : null}

          <div className="auth-legal-footer mt-4 flex items-center justify-center gap-3 text-xs">
            <a
              href="mailto:support@sonrat.com?subject=Sonrat%20Support%20Request"
              className={footerControlClass}
            >
              Help
            </a>
            <span className="text-zinc-700" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={() => setPolicy("privacy")}
              className={cn(footerControlClass, "cursor-pointer")}
            >
              Privacy
            </button>
            <span className="text-zinc-700" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={() => setPolicy("terms")}
              className={cn(footerControlClass, "cursor-pointer")}
            >
              Terms
            </button>
          </div>
          </div>
        </div>
      </section>
      {policy ? (
        <LegalPolicyModal
          document={policy}
          onCancel={() => setPolicy(null)}
          onAccept={() => setPolicy(null)}
        />
      ) : null}
    </main>
  );
}
