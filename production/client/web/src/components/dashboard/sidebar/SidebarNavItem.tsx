"use client";

import React from "react";
import type { LucideIcon } from "lucide-react";
import cx from "@/utils/cx";

export interface SidebarNavItemProps {
  id?: string;
  title: string;
  icon: LucideIcon;
  active?: boolean;
  collapsed?: boolean;
  onClick: () => void;
  badge?: string | number;
  description?: string;
  rightAction?: React.ReactNode;
  className?: string;
}

export function SidebarNavItem({
  id,
  title,
  icon: Icon,
  active = false,
  collapsed = false,
  onClick,
  badge,
  description,
  rightAction,
  className,
}: SidebarNavItemProps) {
  if (collapsed) {
    return (
      <button
        id={id}
        type="button"
        onClick={onClick}
        className={cx(
          "relative mx-auto flex h-10 w-10 items-center justify-center rounded-lg transition-colors motion-reduce:transition-none cursor-pointer",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-1",
          active
            ? "bg-sidebar-selected text-sidebar-selected-foreground font-semibold shadow-2xs"
            : "text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground",
          className,
        )}
        aria-label={title}
        aria-current={active ? "page" : undefined}
      >
        {active && <span className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r bg-sidebar-selected-foreground" aria-hidden="true" />}
        <Icon size={16} className={active ? "text-sidebar-selected-foreground" : "text-sidebar-muted"} />
      </button>
    );
  }

  return (
    <div
      className={cx(
        "group relative flex h-[38px] w-full items-center rounded-lg px-2.5 transition-colors",
        active
          ? "bg-sidebar-selected text-sidebar-selected-foreground font-semibold"
          : "text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground",
        className,
      )}
    >
      {active && (
        <span
          className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-sidebar-selected-foreground"
          aria-hidden="true"
        />
      )}
      <button
        id={id}
        type="button"
        onClick={onClick}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded"
        aria-current={active ? "page" : undefined}
      >
        <span className="flex h-5 w-5 shrink-0 items-center justify-center">
          <Icon
            size={16}
            className={cx(
              "transition-colors",
              active
                ? "text-sidebar-selected-foreground"
                : "text-sidebar-muted group-hover:text-sidebar-foreground",
            )}
          />
        </span>
        <span className="truncate text-[13px] font-medium leading-5">
          {title}
        </span>
      </button>

      {badge ? (
        <span className="ml-auto rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
          {badge}
        </span>
      ) : null}

      {rightAction ? (
        <div className="ml-auto flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
          {rightAction}
        </div>
      ) : null}
    </div>
  );
}

export default React.memo(SidebarNavItem);

