import { Bot, LayoutDashboard, Megaphone, UserCog, Headphones, Store, ShieldCheck, Phone } from "lucide-react";
import { registerModule } from "./types";
// Calling Setup is mandatory onboarding and must remain discoverable for every
// authenticated organisation member. Individual carrier actions still enforce
// their own permissions in the page and API.
registerModule({ id: "calls", label: "Calls", icon: Phone, route: "/calls", permissions: [], order: 8 });

registerModule({
  id: "support",
  label: "Customer Support",
  icon: Headphones,
  route: "/support",
  permissions: ["support.show_menu"],
  order: 6,
});

registerModule({
  id: "company-agent",
  label: "Company Agent",
  icon: Store,
  route: "/company-agent",
  permissions: ["company_agent.show_menu"],
  order: 7,
});

registerModule({
  id: "agents",
  label: "Agents",
  icon: Bot,
  route: "/agents",
  permissions: ["agents.show_menu"],
  order: 1,
});

registerModule({
  id: "sales",
  label: "Sales",
  icon: Megaphone,
  route: "/sales",
  permissions: ["campaigns.show_menu"],
  order: 5,
});

registerModule({
  id: "admin-console",
  label: "Admin Console",
  icon: UserCog,
  route: "/admin",
  permissions: ["adminconsole.show_menu"],
  order: 110,
});

registerModule({
  id: "super-admin-console",
  label: "Super Admin Console",
  icon: ShieldCheck,
  route: "/platform-admin",
  permissions: ["platform_admin.show_menu"],
  order: 111,
});
