"use client";

import React, { useEffect } from "react";
import { useWorkspacePath, useWorkspaceNav } from "@/components/workspace/WorkspaceNav";
import PermissionGate from "@/components/security/PermissionGate";
import SalesNewManagementPage from "./SalesNewManagementPage";
import SalesOutboundCallsPage from "./SalesOutboundCallsPage";
import SalesReportsPage from "./SalesReportsPage";

/**
 * SalesModuleView - Unified container for all Sales subviews.
 * Keeps subpage views persistent in DOM to prevent filter row reloads/flicker
 * during tab transitions between Sales, Outbound Calls, and Reports.
 */
export default function SalesModuleView() {
  const path = useWorkspacePath();
  const { navigate } = useWorkspaceNav();
  const isCalls = path === "/sales/calls" || path.startsWith("/sales/calls/");
  const isReports = path === "/sales/reports" || path.startsWith("/sales/reports/");
  const isSales = !isCalls && !isReports;

  // When user clicks "Create Sale" while on calls or reports subpage,
  // transition back to main Sales view so the creation drawer opens smoothly over the Sales table
  useEffect(() => {
    const handleOpenCreateSale = () => {
      if (isCalls || isReports) {
        navigate("/sales");
      }
    };
    window.addEventListener("sonrat-open-create-sale", handleOpenCreateSale);
    return () => window.removeEventListener("sonrat-open-create-sale", handleOpenCreateSale);
  }, [isCalls, isReports, navigate]);

  return (
    <PermissionGate permission="campaigns.show_menu">
      <div className="relative h-full w-full overflow-hidden bg-card text-foreground">
        <div className={isSales ? "h-full w-full" : "hidden"} aria-hidden={!isSales}>
          <SalesNewManagementPage />
        </div>
        <div className={isCalls ? "h-full w-full" : "hidden"} aria-hidden={!isCalls}>
          <SalesOutboundCallsPage />
        </div>
        <div className={isReports ? "h-full w-full" : "hidden"} aria-hidden={!isReports}>
          <SalesReportsPage />
        </div>
      </div>
    </PermissionGate>
  );
}
