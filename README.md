# Harborline

Booking and manifest software for ferry and freight operators. Passengers, vehicles and cargo on one
booking; configurable item types, prices and taxes per operator; a ticket desk that keeps working offline.

## Run it locally

```bash
npm install
npm run db:start      # embedded Postgres on :54320 (data in .pgdata)
npm run db:migrate    # prisma migrate deploy + app-role grants
npm run seed          # DEMO operator with fake data, local use only: demo@harborline.test / demo-password-1
npm run dev           # http://localhost:3000
```

## Checks

```bash
npm test              # tests against a throwaway Postgres (isolation, bookings, sync, auth, pricing, portal, API)
npm run typecheck && npm run lint && npm run build
```

## How it is built

- **Multi-tenant**: one database, `tenant_id` on every table, enforced by Postgres row-level security.
  The app connects as a role that cannot bypass it; `withTenant()` pins the operator per transaction.
- **Data access** is Prisma (`prisma/schema.prisma`). RLS policies, the `lower(email)` index and the app role's
  column grants can't be expressed in Prisma, so they live as raw SQL in `prisma/migrations/0_init` and
  `src/db/migrate.ts`. After changing the schema: `npx prisma migrate dev --create-only`, then hand-add SQL
  for any new tenant table (`ENABLE ROW LEVEL SECURITY` + a `*_tenant_isolation` policy).
- **Money** is integer minor units plus a currency code. Tax is basis points, inclusive or exclusive.
- **Capacity** is checked under a row lock on the voyage, so concurrent sales cannot oversell online.
- **Offline**: the ticket desk (`/app/desk`) queues sales in IndexedDB and uploads them to `/api/sync`.
  Each sale carries an id, so retries never double-book. Sales that clash with live data (sailing filled up,
  price changed) are kept and flagged for staff in the Review queue.
- **Auth**: signed session cookie; permissions are re-read from the database on every request.

## Going live

Production and the demo are two separate deployments with two separate databases. Production never holds demo
data, demo logins or placeholder prices.

1. Set the variables in `.env.example` (`DATABASE_URL`, `ADMIN_DATABASE_URL`, `SESSION_SECRET`, `APP_URL`),
   run `npm run db:migrate` with the owner connection, and put the app behind HTTPS.
2. Create each customer with `npm run tenant:create -- --name "Island Ferries" --owner-name "Maya Collins" --email maya@example.com --currency USD --timezone America/Nassau`.
   It prints a one-time link (valid 72 hours, works once). The owner opens it and chooses their own password.
   No password is ever chosen or stored by you, and no price list is added unless you pass `--starter`.
3. The owner signs in, sets up ports, vessels and prices under **Settings** and schedules a first voyage under **Voyages**,
   then adds staff under **Team**. Each new member gets their own one-time link.

**Website inquiry form.** Under **Settings → Website inquiry form** an owner turns on a quote-request form, picks who is
emailed, and copies an `<iframe>` snippet for their own website (the form lives at `/inquire/<slug>`). Requests land in
**Inquiries** with New / Quoted / Won / Lost statuses and private notes. It is the only page that may be framed by other
sites (see `next.config.ts`). Spam is stopped by a hidden field plus per-connection and per-day limits.

**Freight workspaces.** Sign-up (and `npm run tenant:create -- ... --kind freight`) can create a freight-forwarder workspace
instead of a ferry one; it gets its own navigation and dashboard. It covers the whole job: website **Inquiries** →
**Quotes** (price, send, accept) → **Shipments** (air, ocean, ground; parties, package lines, status history, optional
"email the customer") → printable **Bill of Lading / House Air Waybill / Road Consignment Note, packing list, commercial
invoice and numbered cargo labels** (100 × 150 mm with a QR code) → **Invoices** (unpaid / paid / void, due dates,
overdue). Customers follow a shipment at `/track/<signed code>` (status and dates only). **Import and export** moves
shipments and inquiries in and out as CSV. Company address, tax number and the legal terms printed on documents are set
under **Settings**. Documents are print pages: use the browser's "Save as PDF". Migrations 5 to 8 add these tables;
every one has row-level security like the rest.

The demo (`npm run seed`) refuses to run on any database that holds a real operator, and on a non-local database
unless `ALLOW_DEMO_SEED=this-is-the-demo-database` is set. Tests refuse to connect to anything except the local
`freight_test` database.

**Pricing (freight).** Rates are your carriers' buy prices by lane, equipment and basis (per container, CBM, kg, ...),
with surcharges, minimums and validity. **Instant quote** prices every matching rate for a cargo at your markup and starts
the quote with cost and sell on each line. Quote lines carry an optional, staff-only unit cost: margins show on the quote,
and a workspace minimum margin blocks sending a quote below it. **Rate sheets** (CSV, Excel, PDF, photo) are read into
rows to check before import: exactly from the template layout, or by AI (Anthropic or Gemini) for any other layout.
**Rate requests** email several carriers a private link to send their price; answers are compared side by side and
saved as rates in one click. Optional **live rates** plug any provider in through one JSON contract.

**Quote link.** *Send* on a quote emails the customer a private link (`/q/<signed code>`): they read, accept or decline
with no login. Accepting creates the shipment and tells your team. Editing a sent quote takes it back to draft until it
is sent again, and an answer to a version that has changed is refused.

**Email to quote.** *Inquiries → Add from email* reads a pasted email into a form to check, then drafts a quote from your
best matching rate. Customers' emails can also be forwarded to the workspace's own address (Settings → Email to quote).

**Margin rules** (Rates → Margin rules) set the markup per customer, carrier or lane; the most specific rule wins, then the
office markup, then the default.

**Files** on shipments (8 MB each), shared with the customer or private; customers upload theirs in the portal.

**Agents.** People in an *Agent* office see sell prices only. Buy rates, costs, margins, website inquiries, other customers
and settings are hidden from them, whatever their role.

**Customers.** A **customer portal** (`/portal/<slug>`) shows each customer their quotes (accept or decline), shipments
(with tracking, booking details and files) and invoices, and lets them ask for prices, with optional instant estimates from your rates. A
**price calculator** (`/calculate/<slug>`) embeds on your website and turns estimates into inquiries.

**Running the business.** **Analytics**: win rate, won value and margin, lanes, customers, people and offices, per
currency. **Offices and agents**: people in an office see only its records (row-level security). **Live tracking**
(Terminal49) adds container events to shipment history. **REST API** with workspace keys.

Not built yet: online payment of freight invoices, vendor bills and job costing, accounting sync, CargoWise sync.


## Operations

Environment variables, deploy steps, backups and the restore drill are in [docs/OPERATIONS.md](docs/OPERATIONS.md).
