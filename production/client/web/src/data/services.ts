import type { LucideIcon } from "lucide-react";
import {
  Bot,
  Megaphone,
  UserCog,
  Headphones,
  Store,
  ShieldCheck,
  Phone,
  MessageCircle,
} from "lucide-react";
import { SERVICE_SUBPAGES } from "./serviceSubpages";

/**
 * Product modules enabled in the production dashboard shell.
 */
export interface ServiceDefinition {
  key: string;
  title: string;
  route: string;
  icon: LucideIcon;
  description: string;
  permission?: string;
  group: string;
  subpages?: Array<{
    key: string;
    label: string;
    route: string;
    permission?: string;
  }>;
}

const services: ServiceDefinition[] = [
  {
    key: "calls",
    title: "Calls",
    route: "/calls",
    icon: Phone,
    description:
      "Set up VoiceLink, manage numbers, KYC, readiness and calling balance",
    group: "Workspace",
  },
  {
    key: "support",
    title: "Customer Support",
    route: "/support",
    icon: Headphones,
    description: "Customer issues, tickets & resolution calls",
    permission: "support.show_menu",
    group: "Workspace",
    subpages: SERVICE_SUBPAGES.support,
  },
  {
    key: "company-agent",
    title: "Company Agent",
    route: "/company-agent",
    icon: Store,
    description: "Voice commerce, product catalog & phone orders",
    permission: "company_agent.show_menu",
    group: "Workspace",
    subpages: SERVICE_SUBPAGES["company-agent"],
  },
  {
    key: "agents",
    title: "Agents",
    route: "/agents",
    icon: Bot,
    description: "Train AI agents with company knowledge",
    permission: "agents.show_menu",
    group: "Workspace",
    subpages: SERVICE_SUBPAGES.agents,
  },
  {
    key: "sales",
    title: "Sales",
    route: "/sales",
    icon: Megaphone,
    description: "Bulk outbound sales calls from uploaded lists",
    permission: "campaigns.show_menu",
    group: "Workspace",
    subpages: SERVICE_SUBPAGES.sales,
  },
  {
    key: "whatsapp",
    title: "WhatsApp",
    route: "/whatsapp",
    icon: MessageCircle,
    description: "Customer messaging and order updates",
    permission: "settings.write",
    group: "Workspace",
  },
  {
    key: "admin-console",
    title: "Admin Console",
    route: "/admin",
    icon: UserCog,
    description: "Manage roles, permissions, and organization access",
    permission: "adminconsole.show_menu",
    group: "Administration",
    subpages: SERVICE_SUBPAGES["admin-console"],
  },
  {
    key: "super-admin-console",
    title: "Super Admin Console",
    route: "/platform-admin",
    icon: ShieldCheck,
    description:
      "Manage Sonrat organizations, entitlements, and platform access",
    permission: "platform_admin.show_menu",
    group: "Administration",
    subpages: SERVICE_SUBPAGES["super-admin-console"],
  },
];

export const HOME_ROUTE = "/dashboard";

export default services;

export function getServiceByKey(key: string): ServiceDefinition | undefined {
  return services.find((s) => s.key === key);
}

export function resolveServiceFromPath(
  pathname: string,
): ServiceDefinition | undefined {
  const ranked = [...services].sort((a, b) => b.route.length - a.route.length);
  return ranked.find(
    (svc) => pathname === svc.route || pathname.startsWith(`${svc.route}/`),
  );
}

export function getServicesForPermissions(
  can: (permission: string) => boolean,
): ServiceDefinition[] {
  return services.filter((svc) => !svc.permission || can(svc.permission));
}
