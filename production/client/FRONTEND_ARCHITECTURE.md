# Sonrat Client — Frontend Architecture Document

## 1. Executive Summary & Repository Topology

Sonrat is a multi-tenant AI-powered voice automation SaaS platform providing inbound/outbound voice agents, sales campaigns, customer support tickets, product catalog management, phone orders, real-time call monitoring, and executive analytics.

The repository is structured as a **pnpm + Turborepo workspace** consisting of three packages:

```
sonrat-client/
├── package.json              # Workspace root (engines: node >= 20, pnpm 9.15.0)
├── pnpm-workspace.yaml       # Workspace packages: web, shared, ui
├── turbo.json                # Turborepo task pipeline (build, test, lint, typecheck)
├── tsconfig.base.json        # Base TypeScript compiler configuration
├── shared/                   # @sonrat/shared: Type definitions, Zod schemas, RBAC, telephony
│   ├── package.json          # vitest, libphonenumber-js, zod
│   └── src/                  # agent-config, rbac, voicelink, schemas, constants
├── ui/                       # @sonrat/ui: SEAM taxonomy stub package
│   ├── package.json
│   └── src/index.ts          # Points consumers back to apps/web/src/components/ui
└── web/                      # @sonrat/web: Next.js 15.5.28 App Router application
    ├── package.json
    ├── next.config.ts        # Transpiles @sonrat/shared, rewrites /api/* to API_ORIGIN
    ├── tailwind.config.ts    # HSL-based Tailwind tokens
    └── src/
        ├── app/              # Next.js App Router entry points & auth pages
        ├── components/       # Primitives (ui/), layout (shell/), common/, security/
        ├── context/          # WorkspaceStateContext
        ├── data/             # services.ts, serviceSubpages.ts
        ├── hooks/            # TanStack Query hooks and layout state
        ├── layouts/          # WorkspaceLayout.tsx
        ├── lib/              # Types, CSV parser, utils (cn, formatDate)
        ├── modules/          # Legacy module registry & type declarations
        ├── services/         # API clients (http, agents, calls, campaigns, admin)
        ├── utils/            # cx.ts, environmentBadge.ts
        └── views/            # Route-level view implementations
```

---

## 2. Next.js Routing & Layout Architecture

### 2.1 Next.js App Router Structure
The application uses the Next.js App Router (`web/src/app`):
- **Public & Auth Routes:**
  - `web/src/app/login/page.tsx` (`/login` -> delegates to `web/src/views/login/LoginPage.tsx`)
  - `web/src/app/register/page.tsx` (`/register`)
  - `web/src/app/forgot-password/page.tsx` (`/forgot-password`)
  - `web/src/app/reset-password/page.tsx` (`/reset-password`)
  - `web/src/app/verify-email/page.tsx` (`/verify-email`)
  - `web/src/app/access-denied/page.tsx` (`/access-denied`)
  - `web/src/app/page.tsx` (`/` -> redirects to `/dashboard`)
  - `web/src/app/error.tsx` & `not-found.tsx`

### 2.2 Dashboard Route Group & Client-Side Micro-Router
The core workspace routes operate inside `web/src/app/(dashboard)`:
- `web/src/app/(dashboard)/layout.tsx`: Renders `<AuthGate>{children}</AuthGate>`.
- `web/src/app/(dashboard)/page.tsx`: Returns `null` ("Shell hosts ModuleRouter; this keeps Next URL route /dashboard alive.").
- `web/src/app/(dashboard)/[...slug]/page.tsx`: Catch-all route returning `null`.

**The Dual Routing Mechanism:**
Inside `web/src/components/providers/auth-gate.tsx`, the authenticated state mounts `<SonratWorkspaceShell>{children}</SonratWorkspaceShell>`.
`SonratWorkspaceShell` wraps everything in `<WorkspaceNavProvider>` (`web/src/components/workspace/WorkspaceNav.tsx`).
Rather than letting Next.js navigate via RSC / page chunks, `WorkspaceNavProvider` intercepts clicks and performs:
```ts
window.history.pushState({}, "", next);
window.dispatchEvent(new CustomEvent("sonrat-workspace-nav", { detail: { path: next } }));
```
The view is dynamically resolved by `ModuleRouter.tsx` (`web/src/components/workspace/ModuleRouter.tsx`) using string matching on the pathname:
- `/calling`, `/calls` -> `<CallingSetupPage />`
- `/`, `/dashboard`, `/analytics` -> `<AnalyticsHomePage />`
- `/company-agent` -> `<CompanyAgentPage />`
- `/support` -> `<SupportPage />`
- `/agents` -> `<AgentsManagementPage />`
- `/sales/calls` -> `<SalesOutboundCallsPage />`
- `/sales/reports` -> `<SalesReportsPage />`
- `/sales`, `/campaigns` -> `<SalesManagementPage />`
- `/admin` -> `<AdminConsolePage mode="organization" />`
- `/platform-admin` -> `<SuperAdminConsolePage />`

---

## 3. State Management & Data Fetching Taxonomy

```
+-----------------------------------------------------------------------------------+
|                                Browser / Session                                  |
|  - localStorage: AUTH_SYNC_KEY ("sonrat:auth-sync") for multi-tab auth sync       |
|  - localStorage: seam:sidebar:collapsed for sidebar rail state                     |
|  - HTTP Cookies: sonrat_session (managed by backend, credentials: "include")       |
+-----------------------------------------------------------------------------------+
                                         |
                                         v
+-----------------------------------------------------------------------------------+
|                         TanStack React Query v5.62.8                              |
|  Configured in AppProviders (web/src/components/providers/app-providers.tsx):     |
|  - staleTime: 60s, gcTime: 10m                                                    |
|  - refetchOnMount: false, refetchOnWindowFocus: false, refetchOnReconnect: false  |
|                                                                                   |
|  Hooks:                                                                           |
|  - useAuth: queryKey ["auth", "me"] (staleTime 5m, refetchOnWindowFocus: true)    |
|  - useAgents: queryKey ["agents", "list", params]                                 |
|  - useCalls: queryKey ["calls", "list", params]                                   |
|  - useCampaigns: queryKey ["campaigns", "list", params]                           |
|  - useContacts: queryKey ["contacts", "list", params]                             |
|  - useAnalyticsOverview: queryKey ["analytics", "overview"]                       |
|  - useOrganizationSettings: queryKey ["settings", "organization"]                 |
|  - voiceLink: queryKey ["voicelink", orgId, "status"]                             |
+-----------------------------------------------------------------------------------+
                                         |
                                         v
+-----------------------------------------------------------------------------------+
|                     Workspace State & Ad-hoc Local State                          |
|  - WorkspaceStateContext: Hydrated via apiGetWorkspaceState()                     |
|    Stores: pinnedKeys, recentItems, bookmarks                                     |
|  - Ad-hoc View Hooks: useAgentNewData, useSalesNewData, useOutboundCallsData      |
|    Define parallel query keys: ["agent-new-list"], ["sales-new-list"]             |
|  - Monolithic View State: AdminConsolePage (40+ useState hooks),                  |
|    CompanyAgentPage (25+ useState hooks), SupportPage (20+ useState hooks)        |
+-----------------------------------------------------------------------------------+
```

---

## 4. API Client & Network Boundary

All HTTP communication passes through `web/src/services/api/http.ts`:
- **Base URL Resolution:**
  1. `process.env.NEXT_PUBLIC_API_BASE_URL` (defaults to empty string in browser)
  2. Relative same-origin path handled via `window.location.origin`
  3. `next.config.ts` rewrites `/api/:path*` to `API_ORIGIN` (`http://localhost:4000` in dev, `http://api:4000` in prod, or `process.env.API_PROXY_ORIGIN`).
- **Client Configuration:**
  - `fetch` with `credentials: "include"`, `cache: "no-store"`
  - Automatic `Idempotency-Key` injection via `requestId()` (UUID v4)
  - Custom `ApiError` class with structured validation issue extraction (`fieldErrors`, `issues`).
  - `friendlyApiError` translator mapping provider error strings into actionable user messages.

---

## 5. Architectural Deficiencies & Boundary Violations

1. **Missing Tenant Scope in Query Keys (Security Risk P0):**
   - Query keys (`agentKeys`, `callKeys`, `campaignKeys`, `contactKeys`, `analyticsKeys`) do not include `organizationId`.
   - On organization switch, `useSwitchOrganization` calls `qc.invalidateQueries()`, but because `refetchOnMount: false` is configured globally, data from the previous tenant can linger in the cache across mounts or when switching back and forth.
2. **Duplicated & Parallel Abstraction Layers:**
   - Three separate navigation systems: `web/src/modules/registry.ts`, `web/src/data/services.ts`, and `web/src/components/dashboard/sidebar/sidebar-config.ts`.
   - Two parallel shells: `SonratWorkspaceShell` (active) and `DashboardShell` (319 lines of dead code).
   - Two className merging utilities: `@/utils/cx` and `@/lib/utils` (`cn`).
   - Two modal primitives: `components/ui/Modal.tsx` and `components/ui/dialog.tsx`.
   - Two pagination primitives: `components/common/Pagination` and `components/ui/pagination.tsx`.
3. **Client-Side Fake Pagination & Data Truncation:**
   - `useOutboundCallsData.ts` fetches `limit: 250`.
   - `useAgentNewData.ts` and `useSalesNewData.ts` fetch `limit: 100`.
   - Filtering and pagination are executed on client-side arrays, completely cutting off enterprise datasets beyond 100–250 rows.
4. **Window CustomEvent Bus:**
   - Shell-to-view communication relies on `window.dispatchEvent(new CustomEvent("sonrat-open-create-agent"))` and `window.dispatchEvent(new CustomEvent("sonrat-open-create-sale"))`.
   - Unmounted views miss events; multiple listeners can lead to duplicate executions or memory leaks.
5. **Escape Hatches in Admin Console:**
   - Six files in `web/src/views/admin-console/components/` use `// @ts-nocheck`, covering ~3,600 lines of complex role, permission, user, and audit code.
   - Legacy "game catalog" terminology remaining in `Taxonomy.tsx` and `AdminConsolePage.tsx`.
6. **CSS Token Cascade Pollution:**
   - `globals.css` applies aggressive `!important` overrides across all elements matching class substrings (`[class*="bg-white"]`, `[class*="text-slate-900"]`).
   - `dashboard-styles.css` is an unpurged 928-line legacy stylesheet injecting global CSS variables that collide with Tailwind tokens.

---

## 6. Target Architecture & Recommended Structure

```
web/src/
├── app/                      # Next.js App Router (Public routes, layout, error boundaries)
│   ├── (auth)/               # Route group for /login, /register, /forgot-password
│   ├── (dashboard)/          # Authenticated workspace shell
│   │   ├── layout.tsx        # Server/client auth boundary & WorkspaceNavProvider
│   │   └── [...slug]/page.tsx# Workspace dynamic entry
│   └── globals.css           # Clean HSL tokens (zero !important overrides)
├── core/                     # Cross-cutting infrastructure
│   ├── api/                  # http.ts, query-client.ts, error-handling.ts
│   ├── auth/                 # use-auth.ts, permissions.ts, auth-gate.tsx
│   ├── config/               # env.ts, site-config.ts
│   └── tokens/               # design tokens, breakpoints, spacing
├── components/
│   ├── ui/                   # Design system primitives (Button, Input, Dialog, Table, etc.)
│   ├── shell/                # MainSidebar, WorkspaceLayout, WorkspaceHeader
│   └── feedback/             # ErrorBoundary, Toast, Skeleton, EmptyState
├── features/                 # Modular, domain-driven vertical slices
│   ├── agents/               # api, hooks, components (table, editor, drawer), types
│   ├── calls/                # api, hooks, components (table, player, transcript), types
│   ├── sales/                # api, hooks, components (table, wizard, reports), types
│   ├── support/              # api, hooks, components (ticket-table, detail-panel), types
│   ├── company-agent/        # api, hooks, components (products, orders), types
│   ├── calling-setup/        # voicelink, numbers, kyc, readiness
│   └── admin-console/        # rbac, users, audit-logs, platform-admin
└── lib/                      # Pure utilities (formatters, date, csv)
```

