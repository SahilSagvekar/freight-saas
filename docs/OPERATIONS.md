# Running Harborline live

## Environment variables

| Name | Needed | What it is |
| --- | --- | --- |
| `DATABASE_URL` | yes | The **app** role (`freight_app`, no BYPASSRLS). Every tenant query uses it. |
| `ADMIN_DATABASE_URL` | yes | The table **owner**. Login, provisioning, team changes, migrations. Must differ from `DATABASE_URL`. |
| `SESSION_SECRET` | yes | 32+ random characters. `openssl rand -base64 48` |
| `APP_URL` | yes | Public `https://` address. Used in one-time links and emails. |
| `SENTRY_DSN` | no | Turns on error reporting. Works with Sentry or GlitchTip. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | no | Turns on email (invites, password reset) over SMTP. `SMTP_HOST` and `MAIL_FROM` are the minimum; port defaults to 587. Without them, links are shown on screen. |
| `BILLING_PROVIDER`, `DODO_*`, `STRIPE_*`, `FOUNDING_CAP` | no | Turns on subscription billing. See "Billing" below. |
| `PLATFORM_ADMIN_EMAILS` | no | Comma-separated emails allowed into `/admin`. |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` or `GEMINI_API_KEY` (+ `AI_PROVIDER`, `AI_MODEL`) | no | Turns on AI reading of rate sheets in any layout, PDFs and photos. Without it, sheets in the template layout still import. |
| `TERMINAL49_API_KEY`, `TERMINAL49_WEBHOOK_SECRET` | no | Turns on live ocean tracking. Point a Terminal49 webhook at `/api/tracking/terminal49`. Each workspace has a monthly limit (Settings → Live tracking). |
| `LIVE_RATES_URL`, `LIVE_RATES_TOKEN`, `LIVE_RATES_NAME` | no | Turns on live spot rates in Instant quote, from any provider behind one JSON contract (see `src/server/live-rates.ts`). |

In production the server **refuses to start** if a required value is missing or unsafe.

## Deploying

1. `npm run db:migrate` with `ADMIN_DATABASE_URL` set (applies migrations and the app role's privileges).
2. Start the app. Check `GET /api/health` returns `{"ok":true}`.
3. Create the first operator: `npm run tenant:create -- --name "..." --owner-name "..." --email ...` (add `--kind freight` for a freight forwarder).
   This release adds migrations 5 to 8 (inquiries, workspace kind, shipments, quotes and invoices). They only add tables and one column with a default, so existing ferry operators are unaffected.

## Backups

`.github/workflows/backup.yml` dumps the database every night, encrypts it with `BACKUP_PASSPHRASE` and uploads it
to your bucket. Add the secrets listed at the top of that file, then run it once by hand (Actions → Database backup → Run).

**A backup you have never restored is a hope, not a backup.** Do this drill after the first run and every quarter:

```bash
export BACKUP_PASSPHRASE=...        # the same one
aws s3 cp s3://YOUR_BUCKET/postgres/<latest>.dump.gpg .     # add --endpoint-url for R2/B2
createdb restore_check
scripts/restore.sh <latest>.dump.gpg postgres://localhost/restore_check
```

Then open the restored database and check that last night's bookings are there.

Keep the passphrase in a password manager, **not** in the bucket. Lose it and the backups cannot be opened.
Set a lifecycle rule on the bucket to delete dumps after 30 days.

## Monitoring

- Uptime: point any monitor (UptimeRobot, Better Stack) at `/api/health`.
- Errors: set `SENTRY_DSN`. Server and browser errors are sent without cookies, form data or query strings.

## Money: subscriptions and ticket payments

Two separate flows, deliberately:

- **Subscriptions** are charged to *your* Stripe account (the platform).
- **Ticket payments** are charged to each *operator's own* Stripe account (Stripe Connect, "Standard" accounts, direct charges), so ticket money never passes through you.

## PDF downloads

"Download PDF" on quotes, invoices, shipment documents and warehouse receipts renders the same print page in headless Chrome on the server. It needs Chrome installed once on the server:

```bash
npx playwright install --with-deps chromium   # or: apt install chromium
```

The app finds Chrome at `CHROME_PATH`, then `/usr/bin/google-chrome`, `/usr/bin/chromium`, `/usr/bin/chromium-browser`, then wherever Playwright installed it. It reaches its own pages at `INTERNAL_URL` (default `http://127.0.0.1:$PORT`, port 3000). One shared browser is started on first use, at most two PDFs render at once, and it shuts down after 5 idle minutes. Without Chrome the button returns a message saying to use Print instead; nothing else is affected.

## Billing

**The model.** One plan, Freight: $149/month, up to 10 people (vessels are not limited). Every new workspace gets a 14-day trial with no card. After it ends the workspace is read-only and the owner lands on a pay-to-continue page (`/app/billing`).
The first 10 sign-ups (`FOUNDING_CAP`, default 10) are marked `offer = founding` automatically, under a database lock so two simultaneous sign-ups can't both take the last spot. Founding customers pay **$49/month for the first 2 payments, then $149/month**. Later sign-ups pay $149 from the first payment. All the numbers live in `src/lib/plans.ts`.
Check the counter any time: `select offer, count(*) from tenants group by 1;`

**The gateway is swappable.** The app only talks to the interface in `src/server/billing-providers/types.ts`. `BILLING_PROVIDER` (`dodo` or `stripe`) picks the one new customers pay through; unset, the first configured one is used (Dodo first). Each tenant remembers its own provider (`tenants.billing_provider`), so existing customers keep working if you switch for new ones. To add a gateway: implement `BillingProvider`, register it in `billing-providers/index.ts`, and add a webhook route that turns its events into a `SubscriptionUpdate` for `applySubscriptionUpdate` (see `handleDodoEvent` in `src/server/billing.ts`).

### Dodo Payments setup

1. Create a subscription **product**: $149 USD, repeat every 1 month, **subscription period 20 years** (otherwise it ends after one payment), no trial (our trial is in-app). Put its id in `DODO_PRODUCT_ID`.
2. Create the **founding discount** in Sales → Discounts: restricted to that product, **Subscription Cycle Limit = 2**, customer eligibility "any", and an amount that makes $149 into $49 ($100 off if the dashboard offers a flat amount; otherwise 67.11%, which may land at $49.01). Put its code in `DODO_FOUNDING_DISCOUNT_CODE`. Without it, a founding customer's checkout is refused rather than charged $149.
3. API key → `DODO_PAYMENTS_API_KEY`. Set `DODO_PAYMENTS_ENVIRONMENT=live_mode` for real money (default is `test_mode`).
4. Webhook: Developer → Webhooks → add `https://YOUR_APP/api/billing/dodo/webhook`, subscribe to the `subscription.*` events. Signing secret → `DODO_PAYMENTS_WEBHOOK_KEY`.
5. Test in test mode first: sign up, wait for (or shorten) the trial, pay, and watch `tenants.billing_status` flip to `active`.

Two things to verify against Dodo's live behaviour before taking real money, because their docs don't state them: that the checkout `metadata` we send (`tenantId`) is copied onto the subscription (if not, the first webhook can't find the workspace; fix is to read it from the payment instead), and the live API host (`https://live.dodopayments.com`; override with `DODO_API_BASE`).

### Stripe setup

Subscriptions are charged to *your* Stripe account (the platform); ticket payments are charged to each *operator's own* connected account (Stripe Connect, "Standard", direct charges), so ticket money never passes through you. Ticket payments stay on Stripe whatever `BILLING_PROVIDER` is.

### One-time Stripe setup

1. **Product.** Create one monthly $149 price and put its id in `STRIPE_PRICE_FREIGHT`. Create a coupon for the founding offer ($100 off, USD, duration "repeating", 2 months) and put its id in `STRIPE_FOUNDING_COUPON`. Put your secret key in `STRIPE_SECRET_KEY`.
2. **Webhook for subscriptions.** Developers → Webhooks → add `https://YOUR_APP/api/stripe/webhook`, listening to
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`.
   Its signing secret is `STRIPE_WEBHOOK_SECRET`.
3. **Connect.** Settings → Connect: enable it, choose "Standard", and set the OAuth redirect URI to `https://YOUR_APP/api/stripe/connect/callback`. Copy the client id (`ca_…`) into `STRIPE_CONNECT_CLIENT_ID`.
4. **Webhook for operators' payments.** Add a *second* endpoint, same URL, with **"Listen to events on Connected accounts"** ticked, for
   `checkout.session.completed` and `checkout.session.async_payment_succeeded`. Its signing secret is `STRIPE_CONNECT_WEBHOOK_SECRET`.
5. Use Stripe's test mode first: `4242 4242 4242 4242`, then repeat with live keys.

### What happens when someone doesn't pay

| State | What the operator can do |
| --- | --- |
| Trial (14 days, no card) | Everything. Banner shows days left. |
| Trial ended / subscription ended | Look and export only. Selling, editing and the offline sync are switched off until they subscribe. |
| Payment failed | Everything for 7 days (banner + email), then read-only. |
| Suspended by you in `/admin` | Locked out completely. |

Their data is never deleted for non-payment.

### Money that arrives after a hold expires

An online booking waiting for card payment holds its seats for 35 minutes, then `/api/cron/expire-holds` (run every 10 minutes by `.github/workflows/cron.yml`) cancels it. If the customer pays after that, the payment is **not** attached to the cancelled booking; an audit entry `payment.orphaned` is recorded and the operator should refund it in Stripe.

## Platform admin (`/admin`)

Set `PLATFORM_ADMIN_EMAILS` to your email. Sign in normally with that email and open `/admin`. You see operators with counts and billing state; you can extend a trial, comp or un-comp an operator, suspend, and generate a one-time owner sign-in link. You cannot read bookings or passengers, and there is no impersonation. Keep sign-ups email-verified (see below) so nobody can claim an admin address before you do.

## When a setup email doesn't arrive

If sending fails, the server logs `mail: send failed <the mail server's reply>`. Typical causes: a wrong `SMTP_USER`/`SMTP_PASS` (most providers need an app password, not your normal one), a wrong port (587 for STARTTLS, 465 with `SMTP_SECURE=true`), or a `MAIL_FROM` your provider doesn't allow (use the address you log in with). To try it without redeploying, set the `SMTP_*` variables and `MAIL_FROM` in your terminal and run `npm run mail:test -- --to you@example.com`; it prints the server's exact answer. After fixing it, the person can use "Forgot password" on the sign-in page. To hand someone a link directly:

```bash
npm run owner:link -- --email maya@example.com    # needs ADMIN_DATABASE_URL, SESSION_SECRET and APP_URL set
```

The link works once and expires in 72 hours. Sign-up never shows the link on screen when email is set up, so nobody can claim a workspace under an address they don't own.

## Sign-ups

`/signup` creates an operator on a 14-day trial and emails the owner a link to choose a password. In production it stays **closed unless email is configured** (`SMTP_HOST`, `MAIL_FROM`), because without email the address can't be verified. `ALLOW_UNVERIFIED_SIGNUP=1` overrides that; don't, unless you accept anyone can create a workspace under any address. There is no CAPTCHA yet: a hidden honeypot field and per-IP/email throttles are the only bot protection.

## More environment variables

| Name | What it does |
| --- | --- |
| `CRON_SECRET` | Authorises the scheduled hold-expiry call. Also a repo secret for `cron.yml`. |
| `DEMO_URL` | Where the landing page's "Try the live demo" goes. Leave unset to show "Ask for a demo". |
| `CONTACT_EMAIL` | Shown on the landing page, terms and privacy pages. |
| `STRIPE_PRICE_FREIGHT`, `STRIPE_FOUNDING_COUPON`, `STRIPE_CONNECT_CLIENT_ID`, `STRIPE_CONNECT_WEBHOOK_SECRET` | See the Stripe setup above. |

## The demo site

Run a **second deployment with its own database** and seed it there (`npm run seed` is refused on any non-local database unless you set the explicit demo flags, see the README). Point `DEMO_URL` at it. Never share a database between demo and live.

## Automatic deploys (push to `main` goes live)

`.github/workflows/ci.yml` runs lint, typecheck, tests and a build on every push and pull request. For pushes to
`main` that pass, a second job connects to the server over SSH and runs `scripts/deploy.sh`, which:

1. fetches the exact commit that was tested and resets the server checkout to it,
2. runs `npm ci` and `npm run build`,
3. applies database migrations (`src/db/migrate.ts`, using `.env`),
4. reloads the app with `pm2 reload`, then waits for `/api/health` to answer.

If any step fails, the previous code is rebuilt and reloaded and the GitHub job fails. Database changes are not
undone, so write migrations that old code can live with (add columns and tables; do not rename or drop in the same release).

### One-time setup

On the server (as the user that owns `~/freight-saas`):

```bash
ssh-keygen -t ed25519 -N "" -C "github-deploy" -f ~/.ssh/gh_deploy
# Lock the key to the deploy script: it can run nothing else.
echo "command=\"/bin/bash $HOME/freight-saas/scripts/deploy.sh\",no-port-forwarding,no-agent-forwarding,no-pty,no-X11-forwarding $(cat ~/.ssh/gh_deploy.pub)" >> ~/.ssh/authorized_keys
cat ~/.ssh/gh_deploy                     # copy this private key into the DEPLOY_SSH_KEY secret, then:
shred -u ~/.ssh/gh_deploy ~/.ssh/gh_deploy.pub
echo "SERVER_IP $(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"   # DEPLOY_KNOWN_HOSTS value
```

In GitHub: Settings → Environments → New environment `production` (optionally add yourself as a required reviewer
to approve each deploy), then add these **environment secrets**:

| Secret | Value |
| --- | --- |
| `DEPLOY_HOST` | the server's IP address |
| `DEPLOY_USER` | the SSH user that owns `~/freight-saas` |
| `DEPLOY_SSH_KEY` | the private key printed above, including the BEGIN and END lines |
| `DEPLOY_KNOWN_HOSTS` | the `SERVER_IP ssh-ed25519 AAAA...` line printed above |

Deploy by hand with `bash scripts/deploy.sh` (add `FORCE=1` to redeploy the same commit). The log is `~/deploy.log`.
To stop automatic deploys, delete the `deploy` job or disable the workflow in the Actions tab.

## Forwarder upgrades

Migration 11 adds rates, carriers, rate sheets, rate requests, offices, customer portal logins, API keys and tracking
subscriptions. It only adds tables and columns with defaults, and gives the new `rates.manage` permission to every role
that already has `settings.manage` (and to the system Manager role).

- **Offices.** People put in an office see only that office's quotes, shipments, invoices and rate requests. This is
  enforced by a second, *restrictive* row-level policy on those tables that reads `app.office_id`, set by `withTenant`
  next to `app.tenant_id`. New rows default to the signed-in person's office.
- **Customer portal** (`/portal/<slug>`) has its own table, cookie (`hl_portal`, path `/portal`) and sign-in. The app role
  cannot read `portal_users.password_hash`; passwords go through the admin connection, like staff passwords.
- **Public pages:** `/rfq/<signed code>` (carriers answer rate requests), `/calculate/<slug>` (embeddable price calculator,
  may be framed like `/inquire`), `/tools/freight-calculator` (free CBM / chargeable weight tool for search traffic).
- **REST API** at `/api/v1/*` with workspace API keys (Settings → API keys). Only a SHA-256 of each key is stored.
  600 requests a minute per key. Costs and margins are never returned except by `GET /api/v1/rates`, which is your own
  buy rates: keep keys private.

Agents (people in an office of kind *Agent*) never get `rates.manage`, `settings.manage` or `team.manage`, whatever their
role says, and every screen that shows costs refuses them.

## Quote links, files and email intake

Migration 12 adds these. It only adds columns and tables.

**Files.** Without configuration, files are stored on the server in `FILES_DIR` (default `~/harborline-files`, outside the
app folder, so deploys don't touch it). **The nightly database backup does not include them**: back that folder up too, or
use a bucket. To use Cloudflare R2, Backblaze B2 or S3 set all four of `FILES_S3_ENDPOINT` (R2:
`https://<account id>.r2.cloudflarestorage.com`), `FILES_S3_BUCKET`, `FILES_S3_KEY_ID` and `FILES_S3_SECRET`. Decide before
customers upload: switching later does not move existing files. On Vercel the bucket is required. Each workspace may store
1 GB (`FILES_TENANT_LIMIT_MB`).

Behind nginx, raise its upload limit (the default is 1 MB): `client_max_body_size 10m;` in the server block.

**Email intake.** Reading emails needs an AI key (see above); without one, details are typed in by hand. Pasting needs nothing
else. For forwarding, set `INBOUND_EMAIL_DOMAIN` (a domain or subdomain used only for this, e.g. `in.example.com`) and
`INBOUND_EMAIL_SECRET` (`openssl rand -hex 32`). Each workspace then sees its own address under Settings → Email to quote and
switches it on there. Any mail service that can POST JSON works:

```
POST https://YOUR_APP/api/inbound-email        Authorization: Bearer <INBOUND_EMAIL_SECRET>
{ "to": "...", "from": "Name <a@b.com>", "subject": "...", "text": "...", "messageId": "..." }
```

With Cloudflare Email Routing (free), route the domain's catch-all to this worker, with `APP_URL` and `SECRET` as variables:

```js
import PostalMime from "postal-mime";
export default {
  async email(message, env) {
    const mail = await PostalMime.parse(message.raw);
    const text = mail.text || (mail.html || "").replace(/<[^>]+>/g, " ");
    const res = await fetch(`${env.APP_URL}/api/inbound-email`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${env.SECRET}` },
      body: JSON.stringify({ to: message.to, from: mail.from ? `${mail.from.name || ""} <${mail.from.address}>` : message.from, subject: (mail.subject || "").slice(0, 1000), text: text.slice(0, 100000), messageId: mail.messageId }),
    });
    if (!res.ok) throw new Error(`Harborline answered ${res.status}`);
  },
};
```

**Tracking from other services.** `POST /api/v1/shipments/:id/events` with `{ "status"?, "location"?, "note"? }` and a workspace
API key adds to a shipment's history, so air or road tracking can be pushed in from any provider or automation.
