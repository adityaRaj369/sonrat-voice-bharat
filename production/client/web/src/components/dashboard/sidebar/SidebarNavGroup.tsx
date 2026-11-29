"use client";

import React from "react";
import cx from "@/utils/cx";

export interface SidebarNavGroupProps {
  label: string;
  collapsed: boolean;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export function SidebarNavGroup({
  label,
  collapsed,
  children,
  action,
  className,
}: SidebarNavGroupProps) {
  if (collapsed) {
    return (
      <div className={cx("my-1 px-1", className)}>
        <div className="h-px w-6 mx-auto bg-sidebar-border my-2" />
        <div className="flex flex-col items-center space-y-1">{children}</div>
      </div>
    );
  }

  return (
    <div className={cx("pt-3 pb-1", className)}>
      <div className="flex items-center justify-between px-3 pb-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-sidebar-muted select-none">
          {label}
        </span>
        {action}
      </div>
      <div className="space-y-0.5 px-2">{children}</div>
    </div>
  );
}

export default React.memo(SidebarNavGroup);

