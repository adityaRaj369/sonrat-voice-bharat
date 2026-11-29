# Sonrat mobile application

Sonrat's mobile application is delivered as an installable, responsive Progressive Web App from the existing Next.js client. This architecture intentionally reuses the production authentication flow, forms, validation, permissions, React Query cache, and API services. It does not maintain a second set of business forms or API clients.

## Install on a phone

Deploy the web client over HTTPS, open it in Safari or Chrome, sign in, and choose **Add to Home Screen** or **Install app**. The installed app launches at `/dashboard` in standalone mode and uses the existing Sonrat session and same-origin `/api` proxy.

The PWA service worker only caches public brand assets. Authenticated pages and API responses are never cached, which prevents one organization's data from being exposed offline or to a later session on the same device.

## Mobile interaction model

- A persistent bottom navigation provides Home, Calls, Agents, Sales, and More according to the signed-in user's permissions.
- More opens the complete permission-filtered navigation drawer, including Support, Company Agent, WhatsApp, Admin, and Platform Admin.
- Desktop tables retain their columns and API behavior and become horizontally scrollable within the screen.
- Create and edit workspaces become full-screen mobile panels while preserving the original forms and submit handlers.
- Filters, dropdowns, pagination, dialogs, and row action menus use at least 40–44px touch targets on small screens.
- WhatsApp uses a mobile conversation-list → chat-detail flow. Selecting a chat opens the thread; Back returns to the inbox.
- iPhone safe areas, dynamic viewport height, standalone status bars, and Android browser chrome are accounted for.

## Feature coverage

The shared shell and primitives apply to all authenticated modules:

- Dashboard and analytics
- VoiceLink calling setup, KYC, number selection, and readiness
- AI agent list, creation, editing, publishing, cloning, and archiving
- Sales campaigns, outbound calls, call detail, and reports
- Customer support ticket list and ticket editors
- Company Agent orders and product catalog editors
- WhatsApp settings, inbox, templates, and template sending
- Organization admin, role permissions, audits, and platform administration
- Billing and credit purchase dialogs
- Authentication, registration, verification, password recovery, and shared public call views

## Development and verification

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm --filter @sonrat/shared build
pnpm --filter @sonrat/web typecheck
pnpm --filter @sonrat/web build
pnpm --filter @sonrat/web dev
```

Test at minimum at 320×568, 390×844, 768×1024, and a desktop width. Authenticated QA requires the backend and a non-production test account; the frontend does not contain or create a bypass account.

## Native-store packaging

The Android wrapper is generated with Capacitor under `web/android` and loads the secure production application at `https://app.sonrat.com`. Build and install a development APK with:

```powershell
pnpm --filter @sonrat/web android:build
adb install -r web/android/app/build/outputs/apk/debug/app-debug.apk
```

The debug APK uses Android's development signing key. A Play Store release still requires an organization-owned signing key, store listing, privacy declarations, and an Android App Bundle. Do not commit a release signing key or password to the repository.
