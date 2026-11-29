import Link from "next/link";
import { ArrowLeft, LockKeyhole } from "lucide-react";

export default async function AccessDeniedPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  const unregistered = reason === "unregistered";
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center shadow-xl shadow-slate-200/60 sm:px-10">
        <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-slate-100 ring-8 ring-slate-50">
          <LockKeyhole className="h-11 w-11 text-slate-500" aria-hidden />
        </div>
        <h1 className="mt-7 text-2xl font-bold tracking-tight text-slate-900">
          {unregistered ? "Unauthorized user" : "Access not available yet"}
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-slate-600">
          {unregistered
            ? "Unauthorized user. No account is registered with this email address."
            : "Your Google account is not approved for a Sonrat organization. Please contact your company administrator and ask them to invite or approve your account."}
        </p>
        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <Link
            href="/login"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Return to sign in
          </Link>
          {unregistered ? (
            <Link
              href="/register"
              className="inline-flex items-center justify-center rounded-lg border border-violet-300 bg-violet-50 px-4 py-2.5 text-sm font-semibold text-violet-700 transition hover:bg-violet-100"
            >
              Register an account
            </Link>
          ) : null}
          <Link
            href="https://sonrat.com"
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Visit Sonrat
          </Link>
        </div>
        <p className="mt-7 text-xs text-slate-400">Sonrat workspace access is managed by each organization.</p>
      </section>
    </main>
  );
}
