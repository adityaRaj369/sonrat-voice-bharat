"use client";

import React from "react";
import cx from "@/utils/cx";
import type { LucideIcon } from "lucide-react";

export type WorkspaceHeaderRightProps = {
  actionLabel?: string;
  onAction?: () => void;
  disabled?: boolean;
  loading?: boolean;
  icon?: LucideIcon;
  variant?: "primary" | "secondary";
  className?: string;
  children?: React.ReactNode;
};

export default function WorkspaceHeaderRight({
  actionLabel = "Create",
  onAction,
  disabled = false,
  loading = false,
  icon: Icon,
  variant = "primary",
  className,
  children,
}: WorkspaceHeaderRightProps) {
  if (!actionLabel && !children) return null;

  const baseClass =
    "inline-flex items-center justify-center gap-1.5 h-11 min-w-11 px-2.5 sm:h-8 sm:min-w-0 sm:px-3 rounded-lg text-[11px] font-bold uppercase tracking-wider shadow-xs transition-all duration-150 cursor-pointer select-none active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";

  const variants = {
    primary:
      "bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-primary/40",
    secondary:
      "border border-border/80 bg-card text-foreground hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-primary/20",
  };

  return (
    <button
      type="button"
      onClick={onAction}
      disabled={disabled || loading}
      className={cx(baseClass, variants[variant], className)}
    >
      {loading ? (
        <span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-r-transparent" />
      ) : Icon ? (
        <Icon size={12} strokeWidth={2.5} />
      ) : null}
      <span className="hidden sm:inline">{children || actionLabel}</span>
    </button>
  );
}
