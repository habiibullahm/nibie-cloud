# Kredit Plan Credit Cut and Free Plan Disk 3 GB Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (default) or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lower the monthly NibieRouter credit of Hosting + Kredit AI from US$2 to US$1.5 and of Pro + Kredit AI from US$3 to US$2, and raise the free plan's disk from 1 GB to 3 GB so free users stop getting Hermes's "Low disk space" chat message.

**Architecture:** Both are plan-row changes made by hand with SQL (prices, credit and specs are never set by a migration). Code changes are display only: fractional US$ amounts must render as "US$1,5" in Indonesian and "US$1.5" in English, and the copy that hard-codes "$2 atau $3" must follow the data. Existing free volumes grow through the existing quota path (`InstanceService.volumeQuotas` reads `Plan.storageMb`; the `hermes-volume-quota` host timer on `jkt-1` and the fleet quota inventory on remote nodes apply it; quotas only grow).

**Tech Stack:** PostgreSQL (Supabase production, schema `hermes`), Next.js 16 dashboard and landing, Fumadocs docs, Vitest.

**Spec:** Owner decision 2026-12-05 after the margin review:
- With credit fully used on models at NibieRouter's minimum markup (1.2x, `MARKUP` in `router-nibie`), the beta-price Kredit plans kept too little margin. The per-plan numbers are in the owner's private note, not in this public repository.
- Each new credit is still more than the plan's extra price would buy as separate AI credit (Rp 25.000 buys about US$1.34; Rp 30.000 buys about US$1.61, at Rp 18.600 per US$). So the Kredit plan stays the better deal.
- Free disk: Hermes warns in chat below 2 GiB free (`CURRENT_STATE.md`, 2026-11-17, "Storage 1 GB to 5 GB"), and `beta-starter` still has 1024 MB.

## Global Constraints

- Branch `chore/credit-and-free-disk`, own worktree, for the code and copy; the SQL runs on production only with the owner's go, after the code is deployed (so no page shows a stale amount for long).
- No live subscription may lose credit mid-period: check `list_subscriptions` first; if a Kredit subscription is `ACTIVE`, `GRACE` or `SUSPENDED`, stop and ask the owner (its next renewal would grant the new, lower credit).
- New values: `hosting-kredit` `includedCreditNano = 1500000000`; `pro-kredit` `includedCreditNano = 2000000000`; `beta-starter` `storageMb = 3072`.
- US$ amounts render through one helper per app, never string templates like `$${n}`. Indonesian uses a decimal comma.
- Copy that names credit amounts reads them from plan data (`PLANS` on the landing page, `Plan.includedCreditUsd` on the dashboard).
- No em or en dash in copy. Update `docs/CURRENT_STATE.md` and `docs/setup.md` ("Plan prices and credit" SQL examples).

## Review Focus

- **Fractional credit in every place that prints it:** the dashboard billing cards, Deploy form, FreeUpsell, admin Plan page, landing pricing card and FAQ/refund text must show "1,5" (id) or "1.5" (en), never "1.5" in Indonesian copy or "$1" from integer rounding (tests in Tasks 1 and 2).
- **Credit grant arithmetic:** `includedCreditNano` is a BigInt; 1 500 000 000 nano-USD must reach the router as exactly US$1.5 (existing `applyGrant` path; no code change, verified in Task 4 by one sandbox or test grant).
- **Free volume on the remote node (`jkt-2`):** its quota comes from the fleet quota inventory, not the `jkt-1` timer; confirm the larger quota there too (Task 4).
- **Node storage budget:** free caps go from 10 GB to 30 GB of scheduler budget on top of the paid caps (see the first-month promo plan, Task 0); check the budget before the SQL (Task 4).
- **Plan change rules:** `canChangePlan` compares specs only; credit changes do not affect which changes are allowed. Free to Hosting stays an upgrade (3 GB to 10 GB).

---

### Task 1: Dashboard shows fractional credit

**Files:**
- Modify: `apps/web/src/lib/format.ts` (add the helper)
- Modify: every caller that interpolates `includedCreditUsd` into copy: `apps/web/src/app/(app)/deploy/deploy-form.tsx`, `apps/web/src/app/(app)/instances/[id]/billing/page.tsx:263`, `apps/web/src/components/app/free-upsell.tsx:48`, `apps/web/src/app/(app)/admin/plan/plans-view.tsx`
- Test: `apps/web/test/format.test.ts` (create if absent, else extend), `apps/web/test/free-upsell.test.ts`

**Interfaces:**
- Produces: `formatUsdAmount(amount: number, lang: "en" | "id"): string` → `1.5, "id"` gives `"1,5"`; `1.5, "en"` gives `"1.5"`; `2, any` gives `"2"` (no trailing zeros, at most 2 decimals). Callers keep the `US$` prefix in the translated string (`"US${amount}"`).

- [ ] **Step 1: Tests:** the three helper cases; FreeUpsell with `includedCreditUsd: 1.5` contains `US$1.5 AI credit` (en) and `US$1,5 setiap bulan` (id).
- [ ] **Step 2: Run** `pnpm vitest run test/format.test.ts test/free-upsell.test.ts` → FAIL.
- [ ] **Step 3: Implement** the helper with `Intl.NumberFormat(lang === "id" ? "id-ID" : "en-US", { maximumFractionDigits: 2 })` and switch every caller.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `fix(web): show fractional AI credit amounts`

### Task 2: Landing and docs follow the data

**Files:**
- Modify: `apps/landing/src/lib/plans.ts:32,34` (`creditUsd: 1.5`, `creditUsd: 2`; add `formatUsd(n: number): string` with `id-ID` formatting next to `formatIdr`)
- Modify: `apps/landing/src/components/site/pricing.tsx:17` (build "Kredit $1,5 atau $2 diberikan ..." from the credited `PLANS`), `pricing.tsx:44` (use `formatUsd`)
- Modify: `apps/landing/src/app/kebijakan-refund/page.tsx:32` (same, from `PLANS`)
- Modify: `apps/landing/test/site.test.ts:33,39`
- Modify: `apps/docs/content/docs/(panduan)/index.mdx:51`, `paket-dan-penagihan.mdx:18-20`, `provider-ai.mdx:24` (US$1,5 and US$2)

- [ ] **Step 1: Tests** in `site.test.ts`: `hosting-kredit` has `creditUsd: 1.5`, `pro-kredit` `creditUsd: 2`; `formatUsd(1.5) === "1,5"`; the built pricing HTML (or the component's string helper) contains `$1,5 atau $2`.
- [ ] **Step 2: Run** `pnpm test` in `apps/landing` → FAIL.
- [ ] **Step 3: Implement.** Docs edits by hand.
- [ ] **Step 4: Run** `pnpm typecheck && pnpm lint && pnpm test && pnpm build` in `apps/landing`; `pnpm typecheck && pnpm lint` in `apps/docs` → PASS.
- [ ] **Step 5: Commit** `feat(landing,docs): Kredit plans with US$1,5 and US$2 credit`

### Task 3: Checks and state

- [ ] `apps/web`: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`; `git diff --check`.
- [ ] `docs/CURRENT_STATE.md` dated section (what changed, checks, SQL not yet run); `docs/setup.md` SQL examples updated to the new credit values.
- [ ] Commit `docs: record the credit cut and free disk change`.

### Task 4: Production change (owner go needed)

- [ ] Deploy the dashboard, landing and docs from the merged branch.
- [ ] Admin `list_subscriptions`: no live Kredit subscription (else stop, see Global Constraints).
- [ ] Node storage budget: read `storageMb` for `jkt-1` and `jkt-2` in the host-private fleet file; caps after the change must fit or the owner accepts raising the budget.
- [ ] SQL on Supabase:

```sql
UPDATE hermes."Plan" SET "includedCreditNano" = 1500000000 WHERE slug = 'hosting-kredit';
UPDATE hermes."Plan" SET "includedCreditNano" = 2000000000 WHERE slug = 'pro-kredit';
UPDATE hermes."Plan" SET "storageMb" = 3072 WHERE slug = 'beta-starter';
```

- [ ] Admin `list_plans` shows `includedCreditUsd` 1.5 and 2 and `storageMb` 3072.
- [ ] Within 15 minutes: on `jkt-1`, `xfs_quota -x -c 'report -p' <volume mount>` shows 3 GB limits for free instances; on `jkt-2`, the same for its free instances (fleet inventory). Record both in `CURRENT_STATE.md`.
- [ ] One free instance owner (or a test instance) no longer receives "Low disk space" after the next Hermes disk check.
