# Runbook: Free-first acquisition switch (`HIDE_PRO_PLANS`)

Operator runbook for the reversible Free-first switch in PR #174 (merged and activated 2026-12-19; see Activation record below). The backend
switch is authoritative; the landing and dashboard build variables control display only. No migration, plan deletion,
price change, quota change or customer-data change is part of this switch.

| Layer | Setting | Default | Effect when `true` |
| --- | --- | --- | --- |
| Backend (`/etc/hermes-cloud/backend.env`) | `HIDE_PRO_PLANS` | `false` | Customer `GET /api/v1/plans` omits Pro (`pro`, `pro-kredit`) for accounts without a live Pro instance; `POST /subscriptions/checkout`, `upgrade` and `changePlan` answer `409 plan_not_for_sale`; trial offers skip Pro. Existing Pro subscriptions, renewals, invoices, payment callbacks, wallet auto-renew, provider keys and entitlements keep working. |
| Landing Worker `nibie-cloud-landing` (Workers Builds variable, build time) | `NEXT_PUBLIC_HIDE_PRO_PLANS` | unset/`false` | Public pricing/FAQ/legal pages hide Pro and show Starter Free first. Needs a rebuild. |
| Dashboard Worker `nibie-cloud-web` (Workers Builds variable, build time) | `NEXT_PUBLIC_HIDE_PRO_PLANS` | unset/`false` | Deploy plan selection and `?package=` onboarding preselection omit Pro (the backend `/plans` filter already omits them for new customers). Needs a rebuild. |

Docs (`nibie-cloud-docs`) copy is static and is updated by the PR merge, not by the flag.

## Before activation

1. Confirm founder approval, the PR is merged to `main`, and push CI is green on the merge commit (backend, web,
   landing, docs, E2E T0).
2. Note the current backend image tag and save a copy of `/etc/hermes-cloud/backend.env` (mode 600):
   `sudo cp /etc/hermes-cloud/backend.env /etc/hermes-cloud/backend.env.bak-freefirst-$(date -u +%Y%m%dT%H%M%SZ)`.
3. Confirm the production baseline is unchanged: `GET /healthz` is 200, `GET /api/v1/public/beta-slots` reports the
   current headroom, and no migration is pending (`deploy.sh` logs `No pending migrations to apply.`).

## Co-ordinated activation (recommended order: backend first)

Do not leave the dashboard/landing build flag on while the backend flag is still off for long: the UI would hide Pro
but the API would still accept Pro purchases. Backend first means the API enforces the restriction while old static
builds are briefly still showing Pro cards; those clicks fail with `409 plan_not_for_sale` and free onboarding is
unaffected. Production on 2026-12-19 also quoted zero free/paid capacity (`totalLoad` 33/33), so the server rejects new
paid checkouts with capacity errors independently during that window.

1. **Backend.** Add `HIDE_PRO_PLANS=true` to `/etc/hermes-cloud/backend.env` (editor, no quotes in the value), then
   recreate the backend (env changes are not picked up by `restart`):
   ```bash
   sudo docker compose --env-file /etc/hermes-cloud/backend.env \
     -f /opt/hermes-cloud/deploy/compose.prod.yaml up -d --force-recreate backend
   ```
   If the merge's normal `hermes-pull-deploy` deploy has not run yet, wait for it first so the image contains the flag.
2. **Backend verification (read-only).** Check `GET /healthz` 200 and `GET /api/v1/public/beta-slots` remains the
   expected quote. In the admin panel (`aal2`) **Pengaturan** shows `Paket Pro: Disembunyikan dari pembelian baru` and
   `GET /api/v1/admin/system` reports `settings.billing.hideProPlans=true`. The admin **Ringkasan** funnel counters
   remain visible. Do **not** create a paid purchase against production to test the gate; the gate is covered by the
   deterministic local/integration test `test/integration/free-first.test.ts` (direct API bypass refused with
   `plan_not_for_sale`, existing Pro renewal/webhook preserved, rollback reopens Pro).
3. **Cloudflare Workers Builds.** Set build variable `NEXT_PUBLIC_HIDE_PRO_PLANS=true` on both Workers
   `nibie-cloud-landing` and `nibie-cloud-web`, then trigger a retry build (the variable is inlined at build time).
   Keep existing variables unchanged: `NEXT_PUBLIC_API_URL=https://api.cloud.nibie.app`,
   `NEXT_PUBLIC_FREE_TRIAL_DAYS=14` (landing), `NEXT_PUBLIC_HERMES_API_MODE=customer` and the Supabase variables
   (dashboard). Docs deploy automatically from `main`; no build flag is needed.
4. **Frontend verification.**
   - `https://cloud.nibie.app/harga`: Starter Free card is first; no headings for `Pro` or `Pro + Kredit AI`; the
     primary free CTA is `Mulai gratis` when `/api/v1/public/beta-slots` reports remaining > 0, or `Masuk daftar tunggu`
     when it reports 0. With the production quote `{"total":0,"remaining":0}`, the page shows the `#daftar-tunggu`
     form; pricing/FAQ copy says capacity must be available and does not promise immediate deployment.
   - `https://cloud.nibie.app/dashboard/deploy`: for a new customer only Starter Free, Hosting and Hosting + Kredit AI
     appear (Pro absent); Starter Free is preselected and the CTA is `Get Started for Free` / `Mulai gratis`. When
     capacity is full the Starter Free row is disabled and the waitlist link appears.
   - Existing paid customer: `GET /api/v1/plans?instanceId=<id>` still includes their current plan for billing display;
     a Pro tenant (none in production on 2026-12-19) sees it as `sold_out` and can still renew/pay.
   - Mobile 390/412 px and desktop: no horizontal overflow and no console errors (covered locally by T0 and browser
     checks in `docs/verification/free-first/`).

## Mismatch behaviour (during staged rollout or rollback)

| Backend `HIDE_PRO_PLANS` | Frontend `NEXT_PUBLIC_HIDE_PRO_PLANS` | Result |
| --- | --- | --- |
| `true` | `false` | **Safe restriction window.** Old landing may still show Pro; dashboard `/plans` from the API omits Pro. Direct checkout/upgrade/change-plan for Pro is refused `409 plan_not_for_sale`; Starter Free provisioning/waitlist works. Complete the frontend rebuild promptly to remove the stale Pro cards. |
| `false` | `true` | **Display-only window.** UI hides Pro, but the backend still accepts new Pro purchases/upgrades. Use only briefly when rolling back the backend, or accept that server policy is open until backend flips to `true`. Never treat frontend hiding as enforcement. |
| `true` | `true` | Intended hidden state. |
| `false` | `false` | Rolled back / Pro visible and purchasable. |

## Verification commands (local/staging, not production mutations)

```bash
pnpm build                                   # backend type-check
pnpm vitest run test/unit/plan-visibility.test.ts test/unit/config.test.ts
pnpm test:billing:local free-first customer-api billing-api billing-upgrade billing-plan-change waitlist revenue-capacity-waitlist
( cd apps/landing && pnpm test && NEXT_PUBLIC_HIDE_PRO_PLANS=true pnpm build )
( cd apps/web && pnpm test && NEXT_PUBLIC_HIDE_PRO_PLANS=true pnpm build )
( cd e2e && NEXT_PUBLIC_HIDE_PRO_PLANS=true pnpm build:t0 && NEXT_PUBLIC_HIDE_PRO_PLANS=true pnpm test:t0 )
```

The integration suite expects temporary PostgreSQL (the `test:billing:local` script runs one in Docker) and is
destructive only to its own temporary database. For a flag-off build check, run the landing build/tests with
`NEXT_PUBLIC_HIDE_PRO_PLANS=false` (or unset) and confirm `Pro` cards return.

## Rollback

1. **Backend first (reopens the API):** set `HIDE_PRO_PLANS=false` (or remove the line) in
   `/etc/hermes-cloud/backend.env` and recreate backend with the same `docker compose ... up -d --force-recreate
   backend` command. Verify `GET /api/v1/admin/system` reports `settings.billing.hideProPlans=false`; new `GET
   /api/v1/plans` includes `pro`/`pro-kredit`; direct checkout/upgrade/change-plan is allowed again on local/staging
   verification (do not purchase in production unless authorized).
2. **Frontend:** set `NEXT_PUBLIC_HIDE_PRO_PLANS=false` (or remove it) on `nibie-cloud-landing` and `nibie-cloud-web`
   and trigger rebuilds. Verify `/harga` shows all four paid cards and dashboard deploy lists Pro again.
3. **No data rollback needed:** no migration, plan row, subscription, payment, quota or capacity was changed. Existing
   Pro subscriptions and payments were never blocked. The landing/docs copy edits are static; revert the merge commit
   if the old wording must return.

## Activation record — 2026-12-19

- **Approval / merge.** Founder approval granted; PR #174 head `4fb91ba` merged to `main` as `da2b3e2` at
  2026-12-19T16:10:24Z. Main push CI run `50509290405` and e2e run `50509290320` (T0 + T1 pass; T2 skipped) succeeded.
- **Backend.** Host pull deploy log `/var/log/hermes-deploy/20261219T161348Z-da2b3e2.log`: `40 migrations found`,
  `No pending migrations to apply.`, `OK: backend da2b3e2 is ready (previous tag was 259eb82, kept on disk for a manual
  rollback)`. Health was verified before flags: `/healthz` 200, `/readyz` 200, `/api/v1/public/beta-slots`
  `{"total":0,"remaining":0}`. Backup `/etc/hermes-cloud/backend.env.bak-freefirst-20261219T161440Z` (mode 600, no
  `HIDE_PRO_PLANS` line). Added `HIDE_PRO_PLANS=true`; recreated backend with compose prod + fleet overlay at
  16:14:49Z. Effective container env confirmed `BACKEND_TAG=da2b3e2`, `HIDE_PRO_PLANS=true`; `MAX_TOTAL_INSTANCES=33`,
  `MAX_INSTANCES_PER_TENANT=1`, `HERMES_IMAGE`, `HERMES_RUNTIME=runsc` unchanged; health/readyz 200.
- **Cloudflare Workers Builds.** Set `NEXT_PUBLIC_HIDE_PRO_PLANS=true` (`is_secret:false`) on both Workers while
  preserving every existing variable (including secret `NODE_AUTH_TOKEN` on landing). Landing build
  `97a6a481-8d4d-47be-956c-0e8e2f3293bf` succeeded (16:50:28Z; version `8f776622-dddf-4738-b80b-f7a94560f4b9`);
  web build `6c26f04a-4544-4628-b26b-15cc99ddba8c` succeeded (16:50:48Z; version
  `e52e0369-b0d2-4b57-8330-c87cd1a514eb`); both build trigger metadata had the flag `true`.
- **Live checks.** `https://cloud.nibie.app/harga` and `/` show Starter Free first, no Pro/Pro + Kredit AI, capacity
  caveat, CTA `Masuk daftar tunggu` → `/#daftar-tunggu`, and the `#daftar-tunggu` form on home (desktop 1440 and
  mobile 390, no horizontal overflow); `/dashboard/register?package=Pro` does not preselect Pro while
  `?package=Hosting` does; `/dashboard/sign-in` 200; landing/legal pages 200; `/docs/quickstart` 200; production
  read-only smoke 3 passed / 1 skipped (smoke account not configured). Evidence:
  `docs/verification/free-first/prod-browser-checks.json` and `prod-landing-*.png`.
- **No data/capacity mutation.** Read-only Prisma snapshot before activation (16:14Z) and after (16:59Z) identical:
  195 tenants/users, 46 `freeTrialUsedAt`, instances ACTIVE 30 / STOPPED 12 / DELETED 19, subscriptions
  PENDING_PAYMENT 1 / ACTIVE 1 / ENDED 4, payments PAID:NEW 2 / PAID:RENEWAL 1 / EXPIRED:NEW 4 / EXPIRED:RENEWAL 1,
  waitlist 0; plan prices/stock unchanged; 42 tenant containers on unchanged image `276d44685c65` (30 running /
  12 exited). No migration, price, stock, quota, capacity or customer data mutation was caused by activation.
- **Rollback validation (non-disruptive).** Backup env and previous image `hermes-cloud-backend:259eb82` verified present;
  Cloudflare variable update path verified via API PATCH/GET; local `pnpm test:billing:local free-first` 3/3 passed
  (including flag-off rollback reopening Pro listing/checkout) and flag-off landing build still renders Pro cards.
  Production was not flipped off for a disruptive drill.
