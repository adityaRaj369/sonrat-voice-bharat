"use client";

import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import cx from "@/utils/cx";
import { useSidebarCollapsed } from "@/hooks/useSidebarCollapsed";

function formatHeaderDate() {
  return new Date().toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function WorkspaceLayout({
  sidebar,
  headerLeft,
  headerDescription,
  headerRight,
  children,
  headerTabWidth,
  environment,
  onGoHome,
  onOpenMobileNavigation,
  mobileNavigation,
  mobileBottomNavigation,
}: {
  sidebar?: React.ReactNode;
  headerLeft?: React.ReactNode;
  headerDescription?: React.ReactNode;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
  loadDashboardStyles?: boolean;
  headerTabWidth?: number;
  environment?: string;
  onGoHome?: () => void;
  onOpenMobileNavigation?: () => void;
  mobileNavigation?: React.ReactNode;
  mobileBottomNavigation?: React.ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useSidebarCollapsed();

  const path = pathname || "/";
  const last = path === "/" ? "home" : path.split("/").filter(Boolean).slice(-1)[0] || "home";
  const human = last
    .replace(/[-_]/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(" ")
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(" ");

  const defaultHeaderLeft = (
    <div className="relative z-40 flex h-14 items-center gap-2">
      <span className="whitespace-nowrap text-[11px] font-medium text-muted-foreground">
        {formatHeaderDate()}
      </span>
      <span className="select-none text-muted-foreground/60">•</span>
      <span className="ml-2 text-sm font-extrabold uppercase tracking-wide text-foreground">
        {human}
      </span>
    </div>
  );

  return (
    <div data-workspace-shell="true" className="flex h-[100dvh] w-full overflow-hidden bg-background font-sans text-foreground">
      <div
        className={cx(
          "hidden shrink-0 overflow-hidden transition-[width] duration-300 ease-in-out lg:block",
          collapsed ? "w-16" : "w-60",
        )}
      >
        {sidebar || null}
      </div>

      <div className="relative flex flex-1 flex-col overflow-hidden bg-[#f6f8fb] dark:bg-background">
        <header className="relative z-30 flex h-14 shrink-0 items-center justify-between border-b border-border bg-card px-3 backdrop-blur dark:border-border dark:bg-background/95 sm:px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={onOpenMobileNavigation}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>
            {headerLeft ? headerLeft : defaultHeaderLeft}
          </div>
          <div className="flex min-w-0 items-center gap-2 sm:gap-4">
            {headerDescription ? <div className="mr-4 hidden md:block">{headerDescription}</div> : null}
            {headerRight}
          </div>
        </header>

        <div className="relative z-10 flex flex-1 flex-col overflow-hidden px-0 pb-[calc(3.75rem+env(safe-area-inset-bottom))] pt-0 sm:px-3 sm:pt-3 lg:px-5 lg:pb-4 lg:pt-4">
          <main className="flex flex-1 flex-col overflow-hidden border-border bg-card shadow-sm sm:rounded-xl sm:border">
            {children}
          </main>
        </div>
      </div>
      {mobileNavigation}
      {mobileBottomNavigation}
    </div>
  );
}
