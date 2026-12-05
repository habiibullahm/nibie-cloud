# Upgrade Offers Implementation Plan (AI credit first, Kredit math)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (default) or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give free users a small first purchase (AI credit from the wallet minimum) and make Hosting + Kredit AI the obvious plan by showing what its credit is worth in Rupiah.

**Architecture:** Dashboard only (`apps/web`). The credit value is computed in the browser from `Plan.includedCreditUsd` and the AI credit rate the dashboard already loads (`useAiAccount().data.rate.idrPerUsd`, `GET /ai`). The AI credit offer uses the server's own minimum (`ai.buy.minIdr`, `BUY_MIN_IDR` = 10 000 in `src/modules/nibierouter/ai-account.ts:21`) and appears only when the wallet is on (`useWallet().data !== null`) and buying is possible (`ai.buy !== null`). No backend change.

**Tech Stack:** Next.js 16, React 19, shadcn/ui, Vitest with `renderToStaticMarkup`.

**Spec:** Roadmap items 2 and 3 in [2026-12-05-free-to-paid-roadmap.md](2026-12-05-free-to-paid-roadmap.md).

## Global Constraints

- Branch `feat/upgrade-offers`, own worktree, based on `feat/model-picker-upsell` once that is merged (it creates `upsellPlan` and `ModelUpsell`). If it is not merged yet, Task 1 creates `upsellPlan` with the exact signature and tests from that plan's Task 3, and the later merge keeps one copy.
- No hard-coded prices, credits, rates or minimums in components: plan fields, `ai.rate.idrPerUsd`, `ai.buy.minIdr`.
- When the rate is `null`, the math line is not shown (never a guessed rate).
- Rupiah through `formatPriceIdr(amount, lang)` (`@/lib/format`), rounded to whole rupiah. US$ credit through `formatUsdAmount(amount, lang)` from [2026-12-05-credit-and-free-disk.md](2026-12-05-credit-and-free-disk.md) Task 1 (credit becomes US$1,5); merge that branch first or create the helper here with the same signature and tests.
- Test fixtures keep `includedCreditUsd: 2` and an 18.600 rate, so the expected `37.200` / `12.800` are fixture values, not the production plan.
- Badge text "Recommended to start" (Indonesian "Disarankan untuk mulai", same words as the landing badge in `apps/landing/src/components/site/pricing.tsx:51`), `<Badge variant="outline">`.
- AI credit copy promises usage only for fast (flash) models, never "every model": with the 2026-12-05 catalogue, Rp 10 000 covers hundreds of short agent turns on flash models and only a few dozen on the most expensive ones.
- All strings through `t()` with Indonesian entries in `apps/web/src/lib/i18n-id.ts`; no em or en dash.
- Landing page unchanged: it is a static export and cannot know the live rate.

## Review Focus

- **Rate missing (`rate.idrPerUsd === null`) or `/ai` unavailable (`useAiAccount().data === null`):** the plan cards show as today, without the math line and without a broken "Rp NaN" (test in Task 1).
- **Credit worth more than the price** (rate jump or price cut): `hostingShareIdr` returns `null` and only the credit value is shown, never a negative hosting price (test in Task 1).
- **Wallet off or `ai.buy === null`:** no AI credit offer anywhere; FreeUpsell keeps the plan offer only (test in Task 2).
- **Kredit plan sold out but wallet on:** FreeUpsell still renders, with the AI credit offer only (today it renders nothing) (test in Task 2).
- **A tenant that already has AI balance:** paid models are already unlocked, so the AI credit offer is not shown on FreeUpsell (`ai.balanceUsd > 0`) (test in Task 2).

---

### Task 1: Credit value and recommended plan

**Files:**
- Create: `apps/web/src/lib/credit-value.ts`
- Modify: `apps/web/src/app/(app)/instances/[id]/billing/page.tsx:247-291` (upgrade cards)
- Modify: `apps/web/src/app/(app)/deploy/deploy-form.tsx:199-235` (plan option cards)
- Modify: `apps/web/src/lib/i18n-id.ts`
- Test: `apps/web/test/credit-value.test.ts`, `apps/web/test/upgrade-cards.test.ts` (render the billing card list piece; extract it to `apps/web/src/app/(app)/instances/[id]/billing/upgrade-card.tsx` if the page is not renderable in isolation)

**Interfaces:**
- Consumes: `upsellPlan(plans: Plan[] | undefined): Plan | null` (model-picker plan, Task 3).
- Produces: `creditValueIdr(creditUsd: number | null, idrPerUsd: number | null): number | null` (`Math.round(creditUsd * idrPerUsd)`; `null` when either is null or `creditUsd <= 0`).
- Produces: `hostingShareIdr(priceIdr: number | null, creditIdr: number | null): number | null` (`priceIdr - creditIdr` when both set and the result is > 0, else `null`).
- Produces: `UpgradeCard({ plan, recommended, creditIdr, ... })` if extracted.

- [ ] **Step 1: Tests**

```ts
expect(creditValueIdr(2, 18_600)).toBe(37_200)
expect(creditValueIdr(2, null)).toBeNull()
expect(creditValueIdr(null, 18_600)).toBeNull()
expect(hostingShareIdr(50_000, 37_200)).toBe(12_800)
expect(hostingShareIdr(25_000, 37_200)).toBeNull()
expect(hostingShareIdr(50_000, null)).toBeNull()
```

`upgrade-cards.test.ts`: the `hosting-kredit` card contains `Recommended to start`, `37.200` and `12.800`; the `hosting` card contains neither; with `creditIdr: null` the Kredit card has the badge but no `Rp` math line.

- [ ] **Step 2: Run** `pnpm vitest run test/credit-value.test.ts test/upgrade-cards.test.ts` → FAIL.
- [ ] **Step 3: Implement** the helpers and the card line `t("US${credit} AI credit is worth about {creditIdr}, so hosting costs about {hostingIdr}.")` (when `hostingShareIdr` is null: `t("US${credit} AI credit is worth about {creditIdr}.")`). The badge goes on `upsellPlan(plans)`. Same badge and line on the Deploy plan option card for that plan.
- [ ] **Step 4: Run** the two files → PASS.
- [ ] **Step 5: Commit** `feat(web): recommend the Kredit plan and show its credit value`

### Task 2: AI credit as the first purchase

**Files:**
- Modify: `apps/web/src/components/app/free-upsell.tsx`
- Modify: `apps/web/src/app/(app)/instances/[id]/page.tsx:23,41` (pass the new props)
- Modify: `apps/web/src/app/(app)/billing/ai-credit-card.tsx:46` (`<Card id="ai-credit">`)
- Modify: `apps/web/src/components/app/model-upsell.tsx` (from the model-picker plan: its "Buy AI credit" link becomes `/billing#ai-credit`)
- Modify: `apps/web/src/lib/i18n-id.ts`
- Test: `apps/web/test/free-upsell.test.ts`

**Interfaces:**
- Produces: `FreeUpsell` props become `{ instanceId; planId; plans?: Plan[]; credit?: { minIdr: number } | null; className? }`. The page passes `credit = wallet && ai?.buy && !(ai.balanceUsd > 0) ? { minIdr: ai.buy.minIdr } : null` (`balanceUsd`, because `balanceIdr` is null when no rate is known).
- Render rule: nothing on a paid instance; otherwise the plan offer when `upsellPlan(plans)` is set, the credit offer when `credit` is set, nothing when neither.
- Credit offer copy: title unchanged; line `t("Or start small: buy AI credit from {min} with your wallet. That covers hundreds of messages on fast models, and paid models unlock while you have AI balance.", { min })`; outline button `t("Buy AI credit")` → `/billing#ai-credit`.

- [ ] **Step 1: Extend `free-upsell.test.ts`** (existing five cases keep passing; the "sold out" case changes only by passing `credit: null`):
  - `shows the AI credit offer with the server minimum` → `credit: { minIdr: 10_000 }` contains `10.000`, `href="/billing#ai-credit"`, `Buy AI credit`.
  - `shows only the AI credit offer when Kredit is sold out` → contains `Buy AI credit`, not `See paid plans`.
  - `renders nothing when neither offer exists` → `credit: null`, sold out → `""`.
  - Indonesian case adds the credit line (`Beli kredit AI`).
- [ ] **Step 2: Run** `pnpm vitest run test/free-upsell.test.ts` → new cases FAIL.
- [ ] **Step 3: Implement** the props, render rule, page wiring (`useWallet`, `useAiAccount`) and the card id.
- [ ] **Step 4: Run** `pnpm vitest run test/free-upsell.test.ts test/model-upsell.test.ts` → PASS (update the one `href="/billing"` assertion in `model-upsell.test.ts` to `/billing#ai-credit`).
- [ ] **Step 5: Commit** `feat(web): offer AI credit as a first purchase on free instances`

### Task 3: Checks and state

- [ ] `apps/web`: `pnpm typecheck && pnpm lint && pnpm test && pnpm build` → pass.
- [ ] `git diff --check` → no output.
- [ ] `pnpm dev` (mock mode): free instance overview shows both offers; instance billing shows the badge and math on the Kredit card; `/billing#ai-credit` scrolls to the AI balance card; `id` language reads right.
- [ ] Add a dated section to `docs/CURRENT_STATE.md` (what changed, checks with counts, not run). Commit `docs: record the upgrade offers`.
