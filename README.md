# ShutterDesk

A full-stack photography studio management platform built for **Ambient Bliss** (Dhaka, Bangladesh). Manages events, invoices, client payments, photographer payouts, and user accounts — with role-based portals for Admins, Office staff, and Photographers, localized for BDT (৳).

Live on Vercel · Built with Next.js 15 App Router.

---

## Features

### Admin Portal (`/admin`)
- **Dashboard** with month/year date filtering via URL params — Total Income, Total Expenses, Net Profit, New Contracts, and Completed Events, each with automatic percentage comparison against the previous month
- **Events** — full table with search + filters, "Mark as Completed" action that triggers an instant photographer payout prompt (suggested at 50% of invoice value)
- **Invoices** — list with billed/collected/outstanding stats, automatic "Overdue" badges (unpaid > 30 days), invoice creation form with dynamic line items, and a print-optimized A4 invoice detail page with the Ambient Bliss letterhead
- **Finances** — Income / Expenses tabs, Record Client Payment dialog (auto-marks invoice PAID when payments cover the grand total), Pay Photographer dialog with cascading event select
- **Photographers** — roster with per-photographer workload and lifetime earnings
- **Users** (Admin-only) — create Admin/Office/Photographer accounts with bcrypt-hashed passwords; edit name and role, reset a password, and deactivate or reactivate accounts. Deactivated users are signed out immediately and keep their event and payment history. You cannot change your own role or deactivate yourself, and the last active admin is protected
- **Account settings** (`/account`, every role) — change your own password; you are signed out everywhere afterwards

### Photographer Portal (`/photographer`)
- Personal dashboard — earnings this month, YTD, pending payouts, upcoming events
- **My Schedule** — upcoming shoots grouped by month
- **Earnings** — payout history with methods, plus pending payouts awaiting payment
- Admins/Office can preview any photographer's view (clearly banner-marked)

### Automation
- **Invoice emails via Resend** — when an invoice is created for a client with an email address, they are sent an HTML invoice (line items, totals in BDT). Staff can re-send from the invoice page's **Email** button. Email failure never blocks invoice creation, and sending is skipped when `RESEND_API_KEY` is not set.
- **Auto-paid invoices** — recording payments that cover the grand total flips the invoice status to PAID automatically
- **Payout prompts** — completing an event with an assigned photographer immediately prompts for their payout

### Auth & Security
- Auth.js v5 with Credentials provider, JWT sessions, bcrypt password hashing
- Middleware-enforced route protection: photographers cannot access `/admin` or `/office`; `/admin/users` is Admin-only
- Every Server Action re-validates the session role server-side (`requireAdmin()` / `requireStaff()`) and validates its input (amounts, dates, payment methods, overpayment, duplicate payouts)
- The role and active flag are re-read from the database on every session check, so demoted, deactivated or deleted users lose access immediately; sessions last 7 days, and changing or resetting a password invalidates all of that user's existing sessions
- Login emails are case-insensitive, and repeated failed logins for an account are temporarily blocked (in-memory, per server instance)
- `/api/photographers/[id]/events` requires an Admin or Office session
- Security-patched: Next.js 15.3.8 + React 19.2.1 (CVE-2025-66478, CVE-2025-55182/-55183/-55184/-67779)

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 15.3.8 (App Router, Server Components, Server Actions) |
| UI | React 19.2.1, Tailwind CSS 3.4, Shadcn UI (in-tree), Lucide icons |
| Database | PostgreSQL + Prisma 6.16.2 (`Decimal(12,2)` for money) |
| Auth | Auth.js v5 (`next-auth@5.0.0-beta.25`) + Prisma Adapter, JWT strategy |
| Email | Resend |
| Fonts | DM Serif Display (headings) · DM Sans (body) |
| Currency | BDT (৳) via centralized `lib/currency.ts`, `en-IN` digit grouping |
| Hosting | Vercel |

---

## Project Structure

```
shutterdesk/
├── app/
│   ├── page.tsx                     # Role-based redirect
│   ├── auth/signin/                 # Login (Suspense-wrapped form)
│   ├── admin/
│   │   ├── page.tsx                 # Dashboard + DashboardPeriodPicker
│   │   ├── events/                  # EventsTable + payout prompt dialog
│   │   ├── invoices/                # List, create form, [id] print page
│   │   ├── finances/                # Tabs + payment dialogs
│   │   ├── photographers/           # Roster
│   │   └── users/                   # Admin-only user management
│   ├── photographer/
│   │   ├── page.tsx                 # Dashboard
│   │   ├── schedule/                # Upcoming, grouped by month
│   │   └── earnings/                # Payout history + pending
│   ├── office/                      # Redirects to /admin (Office staff use the admin pages)
│   └── api/
│       ├── auth/[...nextauth]/
│       └── photographers/[id]/events/
├── components/
│   ├── layout/                      # Sidebar, Header, Shell
│   ├── providers/                   # SessionProvider
│   └── ui/                          # Shadcn primitives
├── lib/
│   ├── db.ts                        # Prisma singleton
│   ├── data.ts                      # Read queries (server-only)
│   ├── actions.ts                   # "use server" mutations + role guards
│   ├── email.ts                     # Resend client + invoice email template
│   ├── currency.ts                  # formatBDT / formatBDTWithDecimals
│   └── constants.ts                 # Date helpers, getInitials, paymentMethods
├── auth.ts                          # NextAuth + PrismaAdapter (Node runtime)
├── auth.config.ts                   # Edge-safe config for middleware
├── middleware.ts                    # Route protection
├── prisma/
│   ├── schema.prisma
│   └── seed.ts
├── public/logo.png                  # Ambient Bliss logo (invoice letterhead)
├── types/next-auth.d.ts             # Session/JWT type augmentation
└── CLAUDE.md                        # Context file for Claude Code
```

---

## Database Models

| Model | Purpose |
|---|---|
| `User` | Accounts with `role: ADMIN \| OFFICE \| PHOTOGRAPHER` |
| `Event` | Shoots with `status: PENDING \| COMPLETED \| CANCELED`, optional photographer |
| `Invoice` | `UNPAID \| PAID`, one per event, `grandTotal Decimal(12,2)` |
| `InvoiceItem` | Line items (description, qty, price, total) |
| `Payment` | `INCOME_CLIENT` (→ Invoice) or `EXPENSE_PHOTOGRAPHER` (→ Event + User) |
| `Account` / `Session` / `VerificationToken` | Auth.js adapter tables |

---

## Getting Started

### Prerequisites
- Node.js 18.18+ (tested on 22)
- PostgreSQL database (local, or Neon/Supabase)

### Setup

```bash
git clone <your-repo-url>
cd shutterdesk
npm install --legacy-peer-deps
```

Create `.env` from the template:

```bash
cp .env.example .env
```

Fill in:

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/DB?schema=public"
AUTH_SECRET=""            # node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
AUTH_TRUST_HOST="true"
AUTH_URL="http://localhost:3000"
NEXT_PUBLIC_APP_URL="http://localhost:3000"
RESEND_API_KEY=""         # from resend.com (optional in dev — emails skip gracefully)
RESEND_FROM_ADDRESS="ShutterDesk <onboarding@resend.dev>"
BILLING_PROVIDER="none"   # payment gateway adapter id; "none" disables paid checkout
BILLING_WEBHOOK_SECRET="" # HMAC secret for /api/billing/webhook (optional)
```

Initialize the database:

```bash
npx prisma generate
npx prisma migrate deploy
npm run db:seed
```

> The seed **deletes all existing users, events, invoices and payments** and creates demo accounts with a known password. It only runs against a local database (`localhost` / `127.0.0.1`). For a remote throwaway dev database, set `ALLOW_DEMO_SEED=true` (PowerShell: `$env:ALLOW_DEMO_SEED="true"; npm run db:seed`). Never run it against production.

Run:

```bash
npm run dev
```

### Demo Accounts (after seeding)

All passwords: `password123`

| Email | Role | Lands on |
|---|---|---|
| admin@shutterdesk.com | ADMIN | /admin |
| office@shutterdesk.com | OFFICE | /admin |
| james@shutterdesk.com | PHOTOGRAPHER | /photographer |
| priya@shutterdesk.com | PHOTOGRAPHER | /photographer |
| admin@goldenhour.com | ADMIN (second studio, on trial) | /admin |

The seed creates two studios, **Ambient Bliss** (active) and **Golden Hour Studio** (trial), so you can confirm that each studio only sees its own data. New studios sign up at `/register`.

---

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run db:push` | Sync schema to DB (dev) |
| `npm run db:seed` | Seed demo data (local databases only; destructive) |
| `npm run db:create-admin` | Create a studio and its admin from `STUDIO_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` (12+ chars); add `SUPER_ADMIN=true` for a platform admin; safe for production |
| `npm run db:studio` | Prisma Studio GUI |
| `npm run db:reset` | Wipe + re-migrate + re-seed |

`postinstall` automatically runs `prisma generate` after every install.

---

## Multi-tenancy & Subscriptions

- Every domain row (`User`, `Event`, `Invoice`, `InvoiceItem`, `Payment`) carries a required `organizationId`. Every query in `lib/data.ts`, `lib/actions.ts` and the API routes filters by the organization taken from the signed-in session, never from client input.
- `lib/tenant.ts` provides `requireStaff()` / `requireAdmin()` / `requireSuperAdmin()` for server actions and `get*PageTenant()` for pages. Mutations are refused when the studio's subscription is canceled or past its grace period (`lib/subscription.ts`); reading and the Billing page stay available.
- Studios sign up at `/register` (14-day trial), edit their letterhead at `/settings`, and manage their plan at `/billing`. Platform admins (`SUPER_ADMIN`) see every studio at `/platform`.
- Paid checkout goes through `lib/billing/`: register a `BillingProvider` (SSLCOMMERZ, Stripe, …) and set `BILLING_PROVIDER`. Gateway webhooks post to `/api/billing/webhook`, signed with an `x-shutterdesk-signature` hex HMAC-SHA256 of the raw body using `BILLING_WEBHOOK_SECRET`.

### Upgrading an existing (pre-multi-tenant) database

The schema now uses tracked migrations. On a database that was created with `prisma db push`:

```bash
npx prisma migrate resolve --applied 0_init
npx prisma migrate deploy
```

`1_multi_tenancy` creates an **Ambient Bliss** organization (active, Studio plan, existing letterhead) and assigns every existing row to it, so current users keep working.

---

## Deployment (Vercel)

> **Upgrading an existing database:** this version adds organizations and subscriptions. Follow *Upgrading an existing (pre-multi-tenant) database* above against the production database **before** deploying, otherwise every sign-in will fail with a missing-column error. Existing users move into the Ambient Bliss studio and stay active.

1. Push to GitHub (`.env` is gitignored)
2. Import the repo in Vercel
3. **Settings → Build & Development**:
   - Build Command: `prisma generate && next build`
   - Install Command: `npm install --legacy-peer-deps`
4. **Settings → Environment Variables**: add all keys from `.env.example` (use the pooled Postgres URL; generate a fresh production `AUTH_SECRET`; set `AUTH_URL` and `NEXT_PUBLIC_APP_URL` to the Vercel domain)
   - `vercel.json` pins serverless functions to `sin1` (Singapore) so they run next to the Neon database in `ap-southeast-1`. If the database moves, change the region to match.
   - On Vercel, set `DATABASE_URL` to Neon's **pooled** connection string (host contains `-pooler`). Keep the direct (non-pooler) string in your local `.env` for `prisma migrate`.
5. Run once from local against the production DB: `npx prisma migrate deploy`, then optionally create a platform admin (do **not** run `db:seed` in production — it wipes data and creates `password123` demo accounts). In PowerShell:
   ```powershell
   $env:STUDIO_NAME="ShutterDesk HQ"; $env:SUPER_ADMIN="true"; $env:ADMIN_EMAIL="you@example.com"; $env:ADMIN_PASSWORD="a-long-unique-password"; npm run db:create-admin
   ```
   Studios then sign up themselves at `/register` and add staff and photographers from **Users**.
6. Deploy

If the build fails with a Prisma engine error, add to `schema.prisma`:

```prisma
generator client {
  provider      = "prisma-client-js"
  binaryTargets = ["native", "rhel-openssl-3.0.x"]
}
```

---

## Key Workflows

**Invoice lifecycle**
Create invoice (`/admin/invoices/create`, one lead photographer per event) → event + invoice + items saved in one transaction → client automatically emailed (if email provided) → payments recorded on `/admin/finances` → invoice auto-flips to PAID when covered → print anytime from the invoice page (A4-optimized, Ambient Bliss letterhead).

**Event completion → payout**
Mark event completed on `/admin/events` → if a photographer is assigned and unpaid, a dialog immediately suggests a 50% payout → pay on the spot or later from Finances → payout appears in the photographer's Earnings page.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `EventStatus has no exported member` | `npx prisma generate` |
| `EPERM` on prisma generate (Windows) | `Get-Process node \| Stop-Process -Force`, close VS Code, retry |
| "Cannot find module for page" build error | `Remove-Item -Recurse -Force .next` then rebuild |
| Adapter type error in `auth.ts` | Keep the `as Adapter` cast — duplicate `@auth/core` instances |
| Seed refuses to run | The database is not local. Use a local database, or `ALLOW_DEMO_SEED=true` for a throwaway dev DB |
| Invoice email not sending | Check `RESEND_API_KEY`; with the `onboarding@resend.dev` sender you can only email your own verified address — verify a domain in Resend for real clients |

---

## License

Private project — all rights reserved.
