"use client";

import { useEffect } from "react";
import { Bot, Home, Menu, Megaphone, Phone, X, type LucideIcon } from "lucide-react";
import cx from "@/utils/cx";
import MainSidebar from "@/components/dashboard/MainSidebar";
import type { ServiceDefinition } from "@/data/services";

type SidebarProps = React.ComponentProps<typeof MainSidebar>;

export function MobileNavigationDrawer({
  open,
  onClose,
  sidebarProps,
}: {
  open: boolean;
  onClose: () => void;
  sidebarProps: SidebarProps;
}) {
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, open]);

  return (
    <div
      className={cx(
        "fixed inset-0 z-[240] lg:hidden",
        open ? "pointer-events-auto" : "pointer-events-none",
      )}
      aria-hidden={!open}
    >
      <button
        type="button"
        aria-label="Close navigation"
        onClick={onClose}
        className={cx(
          "absolute inset-0 bg-black/65 backdrop-blur-sm transition-opacity",
          open ? "opacity-100" : "opacity-0",
        )}
      />
      <div
        className={cx(
          "absolute inset-y-0 left-0 w-[min(88vw,360px)] border-r border-sidebar-border bg-sidebar/95 shadow-2xl backdrop-blur-2xl transition-transform duration-200 ease-out",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-2 top-2 z-50 inline-flex h-11 w-11 items-center justify-center rounded-xl text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground"
          aria-label="Close navigation"
        >
          <X size={20} />
        </button>
        <MainSidebar {...sidebarProps} forceExpanded />
      </div>
    </div>
  );
}

const quickItems: Array<{
  key: string;
  label: string;
  route: string;
  icon: LucideIcon;
  permission?: string;
}> = [
  { key: "dashboard", label: "Home", route: "/dashboard", icon: Home },
  { key: "calls", label: "Calls", route: "/calls", icon: Phone },
  { key: "agents", label: "Agents", route: "/agents", icon: Bot, permission: "agents.show_menu" },
  { key: "sales", label: "Sales", route: "/sales", icon: Megaphone, permission: "campaigns.show_menu" },
];

export function MobileBottomNavigation({
  path,
  can,
  onNavigate,
  onMore,
}: {
  path: string;
  can: (permission: string) => boolean;
  onNavigate: (service: Pick<ServiceDefinition, "key" | "route">) => void;
  onMore: () => void;
}) {
  const permitted = quickItems.filter((item) => !item.permission || can(item.permission));
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-[180] grid h-[calc(3.75rem+env(safe-area-inset-bottom))] border-t border-white/10 bg-background/80 px-1 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_32px_rgba(0,0,0,0.24)] backdrop-blur-2xl supports-[backdrop-filter]:bg-background/70 lg:hidden"
      style={{ gridTemplateColumns: `repeat(${permitted.slice(0, 4).length + 1}, minmax(0, 1fr))` }}
      aria-label="Primary mobile navigation"
    >
      {permitted.slice(0, 4).map((item) => {
        const active = item.route === "/dashboard"
          ? path === "/" || path === "/dashboard" || path.startsWith("/analytics")
          : path === item.route || path.startsWith(`${item.route}/`);
        const Icon = item.icon;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onNavigate(item)}
            className={cx(
              "flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10px] font-semibold transition active:scale-[0.94]",
              active ? "text-primary" : "text-muted-foreground hover:text-foreground",
            )}
            aria-current={active ? "page" : undefined}
          >
            <Icon size={20} strokeWidth={active ? 2.4 : 1.9} />
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
      <button
        type="button"
        onClick={onMore}
        className="flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10px] font-semibold text-muted-foreground transition active:scale-[0.94] hover:text-foreground"
      >
        <Menu size={20} />
        <span>More</span>
      </button>
    </nav>
  );
}
