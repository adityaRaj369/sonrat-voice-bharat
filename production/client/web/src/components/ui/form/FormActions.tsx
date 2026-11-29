"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface FormActionsProps { leftActions?: React.ReactNode; rightActions?: React.ReactNode; children?: React.ReactNode; sticky?: boolean; className?: string; }

export function FormActions({ leftActions, rightActions, children, sticky = true, className }: FormActionsProps) {
  return <footer className={cn("flex shrink-0 items-center justify-between gap-3 border-t border-border/80 bg-card/98 px-4 py-3.5 shadow-xs backdrop-blur-md transition-colors sm:px-8 sm:py-4", sticky && "sticky bottom-0 z-20", className)}>{children || <><div className="flex items-center gap-2 sm:gap-2.5">{leftActions}</div><div className="ml-auto flex items-center gap-2 sm:gap-3">{rightActions}</div></>}</footer>;
}
