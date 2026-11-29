"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";

export type StatusFilterOption = {
  value: string;
  label: string;
  description?: string;
  dotClass?: string;
  textClass?: string;
};

const DEFAULT_OPTIONS: StatusFilterOption[] = [
  {
    value: "",
    label: "All Status",
    description: "Show all records",
    dotClass: "bg-slate-400",
    textClass: "text-foreground",
  },
  {
    value: "PUBLISHED",
    label: "Live / Enabled",
    description: "Active published records",
    dotClass: "bg-emerald-500",
    textClass: "text-emerald-400",
  },
  {
    value: "DRAFT",
    label: "Draft",
    description: "Unpublished draft records",
    dotClass: "bg-amber-500",
    textClass: "text-amber-400",
  },
  {
    value: "ARCHIVED",
    label: "Archived",
    description: "Inactive / archived records",
    dotClass: "bg-rose-500",
    textClass: "text-rose-400",
  },
];

export type StatusFilterDropdownProps = {
  value?: string;
  onChange?: (value: string) => void;
  options?: StatusFilterOption[];
  label?: string;
  disabled?: boolean;
  triggerHeightClass?: string;
};

export default function StatusFilterDropdown({
  value = "",
  onChange,
  options = DEFAULT_OPTIONS,
  disabled = false,
  triggerHeightClass = "h-11 sm:h-8",
}: StatusFilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<{
    top: number;
    left: number;
    minWidth: number;
  } | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const selected = options.find((option) => option.value === value) || options[0];

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!wrapperRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;

    const updateMenuPosition = () => {
      const rect = wrapperRef.current?.getBoundingClientRect();
      if (!rect) return;
      const viewportWidth = typeof window !== "undefined" ? window.innerWidth : 1200;
      const minWidth = Math.max(rect.width, 190);
      setMenuPosition({
        top: rect.bottom + 6,
        left: Math.max(8, Math.min(rect.left, viewportWidth - minWidth - 8)),
        minWidth,
      });
    };

    updateMenuPosition();
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);

    return () => {
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  const menu =
    open && menuPosition && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            className="fixed z-[9999] overflow-hidden rounded-xl border border-border bg-card p-1 shadow-2xl animate-in fade-in zoom-in-95 duration-100"
            role="listbox"
            style={{
              top: `${menuPosition.top}px`,
              left: `${menuPosition.left}px`,
              minWidth: `${menuPosition.minWidth}px`,
            }}
          >
            {options.map((option) => (
              <button
                key={option.value || "empty"}
                type="button"
                className={`flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left transition-colors hover:bg-muted/60 cursor-pointer ${
                  option.value === value ? "bg-muted/40 font-semibold" : ""
                }`}
                onClick={() => {
                  onChange?.(option.value);
                  setOpen(false);
                }}
              >
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                    option.dotClass || "bg-slate-400"
                  }`}
                />
                <div>
                  <div className={`text-[12px] font-semibold ${option.textClass || "text-foreground"}`}>
                    {option.label}
                  </div>
                  {option.description && (
                    <div className="text-[10px] text-muted-foreground">{option.description}</div>
                  )}
                </div>
              </button>
            ))}
          </div>,
          document.body,
        )
      : null;

  return (
    <div ref={wrapperRef} className="relative min-w-0 flex-1 sm:inline-block sm:flex-none">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex ${triggerHeightClass} w-full items-center justify-between gap-2 rounded-lg border border-border bg-card/60 px-2.5 text-[11px] font-medium text-muted-foreground/85 outline-none transition-colors hover:border-border hover:text-foreground sm:w-auto ${
          disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"
        }`}
      >
        <span
          className={`h-2 w-2 rounded-full ${selected?.dotClass || "bg-slate-400"}`}
        />
        <span>{selected?.label || "Status"}</span>
        <ChevronDown size={12} className="text-muted-foreground ml-0.5" />
      </button>
      {menu}
    </div>
  );
}
