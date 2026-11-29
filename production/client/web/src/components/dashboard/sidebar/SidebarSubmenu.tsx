"use client";

import React, { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import cx from "@/utils/cx";
import type { NavItemConfig, NavSubItem } from "./sidebar-config";
import { isRouteActive } from "./sidebar-config";

export interface SidebarSubmenuProps {
  item: NavItemConfig;
  currentPath: string;
  collapsed: boolean;
  onNavigate: (route: string, key?: string) => void;
  can: (permission: string) => boolean;
  searchQuery?: string;
}

export function SidebarSubmenu({
  item,
  currentPath,
  collapsed,
  onNavigate,
  can,
  searchQuery,
}: SidebarSubmenuProps) {
  const Icon = item.icon;
  const subitems = (item.subitems || []).filter(
    (sub) => !sub.permission || can(sub.permission),
  );

  // Find which subitem is the most specific match for currentPath
  const activeSubitemRoute = React.useMemo(() => {
    const matches = subitems.filter(
      (sub) =>
        currentPath === sub.route || currentPath.startsWith(`${sub.route}/`),
    );
    if (matches.length === 0) return null;
    // Longest / most specific route takes priority (e.g. /whatsapp/inbox beats /whatsapp)
    return [...matches].sort((a, b) => b.route.length - a.route.length)[0]?.route ?? null;
  }, [currentPath, subitems]);

  const isParentActive = isRouteActive(currentPath, item.route, true);
  const isAnyChildActive = activeSubitemRoute !== null;
  const isOverallActive = isParentActive || isAnyChildActive;

  const isSearchActive = Boolean(searchQuery && searchQuery.trim());
  const normalizedQuery = searchQuery?.trim().toLowerCase() || "";
  const [isOpenState, setIsOpenState] = useState(() => isOverallActive);

  // Auto-expand if a search query matches or child route is active
  const isOpen = isSearchActive ? true : isOpenState;

  useEffect(() => {
    if (isOverallActive) {
      setIsOpenState(true);
    }
  }, [isOverallActive]);

  const visibleSubitems = isSearchActive
    ? subitems.filter(
        (sub) =>
          sub.title.toLowerCase().includes(normalizedQuery) ||
          item.title.toLowerCase().includes(normalizedQuery) ||
          Boolean(item.description?.toLowerCase().includes(normalizedQuery)),
      )
    : subitems;

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => onNavigate(item.route, item.key)}
        className={cx(
          "relative mx-auto flex h-10 w-10 items-center justify-center rounded-lg transition-colors motion-reduce:transition-none cursor-pointer",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-1",
          isOverallActive
            ? "bg-sidebar-selected text-sidebar-selected-foreground font-semibold shadow-2xs"
            : "text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground",
        )}
        aria-label={item.title}
        aria-current={isOverallActive ? "page" : undefined}
      >
        {isOverallActive && <span className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r bg-sidebar-selected-foreground" aria-hidden="true" />}
        <Icon size={16} className={isOverallActive ? "text-sidebar-selected-foreground" : "text-sidebar-muted"} />
      </button>
    );
  }

  return (
    <div className="space-y-0.5">
      {/* Parent Nav Item */}
      <div
        className={cx(
          "group relative flex h-[38px] w-full items-center justify-between rounded-lg px-2.5 transition-colors motion-reduce:transition-none",
          isOverallActive
            ? "bg-sidebar-selected text-sidebar-selected-foreground font-semibold"
            : "text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground",
        )}
      >
        {isOverallActive && (
          <span
            className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-sidebar-selected-foreground"
            aria-hidden="true"
          />
        )}
        <button
          type="button"
          onClick={() => {
            setIsOpenState(true);
            onNavigate(item.route, item.key);
          }}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded"
          aria-current={isParentActive ? "page" : undefined}
        >
          <span className="flex h-5 w-5 shrink-0 items-center justify-center">
            <Icon
              size={16}
              className={cx(
                "transition-colors motion-reduce:transition-none",
                isOverallActive
                  ? "text-sidebar-selected-foreground"
                  : "text-sidebar-muted group-hover:text-sidebar-foreground",
              )}
            />
          </span>
          <span className="truncate text-[13px] font-medium leading-5">
            {item.title}
          </span>
        </button>

        {/* Submenu Expand/Collapse Chevron Toggle */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpenState((prev) => !prev);
          }}
          className="flex h-6 w-6 items-center justify-center rounded text-sidebar-muted transition-colors hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 cursor-pointer"
          title={isOpen ? "Collapse submenu" : "Expand submenu"}
          aria-label={isOpen ? `Collapse ${item.title} submenu` : `Expand ${item.title} submenu`}
          aria-expanded={isOpen}
        >
          <ChevronDown
            size={14}
            className={cx(
              "transition-transform duration-200 motion-reduce:transition-none",
              isOpen ? "rotate-0" : "-rotate-90",
            )}
          />
        </button>
      </div>

      {/* Accordion Subitems */}
      {isOpen && visibleSubitems.length > 0 && (
        <div className="relative ml-5 space-y-0.5 border-l border-sidebar-border pl-3 pt-0.5 pb-1">
          {visibleSubitems.map((sub: NavSubItem) => {
            const isSubActive = sub.route === activeSubitemRoute;
            const SubIcon = sub.icon;

            return (
              <button
                key={sub.route}
                type="button"
                onClick={() => onNavigate(sub.route, sub.key)}
                className={cx(
                  "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-xs transition-colors motion-reduce:transition-none cursor-pointer",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                  isSubActive
                    ? "font-semibold text-sidebar-selected-foreground bg-sidebar-selected"
                    : "font-normal text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground",
                )}
                aria-current={isSubActive ? "page" : undefined}
              >
                {SubIcon ? (
                  <SubIcon
                    size={13}
                    className={cx(
                      "shrink-0",
                      isSubActive ? "text-sidebar-selected-foreground" : "text-sidebar-muted",
                    )}
                  />
                ) : (
                  <span
                    className={cx(
                      "h-1.5 w-1.5 shrink-0 rounded-full",
                      isSubActive ? "bg-sidebar-selected-foreground" : "bg-sidebar-muted/40",
                    )}
                  />
                )}
                <span className="truncate">{sub.title}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default React.memo(SidebarSubmenu);

