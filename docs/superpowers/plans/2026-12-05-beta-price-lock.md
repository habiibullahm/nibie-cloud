# Free Beta End Date and Beta Price Lock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (default) or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Announce a real end date for the free beta, and let anyone who pays before that date keep the beta price on every renewal, so the owner can later raise plan prices to the normal price without raising them for early customers.

**Architecture:** One optional setting `BETA_PRICE_UNTIL` (ISO 8601 with offset). A new nullable `Subscription.lockedPriceIdr` is set when a `NEW` or applied `PLAN_CHANGE` payment is activated before that date, and every renewal and plan-change quote reads `lockedPriceIdr ?? plan.monthlyPriceIdr`. The date is published on `GET /api/v1/public/beta-slots` (`betaPriceUntil`), which the landing page and dashboard already have a pattern for, and the locked price is shown on the subscription.

**Tech Stack:** Fastify, Prisma + PostgreSQL (migration), Zod config, Vitest integration tests; Next.js 16 dashboard and landing.

**Spec:** Roadmap item 4 in [2026-12-05-free-to-paid-roadmap.md](2026-12-05-free-to-paid-roadmap.md).

## Owner decisions (block Task 1 until answered)

1. **End date** (value of `BETA_PRICE_UNTIL`, Asia/Jakarta), for example `2027-01-31T23:59:59+07:00`.
2. **How long the lock lasts.** Default in this plan: while the subscription stays alive (`ACTIVE`, `GRACE`, `SUSPENDED`); a subscription that reaches `ENDED` loses it, and a new checkout pays the price of that day. If the owner wants a fixed term instead (for example 12 months), add `lockedPriceUntil` in Task 1; nothing else changes.
3. **What happens to free instances after the date.** Decided 2026-12-05: the free plan becomes a 14-day trial; see [2026-12-05-free-trial.md](2026-12-05-free-trial.md). This plan does not stop free instances itself.

## Global Constraints

- Branch `feat/beta-price-lock`, own worktree.
- Migration adds one nullable column, no backfill (`prisma/migrations/20261205400000_subscription_locked_price/migration.sql`). Prices are still never changed by a migration (`docs/architecture.md`, "Known gaps" 11).
- `BETA_PRICE_UNTIL` unset: behaviour is exactly as today (no lock is ever set, `endsAt: null`).
- Lock value: for `NEW`, the plan's `monthlyPriceIdr` at activation (not `payment.amountIdr`, which is Rp 10.000 in a first-month promo, see [2026-12-05-first-month-promo.md](2026-12-05-first-month-promo.md)); for an applied `PLAN_CHANGE`, the target plan's `monthlyPriceIdr` at activation when inside the window, else `null` (the customer leaves the beta price behind by changing plan after the date). `RENEWAL` never changes it.
- "Inside the window" means `activation time < BETA_PRICE_UNTIL` (payment time, not checkout time).
- Raising prices stays a manual SQL step after the date (Task 5); this plan changes no plan price.
- Customer copy in Indonesian through `t()` on the dashboard and in the landing dictionaries; no em or en dash.
- Update `docs/CURRENT_STATE.md` and `docs/setup.md` (new setting) before finishing.

## Review Focus

- **Payment started before the date and paid after it:** no lock (activation time decides); the SumoPod page may show the old amount, which is fine because the invoice amount is unchanged (integration test in Task 2).
- **Webhook replayed after the date for a payment activated before it:** idempotent through `PaymentEvent`; the lock set at first activation stays (integration test in Task 2).
- **Owner raises `Plan.monthlyPriceIdr` after the date:** renewal and auto-renew of a locked subscription still charge the locked price; an unlocked one pays the new price (integration test in Task 2).
- **Plan change from a locked plan:** the prorated quote uses the locked current price, so a beta customer is not charged the normal-price difference twice (unit test on the quote in Task 2).
- **`BETA_PRICE_UNTIL` malformed:** config refuses to start with a clear error, like the other settings (unit test in Task 1).

---

### Task 1: Setting and schema

**Files:**
- Modify: `src/config/env.ts` (near `FREE_BETA_SLOTS`, line ~118; exported config near line ~375)
- Modify: `prisma/schema.prisma:268-298` (`Subscription`)
- Create: `prisma/migrations/20261205400000_subscription_locked_price/migration.sql`
- Modify: `.env.example`, `deploy/backend.env.example`, `docs/setup.md`
- Test: `test/unit/config.test.ts`

**Interfaces:**
- Produces: `config.betaPriceUntil: Date | null` (env `BETA_PRICE_UNTIL`, `z.string().datetime({ offset: true })`, empty means unset).
- Produces: `Subscription.lockedPriceIdr Int?` with doc comment `/// Beta price kept on renewals; set when paid before BETA_PRICE_UNTIL.`

- [ ] **Step 1: Tests** in `config.test.ts`: unset → `null`; `"2027-01-31T23:59:59+07:00"` → that instant; `"31-01-2027"` → throws naming `BETA_PRICE_UNTIL`.
- [ ] **Step 2: Run** `pnpm vitest run test/unit/config.test.ts` → FAIL.
- [ ] **Step 3: Implement** the setting, the schema field, `pnpm prisma migrate dev --name subscription_locked_price --create-only`, rename the folder to the fixed name above, `pnpm prisma generate`.
- [ ] **Step 4: Run** `pnpm build && pnpm vitest run test/unit/config.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(billing): add BETA_PRICE_UNTIL and Subscription.lockedPriceIdr`

### Task 2: Lock on payment, use on renewal and plan change

**Files:**
- Create: `src/modules/billing/price-lock.ts`
- Modify: `src/modules/billing/billing-service.ts` (`activate` ~612-720; `renew` ~403; auto-renew ~776; plan-change quote ~331; `BillingService` deps receive `betaPriceUntil` from `src/main.ts`)
- Test: `test/unit/price-lock.test.ts`, `test/integration/billing-service.test.ts`, `test/integration/billing-plan-change.test.ts`

**Interfaces:**
- Produces: `effectivePriceIdr(sub: { lockedPriceIdr: number | null }, plan: { monthlyPriceIdr: number | null }): number | null`
- Produces: `lockFor(purpose: PaymentPurpose, activatedAt: Date, betaPriceUntil: Date | null, amounts: { planPriceIdr: number; targetPriceIdr: number | null }): { set: number | null } | 'keep'` (`'keep'` for `RENEWAL`; `{ set: null }` for an applied `PLAN_CHANGE` outside the window; `{ set: planPriceIdr }` for `NEW` inside; `'keep'` for `NEW` outside, since a new subscription starts at `null`).

- [ ] **Step 1: Unit tests** for both functions, one case per branch above, plus `effectivePriceIdr({ lockedPriceIdr: 25_000 }, { monthlyPriceIdr: 50_000 }) === 25_000` and `({ lockedPriceIdr: null }, { monthlyPriceIdr: 50_000 }) === 50_000`.
- [ ] **Step 2: Integration tests** in `billing-service.test.ts` with an injected clock and `betaPriceUntil`:
  - `locks the beta price when the first payment lands before the end date` → `lockedPriceIdr === 25_000`.
  - `does not lock when the payment lands after the end date, even if the checkout was earlier`.
  - `renews at the locked price after the plan price is raised` → set plan to 50 000 by Prisma, `renew` creates a `RENEWAL` payment of 25 000; same through the auto-renew path.
  - `a replayed webhook keeps the lock`.
  In `billing-plan-change.test.ts`: `the quote uses the locked current price` and `an applied plan change inside the window locks the target price; outside it clears the lock`.
- [ ] **Step 3: Run** `pnpm vitest run test/unit/price-lock.test.ts test/integration/billing-service.test.ts test/integration/billing-plan-change.test.ts` → FAIL.
- [ ] **Step 4: Implement**: `activate` applies `lockFor` inside its transaction; `renew`, auto-renew and the plan-change quote read `effectivePriceIdr`.
- [ ] **Step 5: Run** the same files plus `pnpm build` → PASS (or record "type-checked, not run" if Postgres is unreachable).
- [ ] **Step 6: Commit** `feat(billing): keep the beta price on renewals`

### Task 3: Publish the date and the locked price

**Files:**
- Modify: `src/http/public-routes.ts:93-99` (`beta-slots` answer gains `betaPriceUntil: string | null`)
- Modify: the subscription view (`SubscriptionView` in `src/modules/billing/billing-service.ts`) gains `lockedPriceIdr: number | null`
- Modify: `apps/docs/content/docs/api-reference/` rows for `beta-slots` and the subscription object; `apps/docs/content/docs/(panduan)/paket-dan-penagihan.mdx` (one paragraph on the lock)
- Test: `test/integration/public-routes.test.ts` (or the file that covers `beta-slots`), `test/integration/billing-api.test.ts`

- [ ] **Step 1: Tests**: `beta-slots` answers `betaPriceUntil: null` when unset and the ISO string when set; `GET /subscriptions` shows `lockedPriceIdr`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(api): publish the beta end date and the locked price`

### Task 4: Dashboard and landing copy

**Files:**
- Modify: `apps/web/src/lib/api/types.ts`, `client.ts`, `mock.ts` (subscription `lockedPriceIdr`; `betaSlots()` with `betaPriceUntil`, using the same public-endpoint pattern as `support-contact`)
- Modify: `apps/web/src/components/app/trial-banner.tsx` (from [2026-12-05-free-trial.md](2026-12-05-free-trial.md); add one line when `betaPriceUntil` is set: `t("Beta prices apply to payments before {date} and stay on every renewal.")`). The setting was renamed from `FREE_BETA_ENDS_AT` to `BETA_PRICE_UNTIL` in the 2026-12-05 review: the free plan now ends per instance (trial), so this date only closes the beta price window.
- Modify: `apps/landing/src/app/syarat-layanan/page.tsx:45` (today: beta price for the first `BETA_USERS` users; becomes: beta price for payments before the date, kept on renewals while the subscription is alive)
- Modify: `apps/web/src/app/(app)/instances/[id]/billing/page.tsx` (paid subscription: `t("Beta price locked: {price} per month")` when `lockedPriceIdr !== null`)
- Modify: `apps/landing/src/lib/use-beta-slots.ts`, `apps/landing/src/components/site/pricing.tsx` (under the plans: "Harga beta berlaku untuk pembayaran sebelum {tanggal}, dan tetap berlaku di setiap perpanjangan." when `betaPriceUntil` is known; nothing otherwise)
- Modify: `apps/web/src/lib/i18n-id.ts`
- Test: `apps/web/test/free-upsell.test.ts`, `apps/landing/test/site.test.ts` (or a new `pricing.test.ts`)

- [ ] **Step 1: Tests**: TrialBanner with `betaPriceUntil` shows the date (Asia/Jakarta, `id-ID` long format) and the beta price; without it, no line. Landing pricing with `betaPriceUntil` shows the sentence; without, nothing.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(web,landing): show the beta end date and the locked price`

### Task 5: Checks, state, owner runbook

- [ ] Root `pnpm build && pnpm test:unit`; `apps/web`, `apps/landing`: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`; `apps/docs`: `pnpm typecheck && pnpm lint`; `git diff --check`.
- [ ] `docs/CURRENT_STATE.md` dated section; `docs/setup.md` gets the setting and this owner runbook:
  1. Before deploy: set `BETA_PRICE_UNTIL` in the backend env; deploy backend (migration), then dashboard and landing.
  2. Send the announcement (templates in the private outreach note).
  3. After the date: raise prices by hand, `UPDATE hermes."Plan" SET "monthlyPriceIdr" = <normal> WHERE slug = '<slug>';` with the normal prices from `apps/landing/src/lib/plans.ts`, then update `betaPriceIdr` there and redeploy the landing page.
  4. Check one locked subscription's next renewal amount in the admin panel.
- [ ] Commit `docs: record the beta price lock`.
