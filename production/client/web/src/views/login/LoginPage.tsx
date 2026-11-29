"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLogin } from "./hooks";
import { useAuth } from "@/hooks/use-auth";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button, Field, Input } from "@/components/ui";
import { Check, Eye, EyeOff } from "lucide-react";
import {
  LegalPolicyModal,
  type LegalDocument,
} from "@/components/auth/LegalPolicyModal";

const GoogleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
    <path
      fill="#FFC107"
      d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 5.1 29.3 3 24 3 12.3 3 3 12.3 3 24s9.3 21 21 21 21-9.3 21-21c0-1.4-.1-2.7-.4-3.5z"
    />
    <path
      fill="#FF3D00"
      d="M6.3 14.7l6.6 4.8C14.7 16.1 19 13 24 13c3 0 5.8 1.1 7.9 3l5.7-5.7C34 5.1 29.3 3 24 3 16.1 3 9.2 7.5 6.3 14.7z"
    />
    <path
      fill="#4CAF50"
      d="M24 45c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 36.3 26.7 37 24 37c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.1 40.4 16 45 24 45z"
    />
    <path
      fill="#1976D2"
      d="M43.6 20.5H42V20H24v8h11.3c-1.1 3.2-3.5 5.7-6.5 7.1l.1.1 6.2 5.2C36.9 39.1 45 33 45 24c0-1.4-.1-2.7-.4-3.5z"
    />
  </svg>
);

function getSafeNextPath() {
  if (typeof window === "undefined") return null;
  const next = new URLSearchParams(window.location.search).get("next");
  return next?.startsWith("/") ? next : null;
}

export default function LoginPage() {
  const router = useRouter();
  const auth = useAuth();
  const [showCredForm, setShowCredForm] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleNote, setGoogleNote] = useState<string | null>(null);
  const [legalAccepted, setLegalAccepted] = useState(false);
  const [policy, setPolicy] = useState<LegalDocument | null>(null);
  const login = useLogin();

  useEffect(() => {
    if (!auth.data?.user) return;
    const fallback =
      auth.data.platformRole === "SUPER_ADMIN"
        ? "/platform-admin"
        : "/dashboard";
    const safeNext = getSafeNextPath();
    router.replace(safeNext || fallback);
  }, [auth.data, router]);

  if (auth.data?.user) {
    return <main className="min-h-[100svh] bg-[#080a10]" aria-busy="true" />;
  }

  const loginWithCredentials = async (
    nextEmail: string,
    nextPassword: string,
    forcedDestination?: string,
  ) => {
    setError(null);
    try {
      const result = await login.mutateAsync({
        email: nextEmail,
        password: nextPassword,
        acceptTerms: true,
        acceptPrivacy: true,
      });
      const fallback =
        result.platformRole === "SUPER_ADMIN"
          ? "/platform-admin"
          : "/dashboard";
      const safeNext = getSafeNextPath();
      window.location.assign(forcedDestination || safeNext || fallback);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!legalAccepted) {
      setError("Accept the Terms of Service and Privacy Policy to continue");
      return;
    }
    if (!email.trim() || !password) {
      setError(!email.trim() ? "Enter your work email" : "Enter your password");
      return;
    }
    await loginWithCredentials(email, password);
  };

  return (
    <AuthShell
      className="login-auth-shell"
      title="Welcome back"
      description="Sign in to continue to your secure Sonrat workspace."
      footer={
        <p className="text-center text-sm text-muted-foreground">
          No account?{" "}
          <Link
            className="font-medium text-primary hover:underline"
            href="/register"
          >
            Register
          </Link>
        </p>
      }
    >
      {!showCredForm ? (
        <div className="space-y-3.5">
          <button
            type="button"
            className="login-secondary-action inline-flex min-h-11 w-full items-center justify-center gap-2.5 rounded-xl px-4 text-sm font-medium shadow-sm transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/50 disabled:pointer-events-none disabled:opacity-50 cursor-pointer"
            onClick={() => {
              if (!legalAccepted) {
                setError(
                  "Accept the Terms of Service and Privacy Policy to continue",
                );
                return;
              }
              const safeNext = getSafeNextPath();
              window.location.assign(
                `/api/v1/auth/google/start?next=${encodeURIComponent(safeNext || "/dashboard")}&acceptTerms=true&acceptPrivacy=true`,
              );
            }}
            disabled={login.isPending}
          >
            <GoogleIcon />
            <span>Continue with Google</span>
          </button>

          <div className="login-divider my-2 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.22em]">
            <span className="h-px flex-1" />
            or
            <span className="h-px flex-1" />
          </div>

          <button
            type="button"
            className="login-primary-action min-h-11 w-full rounded-xl px-4 text-sm font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300/70 cursor-pointer"
            onClick={() => {
              setShowCredForm(true);
              setGoogleNote(null);
              setError(null);
            }}
          >
            Login with Email
          </button>

          {googleNote ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
            >
              {googleNote}
            </div>
          ) : null}
          {error ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
            >
              {error}
            </div>
          ) : null}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <button type="button" className="login-secondary-action inline-flex h-11 w-full items-center justify-center gap-2.5 rounded-lg px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0d14]" onClick={() => { if (!legalAccepted) { setError("Accept the Terms of Service and Privacy Policy to continue"); return; } const safeNext = getSafeNextPath(); window.location.assign(`/api/v1/auth/google/start?next=${encodeURIComponent(safeNext || "/dashboard")}&acceptTerms=true&acceptPrivacy=true`); }} disabled={login.isPending}>
            <GoogleIcon />
            <span>Continue with Google</span>
          </button>
          <div className="login-divider my-1 flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.18em]"><span className="h-px flex-1" />or<span className="h-px flex-1" /></div>
          <Field label="Work email" htmlFor="login-email" error={error && !email.trim() ? error : undefined} className="space-y-1.5">
            <Input
              id="login-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              disabled={login.isPending}
              autoFocus
              autoComplete="email"
              className="h-11 rounded-lg px-4 text-sm"
            />
          </Field>
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="login-password" className="auth-text-primary text-[13px] font-medium">Password</label>
              <Link href="/forgot-password" className="auth-link text-[13px] font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300/70 rounded-sm">Forgot password?</Link>
            </div>
            <div className="relative">
              <Input
                id="login-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                disabled={login.isPending}
                autoComplete="current-password"
                className="h-11 rounded-lg px-4 pr-11 text-sm"
              />
              <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((value) => !value)} className="absolute inset-y-0 right-2 grid w-8 place-items-center rounded-lg text-zinc-400 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60" tabIndex={0}>
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {error && email.trim() && !password ? <p role="alert" className="text-[11px] font-medium text-destructive">{error}</p> : null}
          </div>
          <div className="auth-text-secondary grid w-full grid-cols-[auto_minmax(0,1fr)] items-start gap-2 text-[13px]">
            <input id="login-consent" type="checkbox" checked={legalAccepted} onChange={(event) => setLegalAccepted(event.target.checked)} aria-labelledby="login-consent-label" className="peer sr-only" />
            <label htmlFor="login-consent" aria-hidden="true" className="consent-box-label mt-0.5 grid size-4 shrink-0 cursor-pointer place-items-center rounded-[4px] border border-slate-500 bg-slate-950 text-white transition peer-checked:border-violet-400 peer-checked:bg-violet-500 peer-focus-visible:ring-2 peer-focus-visible:ring-violet-300/80 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#0b0d14]">
              {legalAccepted ? <Check size={12} strokeWidth={3} /> : null}
            </label>
            <span id="login-consent-label" className="select-none leading-5 sm:whitespace-nowrap"><label htmlFor="login-consent" className="consent-copy-label cursor-pointer">I accept the </label><button type="button" onClick={() => setPolicy("terms")} className="consent-policy-link rounded-sm font-medium text-zinc-200 underline underline-offset-2 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70">Terms of Service</button> and <button type="button" onClick={() => setPolicy("privacy")} className="consent-policy-link rounded-sm font-medium text-zinc-200 underline underline-offset-2 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70">Privacy Policy</button>.</span>
          </div>
          <button
            type="submit"
            disabled={login.isPending}
            className="login-primary-action h-11 w-full rounded-lg px-4 text-sm font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0d14] cursor-pointer disabled:opacity-50"
          >
            {login.isPending ? "Signing in…" : "Sign in"}
          </button>

          {error ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
            >
              {error}
            </div>
          ) : null}
        </form>
      )}

      {policy ? (
        <LegalPolicyModal
          document={policy}
          onCancel={() => setPolicy(null)}
          onAccept={() => {
            setLegalAccepted(true);
            setPolicy(null);
          }}
        />
      ) : null}
    </AuthShell>
  );
}
