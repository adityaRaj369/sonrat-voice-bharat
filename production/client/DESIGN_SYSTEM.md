# Sonrat Design System Specification (SDS)

## 1. Design Principles

Sonrat is a high-density, high-throughput enterprise SaaS control plane for AI voice workflows, telephony automation, sales campaigns, customer support, and real-time monitoring.

The Sonrat Design System adheres to five core principles:
1. **Clarity & Utility over Decoration:** Avoid superficial gradient text, heavy glassmorphism, or excessive backdrop blurs on operational screens. High contrast, clear hierarchy, and immediate scanability take precedence.
2. **Predictable Semantic Tokens:** Components and views must reference semantic color tokens (`bg-background`, `bg-card`, `text-foreground`, `border-border`) rather than hardcoded palette names (`slate-200`, `blue-500`) or hex values.
3. **Ergonomic Data Density:** Data tables and status monitors must support dense operational scanning (36–40px row height, 13–14px typography, tabular numerals) while maintaining accessible touch/click targets (minimum 32px, recommended 36–40px).
4. **Rigorous WCAG 2.2 AA Compliance:** Every text color must maintain at least 4.5:1 contrast against its background; interactive borders and states must meet at least 3:1 contrast; all interactive controls must be navigable via keyboard with visible focus rings.
5. **Zero-Cascade Bleed:** Eliminate broad CSS substring attribute overrides (`!important`) in favor of disciplined token definitions for light and dark workspace themes.

---

## 2. Design Tokens & CSS Variables

### 2.1 Color Tokens (HSL Architecture)

All tokens are defined as space-separated HSL channels in CSS variables and referenced via `hsl(var(--token))` in `tailwind.config.ts`.

#### Light Mode (`:root`)
```css
:root {
  /* Surfaces & Backgrounds */
  --background: 220 20% 97%;          /* #f6f8fb - App canvas */
  --card: 0 0% 100%;                  /* #ffffff - Elevated panels & cards */
  --card-foreground: 222 47% 11%;     /* #0f172a - Primary card text */
  --popover: 0 0% 100%;               /* #ffffff - Menus, tooltips, dialogs */
  --popover-foreground: 222 47% 11%;  /* #0f172a */

  /* Text & Content Roles */
  --foreground: 222 47% 11%;          /* #0f172a - High-contrast text */
  --muted: 220 14% 94%;               /* #edf0f5 - Subdued surface */
  --muted-foreground: 215 16% 40%;    /* #566479 - Secondary text (4.8:1 contrast) */

  /* Interactive & Accent Roles */
  --primary: 217 91% 60%;             /* #2563eb - Primary brand action */
  --primary-foreground: 0 0% 100%;    /* #ffffff - Text on primary */
  --secondary: 220 14% 94%;           /* #edf0f5 - Secondary buttons & chips */
  --secondary-foreground: 222 47% 11%;/* #0f172a */
  --accent: 217 91% 95%;              /* #eff6ff - Interactive hover highlight */
  --accent-foreground: 217 91% 45%;   /* #1d4ed8 */

  /* Status Tokens */
  --success: 142 71% 35%;             /* #16a34a - Active, Converted, Connected */
  --success-foreground: 0 0% 100%;    /* #ffffff */
  --warning: 38 92% 42%;              /* #c27803 - Review required, Pending */
  --warning-foreground: 0 0% 100%;    /* #ffffff */
  --destructive: 0 72% 51%;           /* #dc2626 - Failed, Terminated, Delete */
  --destructive-foreground: 0 0% 100%;/* #ffffff */

  /* Borders, Inputs & Focus Rings */
  --border: 214 28% 88%;              /* #d8e1ec - Crisp card & table borders */
  --input: 214 28% 88%;               /* #d8e1ec - Form input borders */
  --ring: 217 91% 60%;                /* #2563eb - Focus outline ring */

  /* Sidebar Tokens */
  --sidebar: 0 0% 100%;               /* #ffffff */
  --sidebar-foreground: 222 47% 11%;  /* #0f172a */
  --sidebar-border: 214 28% 90%;      /* #e0e7f1 */
  --sidebar-accent: 220 14% 96%;      /* #f1f5f9 */
  --sidebar-muted: 215 16% 45%;       /* #627288 */

  /* Metrics & Elevation */
  --radius: 0.5rem;                   /* 8px base border radius */
}
```

#### Dark Mode (`.dark, html.seam-invert-mode`)
```css
.dark,
html.seam-invert-mode {
  /* Surfaces & Backgrounds */
  --background: 222 47% 7%;           /* #0a0f18 - Deep canvas */
  --card: 222 47% 10%;                /* #0e1522 - Cards & tables */
  --card-foreground: 210 40% 98%;     /* #f8fafc */
  --popover: 222 47% 11%;             /* #101826 - Menus & modals */
  --popover-foreground: 210 40% 98%;

  /* Text & Content Roles */
  --foreground: 210 40% 98%;          /* #f8fafc */
  --muted: 217 33% 15%;               /* #1a2333 */
  --muted-foreground: 215 20% 68%;    /* #9baec4 - Secondary text (5.1:1 contrast) */

  /* Interactive & Accent Roles */
  --primary: 217 91% 60%;             /* #2563eb */
  --primary-foreground: 0 0% 100%;
  --secondary: 217 33% 15%;           /* #1a2333 */
  --secondary-foreground: 210 40% 98%;
  --accent: 217 50% 18%;              /* #182845 */
  --accent-foreground: 210 40% 98%;

  /* Status Tokens */
  --success: 142 65% 45%;             /* #28a745 */
  --success-foreground: 0 0% 100%;
  --warning: 38 85% 50%;              /* #f0ad4e */
  --warning-foreground: 222 47% 11%;
  --destructive: 0 75% 58%;           /* #ef4444 */
  --destructive-foreground: 0 0% 100%;

  /* Borders & Inputs */
  --border: 217 28% 18%;              /* #202b3c */
  --input: 217 28% 18%;
  --ring: 217 91% 60%;

  /* Sidebar Tokens */
  --sidebar: 222 47% 8%;              /* #0c121d */
  --sidebar-foreground: 210 40% 98%;
  --sidebar-border: 217 28% 16%;      /* #1c2635 */
  --sidebar-accent: 217 33% 14%;
  --sidebar-muted: 215 20% 65%;
}
```

---

## 3. Typography & Spacing Scale

### 3.1 Font Families
- **Interface Sans:** `"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
  - Font features: `cv02`, `cv03`, `cv04`, `cv11` for high-clarity numeral and letterform rendering.
- **Data & Monospace:** `"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace`
  - Required for: phone numbers, call IDs, durations, timestamps, API tokens, metrics, currency values.

### 3.2 Type Scale
| Token | Font Size | Line Height | Font Weight | Usage |
|---|---|---|---|---|
| `text-2xl` | 24px (1.5rem) | 32px (2rem) | 700 (Bold) | Top-level module titles, auth headings |
| `text-xl` | 20px (1.25rem) | 28px (1.75rem) | 600 (Semibold) | Drawer titles, card header titles |
| `text-lg` | 18px (1.125rem) | 26px (1.625rem) | 600 (Semibold) | Modal titles, section group headings |
| `text-base`| 16px (1rem) | 24px (1.5rem) | 500 / 600 | Dialog headers, prominent metric values |
| `text-sm`  | 14px (0.875rem) | 20px (1.25rem) | 400 / 500 / 600 | **Default UI base**: table body, inputs, buttons, navigation items |
| `text-xs`  | 12px (0.75rem) | 16px (1rem) | 500 / 600 | Secondary metadata, badges, table column headers, helper text |

> **Prohibited:** Any arbitrary micro-scale classes (`text-[10px]`, `text-[10.5px]`, `text-[11px]`) are prohibited in the design system. The absolute minimum allowed text size is `12px` (`text-xs`).

### 3.3 4px-Based Spacing Scale
- `space-1` = 4px
- `space-2` = 8px
- `space-3` = 12px
- `space-4` = 16px (default panel and card padding)
- `space-5` = 20px (generous drawer / dialog padding)
- `space-6` = 24px (route canvas margins)
- `space-8` = 32px
- `space-12` = 48px

---

## 4. Component Standardization

### 4.1 Buttons (`@/components/ui/button.tsx`)
```ts
export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "destructive";
  size?: "sm" | "md" | "lg" | "icon";
  loading?: boolean;
};
```
- **Sizes:**
  - `sm`: Height `32px` (`h-8`), `px-3 text-xs` (table action rows, filters)
  - `md`: Height `36px` (`h-9`), `px-3.5 text-sm` (**Standard enterprise action**)
  - `lg`: Height `40px` (`h-10`), `px-4 text-sm font-medium` (primary modal commits, auth submits)
  - `icon`: Height `36x36px` (`h-9 w-9`) or `32x32px` (`h-8 w-8`)
- **Interaction Standards:**
  - `focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background`
  - Active press feedback: `active:scale-[0.99]`
  - Disabled state: `disabled:pointer-events-none disabled:opacity-50`

### 4.2 Form Inputs (`@/components/ui/input.tsx`, `select.tsx`, `textarea.tsx`)
- Standard Height: `36px` (`h-9`) for inputs and selects; flexible rows for textarea.
- Base Style: `border border-input bg-background px-3 py-1.5 text-sm text-foreground shadow-2xs placeholder:text-muted-foreground`
- Focus State: `focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary`
- Error State: `border-destructive focus-visible:ring-destructive` with accessible `<p role="alert" className="text-xs text-destructive mt-1">`

### 4.3 Data Table Primitives (`@/components/common/DataTable`)
- **Row Heights:** Fixed `40px` for dense data views, `48px` for multi-line entity rows.
- **Header Row:** `h-9 bg-muted/40 text-xs font-semibold text-muted-foreground uppercase tracking-wider sticky top-0 z-10 border-b border-border`.
- **Column Pinning:** Sticky columns must cast a subtle gradient border shadow (`after:shadow-[inset_-10px_0_8px_-8px_rgba(0,0,0,0.08)]`) only when horizontal scrolling is active.
- **Empty States:** Centered icon, clear title (`text-sm font-semibold`), description (`text-xs text-muted-foreground`), and contextual primary action button.

### 4.4 Status Badges & Pills (`@/components/ui/StatusPill.tsx`, `badge.tsx`)
- Form factor: `inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium`
- Variants:
  - **Live / Converted / Connected:** `bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20`
  - **Draft / Paused:** `bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20`
  - **Ringing / Processing:** `bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20` (with animated pulse dot)
  - **Failed / Error:** `bg-destructive/10 text-destructive border border-destructive/20`

### 4.5 Modals, Drawers & Portals
- **All floating overlays must use React Portal to `document.body`**.
- **Stacking Index Order:**
  - `z-10`: Sticky headers and columns inside tables
  - `z-20`: Header subnav and breadcrumbs
  - `z-30`: Workspace top header
  - `z-40`: Main sidebar and collapsible rail
  - `z-50`: Dropdown menus, tooltips, popovers
  - `z-[60]`: Drawers (Slide-overs) & Modals (Dialogs)
  - `z-[70]`: Toast notification viewport
- **Focus Management:** Traps focus within modal using a focus-trap wrapper; restores focus to trigger on close; listens to `Escape` key.

### 4.6 Icon Standards
- Icon library: `lucide-react` exclusively.
- Stroke widths: Standardized to `1.75` for general navigation and UI controls; `2.0` for active indicators; `1.5` for larger empty state illustrations.
- Standard sizing:
  - Small icon: `14px` (`size={14}`)
  - Standard icon: `16px` (`size={16}`)
  - Feature/Header icon: `20px` (`size={20}`)
  - Hero illustration: `32px` or `40px`

