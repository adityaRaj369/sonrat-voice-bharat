"use client";

import React from "react";
import { Check, X } from "lucide-react";

const TRUE_LABELS = new Set(["true", "enabled", "active", "yes"]);

const normalizeStatus = (value: unknown): boolean => {
  if (typeof value === "boolean") return value;
  return TRUE_LABELS.has(String(value ?? "").trim().toLowerCase());
};

export type StatusPillProps = {
  value: unknown;
  trueLabel?: string;
  falseLabel?: string;
  className?: string;
};

export default function StatusPill({
  value,
  trueLabel = "Enabled",
  falseLabel = "Disabled",
  className = "",
}: StatusPillProps) {
  const isPositive = normalizeStatus(value);
  const Icon = isPositive ? Check : X;
  const label = isPositive ? trueLabel : falseLabel;
  const isNeutral = !isPositive && (label === "Draft" || label === "Paused");

  return (
    <span
      className={`inline-flex h-6 min-w-[80px] w-auto max-w-[110px] items-center justify-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold leading-none ring-1 ring-inset shadow-[0_1px_2px_rgba(0,0,0,0.2)] whitespace-nowrap ${
        isPositive
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400 ring-emerald-500/20"
          : isNeutral
          ? "border-amber-500/30 bg-amber-500/10 text-amber-400 ring-amber-500/20"
          : "border-rose-500/30 bg-rose-500/10 text-rose-400 ring-rose-500/20"
      } ${className}`}
    >
      <span
        className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full text-white ${
          isPositive ? "bg-emerald-500" : isNeutral ? "bg-amber-500" : "bg-rose-500"
        }`}
      >
        <Icon size={8} strokeWidth={3} />
      </span>
      <span className="block text-center">{label}</span>
    </span>
  );
}
