"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { registerSchema } from "@sonrat/shared";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { useRegister } from "@/hooks/use-auth";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button, Field, Input } from "@/components/ui";
import { LegalPolicyModal, type LegalDocument } from "@/components/auth/LegalPolicyModal";
import { authApi } from "@/services/api/auth";
import { Check, Eye, EyeOff } from "lucide-react";

type FormValues = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const router = useRouter();
  const registerMutation = useRegister();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [invitationToken, setInvitationToken] = useState("");
  const [registeredEmail, setRegisteredEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [policy, setPolicy] = useState<LegalDocument | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  useEffect(() => {
    setInvitationToken(new URLSearchParams(window.location.search).get("invite") || "");
  }, []);
  const form = useForm<FormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: "",
      username: "",
      email: "",
      password: "",
      organizationName: "",
      companyDomain: "",
      website: "",
      acceptTerms: false as never,
      acceptPrivacy: false as never,
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      const result = await registerMutation.mutateAsync({
        ...values,
        ...(invitationToken ? { invitationToken } : {}),
      });
      if (result.verificationRequired) {
        setRegisteredEmail(values.email);
        setNotice(result.pendingApproval
          ? "Check your email to verify your address. Your company administrator must approve access before you can sign in."
          : "Check your email to verify your address. You can sign in after verification.");
        return;
      }
      if (result.pendingApproval) {
        setNotice("Your account was created. A company administrator must approve access before you can sign in.");
        return;
      }
      window.location.assign("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    }
  });

  return (
    <AuthShell
      className="login-auth-shell register-auth-shell"
      title="Create your account"
      description={invitationToken ? "Complete your invited Sonrat account" : "Start your organization on Sonrat"}
      footer={
        <p className="text-center text-sm text-muted-foreground">
          Already have an account? <Link className="font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 rounded-sm" href="/login">Sign in</Link>
        </p>
      }
    >
          {registeredEmail ? (
            <form className="space-y-4" onSubmit={async (event) => { event.preventDefault(); setError(null); try { await authApi.verifyEmailOtp(registeredEmail, otp); setNotice("Email verified. You can now sign in."); setTimeout(() => router.push("/login"), 800); } catch (err) { setError(err instanceof Error ? err.message : "Verification failed"); } }}>
              <Field label="Six-digit verification code" htmlFor="registration-otp"><Input id="registration-otp" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, ""))} autoComplete="one-time-code" /></Field>
              {notice ? <p role="status" className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">{notice}</p> : null}
              {error ? <p role="alert" className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{error}</p> : null}
              <Button type="submit" className="w-full" loading={false}>Verify email</Button>
            </form>
          ) : (
          <form className="registration-form grid grid-cols-1 gap-x-3 gap-y-2.5 sm:grid-cols-2" onSubmit={onSubmit}>
            <Field label="Your name" htmlFor="name" error={form.formState.errors.name?.message} className="space-y-1.5">
              <Input id="name" autoComplete="name" className="h-10 rounded-lg px-3.5 text-sm" {...form.register("name")} />
            </Field>
            <Field label="Username" htmlFor="username" error={form.formState.errors.username?.message} className="space-y-1.5">
              <Input id="username" autoComplete="username" className="h-10 rounded-lg px-3.5 text-sm" {...form.register("username")} />
            </Field>
            <Field label="Organization" htmlFor="organizationName" error={form.formState.errors.organizationName?.message} className="space-y-1.5">
              <Input id="organizationName" autoComplete="organization" className="h-10 rounded-lg px-3.5 text-sm" {...form.register("organizationName")} />
            </Field>
            <Field label="Company domain" htmlFor="companyDomain" error={form.formState.errors.companyDomain?.message} className="space-y-1.5">
              <Input id="companyDomain" placeholder="company.com" className="h-10 rounded-lg px-3.5 text-sm" {...form.register("companyDomain")} />
            </Field>
            <Field label="Company website" htmlFor="website" error={form.formState.errors.website?.message} className="space-y-1.5">
              <Input id="website" type="url" placeholder="https://company.com" autoComplete="url" className="h-10 rounded-lg px-3.5 text-sm" {...form.register("website")} />
            </Field>
            <Field label="Work email" htmlFor="email" error={form.formState.errors.email?.message} className="space-y-1.5">
              <Input id="email" type="email" autoComplete="email" className="h-10 rounded-lg px-3.5 text-sm" {...form.register("email")} />
            </Field>
            <Field label="Password" htmlFor="password" error={form.formState.errors.password?.message} className="space-y-1.5 sm:col-span-2">
              <div className="relative">
                <Input id="password" type={showPassword ? "text" : "password"} autoComplete="new-password" className="h-10 rounded-lg px-3.5 pr-11 text-sm" {...form.register("password")} />
                <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((value) => !value)} className="absolute inset-y-0 right-2 grid w-8 place-items-center rounded-md text-zinc-400 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70">
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </Field>

            <div className="auth-text-secondary grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2 text-[13px] sm:col-span-2">
              <input
                id="registration-consent"
                type="checkbox"
                checked={Boolean(form.watch("acceptTerms") && form.watch("acceptPrivacy"))}
                onChange={(event) => {
                  form.setValue("acceptTerms", event.target.checked as never, { shouldValidate: true });
                  form.setValue("acceptPrivacy", event.target.checked as never, { shouldValidate: true });
                }}
                aria-labelledby="registration-consent-label"
                className="peer sr-only"
              />
              <label htmlFor="registration-consent" aria-hidden="true" className="consent-box-label mt-0.5 grid size-4 shrink-0 cursor-pointer place-items-center rounded-[4px] border border-slate-500 bg-slate-950 text-white transition peer-checked:border-violet-400 peer-checked:bg-violet-500 peer-focus-visible:ring-2 peer-focus-visible:ring-violet-300/80 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#0b0d14]">
                {form.watch("acceptTerms") && form.watch("acceptPrivacy") ? <Check size={12} strokeWidth={3} /> : null}
              </label>
              <span id="registration-consent-label" className="select-none leading-5">
                <label htmlFor="registration-consent" className="consent-copy-label cursor-pointer">I accept the </label>
                <button type="button" onClick={() => setPolicy("terms")} className="consent-policy-link rounded-sm font-medium text-zinc-200 underline underline-offset-2 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70">Terms of Service</button> and <button type="button" onClick={() => setPolicy("privacy")} className="consent-policy-link rounded-sm font-medium text-zinc-200 underline underline-offset-2 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70">Privacy Policy</button>.
              </span>
            </div>
            {(form.formState.errors.acceptTerms || form.formState.errors.acceptPrivacy) ? <p role="alert" className="text-xs text-rose-300 sm:col-span-2">Accept the Terms of Service and Privacy Policy to register.</p> : null}
            {error ? <p role="alert" className="sm:col-span-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</p> : null}
            {notice ? <p role="status" className="sm:col-span-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">{notice}</p> : null}
            <button className="login-primary-action h-10 w-full rounded-lg px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0d14] disabled:opacity-50 sm:col-span-2" type="submit" disabled={registerMutation.isPending}>
              {registerMutation.isPending ? "Creating account…" : "Create account"}
            </button>
          </form>
          )}
          {policy ? <LegalPolicyModal document={policy} onCancel={() => setPolicy(null)} onAccept={() => { form.setValue(policy === "terms" ? "acceptTerms" : "acceptPrivacy", true as never, { shouldValidate: true }); setPolicy(null); }} /> : null}
    </AuthShell>
  );
}
