# Sonrat Client — Phased Implementation Roadmap & Verification Plan

## 1. Governance & Change Control Rules

To ensure uninterrupted operation of the live Sonrat SaaS platform, all improvements are strictly organized into **isolated, progressive batches**. 

### Non-Negotiable Operational Constraints:
1. **Zero Breaking Changes to Backend Contracts:** No modification of API endpoint signatures, request payloads, or database assumptions.
2. **Preserve Established Routing & RBAC:** Every user permission check (`can("...")`), role entitlement, and existing deep-link path must remain functional.
3. **Discrete, Atomic Commits:** Each batch must pass type checking (`pnpm typecheck`) and linting (`pnpm lint`) with zero regressions before moving to the next.
4. **Approval Checkpoint:** No code is modified until the user approves the immediate implementation batch.

---

## 2. Phased Change Batches

### Phase A — P0 Security & Multi-Tenant Cache Isolation
**Goal:** Guarantee complete multi-tenant cache isolation and eliminate runaway network polling.
- **Dependencies:** None.
- **Affected Files:**
  - `web/src/hooks/use-agents.ts`
  - `web/src/hooks/use-calls.ts`
  - `web/src/hooks/use-campaigns.ts`
  - `web/src/hooks/use-contacts.ts`
  - `web/src/hooks/use-analytics.ts`
  - `web/src/hooks/use-settings.ts`
  - `web/src/hooks/use-auth.ts`
  - `web/src/components/providers/app-providers.tsx`
- **Actions:**
  1. Update query key factories in all hook files to incorporate `orgId` obtained from the active session context: `["org", orgId, "agents", ...]`.
  2. In `use-auth.ts`, update `useSwitchOrganization` and `useLogout` to call `queryClient.clear()`, wiping memory caches of the previous tenant.
  3. In `use-calls.ts`, gate `useCallTranscript` refetching so that `refetchInterval` is `false` when `call?.status` is `"COMPLETED"`, `"FAILED"`, `"CANCELLED"`, or `"BUSY"`.
  4. In `use-campaigns.ts`, make `useCampaignPreflight`, `useCampaignContacts`, and `useCampaignCalls` refetching conditional on `campaign?.status === "RUNNING"`.
- **Acceptance Criteria:**
  - Switching organizations immediately purges prior organization queries and refetches clean data.
  - Opening a completed call's detail view issues exactly 1 request to `/transcript` and stops polling.
- **Regression Risk:** Low. Cache keys change, forcing a fresh query fetch for active users.

---

### Phase B — Core Tokens, Typography & CSS Sanitation
**Goal:** Establish clean semantic color tokens in Tailwind and eliminate destructive global `!important` overrides.
- **Dependencies:** Phase A.
- **Affected Files:**
  - `web/src/app/globals.css`
  - `web/tailwind.config.ts`
  - `web/public/dashboard-styles.css`
  - `web/src/utils/cx.ts`
- **Actions:**
  1. Refine HSL token variables in `globals.css` to match the Sonrat Design System (SDS) specifications for light and dark modes.
  2. Remove the brute-force `!important` block (lines 116–163 of `globals.css`) that forcefully clobbered Slate classes.
  3. Purge conflicting `:root` variables and unused classes from `dashboard-styles.css`.
  4. Ensure `cx.ts` cleanly re-exports `cn` from `@/lib/utils` to maintain backward compatibility while unifying imports.
- **Acceptance Criteria:**
  - Both light and dark modes render with high-contrast text and crisp card surfaces.
  - Zero `!important` overrides remaining in `globals.css`.
- **Regression Risk:** Low to Medium. Unstyled elements that relied on the `!important` hack will need semantic classes.

---

### Phase C — Shared UI Primitives & Bug Fixes
**Goal:** Fix functional UI bugs, consolidate duplicate components, and ensure WCAG 2.2 AA accessibility.
- **Dependencies:** Phase B.
- **Affected Files:**
  - `web/src/components/ui/pagination.tsx` (Fix verified bug UI-01)
  - `web/src/components/ui/button.tsx`
  - `web/src/components/ui/dialog.tsx`
  - `web/src/components/ui/Modal.tsx`
  - `web/src/components/ui/dropdown.tsx`
  - `web/src/components/ui/tooltip.tsx`
  - `web/src/components/common/EntityRowActions.tsx`
- **Actions:**
  1. Fix `Pagination` component: Add `onLast` prop and bind `onClick={onLast}` to the double-arrow button instead of `onNext`.
  2. Enhance `Dialog`: Add React `Portal` to `document.body` and attach keyboard focus trap.
  3. Mark `Modal.tsx` as deprecated and map its props to `Dialog`.
  4. Fix `Dropdown`: Add `role="button"`, `tabIndex={0}`, and `aria-haspopup` to the trigger; support `Enter` / `Space` keyboard activation.
  5. Refactor `EntityRowActions` with viewport collision detection (flip position when near bottom or right screen edge).
- **Acceptance Criteria:**
  - Clicking "Last page" jumps to the actual last page.
  - Dialogs render into `document.body` above all other elements and trap focus.
  - Dropdown triggers are focusable and operable via keyboard.
- **Regression Risk:** Low. Changes are internal to shared components with identical external API signatures.

---

### Phase D — Shell & Navigation Consolidation
**Goal:** Fix primary header action sizing, stabilize layout rendering, and eliminate dead shell code.
- **Dependencies:** Phase C.
- **Affected Files:**
  - `web/src/components/workspace/WorkspaceHeaderRight.tsx`
  - `web/src/components/workspace/WorkspaceHeaderLeft.tsx`
  - `web/src/layouts/WorkspaceLayout.tsx`
  - `web/src/components/dashboard/MainSidebar.tsx`
  - `web/src/components/shell/dashboard-shell.tsx` (Delete dead code)
  - `web/src/components/shell/index.ts`
- **Actions:**
  1. Upgrade `WorkspaceHeaderRight` action button from `h-6 text-[10.5px]` to `h-9` using the standardized `Button` component (`size="sm"` or `"md"`).
  2. Fix header date rendering in `WorkspaceHeaderLeft` to avoid SSR hydration mismatches (wrap in a mounted effect).
  3. Standardize background colors in `WorkspaceLayout` to semantic `bg-background` and `bg-card`.
  4. Delete unreferenced `web/src/components/shell/dashboard-shell.tsx` (319 lines of dead code).
- **Acceptance Criteria:**
  - Header create button has a standard, accessible 36px touch target.
  - Zero console hydration warnings on page refresh.
  - Dead shell code removed cleanly.
- **Regression Risk:** Very Low.

---

### Phase E — Server-Driven Data Tables & Scale Protection
**Goal:** Eliminate client-side truncation and implement true server pagination and search for high-volume datasets.
- **Dependencies:** Phase D.
- **Affected Files:**
  - `web/src/views/sales/hooks/useOutboundCallsData.ts`
  - `web/src/views/agents/hooks/useAgentNewData.ts`
  - `web/src/views/sales/hooks/useSalesNewData.ts`
  - `web/src/views/sales/components/SalesNewCreateDrawer.tsx`
  - `web/src/views/agents/components/AgentNewTable.tsx`
  - `web/src/views/sales/components/SalesNewTable.tsx`
- **Actions:**
  1. In `useOutboundCallsData.ts`, forward `search`, `status`, `agentId`, and `cursor` to `callsApi.list`. Remove client-side 250-item slicing.
  2. In `useAgentNewData.ts` and `useSalesNewData.ts`, pass search and pagination parameters to the backend; synchronize table pagination with server cursors/pages.
  3. In `SalesNewCreateDrawer.tsx`, remove hardcoded test phone number `"9513886363"` and replace contact picker with a debounced search input.
  4. Migrate table action menus in `AgentNewTable` and `SalesNewTable` to use consolidated `EntityRowActions`.
- **Acceptance Criteria:**
  - Searching for any call or contact across millions of records returns matching results from the server.
  - Client-side item limits (100, 250, 300) are removed.
- **Regression Risk:** Medium. Requires careful testing with both mock and live API responses.

---

### Phase F — View Decomposition & TypeScript Restoration
**Goal:** Restore full TypeScript type safety to the Admin Console and decompose 1,000+ line monolithic components.
- **Dependencies:** Phase E.
- **Affected Files:**
  - `web/src/views/admin-console/components/Taxonomy.tsx`
  - `web/src/views/admin-console/components/UserModal.tsx`
  - `web/src/views/admin-console/components/MultiRoleAssignment.tsx`
  - `web/src/views/admin-console/components/RoleManager.tsx`
  - `web/src/views/admin-console/components/PermissionMatrix.tsx`
  - `web/src/views/admin-console/components/AuditLogs.tsx`
  - `web/src/views/admin-console/AdminConsolePage.tsx`
  - `web/src/views/company-agent/CompanyAgentPage.tsx`
- **Actions:**
  1. Remove `// @ts-nocheck` from all 6 admin console components.
  2. Replace legacy gaming terminology (`games`, `Gamepad2`, `onAddGame`) in `Taxonomy.tsx` with enterprise terms (`modules`, `Layers`, `onAddModule`).
  3. Extract sub-views from `AdminConsolePage.tsx` and `CompanyAgentPage.tsx` into modular domain components.
  4. Add explicit TypeScript types for all admin services, users, and roles.
- **Acceptance Criteria:**
  - `pnpm typecheck` passes with zero `// @ts-nocheck` files remaining in the project.
  - Component sizes reduced to < 400 lines each.
- **Regression Risk:** Medium. Strict typing may expose latent nullability bugs in admin payloads.

---

### Phase G — Performance & Analytics Optimization
**Goal:** Eliminate async race conditions and minimize initial JavaScript bundle size.
- **Dependencies:** Phase F.
- **Affected Files:**
  - `web/src/views/analytics/AnalyticsHomePage.tsx`
  - `web/src/hooks/use-analytics.ts`
- **Actions:**
  1. Migrate `AnalyticsHomePage` from manual `fetch` / `useState` to TanStack Query (`useAnalyticsOverview(days)`).
  2. Implement dynamic imports (`next/dynamic` with `ssr: false`) for Recharts charts (`AreaChart`, `BarChart`, `PieChart`).
  3. Standardize timeframe toggles to a clean segmented control.
- **Acceptance Criteria:**
  - Timeframe toggling is cancellable and free of out-of-order race conditions.
  - Initial route JavaScript chunk for `/analytics` is reduced by ~180–200KB.
- **Regression Risk:** Low.

---

## 3. Measurable Verification Criteria

Before marking any batch complete, the following battery of automated and runtime checks must be executed:

```bash
# 1. Static Type Safety (Full workspace compilation)
pnpm typecheck

# 2. Linter Compliance (Zero warnings, zero errors)
pnpm lint

# 3. Unit & Integration Tests (Shared package vitest suite)
pnpm --filter @sonrat/shared test

# 4. Production Next.js Build Simulation
pnpm --filter @sonrat/web build
```

### Manual & Runtime Verification Checklist:
- [ ] Multi-tenant isolation verified by switching organizations and checking query cache in React DevTools.
- [ ] Active call vs completed call verified: transcript polling active only during live calls.
- [ ] Keyboard navigation verified: `Tab`, `Escape`, `Enter`, and visible focus rings on all interactive elements.
- [ ] Dark mode toggle verified: text contrast meets WCAG AA 4.5:1 ratio across all tables, cards, and dialogs.
- [ ] Table actions verified: Kebab menus stay within viewport bounds on smaller laptop screens.

