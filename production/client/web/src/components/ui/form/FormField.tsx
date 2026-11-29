"use client";

import * as React from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export interface FormFieldProps { id?: string; htmlFor?: string; label?: React.ReactNode; required?: boolean; optional?: boolean; description?: React.ReactNode; error?: string; className?: string; children: React.ReactNode; }

export function FormField({ id, htmlFor, label, required, optional, description, error, className, children }: FormFieldProps) {
  const targetId = htmlFor || id;
  const descriptionId = targetId && description ? `${targetId}-desc` : undefined;
  const errorId = targetId && error ? `${targetId}-err` : undefined;
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      {label ? <div className="mb-0.5 flex items-center justify-between gap-2"><label htmlFor={targetId} className="flex select-none items-center gap-1.5 text-[13px] font-medium text-slate-700 dark:text-slate-300"><span>{label}</span>{required ? <span className="text-xs font-bold text-destructive" aria-label="required">*</span> : null}{optional ? <span className="rounded border border-border/40 bg-muted/60 px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">(optional)</span> : null}</label></div> : null}
      <div className="relative">{React.isValidElement(children) && (descriptionId || errorId) ? React.cloneElement(children as React.ReactElement<{ "aria-describedby"?: string; "aria-invalid"?: boolean }>, { "aria-describedby": [errorId, descriptionId].filter(Boolean).join(" ") || undefined, "aria-invalid": error ? true : undefined }) : children}</div>
      {description ? <p id={descriptionId} className="text-[11px] leading-normal text-muted-foreground">{description}</p> : null}
      {error ? <p id={errorId} role="alert" className="flex items-center gap-1.5 text-[11px] font-medium leading-normal text-destructive"><AlertCircle size={12} className="shrink-0" /><span>{error}</span></p> : null}
    </div>
  );
}
