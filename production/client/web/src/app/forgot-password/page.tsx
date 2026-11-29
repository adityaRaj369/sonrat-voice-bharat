"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authApi } from "@/services/api/auth";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button, Field, Input } from "@/components/ui";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  return (
    <AuthShell title="Reset your password" description="Enter your work email and we’ll send a six-digit code valid for 10 minutes." footer={<p className="text-center text-sm text-zinc-400"><Link className="font-medium text-white hover:underline" href="/login">Back to sign in</Link></p>}>
      <form className="space-y-4" onSubmit={async (event) => { event.preventDefault(); setError(null); setSending(true); try { await authApi.forgotPassword(email); router.push(`/reset-password?email=${encodeURIComponent(email)}`); } catch (err) { setError(err instanceof Error ? err.message : "Request failed"); } finally { setSending(false); } }}>
        <Field label="Work email" htmlFor="forgot-email"><Input id="forgot-email" type="email" required autoComplete="email" placeholder="you@company.com" value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
        {error && <p role="alert" className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{error}</p>}
        <Button className="min-h-11 w-full !bg-white !text-zinc-950 hover:!bg-zinc-200" type="submit" loading={sending}>Send verification code</Button>
      </form>
    </AuthShell>
  );
}
