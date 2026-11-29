import type * as React from "react";
import { cn } from "@/lib/utils";

export function Label({
  className,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn(
        "mb-1.5 block text-[13px] font-medium text-slate-700 dark:text-slate-300",
        className,
      )}
      {...props}
    />
  );
}

export function Field({
  label,
  htmlFor,
  error,
  description,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <div className="mb-0.5 flex items-center justify-between gap-2">
        <Label htmlFor={htmlFor} className="mb-0 text-[13px] font-medium">
          {label}
        </Label>
      </div>
      {children}
      {description ? <p className="text-[11px] leading-normal text-muted-foreground">{description}</p> : null}
      {error ? <p role="alert" className="text-[11px] font-medium leading-normal text-destructive">{error}</p> : null}
    </div>
  );
}
