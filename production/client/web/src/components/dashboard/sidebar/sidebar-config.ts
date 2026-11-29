import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Bot,
  Headphones,
  Home,
  Megaphone,
  Package,
  PhoneCall,
  Phone,
  ShieldCheck,
  ShoppingCart,
  Store,
  MessageCircle,
  MessageSquare,
  FileText,
  Settings,
  UserCog,
} from "lucide-react";
import { HOME_ROUTE } from "@/data/services";

export interface NavSubItem {
  key: string;
  title: string;
  route: string;
  icon?: LucideIcon;
  permission?: string;
}

export interface NavItemConfig {
  key: string;
  title: string;
  route: string;
  icon: LucideIcon;
  permission?: string;
  description?: string;
  subitems?: NavSubItem[];
  badge?: string;
}

export interface NavGroupConfig {
  key: string;
  label: string;
  items: NavItemConfig[];
}

/**
 * Enterprise navigation structure for Sonrat CRM.
 * Separates navigation configuration from presentation.
 */
export const PRIMARY_NAV_GROUPS: NavGroupConfig[] = [
  {
    key: "overview",
    label: "Overview",
    items: [
      {
        key: "calls",
        title: "Calls",
        route: "/calls",
        icon: Phone,
        description: "VoiceLink setup, numbers & calling",
      },
      {
        key: "dashboard",
        title: "Dashboard",
        route: HOME_ROUTE,
        icon: Home,
        permission: "analytics.show_menu",
        description: "Executive analytics & metrics",
      },
    ],
  },
  {
    key: "ai-operations",
    label: "AI Operations",
    items: [
      {
        key: "agents",
        title: "AI Agents",
        route: "/agents",
        icon: Bot,
        permission: "agents.show_menu",
        description: "Train & configure AI voice agents",
      },
      {
        key: "sales",
        title: "Sales",
        route: "/sales",
        icon: Megaphone,
        permission: "campaigns.show_menu",
        description: "Outbound sales campaigns & calls",
        subitems: [
          {
            key: "sales-campaigns",
            title: "Campaigns",
            route: "/sales",
            permission: "campaigns.read",
          },
          {
            key: "sales-calls",
            title: "Outbound Calls",
            route: "/sales/calls",
            icon: PhoneCall,
            permission: "calls.read",
          },
          {
            key: "sales-reports",
            title: "Reports",
            route: "/sales/reports",
            icon: BarChart3,
            permission: "campaigns.read",
          },
        ],
      },
      {
        key: "support",
        title: "Customer Support",
        route: "/support",
        icon: Headphones,
        permission: "support.show_menu",
        description: "Customer issues & tickets",
      },
      {
        key: "company-agent",
        title: "Company Agent",
        route: "/company-agent",
        icon: Store,
        permission: "company_agent.show_menu",
        description: "Voice commerce, orders & catalog",
        subitems: [
          {
            key: "company-agent-orders",
            title: "Voice Orders",
            route: "/company-agent",
            icon: ShoppingCart,
            permission: "company_agent.show_menu",
          },
          {
            key: "company-agent-products",
            title: "Product Catalog",
            route: "/company-agent/products",
            icon: Package,
            permission: "company_agent.show_menu",
          },
        ],
      },
      {
        key: "whatsapp",
        title: "WhatsApp",
        route: "/whatsapp/inbox",
        icon: MessageCircle,
        permission: "settings.write",
        description: "Customer messaging & notifications",
        subitems: [
          {
            key: "whatsapp-inbox",
            title: "Inbox",
            route: "/whatsapp/inbox",
            icon: MessageSquare,
            permission: "settings.write",
          },
          {
            key: "whatsapp-settings",
            title: "Settings",
            route: "/whatsapp",
            icon: Settings,
            permission: "settings.write",
          },
          {
            key: "whatsapp-templates",
            title: "Templates",
            route: "/whatsapp/templates",
            icon: FileText,
            permission: "settings.write",
          },
        ],
      },
    ],
  },
  {
    key: "administration",
    label: "Administration",
    items: [
      {
        key: "admin-console",
        title: "Admin Console",
        route: "/admin",
        icon: UserCog,
        permission: "adminconsole.show_menu",
        description: "ACL, roles & team permissions",
      },
      {
        key: "super-admin-console",
        title: "Platform Admin",
        route: "/platform-admin",
        icon: ShieldCheck,
        permission: "platform_admin.show_menu",
        description: "Tenants & platform entitlements",
      },
    ],
  },
];

/**
 * Checks whether the current path matches a navigation item.
 */
export function isRouteActive(
  currentPath: string,
  targetRoute: string,
  exactOnly = false,
): boolean {
  if (!currentPath || !targetRoute) return false;
  if (targetRoute === HOME_ROUTE || targetRoute === "/") {
    return (
      currentPath === "/" ||
      currentPath === "/dashboard" ||
      currentPath === "/overview" ||
      currentPath.startsWith("/analytics")
    );
  }
  if (exactOnly) {
    return currentPath === targetRoute;
  }
  return (
    currentPath === targetRoute || currentPath.startsWith(`${targetRoute}/`)
  );
}

/**
 * Checks whether any of the child subitems of a nav item are currently active.
 */
export function hasActiveChild(
  currentPath: string,
  subitems?: NavSubItem[],
): boolean {
  if (!subitems || subitems.length === 0) return false;
  return subitems.some((sub) => {
    if (sub.route === "/sales" || sub.route === "/whatsapp" || sub.route === "/company-agent") {
      return currentPath === sub.route;
    }
    return currentPath === sub.route || currentPath.startsWith(`${sub.route}/`);
  });
}
