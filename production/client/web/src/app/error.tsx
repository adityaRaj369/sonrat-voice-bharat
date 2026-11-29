"use client";

import { useEffect } from "react";
import { AlertOctagon, RefreshCw } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log unexpected errors
    console.error("Dashboard caught global error:", error);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-600 text-white shadow-lg">
        <AlertOctagon className="h-7 w-7" />
      </div>
      <h2 className="mt-6 text-2xl font-bold tracking-tight text-slate-900">
        Something went wrong
      </h2>
      <p className="mt-2 text-sm text-slate-600 max-w-md">
        {error.message || "An unexpected error occurred while loading this workspace screen."}
      </p>
      <div className="mt-6 flex items-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-500 transition-colors"
        >
          <RefreshCw className="h-4 w-4" />
          Try Again
        </button>
        <button
          type="button"
          onClick={() => {
            window.location.href = "/dashboard";
          }}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
        >
          Reload Dashboard
        </button>
      </div>
    </div>
  );
}
