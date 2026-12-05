# Pricing Ladder Plan (plain plans vs Kredit plans)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (default) or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the choice between a plain plan and its Kredit twin obvious, so no buyer feels they picked the "wrong" one.

**Problem:** Pro and Pro + Kredit AI have the same specs; the Kredit twin costs Rp 30.000 more and includes US$2 of credit after [2026-12-05-credit-and-free-disk.md](2026-12-05-credit-and-free-disk.md) (about Rp 37.200 at Rp 18.600 per US$; US$3 before it). Hosting and Hosting + Kredit AI have the same shape (Rp 25.000 more for US$1.5, and the same 10 GB disk once [2026-12-05-first-month-promo.md](2026-12-05-first-month-promo.md) Task 0 runs). For anyone who uses NibieRouter, the plain plan is never the better buy. The plain plans still make sense for one group: customers who bring their own provider key (BYOK) and never use NibieRouter credit.

**Spec:** Roadmap item 7 in [2026-12-05-free-to-paid-roadmap.md](2026-12-05-free-to-paid-roadmap.md).

## Owner decision (pick one before Task 1)

| Option | What changes | For | Against |
| --- | --- | --- | --- |
| **A. Drop plain Pro** | `Plan.active = false` for `pro`; landing removes it | Shortest ladder: Hosting, Hosting + Kredit, Pro + Kredit | BYOK users who need 2 CPU / 2 GB lose their option |
| **B. Reprice** | Example: Pro Rp 59.000, Pro + Kredit Rp 79.000 (premium Rp 20.000 for about Rp 37.200 credit) | Keeps every option | The Kredit twin is still the better buy for NibieRouter users; only the gap changes |
| **C. Label plain plans for BYOK (recommended)** | No price change. Plain plans say "Untuk kunci API sendiri (BYOK)", Kredit plans say "Termasuk kredit AI" | Honest, no SQL, keeps BYOK customers | Four cards stay on the page |

Before any option: **check the credit margin.** The US$ credit is router credit sold at NibieRouter's sell price; Nibie's own cost is the SumoPod cost of the tokens customers actually use. In the SumoRouter admin, compare `cost_*_price_nano` with the sell `*_price_nano` for the models free users pick most, and write the gross margin of each Kredit plan in the private note (not here).

## Global Constraints

- Option A or B prices change by hand with SQL on the control plane, never by a migration (`docs/setup.md`, "Plan prices and credit").
- Landing `apps/landing/src/lib/plans.ts` must match the production `Plan` rows (its own comment says so); no test files are added to `apps/landing` beyond updating `test/site.test.ts`.
- Dashboard strings through `t()` with `i18n-id.ts`; landing copy in `apps/landing/src/lib/plans.ts`; no em or en dash.
- Branch `feat/pricing-ladder`, own worktree.

## Review Focus

- **Option A with a live `pro` subscription:** deactivating a plan with a subscriber hides it from `/plans` but renewals still read the plan row; check `list_subscriptions` for `pro` first, and do not deactivate while one is `ACTIVE`, `GRACE` or `SUSPENDED`.
- **Option A on the Deploy page link `?plan=pro`:** an inactive plan id in the query must fall back to no selection, not crash (test in Task 1, option A only).
- **Plan change rules:** `canChangePlan` refuses downgrades by specs; Hosting + Kredit (10 GB) to Pro (20 GB) stays allowed; nothing in this plan changes specs.

---

### Task 1 (option C): Audience labels

**Files:**
- Modify: `apps/landing/src/lib/plans.ts` (add `audience: "byok" | "kredit"` to `Plan`; `hosting` and `pro` are `"byok"`)
- Modify: `apps/landing/src/components/site/pricing.tsx:51` (outline badge "Untuk kunci API sendiri" for `byok`, "Termasuk kredit AI" for `kredit`; the existing "Disarankan untuk mulai" stays on `hosting-kredit`)
- Modify: `apps/web/src/app/(app)/instances/[id]/billing/page.tsx:256-264` and `apps/web/src/app/(app)/deploy/deploy-form.tsx` plan cards: a priced plan with `includedCreditUsd === null` gets the line `t("Best when you use your own AI provider key.")`
- Modify: `apps/web/src/lib/i18n-id.ts`, `apps/landing/test/site.test.ts`
- Test: `apps/landing/test/site.test.ts` (every plan has an `audience`, `hosting` and `pro` are `byok`), `apps/web/test/upgrade-cards.test.ts` (from the upgrade-offers plan; add the BYOK line case)

- [ ] **Step 1: Tests** as above. **Step 2: Run** `pnpm test` in `apps/landing`, `pnpm vitest run test/upgrade-cards.test.ts` in `apps/web` → FAIL.
- [ ] **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(web,landing): label plain plans for own provider keys`

### Task 1 (option A instead): Deactivate plain Pro

- [ ] `list_subscriptions` shows no live `pro` subscription.
- [ ] SQL on the control plane: `UPDATE hermes."Plan" SET active = false WHERE slug = 'pro';`
- [ ] Remove `pro` from `apps/landing/src/lib/plans.ts` and its line in `apps/landing/test/site.test.ts:38`; update `apps/docs/content/docs/(panduan)/paket-dan-penagihan.mdx`.
- [ ] Dashboard test: Deploy form with `?plan=<inactive id>` renders with no plan selected.
- [ ] Commit `feat(landing): drop the plain Pro plan`.

### Task 1 (option B instead): Reprice

- [ ] SQL: `UPDATE hermes."Plan" SET "monthlyPriceIdr" = <price> WHERE slug = '<slug>';` per changed plan.
- [ ] Same numbers in `apps/landing/src/lib/plans.ts` (`betaPriceIdr`, `normalPriceIdr`) and `apps/landing/test/site.test.ts`.
- [ ] Commit `feat(landing): new Pro prices`.

### Task 2: Checks and state

- [ ] `apps/landing`: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`; `apps/web`: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`; `git diff --check`.
- [ ] Admin `list_plans` matches `apps/landing/src/lib/plans.ts` (price, specs, credit, active).
- [ ] `docs/CURRENT_STATE.md` dated section with the chosen option. Commit `docs: record the pricing ladder change`.
