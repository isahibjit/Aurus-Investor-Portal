# AURUS Investor Portal — Full Software Report (incl. UI)

Generated: 2026-02-06  
Workspace: `c:\Users\MY PC\OneDrive\Desktop\Test Software`

## 1) Executive Summary

**AURUS Investor Portal** is a role-based onboarding + document vault + secure messaging + reporting portal.

Primary goals reflected in the repo:
- Investor onboarding state machine with auditable transitions.
- Secure document storage using an S3-compatible backend (MinIO locally).
- Mandatory 2FA (currently implemented as Email OTP).
- Role-based access control (ADMIN, FUND_MANAGER, SOLICITOR, INVESTOR; plus MARKETING in the API/shared package).
- Privacy features: privacy center, consent toggles, audit trail UI.

Repo-wide docs: `README.md`, `DECISIONS.md`, `SECURITY.md`, `RUNBOOK.md`, `API.md`, `DB_SCHEMA.md`, `WIREFRAMES.md`.

## 2) Repository Layout (Monorepo)

Top-level:
- `apps/web` — React + Vite frontend (Tailwind + Radix UI + TanStack Query).
- `apps/api` — NestJS API (Prisma + Postgres, JWT auth, mail, S3 document storage).
- `packages/shared` — shared Zod schemas/enums/types (roles, statuses, document folder mapping).

Root package manager setup:
- `package.json` uses **npm workspaces** for `apps/*` and `packages/*`.
- Root scripts run per-workspace scripts: `dev`, `build`, `test`, `lint`.

## 3) Tech Stack

Frontend (`apps/web`):
- React 18, React Router, Vite
- Tailwind CSS with a CSS-variable design system and `darkMode: 'class'` (`apps/web/src/index.css`, `apps/web/tailwind.config.js`)
- Radix UI primitives, lucide icons
- TanStack Query for data fetching + caching
- Axios, with optional axios-mock-adapter “mock mode” (`apps/web/src/mocks/handlers.ts`)

Backend (`apps/api`):
- NestJS 11 (modules for auth, investors, onboarding, documents, users, etc.)
- Prisma + PostgreSQL (`apps/api/prisma/schema.prisma`)
- Nodemailer (SMTP) for OTP + invites (`apps/api/src/mail/mail.service.ts`)
- AWS SDK v3 S3 client + presigned URLs (`apps/api/src/documents/documents.service.ts`)
- Helmet, cookie-parser, ValidationPipe, CORS (`apps/api/src/main.ts`)

Local infrastructure (`docker-compose.yml`):
- Postgres 15
- Redis 7
- MinIO (S3-compatible)
- MailHog (SMTP capture UI)

## 4) Runtime Architecture (High-Level)

Typical local dev flow:
1. **Browser** loads the Vite React app at `http://localhost:5173`.
2. Frontend calls API at `http://localhost:3000/api/v1` using Axios (`withCredentials: true`).
3. API stores data in **Postgres**, issues signed S3 URLs, sends emails via SMTP, and records audit logs.
4. Documents are stored in **MinIO** (S3 API) locally.
5. Emails can be viewed in **MailHog**.

Key integration points:
- Auth: `/auth/login` → Email OTP → `/auth/2fa/verify` → session established.
- Onboarding: status transitions recorded in `StatusHistory` and `OnboardingStep`.
- Documents: upload to S3/MinIO and record a `Document` row; downloads via presigned URLs and `DocumentAccessLog`.

## 5) Roles & Permissions Model

Shared role enum includes: `INVESTOR`, `SOLICITOR`, `ADMIN`, `FUND_MANAGER`, `MARKETING` (`packages/shared/src/index.ts`).

Frontend role enum currently omits MARKETING (`apps/web/src/lib/permissions.ts`).

Backend RBAC:
- Implemented via `@Roles(...)` decorator + `RolesGuard` (`apps/api/src/auth/decorators/roles.decorator.ts`, `apps/api/src/auth/guards/roles.guard.ts`).
- Many controllers use `RolesGuard` (e.g., `apps/api/src/investors/investors.controller.ts`, `apps/api/src/documents/documents.controller.ts`).

## 6) UI / UX (Screens, Hierarchy, Flows)

### 6.1 Application Shell
Core layout: `apps/web/src/components/layout/AppLayout.tsx`
- **Desktop sidebar**: role-filtered navigation (`apps/web/src/components/layout/SidebarNav.tsx`, `apps/web/src/components/layout/Sidebar.tsx`)
- **Top header**: search, notifications icon, theme toggle, user popover + sign out (`apps/web/src/components/layout/TopHeader.tsx`)
- **Mobile**: Radix Dialog drawer for the sidebar

Theme system:
- Theme context toggles `light`/`dark` via HTML class, persisted in localStorage (`apps/web/src/contexts/ThemeContext.tsx`).
- Design tokens (CSS variables) define colors, shadows, radii (`apps/web/src/index.css`).

### 6.2 Routing Map (Frontend)
Defined in `apps/web/src/App.tsx`:

Public:
- `/login` — portal selector + “Quick Entry” login (`apps/web/src/pages/auth/LoginPage.tsx`)
- `/login/investor` — investor-branded login (`apps/web/src/pages/auth/InvestorLoginPage.tsx`)
- `/login/solicitor` — solicitor-branded login (`apps/web/src/pages/auth/SolicitorLoginPage.tsx`)
- `/login/admin` — admin-branded login (`apps/web/src/pages/auth/AdminLoginPage.tsx`)
- `/login/manager` — fund manager-branded login (`apps/web/src/pages/auth/FundManagerLoginPage.tsx`)
- `/auth/2fa` — OTP verification (`apps/web/src/pages/auth/Verify2faPage.tsx`)
- `/forgot-password` — password recovery placeholder (`apps/web/src/pages/auth/ForgotPasswordPage.tsx`)

Protected (under `/app/*`):
- `/app/dashboard` — role-based dashboard switcher
- `/app/onboarding` — investor onboarding stepper (INVESTOR)
- `/app/documents` — investor document explorer (INVESTOR)
- `/app/messages` — investor messaging (INVESTOR)
- `/app/investors` — investor directory (SOLICITOR/ADMIN/FUND_MANAGER)
- `/app/investors/:id` (+ `.../onboarding|documents|messages`) — investor detail hub
- `/app/reports` — reports library (multi-role)
- `/app/settings` — account/settings (multi-role)
- `/app/privacy` — privacy center (multi-role)
- `/app/users` — user management (ADMIN)
- `/app/audit-logs` — audit log UI (ADMIN)

### 6.3 Auth UI Flow (Login → 2FA)
Login UIs:
- `LoginPage.tsx` provides role selection cards + a quick login form.
- `GenericLoginPage.tsx` powers role-branded portals with a branded left panel and a standard login form.

2FA UI:
- `Verify2faPage.tsx` accepts a 6-digit numeric code and calls `verify2fa(code, tempToken)`.

Auth context:
- `apps/web/src/contexts/AuthContext.tsx` calls `GET /users/me` to bootstrap session and determines role for routing/menus.

### 6.4 Investor Experience (INVESTOR)

Investor Dashboard (`apps/web/src/pages/investor/InvestorDashboard.tsx`)
- “My Portfolio” brand header
- Onboarding progress card with `StepProgress` + `StatusPill`
- “Next Action” `ActionPanel` (e.g., “Upload KYC Documents”)
- Recent documents list (visual only; currently hardcoded sample docs)
- Right column KPI + product summary + “Message Support” CTA to messaging

Investor Onboarding (`apps/web/src/pages/investor/InvestorOnboardingPage.tsx`)
- Left “Onboarding Roadmap” vertical stepper
- Right detail panel via `StepDetailPanel` (who acts, checklist, CTA)
- Emphasizes Zoho Sign + KYC submission steps

Documents (Vault) (`apps/web/src/pages/shared/DocumentExplorer.tsx`)
- Folder tabs: Engagement, KYC Docs, Subscription, Share Cert, Reports (`apps/web/src/components/documents/FolderTabs.tsx`)
- Search field, table with actions (View, Download, Delete)
- Upload panel enabled only for KYC folder in the current UI logic
- Compliance banner + privacy access warning

Messaging (`apps/web/src/pages/shared/MessagingPage.tsx`)
- Left thread list (search + unread indicators)
- Right chat view with message bubbles and composer (attachment icon + send button)
- Compliance banner and secure messaging framing

Reports (`apps/web/src/pages/shared/ReportsPage.tsx`)
- KPI tiles and a data table of reports with View/Download actions

Privacy Center (`apps/web/src/pages/shared/PrivacyCenter.tsx`)
- Data rights cards: export, correction, deletion
- Consent toggles (marketing/operational/audit)
- Security history timeline + “Download full security log”

Settings (`apps/web/src/pages/shared/SettingsPage.tsx`)
- Account card with user identity and logout
- Section cards: profile, security/auth, notifications

### 6.5 Staff Experience (SOLICITOR / FUND_MANAGER / ADMIN)

Investor Directory (`apps/web/src/pages/staff/InvestorsList.tsx`)
- Search + filters + export button
- DataTable listing investors (click row → investor detail hub)
- Summary tiles (total, onboarded, needs review, awaiting assignment)

Investor Detail Hub (`apps/web/src/pages/staff/InvestorDetailPage.tsx`)
- Header with investor identity, status pill, and actions (assign solicitor, update status)
- Tabs: overview, onboarding, documents, messages, audit
- “Overview” tab shows personal + investment details (currently sample values)
- “Audit” tab shows timeline events; other tabs are placeholders intended to reuse shared modules filtered to the investor

Solicitor Dashboard (`apps/web/src/pages/solicitor/SolicitorDashboard.tsx`)
- KPI cards (assigned investors, pending KYC review, cleared)
- “Compliance Work Queue” listing investors in KYC_SUBMITTED with quick link to review docs
- “Recent Monitoring” list

Fund Manager Dashboard (`apps/web/src/pages/staff/FundManagerDashboard.tsx`)
- KPI cards (pipeline totals, pending funding, total investors)
- “Pipeline Kanban” grouped by status buckets with draggable-style columns (visual only)

Admin Dashboard (`apps/web/src/pages/admin/AdminDashboard.tsx`)
- KPI cards across investor pipeline
- Work queue table for KYC reviews
- “Recent Audit Trail” preview card
- Callouts for publishing a yearly report

Admin: User Management (`apps/web/src/pages/admin/UserManagementPage.tsx`)
- User listing table with actions (reset 2FA, deactivate) — currently UI-only

Admin: Audit Logs (`apps/web/src/pages/admin/AuditLogsPage.tsx`)
- Search/filter bar, timeline view, and “Security Alerts” sidebar — currently UI-only

### 6.6 Mock Mode vs. Live API
The web app can run with a built-in mock adapter:
- Enabled by setting `VITE_USE_MOCKS=true`
- Mocks are defined in `apps/web/src/mocks/handlers.ts`

Many UI pages currently assume mocked responses or hardcoded sample data (even when calling the API), so the UX can be demonstrated without a fully working backend integration.

## 7) Backend (API) — Modules, Controllers, Behavior

Global API prefix: `api/v1` (`apps/api/src/main.ts`).

### 7.1 Auth
Implementation:
- `POST /auth/login` — verifies email/password, generates OTP, emails it, returns a **temp token** (`apps/api/src/auth/auth.service.ts`)
- `POST /auth/2fa/verify` — validates OTP + temp token, returns JWT access/refresh tokens and sets them as HttpOnly cookies (`apps/api/src/auth/auth.controller.ts`)
- `POST /auth/refresh` — rotates tokens (currently verifies refresh token with the same `JWT_SECRET`)

Guards:
- `AuthGuard` accepts Bearer token *or* `accessToken` cookie (`apps/api/src/auth/guards/auth.guard.ts`)
- `RolesGuard` currently accepts **Bearer token only** (`apps/api/src/auth/guards/roles.guard.ts`)

### 7.2 Users
- `GET /users/me` returns the authenticated user and investor profile data if present (`apps/api/src/users/users.controller.ts`).

### 7.3 Investors + Onboarding
Investors controller: `apps/api/src/investors/investors.controller.ts`
- `POST /investors` (MARKETING role) — creates Investor user + profile, sends invite email
- `GET /investors` (ADMIN/FUND_MANAGER/SOLICITOR/MARKETING) — lists profiles; SOLICITOR is scoped by `assignedSolicitorId`
- `GET /investors/:id` — fetches a profile + steps + documents (no explicit role gate currently on this handler)
- `POST /investors/:id/status` (ADMIN/SOLICITOR) — advances onboarding status using the onboarding engine
- `POST /investors/:id/kyc/request` (SOLICITOR) — requests KYC via legl reference and notifies investor
- `POST /investors/:id/kyc/submit` (SOLICITOR) — marks KYC submitted
- `POST /investors/:id/admin/confirm-funds` (ADMIN) — confirms funds receipt gate

Onboarding engine: `apps/api/src/onboarding/onboarding.service.ts`
- Uses the shared `InvestorStatus` enum ordering and allows forward-only transitions.
- Creates `StatusHistory`, marks `OnboardingStep` DONE, and writes `AuditLog` records.

### 7.4 Documents
Controller: `apps/api/src/documents/documents.controller.ts`
- `POST /documents/upload` — uploads via S3 and creates `Document` record; includes special RBAC checks:
  - Share certificate uploads require ADMIN and certain investor statuses
  - KYC uploads allowed only for SOLICITOR/ADMIN (in code)
- `GET /documents/:id/download-url` — presigned download URL and writes a `DocumentAccessLog`.

Service: `apps/api/src/documents/documents.service.ts`
- Writes to S3-compatible store (MinIO locally) using `PutObjectCommand`
- Uses presigned URLs for `GetObjectCommand`

### 7.5 Messaging
Messaging service exists (`apps/api/src/messaging/messaging.service.ts`) but there is currently **no HTTP controller** in `apps/api/src/messaging/`, so message/thread endpoints described in `API.md` are not yet wired.

### 7.6 eSignature
`apps/api/src/signature/signature.service.ts` implements the Zoho Sign-backed eSignature flow, including request creation, webhook/manual status sync, signed PDF persistence, and onboarding advancement.

## 8) Data Model (Prisma)

Prisma schema: `apps/api/prisma/schema.prisma`.

Key tables:
- `User` — role, credentials, MFA state, and relations to investor profiles, messages, notifications, logs.
- `InvestorProfile` — investor metadata, assigned solicitor, onboarding status + history, documents, threads.
- `OnboardingStep` — per-investor step records with `StepState`.
- `StatusHistory` — from/to status changes with actor and timestamp.
- `Document` — folderKey, storageKey, checksum placeholder, docType, accessLevel.
- `DocumentAccessLog` — per-view/download/upload actions with metadata.
- `MessageThread` / `Message` — investor threads and messages.
- `SignatureEnvelope` — envelope tracking + webhook payloads.
- `Notification` — channel/type/payload and read state.
- `AuditLog` — generalized audit stream for security and compliance.

Shared “folder mapping” exists in `packages/shared/src/index.ts` and is used by the API’s document storage keys.

## 9) Security & Compliance

Security design doc: `SECURITY.md`.

Implemented controls (code-level):
- Password verification uses Argon2 (`apps/api/src/auth/auth.service.ts`).
- Mandatory 2FA via email OTP on every login (OTP stored in DB with expiry; cleared after verification).
- HttpOnly cookies for `accessToken` and `refreshToken` set on 2FA verification.
- Helmet HTTP headers enabled (`apps/api/src/main.ts`).
- Document download access is logged (`DocumentAccessLog`) and status changes are audited (`AuditLog`).

UI compliance posture:
- Compliance banners and privacy-centric “Privacy Center” UI.
- Audit log UIs for both a user-facing timeline and an admin compliance log.

## 10) Local Dev / Build / Ops

### 10.1 Install + Run (Local)
From repo root:
- Install: `npm install`
- Start infra: `docker-compose up -d`
- DB migrate/seed (API workspace):
  - `npm run db:migrate --workspace=api`
  - `npm run db:seed --workspace=api`
- Start apps: `npm run dev`

Local URLs (as documented in `README.md`):
- Web: `http://localhost:5173`
- API: `http://localhost:3000/api/v1`
- MinIO console: `http://localhost:9001`
- MailHog: `http://localhost:8025`

### 10.2 Environment Configuration
Examples:
- Root `.env.example` defines DATABASE/JWT/SMTP/S3/Zoho Sign/App URLs.
- `apps/web/.env` defines `VITE_API_URL`.
- `apps/api/.env` exists in this workspace and contains real-looking SMTP credentials (see “Gaps & Risks”).

### 10.3 Operations Notes
See `RUNBOOK.md` for:
- Backup guidance (Postgres dumps; MinIO volume backup)
- Common operations (reset password, view audit logs, inspect emails)

## 11) Notable Gaps, Inconsistencies, and Risks (Observed)

These items matter if your goal is to run the full stack end-to-end without mocks.

Auth / RBAC mismatch:
- Frontend relies on **HttpOnly cookies** (`withCredentials: true`) and calls endpoints like `GET /investors`.
- Many API endpoints use `RolesGuard`, which currently only accepts **Bearer tokens** and ignores cookies (`apps/api/src/auth/guards/roles.guard.ts`).
  - Result: role-gated endpoints may return `401` unless the frontend also sets Authorization headers or the guard is updated to read cookies.

API docs vs. implementation drift:
- `API.md` lists routes (e.g., messaging thread routes, document list routes, swagger docs path) that are not currently present as controllers in `apps/api/src/`.

Status vocabulary mismatch (UI vs. shared vs. DB):
- Frontend pages and mock data use status keys like `KYC_PENDING`, `ENGAGEMENT_SENT`, `SUBSCRIPTION_READY`, `FUNDS_AWAITING`.
- Shared package/API onboarding engine uses different statuses such as `ONBOARDING_INITIATED`, `ENGAGEMENT_PENDING`, `KYC_REQUESTED`, `KYC_UNDER_REVIEW`, etc. (`packages/shared/src/index.ts`, `apps/api/src/onboarding/onboarding.service.ts`).

Environment variable naming mismatch (S3/AWS):
- API document service reads `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, `S3_REGION`.
- `apps/api/.env` currently uses `AWS_*` naming (`AWS_S3_ENDPOINT`, `AWS_S3_BUCKET`, etc.).

Potential TypeScript/runtime issues:
- `apps/api/src/documents/documents.service.ts` should continue to be checked for explicit crypto imports during lint/build verification.

Security risk: committed secrets
- `apps/api/.env` contains SMTP credentials and should not be committed/shared; prefer `.env.example` + local secrets management.

Logout endpoint mismatch:
- Web calls `POST /auth/logout` in `apps/web/src/contexts/AuthContext.tsx`, but the API controller does not define `/auth/logout`.

Refresh token secret not separated:
- `.env.example` suggests `REFRESH_SECRET`, but `JwtModule` uses only `JWT_SECRET` and refresh verification uses the same secret (`apps/api/src/auth/auth.module.ts`, `apps/api/src/auth/auth.service.ts`).

## 12) Appendix — Key Files (Starting Points)

Overview/docs:
- `README.md`
- `WIREFRAMES.md`
- `DECISIONS.md`
- `SECURITY.md`
- `RUNBOOK.md`
- `API.md`
- `DB_SCHEMA.md`

Frontend:
- `apps/web/src/App.tsx`
- `apps/web/src/contexts/AuthContext.tsx`
- `apps/web/src/components/layout/AppLayout.tsx`
- `apps/web/src/pages/**`

Backend:
- `apps/api/src/main.ts`
- `apps/api/src/auth/auth.service.ts`
- `apps/api/src/investors/investors.controller.ts`
- `apps/api/src/onboarding/onboarding.service.ts`
- `apps/api/src/documents/documents.service.ts`
- `apps/api/prisma/schema.prisma`
