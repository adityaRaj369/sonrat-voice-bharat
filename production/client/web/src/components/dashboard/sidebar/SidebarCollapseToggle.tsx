"use client";

import React from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import cx from "@/utils/cx";

export interface SidebarCollapseToggleProps {
  collapsed: boolean;
  onToggle: () => void;
  className?: string;
  id?: string;
}

export function SidebarCollapseToggle({
  collapsed,
  onToggle,
  className,
  id = "sonrat-sidebar-collapse-toggle",
}: SidebarCollapseToggleProps) {
  const label = collapsed ? "Expand sidebar" : "Collapse sidebar";
  const Icon = collapsed ? PanelLeftOpen : PanelLeftClose;

  const button = (
    <button
      id={id}
      type="button"
      onClick={onToggle}
      className={cx(
        "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-sidebar-border bg-sidebar text-sidebar-muted shadow-2xs transition-colors motion-reduce:transition-none hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 cursor-pointer",
        className,
      )}
      title={label}
      aria-label={label}
    >
      <Icon size={15} />
    </button>
  );

  return button;
}

export default React.memo(SidebarCollapseToggle);

