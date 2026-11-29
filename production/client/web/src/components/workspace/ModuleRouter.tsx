"use client";

import React, { Suspense, lazy, useEffect } from "react";
import { useWorkspacePath } from "@/components/workspace/WorkspaceNav";
import { useDataReady } from "@/context/DataReadyContext";
import PermissionGate from "@/components/security/PermissionGate";

const AnalyticsHomePage = lazy(() => import("@/views/analytics/AnalyticsHomePage"));
const AgentsManagementPage = lazy(() => import("@/views/agents/AgentNewManagementPage"));
const SalesManagementPage = lazy(() => import("@/views/sales/SalesNewManagementPage"));
const SalesOutboundCallsPage = lazy(() => import("@/views/sales/SalesOutboundCallsPage"));
const SalesReportsPage = lazy(() => import("@/views/sales/SalesReportsPage"));
const SalesModuleView = lazy(() => import("@/views/sales/SalesModuleView"));
const AdminConsolePage = lazy(() => import("@/views/admin-console/AdminConsolePage"));
const SuperAdminConsolePage = lazy(() => import("@/views/admin-console/SuperAdminConsolePage"));
const SupportPage = lazy(() => import("@/views/support/SupportPage"));
const CompanyAgentPage = lazy(() => import("@/views/company-agent/CompanyAgentPage"));
const CallingSetupPage = lazy(() => import("@/views/calling/CallingSetupPage"));
const WhatsAppPage = lazy(() => import("@/views/whatsapp/WhatsAppPage"));
const WhatsAppInboxPage = lazy(() => import("@/views/whatsapp/WhatsAppInboxPage"));
const WhatsAppTemplatesPage = lazy(() => import("@/views/whatsapp/WhatsAppTemplatesPage"));

/** Warm common modules in the background so sidebar clicks feel instant. */
function usePrefetchModules() {
  useEffect(() => {
    const warm = () => {
      void import("@/views/analytics/AnalyticsHomePage");
      void import("@/views/agents/AgentNewManagementPage");
      void import("@/views/sales/SalesNewManagementPage");
      void import("@/views/sales/SalesOutboundCallsPage");
      void import("@/views/company-agent/CompanyAgentPage");
    };
    if (typeof window !== "undefined" && "requestIdleCallback" in window) {
      const id = window.requestIdleCallback(warm, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const t = globalThis.setTimeout(warm, 800);
    return () => globalThis.clearTimeout(t);
  }, []);
}

function ModuleFallback() {
  return <div className="min-h-[40vh] bg-transparent" aria-hidden="true" />;
}

function matchRoute(path: string): { perm?: string; node: React.ReactNode } {
  // Provider redirects can include a trailing slash or query parameters.
  // Normalize before matching so the Calling callback cannot fall through to
  // the generic "Page not found" view.
  path = (path.split("?", 1)[0] ?? "").replace(/\/+$/, "") || "/";

  // Calling Setup is mandatory onboarding. Keep the page discoverable for all
  // authenticated members; carrier mutations remain permission-protected.
  if (path === "/calling" || path.startsWith("/calling/") || path === "/calls" || path.startsWith("/calls/"))
    return { node: <CallingSetupPage /> };
  if (path === "/whatsapp/inbox" || path.startsWith("/whatsapp/inbox/"))
    return { perm: "settings.write", node: <WhatsAppInboxPage /> };
  if (path === "/whatsapp/templates" || path.startsWith("/whatsapp/templates/"))
    return { perm: "settings.write", node: <WhatsAppTemplatesPage /> };
  if (path === "/whatsapp" || path.startsWith("/whatsapp/"))
    return { perm: "settings.write", node: <WhatsAppPage /> };
  // Home / Executive Analytics route
  if (
    path === "/" ||
    path === "/dashboard" ||
    path === "/analytics" ||
    path.startsWith("/analytics/") ||
    path === "/overview" ||
    path.startsWith("/overview/")
  ) {
    return { perm: "analytics.show_menu", node: <AnalyticsHomePage /> };
  }

  if (path === "/company-agent" || path.startsWith("/company-agent/"))
    return { perm: "company_agent.show_menu", node: <CompanyAgentPage /> };
  if (path === "/support" || path.startsWith("/support/"))
    return { perm: "support.show_menu", node: <SupportPage /> };
  // Agents module routes
  if (
    path === "/agents" ||
    path.startsWith("/agents/") ||
    path === "/agent-new" ||
    path.startsWith("/agent-new/")
  ) {
    return { perm: "agents.show_menu", node: <AgentsManagementPage /> };
  }

  // Sales module routes (Sales, Outbound Calls, Reports)
  if (
    path === "/sales" ||
    path.startsWith("/sales/") ||
    path === "/campaigns" ||
    path.startsWith("/campaigns/") ||
    path === "/sales-new" ||
    path.startsWith("/sales-new/")
  ) {
    return { perm: "campaigns.show_menu", node: <SalesModuleView /> };
  }

  // Admin console routes
  if (
    path === "/admin" ||
    path.startsWith("/admin/") ||
    path === "/admin-console" ||
    path.startsWith("/admin-console/")
  ) {
    return { perm: "adminconsole.show_menu", node: <AdminConsolePage /> };
  }

  if (path === "/platform-admin" || path.startsWith("/platform-admin/")) {
    return { perm: "platform_admin.show_menu", node: <SuperAdminConsolePage /> };
  }

  return {
    node: (
      <div className="p-8 text-sm text-slate-500">
        Page not found for <code>{path}</code>
      </div>
    ),
  };
}

export default function ModuleRouter() {
  usePrefetchModules();
  const path = useWorkspacePath();
  const { markPageReady } = useDataReady();

  useEffect(() => {
    const norm = (path.split("?", 1)[0] ?? "").replace(/\/+$/, "") || "/";
    if (norm !== "/" && norm !== "/dashboard" && norm !== "/company-agent") {
      markPageReady();
    }
  }, [path, markPageReady]);

  const matched = matchRoute(path);

  return (
    <Suspense fallback={<ModuleFallback />}>
      {matched.perm ? (
        <PermissionGate permission={matched.perm}>{matched.node}</PermissionGate>
      ) : (
        matched.node
      )}
    </Suspense>
  );
}
