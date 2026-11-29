"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface FormSectionProps { title: React.ReactNode; description?: React.ReactNode; badge?: React.ReactNode; action?: React.ReactNode; divider?: boolean; variant?: "card" | "plain"; className?: string; contentClassName?: string; children: React.ReactNode; }

export function FormSection({ title, description, badge, action, divider = true, variant = "card", className, contentClassName, children }: FormSectionProps) {
  const isCard = variant === "card";
  return <section className={cn(isCard ? "space-y-5 rounded-xl border border-border/80 bg-card p-5 text-card-foreground shadow-xs transition-colors sm:p-6" : "space-y-4", className)}><div className={cn("flex flex-col gap-1", divider && "border-b border-border/60 pb-3")}><div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2.5"><h3 className="flex items-center gap-2 text-sm font-semibold tracking-tight text-foreground">{title}</h3>{badge}</div>{action}</div>{description ? <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p> : null}</div><div className={cn("min-w-0 pt-1", contentClassName)}>{children}</div></section>;
}
