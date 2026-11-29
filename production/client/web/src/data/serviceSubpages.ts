/**
 * Subpage taxonomy for enabled product modules.
 * Note: Create actions are exclusively handled by the top-right header action button and slide-over drawers.
 * Note: Modules that host their own inline subpage tabs in the filter strip (such as sales and company-agent)
 * define empty lists here so they are not rendered twice.
 */
export type ServiceSubpage = {
  key: string;
  label: string;
  route: string;
  permission?: string;
};

export const SERVICE_SUBPAGES: Record<string, ServiceSubpage[]> = {
  agents: [
    {
      key: "list",
      label: "Agents",
      route: "/agents",
      permission: "agents.read",
    },
  ],
  sales: [],
  campaigns: [
    {
      key: "list",
      label: "Sales",
      route: "/sales",
      permission: "campaigns.read",
    },
  ],
  support: [
    {
      key: "tickets",
      label: "Tickets & Complaints",
      route: "/support",
      permission: "support.tickets.read",
    },
  ],
  "company-agent": [],
  whatsapp: [],
  "admin-console": [
    {
      key: "console",
      label: "ACL & roles",
      route: "/admin",
      permission: "adminconsole.show_menu",
    },
  ],
  "super-admin-console": [
    {
      key: "companies",
      label: "Organizations",
      route: "/platform-admin",
      permission: "platform_admin.show_menu",
    },
  ],
};

export function getServiceSubpages(serviceKey: string): ServiceSubpage[] {
  return SERVICE_SUBPAGES[serviceKey] ?? [];
}
