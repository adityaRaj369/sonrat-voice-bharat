"use client";

import React, { useRef } from "react";
import { Search, X } from "lucide-react";
import cx from "@/utils/cx";

export interface SidebarSearchProps {
  collapsed: boolean;
  value: string;
  onChange: (query: string) => void;
  placeholder?: string;
  onKeyDown?: (event: React.KeyboardEvent<HTMLInputElement>) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  className?: string;
}

export function SidebarSearch({
  collapsed,
  value,
  onChange,
  placeholder = "Search navigation...",
  onKeyDown,
  inputRef: externalRef,
  className,
}: SidebarSearchProps) {
  const internalRef = useRef<HTMLInputElement | null>(null);
  const activeRef = externalRef || internalRef;

  if (collapsed) {
    return null;
  }

  return (
    <div className={cx("px-3 pt-2 pb-2", className)}>
      <div
        onClick={() => activeRef.current?.focus()}
        className="group relative flex h-9 w-full cursor-text items-center rounded-xl border border-sidebar-border bg-sidebar-accent/50 px-3 transition-all hover:border-sidebar-border hover:bg-sidebar-accent/70 focus-within:border-sidebar-selected-foreground/60 focus-within:ring-1 focus-within:ring-sidebar-selected-foreground/40 shadow-2xs"
      >
        <Search
          size={14}
          className="pointer-events-none shrink-0 text-sidebar-muted transition-colors group-focus-within:text-sidebar-foreground"
        />
        <input
          ref={activeRef}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          style={{
            background: "transparent",
            border: "none",
            outline: "none",
            boxShadow: "none",
          }}
          className="h-full w-full !bg-transparent !border-0 !border-none pl-2.5 pr-8 text-[12px] font-medium text-sidebar-foreground placeholder:text-sidebar-muted !outline-none focus:!outline-none focus-visible:!outline-none focus:!ring-0 focus-visible:!ring-0 !shadow-none appearance-none"
        />
        {value ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange("");
              activeRef.current?.focus();
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-4 w-4 items-center justify-center rounded-sm text-sidebar-muted hover:text-sidebar-foreground transition-colors cursor-pointer"
            aria-label="Clear search"
          >
            <X size={13} />
          </button>
        ) : (
          <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-5 select-none items-center rounded border border-sidebar-border bg-sidebar-accent/80 px-1.5 font-mono text-[10px] font-semibold text-sidebar-muted shadow-2xs">
            ⌘K
          </kbd>
        )}
      </div>
    </div>
  );
}

export default React.memo(SidebarSearch);
