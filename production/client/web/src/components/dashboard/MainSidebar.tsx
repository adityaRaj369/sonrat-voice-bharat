"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LayoutGrid } from "lucide-react";
import cx from "@/utils/cx";
import type { ServiceDefinition } from "@/data/services";
import { HOME_ROUTE } from "@/data/services";
import { useSidebarCollapsed } from "@/hooks/useSidebarCollapsed";
import { useWorkspacePath } from "@/components/workspace/WorkspaceNav";

import {
  PRIMARY_NAV_GROUPS,
  isRouteActive,
  type NavGroupConfig,
  type NavItemConfig,
} from "./sidebar/sidebar-config";
import { SidebarHeader } from "./sidebar/SidebarHeader";
import { SidebarSearch } from "./sidebar/SidebarSearch";
import { SidebarNavGroup } from "./sidebar/SidebarNavGroup";
import { SidebarNavItem } from "./sidebar/SidebarNavItem";
import { SidebarSubmenu } from "./sidebar/SidebarSubmenu";
import { SidebarFooter } from "./sidebar/SidebarFooter";

export interface MainSidebarProps {
  user?: { name?: string | null; email?: string | null; avatar?: string | null } | null;
  can: (permission: string) => boolean;
  env?: string;
  activeNav?: string;
  activeServiceKey?: string;
  onGoHome: () => void;
  servicesOpen?: boolean;
  serviceQuery?: string;
  onChangeServiceQuery?: (value: string) => void;
  serviceSearchResults?: ServiceDefinition[];
  onToggleServices?: () => void;
  pinnedServices?: ServiceDefinition[];
  recentServices?: Array<{ svc: ServiceDefinition; ts?: number }>;
  onServiceClick: (svc: ServiceDefinition) => void;
  onPinToggle?: (key: string) => void;
  onLogout: () => void;
  forceExpanded?: boolean;
}

/**
 * Enterprise Sonrat MainSidebar.
 * Highly cohesive, configuration-driven, keyboard-accessible navigation
 * supporting both expanded (240px) and collapsed (64px) view modes.
 */
function MainSidebar({
  user,
  can,
  env,
  onGoHome,
  serviceQuery,
  onChangeServiceQuery,
  onServiceClick,
  onLogout,
  forceExpanded = false,
}: MainSidebarProps) {
  const currentPath = useWorkspacePath();
  const [collapsed, setCollapsed] = useSidebarCollapsed();
  const [internalQuery, setInternalQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // WorkspaceLayout keeps a 64px rail when collapsed. Keep the sidebar and
  // layout on the same state so the rail never renders an expanded sidebar
  // clipped inside the collapsed width.
  const isCollapsed = forceExpanded ? false : collapsed;

  const canCheck = useCallback(
    (permission?: string) => {
      if (!permission) return true;
      return typeof can === "function" ? can(permission) : false;
    },
    [can],
  );

  const activeQuery = serviceQuery ?? internalQuery;

  // Listen for global Ctrl+K / Cmd+K and seam search focus events
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const handleFocusRequest = () => {
      setCollapsed(false);
      window.setTimeout(() => {
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        searchInputRef.current?.scrollIntoView({ block: "nearest" });
      }, 50);
    };

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        handleFocusRequest();
      }
    };

    window.addEventListener("seam-focus-service-search", handleFocusRequest);
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => {
      window.removeEventListener("seam-focus-service-search", handleFocusRequest);
      window.removeEventListener("keydown", handleGlobalKeyDown);
    };
  }, [setCollapsed]);

  const handleSearchChange = useCallback(
    (nextQuery: string) => {
      if (typeof onChangeServiceQuery === "function") {
        onChangeServiceQuery(nextQuery);
      } else {
        setInternalQuery(nextQuery);
      }
    },
    [onChangeServiceQuery],
  );

  const handleExpandAndFocusSearch = useCallback(() => {
    setCollapsed(false);
    window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 100);
  }, [setCollapsed]);

  const handleNavigate = useCallback(
    (route: string, key?: string) => {
      if (activeQuery) {
        handleSearchChange("");
      }
      if (route === HOME_ROUTE) {
        onGoHome();
        return;
      }
      onServiceClick({
        key: key || route.replace("/", ""),
        title: "",
        route,
        icon: LayoutGrid,
        description: "",
        group: "Workspace",
      });
    },
    [activeQuery, handleSearchChange, onGoHome, onServiceClick],
  );

  // Filter primary navigation groups based on permission and search query
  const normalizedQuery = activeQuery.trim().toLowerCase();

  const filteredGroups = useMemo(() => {
    return PRIMARY_NAV_GROUPS.map((group) => {
      const permittedItems = group.items.filter((item) => canCheck(item.permission));
      if (!normalizedQuery) {
        return { ...group, items: permittedItems };
      }
      const matchedItems = permittedItems.filter((item) => {
        const titleMatch = item.title.toLowerCase().includes(normalizedQuery);
        const descMatch = item.description?.toLowerCase().includes(normalizedQuery);
        const subMatch = item.subitems?.some(
          (s) =>
            s.title.toLowerCase().includes(normalizedQuery) && canCheck(s.permission),
        );
        return titleMatch || descMatch || subMatch;
      });
      return { ...group, items: matchedItems };
    }).filter((group) => group.items.length > 0);
  }, [canCheck, normalizedQuery]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleSearchChange("");
        searchInputRef.current?.blur();
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        const firstGroup = filteredGroups[0];
        const firstItem = firstGroup?.items[0];
        if (firstItem) {
          if (firstItem.subitems && firstItem.subitems.length > 0) {
            const firstSub =
              firstItem.subitems.find(
                (s) =>
                  s.title.toLowerCase().includes(normalizedQuery) && canCheck(s.permission),
              ) || firstItem.subitems[0];
            if (firstSub) {
              handleNavigate(firstSub.route, firstSub.key);
            }
          } else {
            handleNavigate(firstItem.route, firstItem.key);
          }
        }
      }
    },
    [canCheck, filteredGroups, handleNavigate, handleSearchChange, normalizedQuery],
  );

  return (
    <aside
      className={cx(
        "relative flex h-full flex-col bg-sidebar border-r border-sidebar-border text-sidebar-foreground select-none transition-[width] duration-200 ease-in-out motion-reduce:transition-none",
        isCollapsed ? "w-full lg:w-16" : "w-full lg:w-60",
      )}
      aria-label="Application sidebar"
    >
      {/* 1. Header with Logo, Title, and Collapse toggle */}
      <SidebarHeader
        collapsed={isCollapsed}
        onGoHome={onGoHome}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
        onSearch={handleExpandAndFocusSearch}
      />

      {/* 2. Navigation search */}
      <SidebarSearch
        collapsed={isCollapsed}
        value={activeQuery}
        onChange={handleSearchChange}
        onKeyDown={handleKeyDown}
        inputRef={searchInputRef}
      />

      {/* 3. Main Navigation Scrollable Container */}
      <nav
        className={cx(
          "flex-1 overflow-y-auto overflow-x-hidden py-1.5 space-y-3",
          isCollapsed ? "px-1" : "px-1.5",
        )}
      >
        {filteredGroups.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs">
            <p className="font-semibold text-sidebar-foreground">No matches found</p>
            <p className="mt-1 text-[11px] text-sidebar-muted">
              No navigation items match &ldquo;{activeQuery}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => handleSearchChange("")}
              className="mt-3 inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10 transition-colors cursor-pointer"
            >
              Clear search
            </button>
          </div>
        ) : (
          filteredGroups.map((group: NavGroupConfig) => (
            <SidebarNavGroup
              key={group.key}
              label={group.label}
              collapsed={isCollapsed}
            >
              {group.items.map((item: NavItemConfig) => {
                if (item.subitems && item.subitems.length > 0) {
                  return (
                    <SidebarSubmenu
                      key={item.key}
                      item={item}
                      currentPath={currentPath}
                      collapsed={isCollapsed}
                      onNavigate={handleNavigate}
                      can={canCheck}
                      searchQuery={activeQuery}
                    />
                  );
                }

              const isActive = isRouteActive(currentPath, item.route);
              return (
                <SidebarNavItem
                  key={item.key}
                  id={`nav-${item.key}`}
                  title={item.title}
                  icon={item.icon}
                  active={isActive}
                  collapsed={isCollapsed}
                  onClick={() => handleNavigate(item.route, item.key)}
                  badge={item.badge}
                  description={item.description}
                />
              );
            })}
            </SidebarNavGroup>
          ))
        )}
      </nav>

      {/* 4. Footer with User profile and Sign Out */}
      <SidebarFooter
        user={user}
        env={env}
        collapsed={isCollapsed}
        onLogout={onLogout}
      />
    </aside>
  );
}

export default React.memo(MainSidebar);

