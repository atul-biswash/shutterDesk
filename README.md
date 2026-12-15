<p align="center"><img src="public/brand/calotype-icon.svg" width="72" height="72" alt="Calotype logo" /></p>

# Calotype

**From first booking to final gallery.** Calotype (formerly ShutterDesk) is a multi-tenant photography studio management platform, first built for **Ambient Bliss** (Dhaka, Bangladesh). Manages events, invoices, client payments, photographer payouts, and user accounts — with role-based portals for Admins, Office staff, and Photographers, localized for BDT (৳).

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

### Client Photo Galleries
- **Studio gallery manager** (`/admin/events/[id]/gallery`, and `/photographer/events/[id]/gallery` for the assigned photographer) — open it from the image icon in the Events table or **Photo Gallery** on a photographer's schedule. Drag and drop JPEGs: the browser makes a 1600px WebP preview on a canvas, the server checks the studio's storage quota and returns presigned URLs, and the original and preview upload straight to Cloudflare R2, four at a time, with progress bars. Rows are saved and storage usage is incremented in one transaction after the server confirms each object's real size
- **Settings drawer** (Admin/Office) — publish or keep as draft, optional 4–6 digit PIN, expiry date (defaults to the studio's `defaultGalleryExpiryDays`, 45), allow downloads, "Lock downloads until invoice is PAID", copy share link, and a storage meter
- **Client favorites** — filter the hearted photos and copy or CSV-export their filenames for retouching or album selection. Deleting a photo removes both R2 objects and frees the storage
- **Public client portal** (`/gallery/[slug]`, no login) — studio-branded, masonry grid, fullscreen lightbox with arrow-key navigation, heart favorites, per-photo download and **Download All (ZIP)** built in the browser with `client-zip` (streams to disk where the browser supports the File System Access API). PINs are checked server-side and unlock an HTTP-only, HMAC-signed cookie scoped to that gallery; failed PINs are rate-limited. When the invoice lock is on and the event's invoice is unpaid, clients see the remaining balance and the server refuses full-resolution URLs, while viewing and favoriting keep working. Drafts, expired galleries and galleries past `expiresAt` return 404
- **Cleanup** — a daily Vercel cron calls `/api/cron/cleanup-galleries` (`Authorization: Bearer $CRON_SECRET`), which deletes the R2 objects of galleries past their expiry, decrements storage and marks them EXPIRED. `/billing` shows the studio's storage usage (25 GB by default)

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
| Fonts | Fraunces (headings, figures) · Instrument Sans (UI) |
| Theming | Light and dark themes from CSS variables, switchable per user (light, dark or system) |
| Currency | BDT (৳) via centralized `lib/currency.ts`, `en-IN` digit grouping |
| Hosting | Vercel |

---

## Brand & Theming

- **Name and logo.** Calotype is named after the calotype, the 1841 process that first let photographers print copies for their clients. The mark is a C-shaped lens ring with a center dot and a point of light in its opening. Use `CalotypeMark` / `CalotypeLogo` from `components/brand/Logo.tsx`, and `BRAND_NAME` and the other strings in `lib/brand.ts` instead of typing the name. The favicon is `app/icon.svg`, the Apple touch icon is `app/apple-icon.tsx`, and standalone SVGs live in `public/brand/` (`calotype-icon.svg`, `calotype-mark.svg` for light backgrounds, `calotype-mark-on-dark.svg`).
- **Palette.** Heliotrope accent (`#6A45E6` in light, `#B69CFF` in dark) over warm paper neutrals in light mode and violet-black "darkroom" neutrals in dark mode. Status colors stay semantic: profit green, expense red and warning amber (pending, unpaid, trial). Text and accent pairs meet WCAG AA contrast in both themes.
- **Light and dark themes.** Every color is a CSS variable in `app/globals.css` (`:root` is light, `.dark` is dark) that Tailwind reads as `rgb(var(--token) / <alpha-value>)`, so modifiers like `bg-brand/10` keep working. A small inline script in `app/layout.tsx` applies the saved choice (`localStorage["calotype-theme"]`: light, dark, or system when unset) before the first paint, so there is no flash. `ThemeToggle` (`components/theme/`) appears in the sidebar, on the sign-in screens and in client galleries. Adding `className="dark"` to any element forces the dark palette inside it; photo overlays and the lightbox use this.
- **Type.** Fraunces for headings and numbers, Instrument Sans for the interface, both self-hosted through `next/font`.

---

## Project Structure

```
shutterdesk/
├── app/
│   ├── page.tsx                     # Role-based redirect
│   ├── icon.svg / apple-icon.tsx    # Calotype favicon and Apple touch icon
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
│   │   ├── earnings/                # Payout history + pending
│   │   └── events/[id]/gallery/     # Gallery uploads for the assigned photographer
│   ├── gallery/[slug]/              # Public client gallery (no login)
│   ├── office/                      # Redirects to /admin (Office staff use the admin pages)
│   └── api/
│       ├── auth/[...nextauth]/
│       ├── cron/cleanup-galleries/  # Daily expiry cleanup (CRON_SECRET)
│       └── photographers/[id]/events/
├── components/
│   ├── brand/                       # CalotypeMark and CalotypeLogo
│   ├── theme/                       # ThemeToggle (light, dark, system)
│   ├── gallery/                     # Manager, uploader, settings drawer, public gallery, storage meter
│   ├── layout/                      # Sidebar, Header, Shell
│   ├── providers/                   # SessionProvider
│   └── ui/                          # Shadcn primitives
├── lib/
│   ├── brand.ts                     # Brand name, tagline and story strings
│   ├── theme.ts                     # Theme storage key and the no-flash theme script
│   ├── db.ts                        # Prisma singleton
│   ├── data.ts                      # Read queries (server-only)
│   ├── actions.ts                   # "use server" mutations + role guards
│   ├── gallery-actions.ts           # "use server" studio gallery mutations
│   ├── gallery-public-actions.ts    # "use server" PIN, favorites, downloads for clients
│   ├── gallery-server.ts            # Gallery guards, PIN cookie, invoice lock, cleanup
│   ├── gallery.ts                   # Client-safe gallery constants and formatters
│   ├── storage/r2.ts                # Cloudflare R2 (S3) presigned URLs and deletes
│   ├── email.ts                     # Resend client + invoice email template
│   ├── currency.ts                  # formatBDT / formatBDTWithDecimals
│   └── constants.ts                 # Date helpers, getInitials, paymentMethods
├── auth.ts                          # NextAuth + PrismaAdapter (Node runtime)
├── auth.config.ts                   # Edge-safe config for middleware
├── middleware.ts                    # Route protection
├── prisma/
│   ├── schema.prisma
│   └── seed.ts
├── public/logo.png                  # Ambient Bliss logo (demo studio letterhead)
├── public/brand/                    # Calotype logo files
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
| `Gallery` | One per event: `slug`, optional `pinCode`, `status: DRAFT \| PUBLISHED \| EXPIRED`, `expiresAt`, download and invoice-lock flags, view/download counters |
| `GalleryPhoto` | R2 `originalKey` (`orgs/{org}/galleries/{gallery}/orig/{uuid}.jpg`) and `previewKey` (`…/web/{uuid}.webp`), `sizeBytes` (original + preview), dimensions, `isClientFavorite` |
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
RESEND_FROM_ADDRESS="Calotype <onboarding@resend.dev>"
BILLING_PROVIDER="none"   # payment gateway adapter id; "none" disables paid checkout
BILLING_WEBHOOK_SECRET="" # HMAC secret for /api/billing/webhook (optional)
R2_ACCOUNT_ID=""          # Cloudflare account id
R2_ACCESS_KEY_ID=""       # R2 API token with Object Read & Write on the bucket
R2_SECRET_ACCESS_KEY=""
R2_BUCKET_NAME="calotype-galleries"
R2_PUBLIC_URL=""          # optional public bucket / custom domain for previews; presigned GETs are used when empty
R2_ENDPOINT=""            # optional S3 endpoint override for local testing; defaults to https://<account>.r2.cloudflarestorage.com
CRON_SECRET=""            # bearer token for /api/cron/cleanup-galleries
```

### Cloudflare R2 setup

1. Create a bucket and an R2 API token scoped to it (Object Read & Write).
2. Add a CORS policy so browsers can upload and build ZIPs:
   ```json
   [
     {
       "AllowedOrigins": ["http://localhost:3000", "https://your-domain.vercel.app"],
       "AllowedMethods": ["GET", "PUT", "HEAD"],
       "AllowedHeaders": ["content-type"],
       "ExposeHeaders": ["content-length", "content-disposition", "etag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
3. Optionally connect a custom domain (or enable the r2.dev URL) and set `R2_PUBLIC_URL` so web previews load from the CDN. Originals are never linked publicly; clients only get short-lived presigned download URLs. Object keys are random UUIDs.

Without the R2 variables the app still runs; gallery pages show that storage is not configured.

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
| admin@calotype.app | ADMIN | /admin |
| office@calotype.app | OFFICE | /admin |
| james@calotype.app | PHOTOGRAPHER | /photographer |
| priya@calotype.app | PHOTOGRAPHER | /photographer |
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

- Every domain row (`User`, `Event`, `Invoice`, `InvoiceItem`, `Payment`, `Gallery`, `GalleryPhoto`) carries a required `organizationId`. Every query in `lib/data.ts`, `lib/actions.ts` and the API routes filters by the organization taken from the signed-in session, never from client input.
- `lib/tenant.ts` provides `requireStaff()` / `requireAdmin()` / `requireSuperAdmin()` for server actions and `get*PageTenant()` for pages. Mutations are refused when the studio's subscription is canceled or past its grace period (`lib/subscription.ts`); reading and the Billing page stay available.
- The public gallery portal is the one place that looks a row up without a session: it finds a `PUBLISHED`, unexpired gallery by its unguessable `slug`, then scopes every photo, invoice and favorite query to that gallery's `organizationId`.
- Studios sign up at `/register` (14-day trial), edit their letterhead at `/settings`, and manage their plan at `/billing`. Platform admins (`SUPER_ADMIN`) see every studio at `/platform`.
- Paid checkout goes through `lib/billing/`: register a `BillingProvider` (SSLCOMMERZ, Stripe, …) and set `BILLING_PROVIDER`. Gateway webhooks post to `/api/billing/webhook`, signed with an `x-calotype-signature` hex HMAC-SHA256 of the raw body using `BILLING_WEBHOOK_SECRET`.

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
4. **Settings → Environment Variables**: add all keys from `.env.example` (use the pooled Postgres URL; generate a fresh production `AUTH_SECRET`; set `AUTH_URL` and `NEXT_PUBLIC_APP_URL` to the Vercel domain; set the `R2_*` keys and a random `CRON_SECRET`)
   - `vercel.json` also registers a daily cron (21:00 UTC, 03:00 in Dhaka) for `/api/cron/cleanup-galleries`. Vercel sends `Authorization: Bearer $CRON_SECRET` automatically; the route returns 503 until `CRON_SECRET` is set.
   - `vercel.json` pins serverless functions to `sin1` (Singapore) so they run next to the Neon database in `ap-southeast-1`. If the database moves, change the region to match.
   - On Vercel, set `DATABASE_URL` to Neon's **pooled** connection string (host contains `-pooler`). Keep the direct (non-pooler) string in your local `.env` for `prisma migrate`.
5. Run once from local against the production DB: `npx prisma migrate deploy` (this applies `2_galleries`, which adds the gallery tables and the studio storage columns; run it **before** deploying the gallery release), then optionally create a platform admin (do **not** run `db:seed` in production — it wipes data and creates `password123` demo accounts). In PowerShell:
   ```powershell
   $env:STUDIO_NAME="Calotype HQ"; $env:SUPER_ADMIN="true"; $env:ADMIN_EMAIL="you@example.com"; $env:ADMIN_PASSWORD="a-long-unique-password"; npm run db:create-admin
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

**Photo delivery**
Open an event's **Photo Gallery** → **Create Gallery** → photographer or office uploads JPEGs → set PIN, expiry and invoice lock in **Settings**, then publish → copy the link to the client → client views, hearts favorites and downloads (or sees the balance due if the invoice lock is on) → studio exports the favorites → on the expiry date the cron deletes the photos and frees storage.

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
