"use client";

import { forwardRef, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { HOME_ROUTE, resolveServiceFromPath } from "@/data/services";

function formatHeaderDateText() {
  return new Date().toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const WorkspaceHeaderLeft = forwardRef<
  HTMLElement,
  {
    mode?: "date" | "title";
    dateText?: string;
    title?: string;
  }
>(function WorkspaceHeaderLeft({ mode = "date", dateText = "", title = "" }, ref) {
  const nextPath = usePathname();
  const [path, setPath] = useState(nextPath || "/");

  useEffect(() => {
    setPath(window.location.pathname || nextPath || "/");
    const onPop = () => setPath(window.location.pathname);
    const onNav = (event: Event) => {
      const detail = (event as CustomEvent<{ path?: string }>).detail;
      if (detail?.path) setPath(detail.path);
      else setPath(window.location.pathname);
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("sonrat-workspace-nav", onNav);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("sonrat-workspace-nav", onNav);
    };
  }, [nextPath]);

  const matchedService = useMemo(() => resolveServiceFromPath(path), [path]);

  const derived = useMemo(() => {
    const p = (path.split("?", 1)[0] ?? "").replace(/\/+$/, "") || "/";
    if (p === HOME_ROUTE || p === "/" || p === "/analytics" || p === "/dashboard" || p === "/overview") {
      return "HOME";
    }
    if (p === "/agents" || p.startsWith("/agents/")) {
      return "AGENTS";
    }
    if (p === "/sales/calls" || p.startsWith("/sales/calls/")) {
      return "OUTBOUND CALLS";
    }
    if (p === "/sales/reports" || p.startsWith("/sales/reports/")) {
      return "REPORTS";
    }
    if (p === "/sales" || p.startsWith("/sales/") || p === "/campaigns" || p.startsWith("/campaigns/")) {
      return "SALES";
    }
    if (p === "/support" || p.startsWith("/support/")) {
      return "CUSTOMER SUPPORT";
    }
    if (p === "/calling" || p.startsWith("/calling/") || p === "/calls" || p.startsWith("/calls/")) {
      return "CALLS";
    }
    if (p === "/company-agent" || p.startsWith("/company-agent/")) {
      return "COMPANY AGENT";
    }
    if (p === "/admin" || p.startsWith("/admin/") || p === "/admin-console" || p.startsWith("/admin-console/")) {
      return "ADMIN CONSOLE";
    }
    if (p === "/platform-admin" || p.startsWith("/platform-admin/")) {
      return "SUPER ADMIN CONSOLE";
    }
    if (matchedService) {
      return matchedService.title.toUpperCase();
    }
    const last = p.split("/").filter(Boolean).slice(-1)[0];
    return last ? last.replace(/[-_]/g, " ").toUpperCase() : "HOME";
  }, [path, matchedService]);

  if (mode === "title") {
    return (
      <div className="relative z-40 flex h-14 items-center">
        <h1
          ref={ref as React.Ref<HTMLHeadingElement>}
          className="relative z-40 whitespace-nowrap text-lg font-bold text-foreground"
        >
          {title}
        </h1>
      </div>
    );
  }

  return (
    <div className="relative z-40 flex h-14 min-w-0 items-center gap-2">
      <span
        ref={ref as React.Ref<HTMLSpanElement>}
        className="relative z-40 hidden whitespace-nowrap text-[11px] font-medium text-muted-foreground sm:inline"
      >
        {formatHeaderDateText() || dateText}
      </span>
      <span className="hidden select-none text-muted-foreground/50 sm:inline">•</span>
      <span className="truncate text-xs font-extrabold uppercase tracking-wide text-foreground sm:text-sm">
        {title || derived}
      </span>
    </div>
  );
});

export default WorkspaceHeaderLeft;
