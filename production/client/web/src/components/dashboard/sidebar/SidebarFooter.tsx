"use client";

import React, { useEffect, useMemo, useState } from "react";
import { LogOut, User as UserIcon } from "lucide-react";
import cx from "@/utils/cx";
import { resolveEnvironmentBadge } from "@/utils/environmentBadge";
import { Tooltip } from "@/components/ui/tooltip";

export interface SidebarFooterProps {
  user?: { name?: string | null; email?: string | null; avatar?: string | null } | null;
  env?: string;
  collapsed: boolean;
  onLogout: () => void;
}

export function SidebarFooter({
  user,
  env,
  collapsed,
  onLogout,
}: SidebarFooterProps) {
  const [runtimeEnv, setRuntimeEnv] = useState<string | null>(env || null);

  useEffect(() => {
    let active = true;
    fetch("/runtime-config", { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("Unable to load runtime configuration");
        return response.json() as Promise<{ environment?: string }>;
      })
      .then((config) => {
        if (active && config.environment) setRuntimeEnv(config.environment);
      })
      .catch(() => {
        // Keep the neutral ENV badge instead of guessing the deployment.
      });
    return () => {
      active = false;
    };
  }, []);

  const envBadge = useMemo(() => resolveEnvironmentBadge(runtimeEnv), [runtimeEnv]);
  const userName = user?.name || "User";
  const userEmail = user?.email || "";

  if (collapsed) {
    return (
      <div className="flex flex-col items-center gap-2 border-t border-sidebar-border bg-sidebar p-2">
        <Tooltip side="right" content={`${userName} (${envBadge.label})`}>
          <div className="flex h-9 w-9 items-center justify-center rounded-full border border-sidebar-border bg-sidebar-accent/50 text-sidebar-foreground shadow-2xs">
            <UserIcon size={15} />
          </div>
        </Tooltip>

        <Tooltip side="right" content="Sign out">
          <button
            type="button"
            onClick={onLogout}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-sidebar-muted transition-colors motion-reduce:transition-none hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40 cursor-pointer"
            aria-label="Sign out"
          >
            <LogOut size={16} />
          </button>
        </Tooltip>
      </div>
    );
  }

  return (
    <div className="mt-auto border-t border-sidebar-border bg-sidebar p-3 space-y-2">
      <div className="flex items-center gap-2.5 rounded-lg border border-sidebar-border bg-sidebar-accent/50 p-2">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-sidebar-border bg-sidebar text-sidebar-foreground shadow-2xs">
          <UserIcon size={14} strokeWidth={2} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold text-sidebar-foreground">
            {userName}
          </div>
          <div className="truncate text-[10px] text-sidebar-muted">
            {userEmail}
          </div>
        </div>
        <div
          className={cx(
            "rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider border",
            envBadge.wrapperClass,
          )}
          title={`Environment: ${envBadge.label}`}
        >
          <span className={cx(envBadge.textClass)}>{envBadge.label}</span>
        </div>
      </div>

      <button
        type="button"
        className="group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sidebar-muted hover:text-destructive hover:bg-destructive/10 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40 cursor-pointer"
        onClick={onLogout}
      >
        <LogOut size={15} className="text-sidebar-muted group-hover:text-destructive transition-colors motion-reduce:transition-none" />
        <span className="text-[13px] font-medium leading-5">Sign out</span>
      </button>
    </div>
  );
}

export default React.memo(SidebarFooter);

