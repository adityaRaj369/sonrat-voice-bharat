"use client";

import { useWorkspacePath, useWorkspaceNavigate } from "@/components/workspace/WorkspaceNav";
import { useAuth } from "@/hooks/use-auth";
import { getServiceSubpages } from "@/data/serviceSubpages";
import type { ServiceDefinition } from "@/data/services";
import cx from "@/utils/cx";

export default function ModuleSubnav({
  service,
}: {
  service?: ServiceDefinition | null;
}) {
  const path = useWorkspacePath();
  const navigate = useWorkspaceNavigate();
  const { can } = useAuth();

  if (!service) return null;

  // Services that host their navigation in sidebar submenu or directly inline
  if (
    service.key === "sales" ||
    service.key === "campaigns" ||
    service.key === "company-agent" ||
    service.key === "whatsapp"
  ) {
    return null;
  }

  const items = (service.subpages || getServiceSubpages(service.key)).filter(
    (item) => !item.permission || can(item.permission),
  );

  if (items.length <= 1) return null;

  return (
    <div className="shrink-0 overflow-x-auto border-b border-border bg-card px-3 py-1.5 sm:px-6">
      <div className="flex min-w-max items-center gap-1.5">
        {items.map((item) => {
          const isExact = path === item.route;
          const isSubRoute =
            item.route !== service.route && path.startsWith(`${item.route}/`);
          const isMainServiceSubroute =
            item.route === service.route &&
            path.startsWith(`${service.route}/`) &&
            !items.some(
              (other) =>
                other.route !== item.route &&
                (path === other.route || path.startsWith(`${other.route}/`)),
            );
          const active = isExact || isSubRoute || isMainServiceSubroute;

          return (
            <button
              key={item.route}
              type="button"
              onClick={() => navigate.push(item.route)}
              className={cx(
                "inline-flex h-9 items-center justify-center rounded-lg px-3 text-[10px] font-bold uppercase tracking-wider transition-all focus-visible:outline focus-visible:ring sm:h-7 cursor-pointer",
                active
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground",
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
