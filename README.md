# Kneadly

B2B ordering for **Wise Knead Bakes**. Clients order for all their branches from one sheet. Every branch gets its own purchase order and GST tax invoice. The bakery accepts, revises, bakes, invoices, collects and dispatches, and both sides see the same status.

The app is white-labelled as Wise Knead Bakes and carries the Craev Foods logo. Kneadly is the product name.

## Demo accounts

There is **one sign-in page** for everyone: <http://localhost:3000/login>. Bakery staff land on the bakery console (`/admin`); clients land on their portal (`/portal`).

| Who | Email | Password | What you'll see |
|---|---|---|---|
| **Bakery manager** (admin) | `manager@wiseknead.demo` | `Kneadly@Admin1` | Bakery console: orders, kitchen, invoices, clients, products, templates, analytics |
| **Client: Chai Point** (Mountain Trail Foods) | `purchase@chaipoint.demo` | `Kneadly@Chai1` | 4 branches, including Hyderabad (out of state, so IGST applies) |
| **Client: FirstClub** (Firstclub Technology) | `procurement@firstclub.demo` | `Kneadly@First1` | 2 branches, Herbs & Co item names and SKUs |

Other seeded accounts, useful for demos:

| Email | Password | Purpose |
|---|---|---|
| `ops@chaipoint.demo` | `Kneadly@Chai2` | Second Chai Point user, with a password reset waiting for approval |
| `arjun@monsoonkitchens.demo` | `Kneadly@Monsoon1` | A registration waiting for the bakery's approval |

`.demo` addresses are never emailed; their emails appear in **Email outbox** instead.

## Run it

**You need:**
- Node 22 or later
- pnpm 11 (`corepack enable` sets it up from `package.json`)
- Docker Desktop

```bash
git clone git@github.com:Punosie/kneadly.git
cd kneadly
cp .env.example .env     # then set SESSION_SECRET (and RESEND_API_KEY to send real emails)
pnpm install
pnpm bootstrap           # starts Postgres in Docker, installs Chromium (used by the seed for demo logos), creates and seeds the database
pnpm dev                 # http://localhost:3000/login
```

`pnpm bootstrap` and `pnpm db:reset` run `prisma migrate reset`, which **wipes** the database in `DATABASE_URL` before reseeding. Use them only against the local Docker database.

**Every day after that:**

```bash
docker compose up -d     # if Postgres isn't running
pnpm dev
```

To return to fresh demo data before a presentation, run `pnpm db:reset` (about 25 seconds).

### Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | App with debug logging in the terminal |
| `pnpm db:up` | Starts Postgres 17 in Docker on port **6543** |
| `pnpm db:reset` | Rebuilds the local database from migrations and seeds the demo |
| `pnpm db:seed` | Reseeds without re-running migrations |
| `pnpm db:studio` | Opens Prisma Studio to browse the data |
| `pnpm test` | 247 unit tests: GST, rounding, amount in words, numbering, the order state machine |
| `pnpm test:e2e` | 17 Playwright browser tests of the whole business flow, on a separate `kneadly_test` database |
| `pnpm lint` / `pnpm typecheck` / `pnpm build` | Code quality checks and a production build |

## Hosted: Vercel + Supabase

The app also runs on Vercel, with the database and uploaded images on Supabase (project in `ap-south-1`, Mumbai). Your local Docker setup is unchanged and stays the default: `.env` points at Docker, `.env.supabase` (git-ignored, copy from `.env.supabase.example`) points at Supabase, and the scripts below pick one or the other.

| Command | What it does |
|---|---|
| `pnpm dev:supabase` | Runs the app locally against the Supabase database and storage |
| `pnpm db:supabase:deploy` | Applies pending Prisma migrations to Supabase (run after adding a migration, before deploying) |
| `pnpm db:supabase:status` | Shows which migrations Supabase has |
| `pnpm db:supabase:seed` | **Wipes** the Supabase database and loads the demo data (logos go to Supabase Storage) |
| `pnpm db:supabase:studio` | Prisma Studio on the Supabase database |

How it fits together:
- **Database:** the app connects through Supabase's transaction pooler (`DATABASE_URL`, port 6543). Prisma CLI commands use the session connection (`DIRECT_URL`, port 5432) when it's set.
- **Files:** `STORAGE_DRIVER=supabase` stores logos and product photos in the private bucket `kneadly-files`. The default, `local`, uses `storage/` on disk. The database holds the same `/files/...` paths either way, and the signed-in-only `/files` route serves them.
- **PDFs:** generated in plain JavaScript with pdfmake (`src/server/documents/pdf.ts`), so no browser is needed on the server. The HTML templates next to it are used for the in-app previews. Keep both in step when changing a document.
- **Lockdown:** the app never uses Supabase's Data API, so every table has row-level security on with no policies (`scripts/supabase-lockdown.sql`). Re-run that script after migrations that add tables.
- **Safety:** `pnpm db:seed` refuses to run against anything but localhost unless it gets `--allow-remote` (or `ALLOW_REMOTE_SEED=1`), which only `db:supabase:seed` passes.
- **Vercel environment variables:** `DATABASE_URL` (pooler), `SESSION_SECRET`, `APP_URL`, `STORAGE_DRIVER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `LOG_LEVEL`. The `RESEND_*` variables are optional.

## Debug logging

Everything that goes wrong shows up in the terminal running `pnpm dev`, and is also written as JSON lines to `logs/app.log`:

- **Server actions:** each one is logged with its name, the user, the duration and the outcome. Failures include the full stack trace and a short reference code. Users see that same code in the error message.
- **Server crashes:** render and route errors are captured by `src/instrumentation.ts`.
- **Browser errors:** JavaScript errors, unhandled promise rejections and React error screens are posted back to the server and printed as `[client] ...`.
- **Database:** Prisma warnings and errors are logged. Set `LOG_LEVEL=trace` in `.env` to see every SQL query.
- **Email:** Resend failures are logged and also listed in **Email outbox**.

## Email

Emails go out through [Resend](https://resend.com). These events send one:
- invites
- order updates
- invoices
- password reset links

Every email is also stored in the in-app **Email outbox**, so nothing depends on email arriving. Invite and reset links can always be copied from the screen.

Without a verified domain, Resend only delivers mail sent from `onboarding@resend.dev` to **your own Resend account address**. To demo a real invite email, invite a client using that address. Set `ADMIN_NOTIFY_EMAIL` to receive the bakery-side emails as well.

## Demo walkthrough (about 10 minutes)

1. **Client orders.** Sign in as Chai Point and open **New order**.
   - Type quantities under a few branches. Filled cells turn yellow, and each branch's total (with GST) updates at the bottom. Arrow keys and Enter move between cells.
   - Click a product photo to see its ingredients and allergens.
   - Choose **Review order**, then **Place order**. One purchase order is created per branch.
2. **Bakery decides.** Sign in as the manager in a private window. **Today** shows the new order.
   - For one branch, choose **Change quantities**, lower a line and give a reason. This creates revision R1, and the client sees the original next to the revised PO.
   - **Accept in full** for the other branch.
3. **Kitchen.** **Kitchen** totals what to bake per product for each delivery day, with a printable sheet.
4. **Invoice.** On each branch, **Mark prepared and issue invoice**. Download the PO, the gross PO and the tax invoice; they follow the bakery's existing formats.
5. **Payment.** The client clicks **I've paid this invoice** and enters a reference. The bakery clicks **Confirm payment received**. Dispatch stays locked until *every* branch invoice in the order is paid.
6. **Dispatch and delivery.** Choose **Dispatch**, pick the transporter and vehicle, and enter the e-way and LR details; these print on the invoice. Then **Mark delivered**. The client clicks **Confirm we received it** and the order completes.
7. **Also worth showing:**
   - **Clients**: invite a client by copy-link or email, approve Monsoon Kitchens, and set per-client prices, item names and suggestions.
   - **Templates**: live preview of the PO and invoice templates.
   - **Analytics** on both sides.
   - **Requests**: password reset approvals.
   - **Delay** and **cancel** on any order.

## How it works

### Order lifecycle

There is one purchase order (PO) per branch, and the order's status is rolled up from its POs:

```
PENDING --accept / accept with changes--> PREPARING --mark prepared--> PREPARED (invoice issued)
   |                                                                       | invoice paid
   +--reject--> REJECTED                                                   v
                        DISPATCHED <--dispatch (all invoices in the order paid)-- PAID
                            | deliver
                            v
                        DELIVERED --client confirms--> COMPLETED
```

- **Cancel:** a client can cancel a branch order only while it's pending. The bakery can cancel any time before delivery, which voids the invoice.
- **Delay:** a flag with a reason and a new date, not a separate status. The kitchen board counts a delayed PO on its new date.
- **Rules live in one place:** `src/server/domain/status.ts` is pure and fully unit-tested. Every change happens in one database transaction with a guard against two people acting at once.

### Money and GST

- All amounts are stored as integer paise. Prices are before GST.
- **CGST + SGST** apply when the branch is in Karnataka, and **IGST** otherwise. The branch GSTIN decides; without one, the branch's state does.
- Each tax amount is rounded half to even, exactly like the bakery's own invoices. The unit tests reproduce invoice S/26-27/7668 to the paisa.
- The amount in words uses lakh and crore.
- FirstClub's own PO system rounds one line of its sample differently (47.625 becomes 47.63 there, 47.62 here). Kneadly keeps its POs and invoices consistent with each other.

### Document numbers

| Document | Format | Notes |
|---|---|---|
| Order | `ORD-2611-0007` | |
| Purchase order | `PO-26111503-CP4M9XHSK` | Date + sequence + client code + branch code; revisions add `-R1`, `-R2` |
| Invoice | `S/26-27/7669` | The series follows the Indian financial year; the prefix is editable in Templates |
| Client code | `WKB-CP4M9X` | Created when the bakery approves the client |

All sequences are gapless.

### Security

- Passwords are hashed with argon2id.
- Sessions use httpOnly cookies, and the database stores only hashes of session tokens.
- Invite and reset links are single-use, expire after 24 hours and are stored hashed. A registration must use the invited email.
- Sign-in is rate-limited.
- Clients can only see their own orders and documents. The e2e tests check this.

## Project structure

```
prisma/                 schema, migrations, seed (demo history is built by running the real services)
src/server/domain/      pure business rules: GST, money, dates (IST), numbering, lifecycle
src/server/services/    orders, onboarding, catalogue, templates, email, notifications
src/server/documents/   PO, gross PO, tax invoice and kitchen sheet (HTML rendered to PDF with Chromium)
src/app/(auth)          sign-in, forgot / reset password, account status
src/app/admin           bakery console
src/app/portal          client portal
tests/unit              Vitest
tests/e2e               Playwright
```

## Troubleshooting

- **"ports are not available" when starting Postgres (Windows).** Windows reserves some port ranges. Check them with `netsh interface ipv4 show excludedportrange protocol=tcp`, then change `6543` in `docker-compose.yml`, `.env` and `.env.test` to a free port.
- **PDF downloads fail.** Run `pnpm exec playwright install chromium`.
- **Signed in but bounced back to the login page.** Clear the `wkb_session` cookie, or run `pnpm db:reset`.

Product photos are credited in [CREDITS.md](CREDITS.md). Proprietary; see [LICENSE](LICENSE).
