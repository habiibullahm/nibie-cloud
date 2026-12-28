# Setup

## Prerequisites

- Node.js 22+, pnpm 10
- A **Linux Docker daemon** reachable at `/var/run/docker.sock` (Docker Engine, or Docker Desktop with Linux containers)
- PostgreSQL 16 and Redis 7 (both provided by `compose.yaml`; Redis is optional in development, see Job queue)
- For production-like runs with `HERMES_DISK_QUOTA=enforce` (the default): Docker's data root on **XFS mounted with project quotas** (see below)

## First run

```bash
pnpm install                          # also runs `prisma generate`
docker compose up -d postgres redis   # Postgres 127.0.0.1:5433, Redis 127.0.0.1:6380, dev credentials only
cp .env.example .env                  # git-ignored; set ADMIN_TOKEN (>= 24 chars): openssl rand -hex 24
                                      # and HERMES_MASTER_KEY (>= 32 chars): openssl rand -hex 32
pnpm db:migrate                       # applies prisma/migrations to DATABASE_URL
```

Tests use a separate database:

```bash
docker compose exec postgres psql -U hermes -d hermes -c "CREATE DATABASE hermes_test"
DATABASE_URL=postgresql://hermes:hermes_dev_only@127.0.0.1:5433/hermes_test pnpm db:migrate
```

## Commands

| Command | What it does |
| --- | --- |
| `pnpm build` | Type-check (no emit) |
| `pnpm test:unit` | Pure logic tests (no Docker/DB) |
| `pnpm test:integration` | Real Postgres, Docker and Redis (builds the stub image on first run). Set `REDIS_URL` for the job tests; they fail loudly without it |
| `pnpm test` | Everything. Integration tests clean up the containers/volumes/networks they create |
| `pnpm demo [--keep]` | End-to-end proof run through the API using the stub image |
| `pnpm dev` | Starts the operator API on `127.0.0.1:$PORT` and the reconciler (15 s loop; a scheduled job when `REDIS_URL` is set) |

## Configuration

| Variable | Notes |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `HERMES_IMAGE` | Pinned image. Tag != `latest` in dev/test; `name@sha256:<digest>` required when `NODE_ENV=production`. Startup fails otherwise |
| `HERMES_STABLE_IMAGE` | Optional operator-approved stable digest used for new provisioning and managed image upgrades. Defaults to `HERMES_IMAGE`; must be digest-pinned in production. Pull it on every runtime node before upgrades |
| `HERMES_STABLE_IMAGE_LABEL` | Optional short display label for the approved stable image (e.g. `v1.0.7`); defaults to a short digest label |
| `HERMES_CANDIDATE_IMAGE` | Optional digest-pinned candidate image authorized **only** for `IMAGE_UPGRADE_CANARY_INSTANCE_ID`. Never changes new customer provisioning (kept on `HERMES_STABLE_IMAGE`/`HERMES_IMAGE`). Requires `IMAGE_UPGRADE_CANARY_INSTANCE_ID` (and `ADMIN_EMAILS` in production) |
| `HERMES_CANDIDATE_IMAGE_LABEL` | Optional short display label for `HERMES_CANDIDATE_IMAGE` (e.g. `v1.0.7`); defaults to a short digest label |
| `IMAGE_UPGRADE_CANARY_INSTANCE_ID` | Optional UUID of the single founder/admin-owned canary instance allowed to receive managed upgrades while canary mode is active. All other instances fail closed with `409 canary_restricted`; forces concurrency `1` |
| `IMAGE_UPGRADE_MAX_ACTIVE` | Maximum active managed image upgrades/rollbacks at once across the deployment (default `1`, 1–50; must be `1` while `IMAGE_UPGRADE_CANARY_INSTANCE_ID` is set) |
| `IMAGE_UPGRADE_BACKUP_RETENTION_DAYS` | Days a temporary pre-upgrade backup volume is kept for rollback after a terminal upgrade (default 7, 1–3650); cleaned by the maintenance tick |
| `HERMES_LEAN_START_IMAGES` | Optional comma-separated images (as in `Instance.image`, digest-pinned in production) whose containers start in the memory-saving mode for Hermes v1.x. Default empty: nothing changes. When such a container is created, `HERMES_STARTUP_WARMUP_TIMEOUT=0` is set and, once per volume, chat platforms the customer has not configured (Telegram is always kept) go to `plugins.disabled` and the `google`, `qqbot` and `weixin` default plugins are not installed. The first chat after a start is slower. To use such a platform later, the customer removes it from `plugins.disabled` (`hermes plugins enable platforms/<name>`) and restarts. A volume that already started once on Hermes v1.x only gets the environment variable, so list the image before the first upgrade to it. With remote runtime nodes, update their agents first: an older agent refuses the new `leanStart` field |
| `ADMIN_TOKEN` | Bearer token for the operator API (>= 24 chars). Never logged |
| `PORT` | Default 3000. The API always binds `127.0.0.1` |
| `DOCKER_SOCKET_PATH` | Default `/var/run/docker.sock`. Docker Desktop on Windows: `//./pipe/docker_engine` |
| `HERMES_MASTER_KEY` | Required, at least 32 characters (`openssl rand -hex 32`). Every instance's `API_SERVER_KEY` is derived from it (HMAC-SHA256 with the instance id); it is never stored or logged. Changing it makes running instances reject the new keys: the Reconciler marks them `DEGRADED` (`auth_rejected`) without restarting them, and they stay that way until their containers are recreated (see below) |
| `HERMES_DISK_QUOTA` | `enforce` (default) or `off`. `enforce` creates every tenant volume with `Plan.storageMb` as its size limit and refuses to run a volume that has none. `off` is rejected when `NODE_ENV=production` |
| `HERMES_DISK_CHECK_INTERVAL_MS` | Default `300000` (5 minutes), minimum `1000`. How often the DiskMonitor reads volume usage and records `disk.warning`, `disk.full` and `disk.ok` events |
| `HERMES_EGRESS_POLICY` | `enforce` (default) or `off`. `enforce` names every tenant bridge `hn<12 hex>`, refuses a network without that name (`network_policy_missing`) and runs the startup canary. `off` is rejected when `NODE_ENV=production` |
| `HERMES_CANARY_IMAGE` | Required when `HERMES_EGRESS_POLICY=enforce` **or `HERMES_RUNTIME=runsc`**: an image with `sh` and `nc`, pinned as `name@sha256:<64 hex>` (a tag is rejected). Under `runsc` it is also used to seed the tenant `resolv.conf` volume (see `HERMES_DNS_RESOLVERS` below). It is not pulled for you: `docker pull` it first |
| `HERMES_CANARY_PRIVATE_IP` | Optional IPv4 address of this host. If set, the canary also checks that a tenant cannot reach it |
| `SUPABASE_URL` | Optional. `https://<project-ref>.supabase.co` (https, no path). Enables the customer API; unset means the customer routes do not exist |
| `DASHBOARD_ORIGIN` | Optional. Exact browser origin of the dashboard, no path (`https://cloud.nibie.app`, even though the dashboard is served under `/dashboard`). The only origin granted CORS in production; unset sends no CORS headers. Local: `http://localhost:3500` (not `127.0.0.1:3500`, a different origin) |
| `CORS_EXTRA_ORIGINS` | Development only, refused when `NODE_ENV=production`. Comma-separated exact origins also granted CORS, e.g. `http://localhost:3300` so the local landing page can read the beta counter and post to the waiting list |
| `BETA_ALLOWED_EMAILS` | Comma-separated emails allowed to create instances until payments exist. Empty or unset: nobody can (fail closed). Set it in the host environment only, never in the repository |
| `MAX_INSTANCES_PER_TENANT` | Default `1`. Non-deleted instances a tenant may hold through the customer API (the operator API has no cap) |
| `FREE_BETA_SLOTS` | Default `0`. How many instances on the unpriced plan any signed-in user may take (first come, first served); invited accounts share the slots. `> 0` with the customer API also turns on the automatic [waiting list](#waiting-list-automatic-beta-invitations) |
| `FREE_TRIAL_DAYS` | Default `0` (off: the free plan never ends, behaviour as before). `> 0` makes a new free instance a trial of that many days, one per account, and turns on the [trial tick](#free-trial). Production value: `14` |
| `FREE_TRIAL_CLOSES_AT` | Default `2027-01-01T00:00:00+07:00`. From this moment no new free trial starts (`409 free_trial_closed`), the waiting list and admin invitations are closed and the public counter is 0. Running trials keep their own end date. Used only while `FREE_TRIAL_DAYS > 0`. **Do not set `FREE_TRIAL_DAYS=0` to close the trial**: running trials would no longer be ended and new free instances would never end. The landing (`FREE_TRIAL_CLOSES_AT` in `apps/landing/src/lib/site.ts`) and the dashboard (`apps/web/src/lib/trial-cutoff.ts`) hold the same date |
| `FREE_RETENTION_DAYS` | Default `14`. Days the data of a stopped free trial is kept before the instance is deleted. Production value: `14` |
| `HIDE_PRO_PLANS` | Default `false`. `true` hides the Pro plans (`pro`, `pro-kredit`) from new-customer selection and refuses new checkout, upgrade and change-plan purchases of them server-side. Existing Pro subscriptions, renewals, invoices and webhooks keep working. Set the matching build variable `NEXT_PUBLIC_HIDE_PRO_PLANS=true` on the landing and dashboard builds; set both back to `false`/unset to roll back. Ordered activation, verification and rollback: [runbook-free-first.md](runbook-free-first.md) |
| `HERMES_RUNTIME` | `runc` (default) or `runsc` (gVisor). **`runsc` is required when `NODE_ENV=production`** (startup fails with `runc`). With `runsc`, startup fails if the Docker daemon does not list that runtime. Applies only to containers created from now on |
| `HERMES_DNS_RESOLVERS` | Space- or comma-separated IPv4 DNS resolvers for every tenant container. **Required when `HERMES_RUNTIME=runsc`**: Docker's own embedded resolver is not reachable from inside a gVisor sandbox, and giving it only as Docker `Dns` is not enough either (verified on a real host, 2026-11-13 and 2026-11-14: `Dns` only changes what the embedded resolver forwards to, not what the container itself queries). At startup, `HERMES_CANARY_IMAGE` seeds a shared Docker volume (`hermes-dns-resolv-conf`) with these resolvers, and every `runsc` tenant container bind-mounts that one file over its own `/etc/resolv.conf`, bypassing the embedded resolver entirely. Under `runc` the resolvers are only given as Docker `Dns` (harmless, reachable there); unset keeps the embedded resolver. A resolver on a private address also needs a matching entry in `ops/egress/egress.conf`'s `RESOLVERS`, or the host ruleset blocks it. Applies only to containers created from now on, like `HERMES_RUNTIME` |
| `SECRETS_KEK` | Base64 of exactly 32 random bytes (`openssl rand -base64 32`). The key-encryption key for customer credentials (provider API keys, Telegram bot tokens). Required when `NODE_ENV=production`; without it the credential routes answer `503 secrets_unavailable` and no instance gets a credential. Host environment only, never the repository. See [Secrets](#secrets-provider-keys-and-telegram) |
| `SECRETS_KEK_VERSION` | Positive integer, default `1`. The version number stored beside every secret sealed with `SECRETS_KEK` |
| `SUMOPOD_SMTP_HOST`, `SUMOPOD_SMTP_PORT`, `SUMOPOD_SMTP_USER`, `SUMOPOD_SMTP_PASS`, `MAIL_FROM` | All five or none. SumoPod SMTP for the billing emails (port 465 uses implicit TLS, any other port STARTTLS). Unset: the backend sends no email; billing still works and the notice is retried once mail is configured |
| `SUMOPOD_API_KEY`, `SUMOPOD_WEBHOOK_TOKEN`, `SUMOPOD_CALLBACK_URL` | All three or none (billing off: checkout, the billing routes and the webhook answer 404). Needs `DASHBOARD_ORIGIN` too (the invoice's return URL). `SUMOPOD_CALLBACK_URL` is not sent to SumoPod; it records the webhook URL set in the SumoPod dashboard. Host environment only, never the repository. See [Billing](#billing-sumopod) |
| `NIBIEROUTER_ADMIN_KEY`, `NIBIEROUTER_DEFAULT_MODEL` | Both or neither. Turns on the NibieRouter user, per-instance key and one-time credit for paid instances, and the key for free instances (needs `SECRETS_KEK`). Host environment only. See [NibieRouter](#nibierouter-key-and-credit) |
| `NIBIEROUTER_API_URL`, `NIBIEROUTER_USER_EMAIL_DOMAIN` | Optional. Router origin (https, default `https://router.nibie.app`) and the domain of the synthetic per-tenant router user address (default `cloud.nibie.app`) |
| `SUMOPOD_ENV` | `sandbox` (default) or `production`. `production` is refused unless `NODE_ENV=production` |
| `SUMOPOD_WEBHOOK_SECRET` | The webhook's Svix signing secret (`whsec_...`). Required when `NODE_ENV=production` with SumoPod configured; when set, only signed webhooks are accepted |
| `SECRETS_KEK_PREVIOUS`, `SECRETS_KEK_PREVIOUS_VERSION` | Only during a KEK rotation: the old key and its version (both required together, and the version must differ from the current one) |

## Job queue (Redis and BullMQ)

With `REDIS_URL` set, create/start/stop/restart/delete are BullMQ jobs: the API answers `202` with the
instance and a `jobId`, a worker in the same process runs the operation, and the reconciler plus a
sweeper for stranded `PENDING` instances run as a scheduled job guarded by a Redis lock (several API
replicas are safe). Without `REDIS_URL` everything runs inline in the request as before (`jobId` is
`null`); `REDIS_URL` is **required when `NODE_ENV=production`**.

- Redis settings the queue needs: AOF (`--appendonly yes`) and `--maxmemory-policy noeviction`; bind it to
  loopback and set a password (`redis://:<password>@127.0.0.1:6380`). `compose.yaml` does this for development.
- Retries: up to 4 attempts with exponential backoff and jitter (2 s × 2ⁿ, cap 60 s) for transient errors
  (runtime or database outages); wrong-state, missing-row and malformed jobs fail at once. Exhausted jobs stay
  in the failed set for 7 days: `GET /api/v1/jobs/failed` and `POST /api/v1/jobs/failed/:jobId/retry`
  (operator API; reasons are error class names, never messages).
- Redis down: stop/start/restart/delete answer `503 queue_unavailable` and change nothing; creating an
  instance still answers `202` with `jobId: null` and the sweeper enqueues it when Redis is back.
- If Redis loses its data, the schedule is re-registered within 60 s and the sweeper re-enqueues `PENDING`
  instances; jobs that were only in Redis (not yet started) are lost, and the user can repeat the action.
- While Redis is unreachable the scheduled ticks cannot run, so each process reconciles on its own timer
  (recovery and lease reaping never depend on Redis). Each tick sweeps `PENDING` rows first and the
  reaper leaves `PENDING` rows to the sweeper when a queue is configured.
- A job whose worker lost its lock (crash, or a Redis blip longer than 30 s) is not redelivered: it lands in
  the failed set as `JobStalled`, because a repeated restart would restart the instance twice. The lease
  reaper resolves what the crashed operation left behind.
- Shutdown (SIGTERM) waits at most 10 s per component for running jobs and the process exits within 30 s
  even if Redis is down.

## Secrets (provider keys and Telegram)

Customers attach an AI provider (their own key, or NibieRouter attached by the operator) and a Telegram
bot to an instance. The credentials are encrypted at rest (envelope encryption: a random data key per
secret, wrapped by `SECRETS_KEK`), are never returned by any endpoint after they are submitted, never
appear in logs or in Redis job payloads, and reach the container only as environment variables at
container creation (plus a managed `model:` block in the instance's `config.yaml`, which holds no key;
see [ADR 0003](adr/0003-hermes-config-delivery.md)). A change takes effect at the next start or restart,
which recreates the container (the volume is kept).

- **Generate the key once:** `openssl rand -base64 32`. Put it in the host environment and keep a copy in
  the password manager (Bitwarden). **If the key is lost, every stored secret is unrecoverable** and
  customers must submit their credentials again. Never commit it.
- **Rotate the key:** generate a new key; set `SECRETS_KEK` to the new key with `SECRETS_KEK_VERSION` one
  higher, and move the old key to `SECRETS_KEK_PREVIOUS` with its old `SECRETS_KEK_PREVIOUS_VERSION`;
  restart the API; call `POST /api/v1/secrets/rewrap` (operator API) until `GET /api/v1/secrets/health`
  shows no secret on the old version; then remove the `PREVIOUS` variables and restart again. Keep the old
  key in the password manager until then.
- **Egress:** the Hermes Telegram adapter polls `api.telegram.org` and also uses fixed Telegram IP
  addresses and DNS-over-HTTPS as fallbacks. With the egress ruleset applied, the tenant bridge must be
  allowed to reach those, or the bot stays silent. This is not verified on a real host (see
  [egress-host-notes.md](egress-host-notes.md)).
- **Outbound calls from the control plane** (Telegram `getMe`/test message, provider `/models` test) go
  through `safeFetch`: https only, no redirects, every resolved address must be public, the connection is
  pinned to the validated address, with a timeout and a size cap.

## Billing (SumoPod)

SumoPod Managed Payment (QRIS) is the only gateway; Duitku was removed on 2026-11-19. The original plan
([superpowers/plans/2026-11-14-backend-milestone-d-duitku-billing.md](superpowers/plans/2026-11-14-backend-milestone-d-duitku-billing.md))
was written for Duitku and is historical. Go-live steps: [billing-go-live.md](billing-go-live.md).

- **Customer routes** (token required, only when billing is configured): `GET /subscriptions`,
  `GET /subscriptions/:id`, `POST /subscriptions/checkout` (`Idempotency-Key`, body `{ planId, name }`, answers `201`
  `{ subscription, payment }` with the SumoPod `paymentUrl`), `POST /subscriptions/:id/renew`,
  `POST /subscriptions/:id/cancel`, `GET /payments/:id`. `GET /plans` shows `monthlyPriceIdr`; `null` means the plan is not
  for sale and checkout answers `409 plan_not_for_sale`.
- **Public webhook:** `POST /api/v1/billing/sumopod/webhook` (JSON). The Svix signature (or the `X-Webhook-Token` when
  no signing secret is set) is the authentication and is checked before any database access: failed check `400`,
  everything else `200`. The URL is set in the SumoPod dashboard; `SUMOPOD_CALLBACK_URL` records the same URL but is
  never sent to SumoPod. `deploy/Caddyfile` forwards it and the customer billing paths. A known `event_type` decides
  (`payment.completed` paid, `payment.failed` and `payment.expired` not paid); an unknown event or status is answered
  `200` and changes nothing (`ignored_event`, logged as a warning). Operations: [runbook-payments.md](runbook-payments.md).
- **Test price:** prices are an operator step, never a migration. List plans with
  `pnpm tsx scripts/seed-sandbox-plans.ts`, set a sandbox price with `pnpm tsx scripts/seed-sandbox-plans.ts <slug> 10000`
  (minimum 1000; refused when `NODE_ENV` or `SUMOPOD_ENV` is production).
- **Check against the real sandbox:** with `SUMOPOD_ENV=sandbox`, start a checkout from the dashboard, pay it in the
  SumoPod sandbox, then confirm in the backend log that a `sumopod webhook processed` line with `outcome: activated`
  appears and the instance reaches `ACTIVE`.
- **Lifecycle:** 30-day periods; at the end 3 days of grace (the instance keeps running), then suspension (instance
  stopped, volume kept, customer start/restart answers `409 subscription_suspended`), then 30 days of retention, then
  the instance is deleted. A verified renewal at any point before deletion reinstates the subscription and restarts the
  instance. Cancel only sets non-renewal. Deleting the instance by hand ends the subscription without refund.
- **Emails** (Indonesian, via SumoPod): activation (`instance_ready`), payment/upgrade/top-up receipts, reminders
  7/3/1 days before the end, grace started, a day before suspension, suspended, a week before deletion, deleted.
  One per kind per period; after downtime only the current one is sent. Payment, upgrade, top-up and activation
  receipts use the `CustomerNotification` outbox (written in the same transaction, with SMTP `messageId` stored when
  accepted and retried by the billing tick; failed attempts stay visible in the admin notification history). A mail
  failure never blocks a payment or a transition.
- **Billing tick:** runs inside the existing locked maintenance job (at most once per 5 minutes per process), or on its
  own timer without Redis. It expires unpaid invoices, closes purchases nobody paid for after 7 days, advances the
  lifecycle and repairs a paid subscription whose instance was never created or restarted (a crash after the
  payment commit).

### Wallet (top-up saldo)

Off unless `WALLET_ENABLED=true` (then `GET /api/v1/wallet` and the top-up routes exist; otherwise they answer `404`).
Plan: [superpowers/plans/2026-11-20-wallet-topup.md](superpowers/plans/2026-11-20-wallet-topup.md).

- **Customer routes** (token required): `GET /wallet` (balance, limits, latest 50 entries, latest 20 top-ups),
  `POST /wallet/topups` (`Idempotency-Key`, body `{ amountIdr }`, whole rupiah 10.000 to 2.000.000, answers `201 { topup }`
  with the SumoPod `paymentUrl`), `GET /wallet/topups/:id`. Same gate as checkout (`billing_not_open`). A top-up that would
  take balance plus open top-ups above Rp 5.000.000 answers `409 wallet_limit`.
- **Webhook:** a top-up invoice has an `nw-` order id and its own table (`WalletTopup`); the same SumoPod webhook credits it
  (outcome `topped_up`) when no hosting `Payment` has that order id. Amount mismatch and failures never credit. A paid
  top-up is credited in full even after it expired or above the cap, so money is never lost. Receipt email
  `topup_received`.
- **Ledger:** every change is a `WalletEntry` with a unique `(kind, refId)` and the balance after it, written in the same
  transaction as `Wallet.balanceIdr` under a row lock; a database CHECK keeps the balance at zero or more. The alert scanner
  raises a critical `wallet-mismatch:` alert if a balance ever differs from the sum of its entries.
- **Admin:** the customer detail (`GET /api/v1/admin/customers/:tenantId`, MCP `get_customer`) includes the wallet;
  `POST /api/v1/admin/customers/:tenantId/wallet/adjust` `{ amountIdr, reason }` (MCP `adjust_wallet`) adds or takes up to
  Rp 2.000.000, never below zero, within the cap, with an `AuditLog` row in the same transaction. The customer sees
  "Penyesuaian admin".
- **Paying hosting from the wallet:** `POST /payments/:paymentId/pay-with-wallet` pays an open (still payable) invoice of a
  purchase, an upgrade or a renewal: `409 insufficient_balance` when short, `409 payment_not_payable` when it expired or was
  already paid. The dashboard creates the invoice as usual (checkout, upgrade, renew) and then pays it from the balance when the
  balance covers it, otherwise it opens QRIS: the customer has one button, no choice (owner, 2026-11-20). If the QRIS invoice of the same payment is paid later anyway, the webhook puts that money into the
  wallet (outcome `credited_to_wallet`).
- **Auto-renew:** `WALLET_AUTO_RENEW=true` (only with `WALLET_ENABLED`, default off) lets the billing tick renew an `ACTIVE` or
  `GRACE` subscription during the last day of its period when its `autoRenew` switch is on (default on;
  `POST /subscriptions/:id/auto-renew { enabled }`, shown on the instance's Billing tab) and the balance covers the price. One
  charge per period (order id `ar-<subscription>-<period end>`); an open QRIS renewal invoice is marked expired. A short balance
  changes nothing: the usual reminders and grace follow.
- **QRIS expiry:** `INVOICE_EXPIRY_MINUTES` (default `360` = 6 hours, range `60` to `1440`) sets how long hosting QRIS invoices
  and wallet top-ups stay payable before expiring. SumoPod receives `expires_in_hours = ceil(INVOICE_EXPIRY_MINUTES / 60)`.
- **Not refundable:** the dashboard, receipt, Syarat Layanan and Kebijakan Refund state that the balance is not cash and cannot be refunded or withdrawn.

## Waiting list (manual approval for Starter Free)

Active when the customer API is on (`SUPABASE_URL`) and email is configured (`SUMOPOD_SMTP_*` and `MAIL_FROM`). `FREE_BETA_SLOTS` no longer gates Starter Free admission; the public quote comes from `GET /api/v1/public/beta-slots` using the scheduler's per-node headroom bounded by `MAX_TOTAL_INSTANCES`. The waiting list is the free-tier flow when that quote reaches zero; paid registration and checkout stay independent.

- **Joining.** `POST /api/v1/public/waitlist` with `{ "name", "email", "useCase", "website" }`. No sign-in. The body is strict (unknown keys are a 400); name 1 to 100 characters on one line, a valid email (stored trimmed and lowercase, unique), use case 3 to 500 characters. `website` is a honeypot: when it has text the answer is the normal `200 {"ok":true}` and nothing is stored. A new address and one already on the list get the same answer, so the list cannot be probed. Rate limit: 5 per 10 minutes per visitor address (the last `X-Forwarded-For` entry, set by Caddy; the plugin-wide limit of 60 per minute uses the same key). More than 2000 people waiting, or more than 1000 unconfirmed entries: `503 waitlist_full`. The path is in the `deploy/Caddyfile` allowlist. Without email the join answers `503 waitlist_unavailable`; the public quote is not held back for a queue when email is off.
- **Joining from the dashboard.** `POST /api/v1/waitlist` (customer API, no body, 5 per 10 minutes per user) puts the signed-in customer in the queue as `WAITING` at once: sign-in already proved the address, so there is no confirmation email. `GET /api/v1/waitlist` answers `{ "status": "none" | "waiting" | "invited" }`. It answers `409 free_slot_available` while a free slot is open (a waiting entry would close Starter Free for everybody else), `409 free_trial_used`, `409 instance_limit_reached`, and `503 waitlist_unavailable` without email. A lapsed invitation joins again at the back. The manual invitation sends a person who has an account to `/dashboard/deploy` instead of the register page.
- **Confirmation (double opt-in).** A new entry is `UNCONFIRMED`: it is not in the queue, not counted against the free slots and never invited. The response sends an email with a link to `<DASHBOARD_ORIGIN>/daftar-tunggu/konfirmasi#t=<token>` (32 random bytes, base64url; only its SHA-256 is stored, the fragment never reaches a server log). That landing page asks for one click and posts the token to `POST /api/v1/public/waitlist/confirm` (`{ "token" }`, strict, 20 per 10 minutes per visitor address, also in the Caddy allowlist); the entry becomes `WAITING` and keeps its place by the time it joined. The click is required so that a mail scanner opening the link confirms nobody. A used link answers 200 again; an unknown or expired link answers `400 confirm_link_invalid`. The link works 24 hours; joining again with an unconfirmed address sends a fresh link (at most once per 10 minutes, the old link stops working) and keeps the name and use case first given. One address gets at most 3 links while its entry lives (`MAX_CONFIRM_SENDS`; later requests get the same `200` and no email), and the platform sends at most 100 confirmation emails per hour in total (`MAX_CONFIRM_SENDS_PER_HOUR`; beyond that every visitor gets `503 waitlist_unavailable`). The confirmation email carries no text from the form. With `TURNSTILE_SECRET_KEY` set, a join must also carry `captchaToken`, a Cloudflare Turnstile token from the landing form (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`, the dashboard's widget). The backend checks it with Cloudflare's siteverify before anything is stored: a missing or wrong token answers `400 captcha_failed`, and an unreachable Cloudflare answers `503 waitlist_unavailable`. A failed send answers `503 waitlist_unavailable` and the person may try again at once. Unconfirmed entries whose link expired are deleted by the maintenance sweep (`purgeUnconfirmed`).
- **Manual approval.** No inviter runs automatically (`WaitlistInviter` defaults to manual mode and is not started in `src/main.ts`), so a newly freed slot stays available for the admin to assign instead of being consumed automatically. Admin panel **Daftar tunggu** (`GET /api/v1/admin/waitlist`) shows counts, live `freeHeadroom`, entries oldest first, conversion timestamps and a manual **Undang** button. `POST /api/v1/admin/waitlist/:entryId/invite` with `{ reason }` (admin session at `aal2` or admin key, audited as `POST /waitlist/:entryId/invite`) accepts a `WAITING` entry or a lapsed `INVITED` entry, reserves one free-plan slot through `NodeScheduler.select()` under the `runtime-capacity` lock, marks it `INVITED` for 48 hours and sends the invitation email; `emailSent` reports whether SMTP accepted it. `UNCONFIRMED`, `REGISTERED` and active `INVITED` entries return `409` (`waitlist_not_confirmed`, `waitlist_already_registered`, `waitlist_already_invited`); a full node returns `409 capacity_full`. The admin MCP exposes the same action as `invite_waitlist_entry`.
- **Queue-first free admission.** While confirmed `WAITING` entries exist and email is configured, `GET /api/v1/public/beta-slots` returns `{ "total": 0, "remaining": 0 }` and `/plans` marks Starter Free unavailable to non-invited accounts so a freed slot is not grabbed ahead of the queue. An active invitation belongs to its email: `/plans` previews the free plan with that invitation excluded, and `POST /instances` passes the email to `InstanceService`, which prefers the reserved node, lets the invitee claim the slot, and marks the entry `REGISTERED` with `registeredAt` in the same transaction that creates the instance. A non-invited free request is refused with `capacity_full` when the scheduler cannot place it or when confirmed entries are waiting. Paid plans and `BillingService.checkout` never use the free quote or queue; checkout validates paid stock and node capacity under the capacity lock, records a `Subscription.reservedNodeId` before creating the invoice, and that reservation is counted against free provisioning and manual invitations. After the 48-hour claim window a lapsed invitation holds nothing and is not retried automatically; an admin may invite it again.
- **Reading it.** Admin panel, "Daftar tunggu" (`GET /api/v1/admin/waitlist` includes `counts` including unconfirmed/registered, `freeHeadroom` when the scheduler is available, and the queue oldest first; the token hash is never returned). Conversion is tracked by `registeredAt` and the `registered` count; the landing page shows the waitlist form only when the public free quote is zero.
- **Row level security.** Migration `20261117050000_add_waitlist` creates `WaitlistEntry` (`20261117120000_waitlist_unconfirmed_status` and `20261117120100_waitlist_confirmation` add the confirmation; they are two files because a new enum value cannot be used in the transaction that adds it) and runs `ALTER TABLE "WaitlistEntry" ENABLE ROW LEVEL SECURITY` (no policy: only the backend's table owner reads it). Check it on Supabase after migrating: `select relrowsecurity from pg_class where oid = 'hermes."WaitlistEntry"'::regclass;` must return `true`, and Supabase's Security Advisor should not list the table.
- **Known limits.** An email address is not verified when joining until the confirmation link is clicked, so someone can enter other people's addresses (bounded by the rate limit and the 2000 cap) and an invitation to an unconfirmed address cannot be sent. An invited person who registers with a different email than the one on the list is treated as a stranger. The invitation link goes to the registration page and carries no token; the reservation is tied to the email, not a one-use code.

## Free trial

Plan: `docs/superpowers/plans/2026-12-05-free-trial.md`. A free instance runs `FREE_TRIAL_DAYS` days, is then stopped, and is deleted `FREE_RETENTION_DAYS` days after the stop. Paying (the existing free-to-paid upgrade) in that window restarts the same instance on the paid plan with its data. One trial per account (`Tenant.freeTrialUsedAt`, kept after the instance is deleted: a second free instance answers `409 free_trial_used`).

- **Switch.** `FREE_TRIAL_DAYS=0` is off. With it above 0 new free instances get `Instance.trialEndsAt`, the start and restart buttons refuse an ended trial (`409 free_trial_ended`), and the `TrialTick` runs inside the locked billing tick (needs billing configured; the log line `free trial` at startup shows `enforced`). There is no new scheduler.
- **Notices** (`TrialNotice`, one row per instance and kind, claimed before sending and released when sending fails, so the next tick retries): `trial_7d`, `trial_1d`, `trial_ended`, `trial_deletion_warning`, `trial_deleted`. The first three name the cheapest priced plan that is for sale, read from the plan table. Without mail the stop and the deletion still happen on time; nothing is queued for later.
- **Deletion waits** while the instance has an unexpired pending upgrade payment, and is skipped for any instance with an active upgrade subscription (the billing tick moves it onto its plan and clears `trialEndsAt`). A payment verified after the deletion follows the existing "upgrade paid for a deleted instance" path: the log says the operator must refund.
- **Slots.** An ended trial no longer counts against `FREE_BETA_SLOTS`, and the node scheduler counts only its disk (not CPU or RAM) while it is stopped.
- **Existing free users.** `pnpm tsx scripts/set-free-trial-end.ts <ISO 8601 time with zone>` (needs `DATABASE_URL`) gives every live free instance without a trial end that one date and marks its account as having used its trial. It prints counts only and can be run again. It changes nothing for customers until `FREE_TRIAL_DAYS` is above 0.
- **Landing.** `NEXT_PUBLIC_FREE_TRIAL_DAYS` (build variable, `apps/landing/README.md`) shows "Coba gratis 14 hari" in the hero; leave it unset until the trial is on.
- **Go-live order (owner steps, nothing here is done by the code):**
  1. Run the Singapore moves (plan `2026-12-05-singapore-free-moves`, kept outside the repository): a trial instance on a Singapore node cannot be upgraded (`region_not_for_paid`).
  2. Deploy the backend (migration `20261205300000_free_trial`), then the dashboard, landing and docs, with `FREE_TRIAL_DAYS` still `0`. The terms and privacy text changes are drafts the owner approves before this deploy.
  3. Send the announcement to existing free users. The terms change is in it, at least 14 days before their date.
  4. Run `pnpm tsx scripts/set-free-trial-end.ts <announcement + 30 days, 23:59 WIB>` on production.
  5. Set `FREE_TRIAL_DAYS=14` and `FREE_RETENTION_DAYS=14`, restart the backend, and set `NEXT_PUBLIC_FREE_TRIAL_DAYS=14` for the next landing build.
  6. Watch the first `trial_7d` emails and the first stop in the admin Audit and Instance pages (events `trial.ended` and `trial.retention_elapsed`).
- **Rollback.** `FREE_TRIAL_DAYS=0` and a restart switch off the tick and the start guard. Dates already set stay in the database; instances already stopped stay stopped (start them from the operator API) until deleted.

## Admin keys and the admin MCP server

The admin API also accepts an admin key (`Authorization: Bearer nca_...`), for scripts and for Claude Code through MCP.

1. Sign in to the dashboard as an admin (with the authenticator code) and open **Admin → Pengaturan**.
2. Under "Kunci admin & MCP", fill in a name, what the key may do, an expiry (30 or 90 days) and a reason, then press **Buat kunci**.
   Choose read-only unless the key must change data. "Kirim laporan keamanan" can only send reports to the Security Center.
3. Copy the key from the dialog. It is shown once; the backend keeps only its SHA-256 hash.
4. Copy the Claude Code command from the same card, put the key in place of `<KUNCI>`, and run it in a terminal:
   `claude mcp add --scope user --transport http nibiecloud-admin <API origin>/api/v1/admin/mcp --header "Authorization: Bearer <KUNCI>"`.
   Claude Code saves the key in plain text in `~/.claude.json`; the command also lands in the shell history, so clear that line.
5. Restart Claude Code and check with `/mcp`.

Rules: a key stands for its creator at `aal2`; it stops working when revoked (same card), when it expires, or when the creator
is removed from `ADMIN_EMAILS`. A `READ` key can only read; a `FULL` key can also change what the panel can change, with at most
Rp 2.000.000 of wallet adjustments in 24 hours. No key can list, create or revoke keys, or accept a security risk. Each use is in the Audit page with `via: key` and the key prefix. Migration
`20261119100000_add_admin_api_key` creates `AdminApiKey` with row level security on; check it on Supabase like `WaitlistEntry` above.

## Disk quota host setup (XFS)

Tenant volumes are size-limited with XFS project quotas, so Docker's data root (default
`/var/lib/docker`) must live on an XFS filesystem mounted with `prjquota` (also written `pquota`).

1. Create or mount an XFS filesystem (a dedicated disk is simplest), with the `prjquota` mount option.
2. Point Docker's `data-root` at it (`/etc/docker/daemon.json`), stop Docker, move or recreate the data,
   and start Docker. Doing this on a host that already runs containers is disruptive.
3. Check: `findmnt -T /var/lib/docker -o TARGET,FSTYPE,OPTIONS` shows `xfs` and `prjquota`/`pquota`.
4. Start the control plane. With `HERMES_DISK_QUOTA=enforce` it creates and removes a small probe volume
   and exits with a message naming `HERMES_DISK_QUOTA` if Docker refuses the size option.

On a filesystem without quota support (for example ext4) Docker refuses to create a sized volume
(HTTP 400, "quota size requested but no quota support"). Use `HERMES_DISK_QUOTA=off` only for local
development and tests; it is rejected when `NODE_ENV=production`. What has and has not been checked
on a real host is in [disk-quota-host-notes.md](disk-quota-host-notes.md).

## Egress ruleset host setup

Tenant networks are filtered by one iptables chain that must be loaded on every runtime host
(`HERMES_EGRESS_POLICY=enforce` exits at startup if it is not). Steps (Debian or Ubuntu with
`iptables`; the unit assumes the repository is at `/opt/hermes-cloud`, adjust the paths otherwise):

1. `sudo install -d /etc/hermes-egress && sudo cp ops/egress/egress.conf.example /etc/hermes-egress/egress.conf`
2. Edit `RESOLVERS` (the upstream DNS servers Docker forwards to; a private resolver must be listed),
   leave `EXCEPTIONS` empty unless a single `ip:port` must stay reachable, and review `NEW_CONN_RATE`
   (a placeholder until measured).
3. Review without changing anything: `ops/egress/hermes-egress.sh apply --dry-run --config /etc/hermes-egress/egress.conf`
4. `sudo cp ops/egress/hermes-egress.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now hermes-egress.service`
   (after config changes use `systemctl reload hermes-egress.service`; the unit never removes the rules
   on stop or restart)
5. `sudo ops/egress/hermes-egress.sh status` must exit 0.
6. Pull the canary image by digest (it needs `sh` and a busybox-compatible `nc`, for example busybox;
   a build without `-z`/`-w`/`-l -p` is reported as `nc_unusable`), set `HERMES_CANARY_IMAGE` (and optionally `HERMES_CANARY_PRIVATE_IP`),
   and start the control plane.

What was and was not verified, and how to operate and debug the rules:
[egress-host-notes.md](egress-host-notes.md), [runbook-egress.md](runbook-egress.md). Existing tenant
networks created before this policy have no `hn` name and must be deleted and reprovisioned.

## Recreating an existing instance's container

A new `HERMES_MASTER_KEY`, `HERMES_RUNTIME` or `HERMES_DNS_RESOLVERS` applies only to containers created
after the change; existing tenants keep their old key, runtime and DNS setting, including after a
restart or crash recovery of the same container. To move an instance, remove its container and keep the
volume: `docker rm -f hermes-<instance-id>`. The Reconciler then recreates it (same volume) with the
current key, runtime and resolvers. There is no API for this yet.

## Operator API (development only)

Do **not** expose this API publicly: it has a single shared bearer token and no customer auth.
It listens on loopback only; reach it through an SSH tunnel if needed.

```bash
H="Authorization: Bearer $ADMIN_TOKEN"
curl -H "$H" -H "Idempotency-Key: $(uuidgen)" -H 'content-type: application/json' \
  -d '{"name":"my agent","planId":"<plan-uuid>"}' \
  http://127.0.0.1:3000/api/v1/tenants/<tenant-uuid>/instances
# Reusing an Idempotency-Key with a different name/planId -> 409. Unknown or malformed tenant/plan -> 404.
# Postgres unreachable -> 503 {error.code: database_unavailable}. Docker unreachable -> 503 runtime_unavailable.
# GET  /api/v1/tenants/:t/instances[/:i[/status|/events]]
# POST /api/v1/tenants/:t/instances/:i/{start,stop,restart}      DELETE /api/v1/tenants/:t/instances/:i
# These answer 202 {instance, jobId}; with a job queue the instance shows its new status once the worker picks the job up.
```

There is no endpoint to create tenants/plans/nodes yet; seed rows directly (see `scripts/demo.ts`).

## Customer API (Supabase auth)

Enabled when `SUPABASE_URL` is set. Customers send `Authorization: Bearer <Supabase access token>`;
the backend verifies it locally against `<SUPABASE_URL>/auth/v1/.well-known/jwks.json` (asymmetric
algorithms only) and derives the tenant from the user's membership. Routes, all under `/api/v1`:
`GET /me`, `GET /plans`, `POST /instances` (needs `Idempotency-Key`), `GET /instances[/:id[/status|/events]]`,
`POST /instances/:id/{start,stop,restart}`, `DELETE /instances/:id`, and per instance (when `SECRETS_KEK` is set):
`GET|PUT /instances/:id/providers`, `POST .../providers/test`, `DELETE .../providers/:providerConfigId`,
`GET .../models` and `PUT .../providers/model` (NibieRouter model choice, see [NibieRouter](#nibierouter-key-and-credit)),
`GET|PUT|DELETE .../telegram`, `POST .../telegram/verify`, `GET .../logs?tail=` (redacted, at most 500 lines).
The test and verify routes are limited to 5 per minute. Operator-only: `PUT /api/v1/tenants/:t/instances/:i/providers/nibierouter`,
`GET /api/v1/secrets/health`, `POST /api/v1/secrets/rewrap`. Limits: 120 requests per minute
per user, 5 provisioning requests per 10 minutes per user.

Supabase project checklist (settings live in the Supabase dashboard, not in this repository; none of
this has been run against a real project yet):

- JWT signing keys must be asymmetric. `GET <SUPABASE_URL>/auth/v1/.well-known/jwks.json` must list
  keys; an empty list means legacy HS256, which this backend rejects.
- Keep "Confirm email" enabled. `email_confirmed_at` is not a token claim, so the backend cannot check it.
- Restrict signups to invited users for the beta. `BETA_ALLOWED_EMAILS` gates instance creation, not signup.
- Add the dashboard's redirect URLs under `https://cloud.nibie.app/dashboard/`.
- Note the access-token lifetime: a signed-out or deleted user's token stays valid until it expires.
- The dashboard only ever holds the publishable key. A secret (`sb_secret_...`) key is not needed by
  this backend today and must never be committed.

### Supabase Postgres (production database)

- `DATABASE_URL` points at the Supabase database with `?schema=hermes`, so the tables and
  `_prisma_migrations` live in schema `hermes`, not in `public` (Supabase's Data API exposes `public`
  by default; confirm `hermes` is not in the exposed schemas). No code or model change is involved.
- Run `pnpm db:migrate` over a direct or session-mode connection, not the transaction pooler.
- Use a dedicated database role for the backend rather than the `postgres` superuser, and enable RLS
  on the `hermes` tables as defense in depth. Role names and passwords stay out of the repository.
- Not verified yet: no migration has been run against Supabase. Local development and tests use the
  compose Postgres on schema `public`.

### Public exposure

The process still binds `127.0.0.1` and serves both API surfaces on one port. A reverse proxy that
publishes `api.cloud.nibie.app` must forward only the customer paths (`/api/v1/me`, `/api/v1/plans`,
`/api/v1/instances*`) and must **not** forward `/api/v1/tenants/*` (the operator API). The proxy must
also apply its own request limits: the application's rate limit only counts authenticated users.

## Sandboxes and CI without a Docker service

If the daemon is not running, start it in the background (`dockerd &`) and wait for
`docker info` to succeed. Docker Hub rate limits (HTTP 429) can block pulls; the stub image is
built from a digest-pinned `alpine` layer that is usually already cached. If the pull is still
rate-limited, point the build at a mirror of the same digest with
`HERMES_STUB_BASE=<mirror>/library/alpine@sha256:<same digest>` (read by `test/helpers/stub-image.ts`).

## Using the real Hermes image

The pinned official image is supported and was exercised by the live acceptance harness; see
[milestone-2-runtime-security.md](milestone-2-runtime-security.md) for what was and was not
verified. Point `HERMES_IMAGE` at `nousresearch/hermes-agent@sha256:276d44685c65c0cb2a25f190b63c65c8906f9dc76486fb1c05ae71b5826bda08`
(required form in production) and read the image contract in
[architecture.md](architecture.md#image-contract). To re-run the harness against the real image on
a Docker host: `pnpm tsx test/validation/runtime-manager-live.ts` (the runsc checks need a daemon
with gVisor installed).

## NibieRouter key and credit

Milestone E. After the first verified payment creates an instance, the control plane (a) creates one NibieRouter user
per tenant (synthetic address `t-<tenantId>@<NIBIEROUTER_USER_EMAIL_DOMAIN>`, random password that is not kept, the
customer never signs in there), (b) creates one API key per instance and attaches it as the instance's
`NIBIEROUTER` provider (encrypted, then the instance is restarted so it picks it up), and (c) for a plan with
`Plan.includedCreditNano` grants that credit once. Failures never touch the payment: the row in `RouterProvisioning`
stays `PENDING` with a short code (`router_unreachable`, `router_rejected`, `router_unexpected`, `orphan_key`) and the
billing tick retries every 5 minutes, up to 24 attempts.

**Free beta instances get it too** (owner decision, 2026-11-17: NibieRouter is the default provider). The same tick finds
instances on a plan without a price that are `ACTIVE` and have no provider, records a row without a subscription and runs
(a) and (b) with `NIBIEROUTER_DEFAULT_MODEL`; there is no credit, because there is no payment. So a new free instance has
its key and is restarted within about 30 seconds of becoming `ACTIVE`: every maintenance run (15 s) tries new free
instances once (`runNewFree`), and a failure is left to the billing tick, which retries every 5 minutes as for paid ones
(measured locally on 2026-11-17: `ACTIVE` at 15:33:03, key attached and restarted at 15:33:31). A provider the customer
set is never replaced, and a row is made once per instance, so a provider removed later is not put back. The fast path
does not need a payment gateway; the retries do. The default model must be one a router user with no balance can call,
or free agents get errors.

**The customer chooses the model** (owner decision, 2026-11-20). `GET /instances/:id/models` lists the chat models of the
router's public `https://router.nibie.app/v1/models` (no key; `ModelCatalog` keeps it in memory for 10 minutes and serves
the last copy while the router is down). A plan without a price gets the free models only (every price 0). `PUT
/instances/:id/providers/model` changes `ProviderConfig.model` of a `NIBIEROUTER` provider and bumps `configRevision`; the
key stays, and the next start or restart writes the new `model:` block. A BYOK instance gets `409 not_nibierouter`. The
default for new keys is still `NIBIEROUTER_DEFAULT_MODEL`. A paid model is paid from the tenant's router balance (the
plan credit); when it is empty the router refuses the requests, the instance itself is not touched.

**AI balance in Rupiah** (step 3, owner decisions 2026-11-20). `GET /ai` (customer API) shows the tenant's router balance,
30-day spend, daily and per-model cost from `GET /api/admin/users/:id` (cached 60 s per tenant), converted at the AI credit
rate: the admin's override in `BillingSetting.aiCreditIdrPerUsd` (Pengaturan page, `POST /api/v1/admin/settings/ai-credit-rate`
with a reason, audited, 5.000 to 50.000, null clears it) or else the router's own `idr_per_usd` (`GET
/api/admin/settings/payment`, cached 10 minutes, last value kept while the router is down). `PUT /ai/alert` sets the
customer's reminder (`Tenant.aiLowAlert`, `aiLowThresholdIdr`, default on at Rp 10.000). The billing tick checks at most once
an hour, only tenants with a DONE `CreditGrant`, and sends one `ai_low_balance` email per drop (`aiLowNotifiedAt`, cleared when
the balance is back above the threshold). Without `NIBIEROUTER_ADMIN_KEY` these routes answer 404.

**Buying AI credit from the wallet** (step 4, only with `WALLET_ENABLED=true`; otherwise `404` and `GET /ai` has `buy: null`).
`POST /ai/credit` (`Idempotency-Key`, body `{ amountIdr, captchaToken? }`, whole rupiah 10.000 to 1.000.000) answers
`201 { purchase }` (`id`, `amountIdr`, `amountUsd`, `status`). The credit is `amountIdr` divided by the AI credit rate above,
rounded down to the nano-US$. One transaction under the wallet lock writes a `CreditGrant` without a subscription
(`amountIdr`, `idempotencyKey`, note `nibie-cloud wallet <id>`) and the `AI_CREDIT` wallet entry keyed on its id; the router
call follows. Same gate as checkout (`billing_not_open`) and the Turnstile check of `pay-with-wallet`. Errors:
`409 insufficient_balance`, `409 ai_account_missing` (the tenant has no router user yet, so there is nothing to credit),
`503 ai_rate_unavailable`, `409 conflict` (key reused with another amount). A router failure still answers 201 with
`status: PENDING`: the wallet is charged and the billing tick delivers the grant (only grants untouched for 2 minutes, at most
24 attempts, the `credit-grant:` alert from 5). Every grant (plan credit or purchase) takes its attempt with a compare-and-set,
so two runs never post the same grant twice, and a retry checks the router's balance history first. No automatic refund: an
admin adjusts the wallet by hand if a grant is ever given up.

- **Turn it on:** put `NIBIEROUTER_ADMIN_KEY` and `NIBIEROUTER_DEFAULT_MODEL` in the backend environment on the host
  (the admin key is created in the NibieRouter admin dashboard, kept in the password
  manager). Without them nothing changes. `SECRETS_KEK` must be set too.
- **Check the real router first** (done once on 2026-11-15, all admin calls passed): on the VPS,
  `NIBIEROUTER_ADMIN_KEY=... pnpm tsx test/validation/nibierouter-live.ts` creates one throwaway user and tries
  create key (with `rpm_limit` 20), list keys, change the key's limit, a US$0.01 credit, the balance history and reading the
  user. It prints only OK/FAILED and field names. Key create and key update (`PUT /api/admin/users/:id/keys/:keyId`, every
  setting replaced with what is sent) were also checked by hand on 2026-11-20 with a throwaway user (since disabled).
- **Admin key IP restriction:** the router checks `allowed_ips` against the `X-Real-IP` header its reverse proxy sets, and
  refuses a restricted key when the header is missing or wrong (HTTP 403, seen on 2026-11-15). Restrict the key to the
  VPS address only after the router's proxy passes the real client IP in `X-Real-IP`; otherwise use an unrestricted key and
  keep it only in the backend env and the password manager.
- **Plan prices and credit** are set by hand (SQL), never by a migration, for example the two beta plans:
  `UPDATE hermes."Plan" SET "monthlyPriceIdr" = 25000 WHERE slug = '<hosting slug>';` and
  `UPDATE hermes."Plan" SET "monthlyPriceIdr" = 50000, "includedCreditNano" = 1500000000 WHERE slug = '<hosting+credit slug>';`
  (US$1 = 1_000_000_000 nano, so 1500000000 is US$1.5; `GET /plans` shows it as `includedCreditUsd`; the Pro + Kredit
  plan carries 2000000000 = US$2). Put the credit plan on sale only after the live check above passed. The free plan's
  disk is set the same way: `UPDATE hermes."Plan" SET "storageMb" = 3072 WHERE slug = 'beta-starter';` (quotas only grow;
  the host timer `hermes-volume-quota` and the fleet quota inventory apply it).
- **First month price** (`Plan.firstMonthPriceIdr`, nullable, at least 1000 by a CHECK) is the price of a tenant's first
  paid hosting month; it is set by SQL, never by a migration. Go live (after the backend, dashboard and landing are
  deployed): `UPDATE hermes."Plan" SET "firstMonthPriceIdr" = 10000 WHERE slug = '<hosting slug>';`. Stop:
  `UPDATE hermes."Plan" SET "firstMonthPriceIdr" = NULL WHERE slug = '<hosting slug>';`. A tenant gets it when it has never
  had a verified hosting payment (any purpose; wallet top-ups and AI credit do not count) and has no open promo invoice;
  `checkout` and `upgrade` decide it on the server under the per-tenant lock and record `Payment.firstMonth`. Renewals,
  auto-renew and plan changes always use `monthlyPriceIdr`. Do not set it on a plan with `includedCreditNano`: the credit is
  granted in full on the first payment. Stock (`Plan.stockLimit`) caps how many promo months can be sold. The landing
  copy (`apps/landing/src/lib/plans.ts`) must match the column; deploy the landing together with the SQL.
- **Key limits:** every instance key gets `rpm_limit` 20 (`KEY_RPM_LIMIT` in `router-provisioner.ts`) when it is created.
  Keys made before that get it once per backend start from the billing tick (`runPending`); a limit already set in the
  router dashboard is left alone, and the key's other settings are sent back unchanged. The free models' daily request
  limit is configured on the router, not here.
- **Stuck row:** `SELECT * FROM hermes."RouterProvisioning" WHERE status = 'PENDING';`. `orphan_key` means a key named
  `inst-<instanceId>` exists at the router but no secret is stored here (the router shows a secret once) and its id is not
  the row's `routerKeyId`: revoke that key in the NibieRouter dashboard and the next tick creates a new one. A key whose id
  is the row's `routerKeyId` (ours, the attach failed) is revoked and replaced by the next run without an operator.
- **Credit is exactly once:** `CreditGrant` (unique per subscription) is the guard because the router has no
  idempotency; after an ambiguous failure the retry looks for the note `nibie-cloud credit <subscriptionId>` in the
  user's balance history before posting again. If that history cannot be read it stays `PENDING` instead of risking a
  second grant.
- **Not covered yet:** instances created through the beta path (no payment) get no router key; usage is not shown in the
  dashboard; a customer who already has their own provider keeps it (the credit is still granted to their router user).

## Operator setup of one instance (provider and Telegram, before the dashboard form is wired)

`scripts/setup-instance-integrations.ts` sets an instance's AI provider and Telegram bot through the same services the
customer API uses, then restarts the instance. Use it only while the dashboard Configuration page is not connected to
those routes. Secrets travel in environment variables of a root-only file, never in arguments or in the chat.

1. On the VPS create `/etc/hermes-cloud/instance-setup.env` (mode 600, owner root) with these names, no quotes, no spaces:
   `SETUP_INSTANCE_NAME`, `SETUP_PROVIDER_BASE_URL`, `SETUP_PROVIDER_MODEL`, `SETUP_PROVIDER_API_KEY`,
   `SETUP_TELEGRAM_TOKEN`, `SETUP_TELEGRAM_USER_IDS` (comma-separated numeric ids). An empty provider key or Telegram
   token skips that section.
2. Run it inside the backend image (same database and `SECRETS_KEK` as production):

   ```bash
   sudo bash -c 'set -a; . /etc/hermes-cloud/instance-setup.env; set +a
   docker compose --env-file /etc/hermes-cloud/backend.env -f /opt/hermes-cloud/deploy/compose.prod.yaml run --rm --no-deps      -v /opt/hermes-cloud/scripts:/app/scripts:ro      -e SETUP_INSTANCE_NAME -e SETUP_PROVIDER_BASE_URL -e SETUP_PROVIDER_MODEL -e SETUP_PROVIDER_API_KEY      -e SETUP_TELEGRAM_TOKEN -e SETUP_TELEGRAM_USER_IDS      backend node_modules/.bin/tsx scripts/setup-instance-integrations.ts'
   ```
3. Delete the file afterwards: `sudo shred -u /etc/hermes-cloud/instance-setup.env`.

It prints the instance id, the provider test result and the Telegram verification result (the bot sends one test message to
the first allowed user), never a secret. `SETUP_NO_RESTART=1` skips the restart.
