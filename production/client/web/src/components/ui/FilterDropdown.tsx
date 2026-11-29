"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import cx from "@/utils/cx";

export type FilterDropdownOption = {
  value: string;
  label: string;
  description?: string;
};

export type FilterDropdownProps = {
  value?: string;
  onChange?: (value: string) => void;
  options: (FilterDropdownOption | string)[];
  allLabel?: string;
  allValue?: string;
  disabled?: boolean;
  triggerHeightClass?: string;
  className?: string;
};

export default function FilterDropdown({
  value = "",
  onChange,
  options = [],
  allLabel = "All",
  allValue = "",
  disabled = false,
  triggerHeightClass = "h-11 sm:h-8",
  className,
}: FilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<{
    top: number;
    left: number;
    minWidth: number;
  } | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const normalizedOptions: FilterDropdownOption[] = useMemo(() => {
    const list: FilterDropdownOption[] = [
      { value: allValue, label: allLabel },
    ];
    options.forEach((opt) => {
      if (typeof opt === "string") {
        if (opt !== allValue) {
          list.push({ value: opt, label: opt });
        }
      } else if (opt && opt.value !== allValue) {
        list.push(opt);
      }
    });
    return list;
  }, [allLabel, allValue, options]);

  const selected = useMemo(() => {
    return normalizedOptions.find((opt) => opt.value === value) || normalizedOptions[0];
  }, [normalizedOptions, value]);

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
      const minWidth = Math.max(rect.width, 160);
      const left = Math.max(8, Math.min(rect.left, viewportWidth - minWidth - 8));
      setMenuPosition({
        top: rect.bottom + 6,
        left,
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

  const isFiltered = Boolean(value && value !== allValue);

  const menu =
    open && menuPosition && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            className="fixed z-[9999] max-h-64 overflow-y-auto rounded-xl border border-border bg-card p-1 shadow-2xl animate-in fade-in zoom-in-95 duration-100"
            role="listbox"
            style={{
              top: `${menuPosition.top}px`,
              left: `${menuPosition.left}px`,
              minWidth: `${menuPosition.minWidth}px`,
            }}
          >
            {normalizedOptions.map((option) => {
              const isSelected = option.value === value || (!value && option.value === allValue);
              return (
                <button
                  key={option.value || "all"}
                  type="button"
                  className={cx(
                    "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-1.5 text-left text-[11px] font-semibold transition-colors hover:bg-muted/60 cursor-pointer",
                    isSelected
                      ? "bg-muted/40 font-semibold text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  onClick={() => {
                    onChange?.(option.value);
                    setOpen(false);
                  }}
                >
                  <span className="truncate">{option.label}</span>
                  {isSelected ? <Check size={12} className="text-primary shrink-0" /> : null}
                </button>
              );
            })}
          </div>,
          document.body,
        )
      : null;

  return (
    <div ref={wrapperRef} className={cx("relative min-w-0 flex-1 sm:inline-block sm:flex-none", className)}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={cx(
          "inline-flex w-full items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 text-[11px] font-medium outline-none transition-colors hover:border-border hover:text-foreground sm:w-auto",
          triggerHeightClass,
          isFiltered ? "text-foreground border-border" : "text-muted-foreground",
          disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer",
        )}
      >
        <span className="truncate">{selected?.label || allLabel}</span>
        <ChevronDown
          size={12}
          className={cx(
            "text-muted-foreground ml-0.5 transition-transform shrink-0",
            open && "rotate-180",
          )}
        />
      </button>
      {menu}
    </div>
  );
}
