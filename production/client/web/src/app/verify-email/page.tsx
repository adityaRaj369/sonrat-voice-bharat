"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { authApi } from "@/services/api/auth";
import { AuthShell } from "@/components/auth/AuthShell";

export default function VerifyEmailPage() {
  const [message, setMessage] = useState("Verifying your email…");
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token");
    if (!token) { setMessage("This verification link is missing its token."); return; }
    authApi.verifyEmail(token)
      .then(() => setMessage("Email verified. You can now sign in."))
      .catch((error) => setMessage(error instanceof Error ? error.message : "This verification link is invalid or expired."));
  }, []);
  return <AuthShell title="Email verification" description="We’re checking your secure verification link."><div className="rounded-lg border border-border bg-muted/50 p-4 text-sm text-muted-foreground">{message}</div><Link className="mt-5 block text-center text-sm font-medium text-primary hover:underline" href="/login">Go to sign in</Link></AuthShell>;
}
