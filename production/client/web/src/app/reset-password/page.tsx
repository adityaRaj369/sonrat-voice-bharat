"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { authApi } from "@/services/api/auth";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button, Field, Input } from "@/components/ui";

export default function ResetPasswordPage() {
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => setEmail(new URLSearchParams(window.location.search).get("email") || ""), []);
  return (
    <AuthShell title="Choose a new password" description="Enter the code sent to your registered email, then choose a new password." footer={<p className="text-center text-sm text-zinc-400"><Link className="font-medium text-white hover:underline" href="/login">Back to sign in</Link></p>}>
      <form className="space-y-4" onSubmit={async (event) => { event.preventDefault(); setError(null); if (password !== confirmPassword) { setError("Passwords do not match"); return; } setSaving(true); try { await authApi.resetPasswordOtp(email, otp, password); setMessage("Password updated. You can sign in now."); } catch (err) { setError(err instanceof Error ? err.message : "Reset failed"); } finally { setSaving(false); } }}>
        <Field label="Work email" htmlFor="reset-email"><Input id="reset-email" type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
        <Field label="Six-digit code" htmlFor="reset-otp"><Input id="reset-otp" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required autoComplete="one-time-code" value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, ""))} /></Field>
        <Field label="New password" htmlFor="reset-password"><Input id="reset-password" type="password" minLength={8} required autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></Field>
        <Field label="Confirm new password" htmlFor="reset-password-confirm"><Input id="reset-password-confirm" type="password" minLength={8} required autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></Field>
        {message && <p aria-live="polite" className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">{message}</p>}
        {error && <p role="alert" className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{error}</p>}
        <Button className="min-h-11 w-full !bg-white !text-zinc-950 hover:!bg-zinc-200" type="submit" loading={saving}>Reset password</Button>
      </form>
    </AuthShell>
  );
}
