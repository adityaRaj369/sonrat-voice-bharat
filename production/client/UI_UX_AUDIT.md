# Sonrat Client — Comprehensive UI/UX Audit & Inconsistency Matrix

## 1. Executive Summary & Design System Health

The Sonrat frontend has undergone rapid feature additions across multiple engineering iterations. As a consequence, the interface currently exhibits **significant visual fragmentation, divergent component primitives, competing style paradigms, and accessibility compliance gaps**.

### Key Visual & Interaction Defects Identified
1. **Split-Personality Styling:** Public authentication (`/login`) uses a bespoke 439-line CSS Module with custom typography (`Outfit`), high-saturation black glassmorphic hero cards, and hardcoded layout clamps (`clamp(380px, 40%, 560px)`). The internal dashboard shell uses Tailwind HSL tokens, while older views rely on hardcoded Tailwind Slate utilities (`bg-slate-50`, `text-slate-900`) clobbered by brute-force `!important` dark-mode overrides in `globals.css`.
2. **Sub-Pixel Sizing & Micro-Typography Violations:** Widespread use of illegible, sub-accessible typography (`text-[10px]`, `text-[10.5px]`, `text-[11px]`) across primary action buttons, table headers, and badges. The primary creation button in `WorkspaceHeaderRight.tsx` is sized at `h-6` (24px) with `text-[10.5px]`, failing WCAG 2.2 target size requirements (minimum 24x24px, recommended 44x44px).
3. **Broken Collision & Viewport Overflows:** Floating table action kebab menus and hover card previews are rendered into `document.body` via manual Cartesian coordinates (`top = rect.bottom + 6`, `left = rect.right - 176`). Near screen bottoms or right viewport boundaries, menus overflow off-screen with zero collision avoidance or flipping.
4. **Dialog & Drawer Inconsistencies:** At least three distinct modal/dialog paradigms coexist:
   - `web/src/components/ui/dialog.tsx` (Semantic tokens, `rounded-lg`, `z-50`)
   - `web/src/components/ui/Modal.tsx` (`rounded-3xl`, slate colors, `z-[70]`, text `✕` close button)
   - Inline modals in `CallingSetupPage.tsx` and `AdminConsolePage.tsx`
   - None of them implement accessible focus management or tab trapping.

---

## 2. Route-by-Route UI/UX Inconsistency Matrix

| Route / Module | Current Visual Defect | File & Line Reference | Usability & Accessibility Impact | Target Enterprise Standard |
|---|---|---|---|---|
| **/login** | Bespoke CSS Module (`Login.module.css`) disconnected from dashboard design tokens; hardcoded hero card radius `rounded-[2.5rem]`, font `Outfit`, custom input styling. | `web/src/views/login/LoginPage.tsx:8`, `Login.module.css:1-439` | Severe visual disconnect between authentication and the workspace; lack of shared theming tokens. | Unify auth layout to use core Tailwind design tokens, Inter font stack, and `@/components/ui` primitives. |
| **/register** | Uses `@/components/ui/card` with default Tailwind layout; completely different visual structure, card radius, and background from `/login`. | `web/src/app/register/page.tsx:24-60` | Inconsistent brand onboarding experience between login and registration. | Align card elevation, background surface, and typography with unified auth shell. |
| **/access-denied** | Hardcoded light-slate background (`bg-slate-50`, `bg-white`, `border-slate-200`); completely missing dark mode support. | `web/src/app/access-denied/page.tsx:6-35` | Jarring bright flash when accessed by users with dark mode preference. | Apply semantic tokens: `bg-background`, `border-border`, `text-foreground`. |
| **/dashboard** (Overview Analytics) | Timeframe filter buttons (`24h`, `7d`, `30d`, `All`) have hardcoded pill styling without clear active focus rings. Metrics cards have inconsistent padding (`p-5` vs `p-6`) and fixed heights. | `web/src/views/analytics/AnalyticsHomePage.tsx:40-45, 150-180` | Inconsistent data density; difficult to scan metrics at 1080p and 1440p resolutions. | Standardize to segmented tab control; uniform card padding (`p-4` or `p-5`) and semantic stat displays. |
| **/agents** (AI Voice Agents) | Agent table uses hardcoded column widths (`120px`, `250px`); table names rendered with heavy black underline (`text-[12px] font-black underline`); hover preview cards lack debounced positioning and collide with viewport edges. | `web/src/views/agents/components/AgentNewTable.tsx:150-205, 313-365` | Cluttered, non-standard visual hierarchy; floating menus clip offscreen on low-height viewports. | Remove raw underlines; replace with standard interactive link color; implement bounded floating popover with collision flipping. |
| **/agents (Create/Edit Drawer)** | Agent form steps use hardcoded CSS strings (`inputClass`, `buttonClass`) with raw Slate colors (`border-slate-300 bg-white text-slate-900`) instead of design system `Input` and `Button` components. | `web/src/views/agents/components/AgentConfigurationForm.tsx:24-27, 356-410` | Form inputs fail dark mode theming without the `!important` override hack; inconsistent focus rings and sizing. | Refactor form fields to use standardized `@/components/ui/form` primitives and semantic tokens. |
| **/sales** (Campaigns Management) | Filter bar has inconsistent height and alignment; status dropdown uses custom SVG icons instead of unified `StatusPill`. Total counts in pagination do not reflect server truth due to 100-item client cutoff. | `web/src/views/sales/components/SalesNewFilter.tsx:40-90`, `SalesNewTable.tsx:150-200` | Operators cannot trust the displayed item counts or filter states for large sales pipelines. | Align filter bar heights to 36px (`h-9`); unify status pills and server-driven pagination counts. |
| **/sales/calls** (Outbound Calls) | Live call rows lack real-time visual pulse animation; call duration formatted as raw text without monospace alignment; kebab action trigger is too small (24px). | `web/src/views/sales/components/OutboundCallsTable.tsx:200-310` | Hard to track active vs completed calls during peak calling operations; numbers misalign tabularly. | Add pulse status dot for active calls; use `font-mono tabular-nums` for durations and timestamps. |
| **/sales/reports** (Sales Reports) | Local `StatBox` component uses hardcoded `border-r border-slate-100` and arbitrary `min-w-[120px]`; outcome badges use 7 different saturated background colors with low text contrast. | `web/src/views/sales/SalesReportsPage.tsx:77-105` | Visual noise; cognitive overload when interpreting report conversion metrics. | Adopt unified metric stat card; map outcome statuses to standardized semantic badges (`success`, `warning`, `destructive`, `secondary`). |
| **/support** (Customer Support) | 1,250-line monolith; status filter options declare hardcoded dot classes (`bg-amber-500`, `bg-sky-500`, `bg-emerald-500`); ticket detail drawer lacks tabbed navigation for long resolution histories. | `web/src/views/support/SupportPage.tsx:35-71, 350-480` | High visual clutter; ticket resolution forms feel cramped on 13" laptop screens. | Modularize ticket table and detail panel; use standardized `StatusPill` with accessible contrast tokens. |
| **/company-agent** (Voice Commerce) | Massive 1,902-line view mixing products catalog and phone order management; raw table cells with mixed text sizing (`text-[10px]` for SKU, `text-[13px]` for price); product image thumbnails lack fallback placeholders. | `web/src/views/company-agent/CompanyAgentPage.tsx:500-750` | Broken images cause layout shifts; dense order tables lose readability. | Split into Products and Orders tabs; add skeleton image fallbacks and consistent tabular alignment. |
| **/calls** (Calling Setup & Readiness) | Complex 5-tab layout (`kyc`, `numbers`, `overview`, `billing`, `admin`); tab buttons lack keyboard arrow navigation; modal forms ("Allocate Modal", "Suspend Modal") use ad-hoc inline styles. | `web/src/views/calling/CallingSetupPage.tsx:60-120, 450-550` | Accessibility failure; fragmented dialog behavior within the calling onboarding flow. | Standardize to accessible `Tabs` primitive and shared `Dialog` component. |
| **/admin** (Access Control & Roles) | 2,363-line view; legacy "GameCatalog" taxonomy remnants; role matrix table has horizontal scrollbar without sticky column visual demarcation; multi-select role dropdown overflows containers. | `web/src/views/admin-console/AdminConsolePage.tsx:130-170, 800-1100`, `Taxonomy.tsx:26` | Enterprise administrators cannot easily review permission assignments on standard viewports. | Remove legacy gaming terminology; provide clear sticky header and column shadows for permission matrix. |
| **Workspace Layout & Shell** | Top header action button is rendered at `h-6` (24px) with `text-[10.5px]`; header date text computed directly in render, causing potential SSR hydration mismatch; arbitrary background colors (`#f6f8fb`, `#0b0f14`, `#11161d`). | `web/src/layouts/WorkspaceLayout.tsx:50-85`, `WorkspaceHeaderRight.tsx:37` | Click target is too small for desktop mice and touchpads; theme background flickers. | Elevate button to `h-9` (`Button` component); standardize shell backgrounds to semantic `--background` and `--card`. |

---

## 3. Shared Component Defect Inventory

### 3.1 Button Primitive Fragmentation
Across the app, buttons are styled in four competing ways:
1. `web/src/components/ui/button.tsx`: Clean semantic variants (`primary`, `secondary`, `ghost`, `outline`, `destructive`) with sizes `sm` (32px), `md` (36px), `lg` (40px).
2. `web/src/components/workspace/WorkspaceHeaderRight.tsx`: Hardcoded `h-6 text-[10.5px] px-2.5 rounded font-bold uppercase`.
3. `web/src/views/agents/components/AgentConfigurationForm.tsx`: Hardcoded `h-7 text-[11px] px-3 font-bold uppercase rounded border border-slate-300`.
4. `web/src/views/login/Login.module.css`: Bespoke `.primaryButton` and `.secondaryButton` with custom gradients and box-shadows.

### 3.2 Form Field Inconsistencies
- `Input` component exists in `web/src/components/ui/input.tsx` with proper `h-9`, `border-input`, and `focus-visible:ring-1 focus-visible:ring-primary`.
- However, forms in `AgentConfigurationForm.tsx`, `KycSetup.tsx`, and `AdminConsolePage.tsx` bypass `Input` and use raw `<input className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500...">`.
- Form validation error messages are rendered inconsistently: some pages use red text below inputs, others render an alert box at the top of the form, and others rely solely on toast notifications.

### 3.3 Dialog, Drawer & Popover Focus Trapping
- `web/src/components/ui/dialog.tsx` and `drawer.tsx` attach an `Escape` key event listener, but **do not trap focus**. Pressing `Tab` cycles behind the backdrop into inactive DOM elements, violating WCAG 2.1 Criterion 2.1.2 (No Keyboard Trap) and 2.4.3 (Focus Order).
- `HoverCard.tsx` and table action menus mount directly to `document.body` without setting `aria-expanded` or returning focus to the trigger on close.

---

## 4. Accessibility (WCAG 2.2 AA) Findings

1. **Target Size (Minimum) — WCAG 2.5.8 (AA):**
   - Header primary action button (`h-6` = 24px height) and table kebab action buttons (`p-2 text-slate-500` with 16px icon) frequently render below the recommended 44x44px bounding area and lack adequate touch padding.
2. **Contrast (Minimum) — WCAG 1.4.3 (AA):**
   - Sub-pixel text (`text-[10px]`, `text-[11px]`) paired with `text-slate-400` on white backgrounds yields a contrast ratio of **2.9:1**, severely failing the 4.5:1 requirement for normal text.
   - Legacy `.btn-danger` in `dashboard-styles.css` (`background:#ef4444; color:#793c3c;`) has a contrast ratio of **1.7:1**.
3. **Non-Text Contrast — WCAG 1.4.11 (AA):**
   - Input borders styled with `border-slate-200` (#e2e8f0) against white (#ffffff) have a contrast ratio of **1.23:1**, failing the 3:1 contrast requirement for user interface component boundaries.
4. **Keyboard Accessibility — WCAG 2.1.1 (A):**
   - Dropdown trigger in `web/src/components/ui/dropdown.tsx:35` uses a plain `<div onClick=...>` without `tabIndex={0}`, `role="button"`, or `onKeyDown` handlers for `Enter` / `Space`.

