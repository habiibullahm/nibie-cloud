# First Month Rp 10.000 Promo (and Hosting disk 10 GB) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (default) or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A tenant's first paid hosting month costs Rp 10.000 on the plans the owner marks, then the normal monthly price; and the Hosting plan gets 10 GB disk instead of 5 GB.

**Architecture:** A nullable `Plan.firstMonthPriceIdr` (set by SQL, like every price) is the promo price. `checkout` and `upgrade` decide the amount inside their existing per-tenant advisory lock: the promo price when the tenant has never paid a hosting invoice, else `monthlyPriceIdr`. The payment row records `firstMonth = true`. Renewals, auto-renew and plan-change quotes keep reading the plan's monthly price, so month 2 is the normal price with no extra code. `GET /plans` tells each signed-in tenant whether the promo applies to them.

**Tech Stack:** Fastify, Prisma + PostgreSQL (one migration), Vitest integration tests; Next.js 16 dashboard; static landing.

**Spec:** Owner decision 2026-12-05: "First month Rp 10.000", and Hosting disk to 10 GB. Context: Rp 10.000 is below the cost of one hosting slot (per-tenant cost worked out in the owner's private note), so the promo is a one-time acquisition cost per customer, bounded by plan stock.

## Owner decisions (defaults used unless changed)

1. **Which plans:** default `hosting` only (`firstMonthPriceIdr = 10000`). Kredit plans stay at full price so the promo never gives away AI credit.
2. **Who:** a tenant with no `PAID` hosting `Payment` ever (any purpose). Wallet top-ups and AI credit do not count. A free-to-paid upgrade is eligible.
3. **End:** the promo runs until the owner sets the column back to `NULL`; plan stock (`Plan.stockLimit`) caps the cost.

## Global Constraints

- Branch `feat/first-month-promo`, own worktree.
- Migration `prisma/migrations/20261205200000_first_month_promo/migration.sql`: `Plan.firstMonthPriceIdr INTEGER NULL` with `CHECK ("firstMonthPriceIdr" IS NULL OR "firstMonthPriceIdr" >= 1000)` (SumoPod minimum, `SUMOPOD_MIN_AMOUNT_IDR`), and `Payment.firstMonth BOOLEAN NOT NULL DEFAULT false`. No price values in the migration.
- The promo amount is decided only on the server, inside the per-tenant advisory lock already taken in `checkout` (`billing-service.ts:181`) and `upgrade` (`:227`). The client never sends a price.
- `replay` of the same `Idempotency-Key` returns the original payment and amount, never a recomputed one.
- `RENEWAL` and `PLAN_CHANGE` never use the promo price.
- Interaction with [2026-12-05-beta-price-lock.md](2026-12-05-beta-price-lock.md): the beta lock stores the plan's `monthlyPriceIdr` at activation, not `payment.amountIdr` (that plan is updated to say so), so a promo month never locks Rp 10.000.
- Copy: "Bulan pertama Rp 10.000, lalu Rp 25.000 per bulan" pattern, amounts from data. Terms page states the rule (first paid month per account, normal price after). No em or en dash.
- Update `docs/CURRENT_STATE.md` and `docs/setup.md` ("Plan prices and credit": the new column and its SQL).

## Review Focus

- **Two checkouts at once from one tenant:** both run under the same advisory lock; the second sees the first's `PENDING` promo payment and gets the normal price, unless the first was expired by the new checkout (then the new one is the promo). Integration test in Task 2.
- **Promo invoice paid after it expired, while a later normal invoice was also paid:** the "paid after expiry" path still honours it; the tenant got the promo once. No second promo is possible because eligibility looks at `PAID` rows. Integration test in Task 2.
- **Tenant who paid before, cancelled, came back:** not eligible (any past `PAID` hosting payment). Integration test in Task 2.
- **Plan change during the promo month:** the quote uses the plan's monthly price, so going Hosting to Hosting + Kredit charges the prorated monthly difference, not "from Rp 10.000". Accepted; the leak is at most one month's difference. Unit test pins the quote input in Task 2.
- **Plan stock runs out:** `hosting` stock was 3 on 2026-12-05. With the trial funnel and this promo, the plan sells out fast and checkout answers `409 plan_sold_out`. Before go-live, set stock from the node budget check in Task 0 (admin `set_plan_stock`, audited); Task 4 has the step.
- **Owner sets the promo on a plan with credit:** credit is still granted in full on the first payment. Task 1's setup doc warns; no code guard.

---

### Task 0: Hosting disk 5 GB to 10 GB (ops and copy, no code)

**Files:**
- Modify: `apps/landing/src/lib/plans.ts:31` (`storageGb: 10` for `hosting`; update the line-28 comment with the date)
- Modify: `apps/landing/test/site.test.ts` (Hosting expectation)
- Modify: `apps/docs/content/docs/(panduan)/paket-dan-penagihan.mdx`

- [ ] **Capacity check on the control plane first.** In the host-private fleet file (`HERMES_RUNTIME_FLEET_FILE`), read `jkt-1`'s `storageMb` budget. `NodeScheduler` counts plan caps (not real use) of live instances, open checkouts and invites against it. With 10 GB Hosting, the worst case of current stock on `jkt-1` is: free 10 x 1 GB, Hosting 3 x 10 GB, Hosting + Kredit 6 x 10 GB, Pro 2 x 20 GB, Pro + Kredit 2 x 20 GB = 180 GB of caps. If the budget is lower, sales fail with a capacity error before payment once the node fills: raise the budget (the XFS volume image is 100 GB and real use is about 2 GB today, so overcommit is fine for now) or lower stock. Write the decision in the private note.
- [ ] SQL: `UPDATE hermes."Plan" SET "storageMb" = 10240 WHERE slug = 'hosting';` Existing Hosting volumes (none today) get the larger quota from the `hermes-volume-quota` host timer; quotas only grow.
- [ ] Landing and docs files above; `pnpm typecheck && pnpm lint && pnpm test && pnpm build` in `apps/landing`.
- [ ] Note for the owner: Hosting and Hosting + Kredit now have the same disk; the Kredit plan is then only "plus AI credit", which matches the audience labels in [2026-12-05-pricing-ladder.md](2026-12-05-pricing-ladder.md) option C.
- [ ] Commit `feat(landing): Hosting plan with 10 GB disk`.

### Task 1: Schema and eligibility

**Files:**
- Modify: `prisma/schema.prisma` (`Plan`, `Payment`)
- Create: `prisma/migrations/20261205200000_first_month_promo/migration.sql`
- Create: `src/modules/billing/first-month.ts`
- Test: `test/unit/first-month.test.ts`, `test/integration/first-month.test.ts`

**Interfaces:**
- Produces: `firstMonthEligible(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean>` (no `Payment` with `status: 'PAID'` on any subscription of the tenant, and no unexpired `PENDING` payment with `firstMonth: true`).
- Produces: `priceFor(plan: { monthlyPriceIdr: number; firstMonthPriceIdr: number | null }, eligible: boolean): { amountIdr: number; firstMonth: boolean }` (promo only when eligible, the column is set, and it is lower than the monthly price).

- [ ] **Step 1: Tests.** Unit: `priceFor` for set / unset / not eligible / promo not lower than monthly (falls back to monthly). Integration: eligible with no payments; not eligible after one `PAID` `NEW`; not eligible after one `PAID` `RENEWAL` only; eligible again after a promo `PENDING` payment expired; a wallet top-up does not change eligibility.
- [ ] **Step 2: Run** `pnpm vitest run test/unit/first-month.test.ts test/integration/first-month.test.ts` → FAIL.
- [ ] **Step 3: Implement** schema, migration (`--create-only`, fixed folder name), `pnpm prisma generate`, the two functions.
- [ ] **Step 4: Run** → PASS; `pnpm build`.
- [ ] **Step 5: Commit** `feat(billing): first month promo price and eligibility`

### Task 2: Use it in checkout and upgrade

**Files:**
- Modify: `src/modules/billing/billing-service.ts` (`checkout` 170-209, `upgrade` 216+, `replay`, `newPayment` 948 takes `firstMonth`)
- Test: `test/integration/billing-service.test.ts`, `test/integration/billing-upgrade.test.ts`, `test/integration/billing-plan-change.test.ts`

- [ ] **Step 1: Tests:**
  - `the first checkout of a new tenant costs the promo price` → `NEW` payment `amountIdr 10_000`, `firstMonth true`; SumoPod mock receives 10 000.
  - `the renewal after a promo month costs the monthly price` → `RENEWAL` 25 000.
  - `a second checkout while the first promo invoice is open costs the monthly price`.
  - `replaying the same Idempotency-Key returns the promo payment unchanged`.
  - `a free-to-paid upgrade of a never-paid tenant gets the promo`.
  - `a returning tenant (past PAID payment) pays the monthly price`.
  - `paid after expiry: an expired promo invoice paid late is honoured and no second promo is issued`.
  - `plan change during the promo month quotes from the monthly price`.
- [ ] **Step 2: Run** those files → FAIL.
- [ ] **Step 3: Implement**: move the amount decision after the advisory lock (`priceFor(plan, await firstMonthEligible(tx, tenantId))`); the SumoPod invoice uses the payment row's amount.
- [ ] **Step 4: Run** → PASS (or "type-checked, not run" if Postgres is unreachable).
- [ ] **Step 5: Commit** `feat(billing): charge the first month promo on checkout and upgrade`

### Task 3: Show it

**Files:**
- Modify: `src/http/customer-routes.ts:84-110` (`GET /plans`: each priced plan gains `firstMonthPriceIdr: number | null`, `null` when the plan has none or the tenant is not eligible)
- Modify: `apps/web/src/lib/api/types.ts`, `mock.ts`; `apps/web/src/app/(app)/deploy/deploy-form.tsx` (plan card and Summary: `t("First month {promo}, then {price} per month")`); `apps/web/src/app/(app)/instances/[id]/billing/page.tsx:256-286` (upgrade cards and the pay button amount); `apps/web/src/lib/i18n-id.ts`
- Modify: `apps/landing/src/lib/plans.ts` (`firstMonthPriceIdr?: number` on `hosting`), `apps/landing/src/components/site/pricing.tsx`, `apps/landing/src/app/syarat-layanan/page.tsx` (promo rule)
- Modify: `apps/docs/content/docs/(panduan)/paket-dan-penagihan.mdx`, API reference row for `GET /plans`
- Test: `test/integration/customer-routes.test.ts` (or the `/plans` test file), `apps/web/test/upgrade-cards.test.ts`, `apps/web/test/mock-api.test.ts`, `apps/landing/test/site.test.ts`

- [ ] **Step 1: Tests**: `/plans` shows 10 000 for an eligible tenant and `null` after a paid payment; dashboard cards show both amounts and the pay confirmation uses 10 000; landing Hosting card shows "Bulan pertama Rp 10.000".
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(web,landing): show the first month price`

### Task 4: Checks, state, go-live

- [ ] Root `pnpm build && pnpm test:unit`; `apps/web`, `apps/landing`: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`; `apps/docs`: `pnpm typecheck && pnpm lint`; `git diff --check`.
- [ ] `docs/CURRENT_STATE.md` dated section; `docs/setup.md` gets the column and the go-live SQL.
- [ ] Stock: raise `hosting` stock to what the Task 0 budget check allows (admin Plan page or `set_plan_stock`, with a reason).
- [ ] Go-live (owner, after deploy): `UPDATE hermes."Plan" SET "firstMonthPriceIdr" = 10000 WHERE slug = 'hosting';` Stop: same with `NULL`.
- [ ] First real promo payment: check the invoice (Rp 10.000, `HOSTING_NEW`), the instance, and the next renewal amount in the admin panel.
- [ ] Commit `docs: record the first month promo`.
