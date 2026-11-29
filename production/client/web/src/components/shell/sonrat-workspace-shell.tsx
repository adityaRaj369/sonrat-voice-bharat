"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Plus, RefreshCw, Users } from "lucide-react";
import { useAuth, useLogout } from "@/hooks/use-auth";
import { useWorkspaceState } from "@/hooks/workspace/useWorkspaceState";
import useServiceSearch from "@/hooks/workspace/useServiceSearch";
import services, {
  HOME_ROUTE,
  resolveServiceFromPath,
  type ServiceDefinition,
} from "@/data/services";
import WorkspaceLayout from "@/layouts/WorkspaceLayout";
import MainSidebar from "@/components/dashboard/MainSidebar";
import WorkspaceHeaderLeft from "@/components/workspace/WorkspaceHeaderLeft";
import WorkspaceHeaderRight from "@/components/workspace/WorkspaceHeaderRight";
import ServiceBrowserDrawer from "@/components/workspace/ServiceBrowserDrawer";
import ModuleSubnav from "@/components/workspace/ModuleSubnav";
import ModuleRouter from "@/components/workspace/ModuleRouter";
import {
  WorkspaceNavProvider,
  useWorkspaceNav,
} from "@/components/workspace/WorkspaceNav";
import { useSidebarCollapsed } from "@/hooks/useSidebarCollapsed";
import CreditBalance from "@/components/billing/CreditBalance";
import {
  MobileBottomNavigation,
  MobileNavigationDrawer,
} from "@/components/workspace/MobileWorkspaceNavigation";

function ShellInner() {
  const { data, can } = useAuth();
  const logout = useLogout();
  const workspace = useWorkspaceState();
  const { path, navigate } = useWorkspaceNav();
  const [collapsed] = useSidebarCollapsed();

  const headerRef = useRef<HTMLElement | null>(null);
  const [headerTabWidth, setHeaderTabWidth] = useState(280);
  const [servicesOpen, setServicesOpen] = useState(false);
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const [activeNav, setActiveNav] = useState<"home" | "service">("home");

  useEffect(() => {
    document.body.classList.add("dashboard-theme-active");
    return () => document.body.classList.remove("dashboard-theme-active");
  }, []);

  useLayoutEffect(() => {
    const node = headerRef.current;
    if (!node || typeof window === "undefined") return undefined;
    const update = () => {
      const measured = node.getBoundingClientRect().width || 0;
      const screenWidth = window.innerWidth;
      let maxWidth = 520;
      if (screenWidth < 640) maxWidth = 320;
      else if (screenWidth < 768) maxWidth = 400;
      else if (screenWidth < 1024) maxWidth = 460;
      const padding = screenWidth < 768 ? 80 : 120;
      setHeaderTabWidth(Math.min(Math.max(Math.ceil(measured) + padding, 180), maxWidth));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [path]);

  const SERVICES = useMemo(
    () => services.filter((svc) => !svc.permission || can(svc.permission)),
    [can],
  );

  const activeService = useMemo(() => {
    const match = resolveServiceFromPath(path);
    if (!match) return undefined;
    return SERVICES.find((svc) => svc.key === match.key) || match;
  }, [SERVICES, path]);

  useEffect(() => {
    setActiveNav(path === HOME_ROUTE || path === "/" ? "home" : "service");
  }, [path]);

  useEffect(() => {
    if (activeService?.key) workspace.recordVisit(activeService.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeService?.key]);

  const pinnedServices = useMemo(() => {
    const configured = workspace.pinnedKeys
      .map((key) => SERVICES.find((svc) => svc.key === key))
      .filter(Boolean) as ServiceDefinition[];
    const calls = SERVICES.find((svc) => svc.key === "calls");
    // Calling is the mandatory onboarding entry point for every organisation.
    // Keep it visible even when a new workspace has no saved pins yet.
    return calls && !configured.some((svc) => svc.key === calls.key)
      ? [calls, ...configured]
      : configured;
  }, [workspace.pinnedKeys, SERVICES]);

  const recentServices = useMemo(
    () =>
      workspace.recentItems
        .map((item) => {
          const svc = SERVICES.find((service) => service.key === item.key);
          return svc ? { svc, ts: item.lastVisitedAt } : null;
        })
        .filter(Boolean) as Array<{ svc: ServiceDefinition; ts: number }>,
    [workspace.recentItems, SERVICES],
  );

  const { serviceQuery, setServiceQuery, filteredServices, groupedServices } =
    useServiceSearch(SERVICES);

  const goService = useCallback(
    (svc: { key: string; route: string }) => {
      if (!svc?.route) return;
      setActiveNav(svc.route === HOME_ROUTE ? "home" : "service");
      setServicesOpen(false);
      setMobileNavigationOpen(false);
      if (svc.key) workspace.recordVisit(svc.key);
      navigate(svc.route);
    },
    [navigate, workspace],
  );

  const onGoHome = useCallback(() => {
    setActiveNav("home");
    setServicesOpen(false);
    setMobileNavigationOpen(false);
    navigate(HOME_ROUTE);
  }, [navigate]);

  const onLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => {
        window.location.href = "/login";
      },
    });
  };

  const sidebarOffset = collapsed ? 64 : 256;
  const sidebarProps = {
    user: data?.user,
    can,
    activeNav,
    activeServiceKey: activeService?.key,
    onGoHome,
    servicesOpen,
    serviceQuery,
    onChangeServiceQuery: setServiceQuery,
    serviceSearchResults: filteredServices,
    onToggleServices: () => setServicesOpen((value) => !value),
    pinnedServices,
    recentServices,
    onServiceClick: goService,
    onPinToggle: workspace.togglePin,
    onLogout,
  };
  const headerRight = useMemo(() => {
    const p = (path.split("?", 1)[0] ?? "").replace(/\/+$/, "") || "/";

    // 1. AI Agents: [+ CREATE AGENT]
    if (p === "/agents" || p.startsWith("/agents/")) {
      const disabled = !can("agents.create") && !can("agents.write");
      return (
        <WorkspaceHeaderRight
          actionLabel="Create Agent"
          onAction={() => window.dispatchEvent(new CustomEvent("sonrat-open-create-agent"))}
          disabled={disabled}
          icon={Plus}
        />
      );
    }

    // 3. Sales: [+ CREATE SALE] (only on /sales or /campaigns, not /sales/calls or /sales/reports)
    if (p === "/sales" || p === "/campaigns") {
      const disabled = !can("campaigns.create") && !can("campaigns.write");
      return (
        <WorkspaceHeaderRight
          actionLabel="Create Sale"
          onAction={() => window.dispatchEvent(new CustomEvent("sonrat-open-create-sale"))}
          disabled={disabled}
          icon={Plus}
        />
      );
    }

    // 4. Calls: [SYNC STATUS]
    if (p === "/calls" || p.startsWith("/calls/") || p === "/calling" || p.startsWith("/calling/")) {
      return (
        <WorkspaceHeaderRight
          actionLabel="Sync Status"
          onAction={() => window.dispatchEvent(new CustomEvent("sonrat-sync-calling"))}
          variant="secondary"
          icon={RefreshCw}
        />
      );
    }

    // 5. Customer Support: [+ NEW TICKET]
    if (p === "/support" || p.startsWith("/support/")) {
      if (!can("support.tickets.write")) return null;
      return (
        <WorkspaceHeaderRight
          actionLabel="New Ticket"
          onAction={() => window.dispatchEvent(new CustomEvent("sonrat-open-new-ticket"))}
          icon={Plus}
        />
      );
    }

    // 6. Company Agent: [+ ADD PRODUCT]
    if (p === "/company-agent" || p.startsWith("/company-agent/")) {
      if (!can("company_agent.products.write")) return null;
      return (
        <WorkspaceHeaderRight
          actionLabel="Add Product"
          onAction={() => window.dispatchEvent(new CustomEvent("sonrat-open-add-product"))}
          icon={Plus}
        />
      );
    }

    // 7. WhatsApp: [+ BULK TEMPLATE]
    if (p === "/whatsapp" || p.startsWith("/whatsapp/")) {
      return (
        <WorkspaceHeaderRight
          actionLabel="Bulk Template"
          onAction={() => window.dispatchEvent(new CustomEvent("sonrat-open-bulk-template"))}
          icon={Users}
        />
      );
    }

    // 8. Pages without primary action (e.g. /sales/calls, /sales/reports): leave empty
    return null;
  }, [path, can]);

  return (
    <>
      <div className="dashboard-theme min-h-screen">
        <WorkspaceLayout
          headerTabWidth={headerTabWidth}
          onGoHome={onGoHome}
          sidebar={<MainSidebar {...sidebarProps} />}
          onOpenMobileNavigation={() => setMobileNavigationOpen(true)}
          mobileNavigation={
            <MobileNavigationDrawer
              open={mobileNavigationOpen}
              onClose={() => setMobileNavigationOpen(false)}
              sidebarProps={sidebarProps}
            />
          }
          mobileBottomNavigation={
            <MobileBottomNavigation
              path={path}
              can={can}
              onNavigate={goService}
              onMore={() => setMobileNavigationOpen(true)}
            />
          }
          headerLeft={<WorkspaceHeaderLeft ref={headerRef} mode="date" />}
          headerRight={
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <div className="hidden sm:block"><CreditBalance /></div>
              {headerRight}
            </div>
          }
        >
          <div className="flex h-full min-h-0 flex-col overflow-hidden bg-card text-foreground">
            <ModuleSubnav service={activeService} />
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-card">
              <ModuleRouter />
            </div>
          </div>
        </WorkspaceLayout>
      </div>

      <ServiceBrowserDrawer
        open={servicesOpen}
        serviceQuery={serviceQuery}
        groupedServices={groupedServices}
        pinnedKeys={workspace.pinnedKeys}
        onPinToggle={workspace.togglePin}
        can={can}
        sidebarOffset={sidebarOffset}
        onSelectService={(svc) => goService(svc)}
        onClose={() => setServicesOpen(false)}
      />
    </>
  );
}

export function SonratWorkspaceShell({ children: _children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <WorkspaceNavProvider initialPath={pathname || HOME_ROUTE}>
      <ShellInner />
    </WorkspaceNavProvider>
  );
}

export default SonratWorkspaceShell;
