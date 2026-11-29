"use client";

import React from "react";
import { Search } from "lucide-react";
import { SidebarCollapseToggle } from "./SidebarCollapseToggle";

export interface SidebarHeaderProps {
  collapsed: boolean;
  onGoHome: () => void;
  onToggleCollapse: () => void;
  onSearch: () => void;
}

export function SidebarHeader({
  collapsed,
  onGoHome,
  onToggleCollapse,
  onSearch,
}: SidebarHeaderProps) {
  if (collapsed) {
    return (
      <div className="flex min-h-20 shrink-0 flex-col items-center justify-center gap-1 border-b border-sidebar-border px-1 py-2">
        <button
          type="button"
          onClick={onSearch}
          className="z-10 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-sidebar-muted transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          title="Search navigation"
          aria-label="Search navigation"
        >
          <Search size={15} />
        </button>
        <SidebarCollapseToggle
          collapsed={true}
          onToggle={onToggleCollapse}
        />
      </div>
    );
  }

  return (
    <div className="flex h-14 shrink-0 items-center justify-between border-b border-sidebar-border px-4">
      <button
        type="button"
        onClick={onGoHome}
        className="group flex min-w-0 items-center gap-2.5 text-left transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-md cursor-pointer"
        aria-label="Go to Sonrat Dashboard"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/sonrat-logo.png"
          alt="Sonrat"
          className="h-7 w-7 shrink-0 object-contain rounded-md border border-sidebar-border bg-sidebar shadow-2xs transition-transform group-hover:scale-105"
        />
        <span className="truncate text-sm font-bold tracking-tight text-sidebar-foreground">
          Sonrat
        </span>
      </button>

      <div className="flex items-center gap-1">
        <SidebarCollapseToggle collapsed={collapsed} onToggle={onToggleCollapse} className="hidden h-8 w-8 lg:inline-flex" />
      </div>
    </div>
  );
}

export default React.memo(SidebarHeader);

