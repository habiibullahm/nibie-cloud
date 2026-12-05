# Model Picker Upsell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (default) or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Free-plan customers see the paid NibieRouter models as locked rows in every model picker, next to one upsell card that offers the Kredit plan or AI credit, so they meet the upgrade at the moment they want a better model.

**Architecture:** The backend keeps refusing paid models on a free plan without AI balance, and additionally returns them as `locked` in `GET /instances/:id/models` and `GET /ai/models` (additive field, empty when nothing is locked). The dashboard renders `locked` as non-selectable rows in `RouterModelList` and the AI models table, and one shared `ModelUpsell` card picks the offer: Kredit plan (instance billing page, or switch plan in the Deploy form) and, when the wallet is on, AI credit on `/billing`.

**Tech Stack:** Fastify + Prisma (backend, Vitest integration tests), Next.js 16 + React 19 + shadcn/ui + Lucide (`apps/web`, Vitest with `renderToStaticMarkup`), Fumadocs MDX (`apps/docs`).

**Spec:** Owner request 2026-12-05 ("Model picker upsell"), from the funnel review the same day (item 1 of `2026-12-05-free-to-paid-roadmap.md`): free users stay far below their CPU/RAM/disk limits, so the only felt limit is "free models only". No separate spec file; the Goal and Global Constraints are the spec.

## Global Constraints

- Branch `feat/model-picker-upsell` in its own worktree (`git worktree add ../nibie-cloud-model-upsell -b feat/model-picker-upsell main`); never commit to `main`.
- The server stays the guard: `ProviderService.setModel` and `AiAccountService.checkModel` keep refusing paid models exactly as today. Hiding or showing rows is convenience only.
- Response field name `locked: CatalogModel[]`; `[]` whenever `freeOnly` is false; same order as the catalog.
- Web type `locked?: RouterModel[]` (optional): a dashboard deployed before the backend treats `undefined` as `[]` and renders exactly what it renders today.
- shadcn/ui primitives, Lucide `Lock` icon, tokens from `DESIGN.md` only. The upsell buttons use `variant="outline"` (terracotta stays for primary submit buttons only). Status is never colour alone: locked rows carry the text badge "Locked".
- Every new string goes through `t()` with its Indonesian entry in `apps/web/src/lib/i18n-id.ts`. No em dash or en dash in new copy.
- About 70 paid models are locked for a free plan (catalogue on 2026-12-05: 71 chat models, 1 free). Show the 5 cheapest locked models by input plus output price, then one line `t("and {n} more paid models")`; a search query searches all locked models. US$ credit in copy through `formatUsdAmount` from [2026-12-05-credit-and-free-disk.md](2026-12-05-credit-and-free-disk.md) Task 1.
- For a tenant eligible for [2026-12-05-first-month-promo.md](2026-12-05-first-month-promo.md), the plan offer line names the first-month price when the plans query returns `firstMonthPriceIdr` (added there); until that plan ships, the monthly price.
- Plan name, price and credit are read from the plans query (`Plan.name`, `monthlyPriceIdr`, `includedCreditUsd`), never hard-coded.
- Kredit plan choice: the available priced plan with `slug === "hosting-kredit"`; fall back to the cheapest available priced plan with `includedCreditUsd > 0`; none: no plan offer.
- AI credit offer only when `useWallet().data` is non-null (wallet on); text names no amount (the minimum comes from the server).
- Update `docs/CURRENT_STATE.md` before finishing.

## Review Focus

- **Instance on the Singapore node (`jkt-2`) clicks "See paid plans":** the upgrade answers `409 region_not_for_paid`. The card still links to the instance billing page, which already maps that error to a support message; Task 5 checks the message renders there (manual check, step 5.6).
- **Kredit plan sold out (`available: false`) and wallet off:** no offer is possible. Locked rows still show, and the card falls back to the existing sentence "Paid models unlock with a paid plan or AI balance." with no buttons (test in Task 3).
- **Search matches only locked models:** the free list is empty but the locked list is not; the "No model matches" line must not appear while locked rows match (test in Task 4).
- **Older backend without `locked`:** the pickers render exactly as before, no card, no crash (test in Task 4).
- **Free plan with AI balance:** `freeOnly` is false, `locked` is `[]`, no card, paid models selectable (backend test in Task 1).

---

### Task 1: Backend returns `locked`

**Files:**
- Modify: `src/modules/integrations/provider-service.ts:82-87` (`models`)
- Modify: `src/modules/nibierouter/ai-account.ts:274-292` (`models`; `checkModel` unchanged)
- Test: `test/integration/provider-service.test.ts:212-220`, `test/integration/integration-routes.test.ts:178`, `test/integration/ai-account.test.ts:205-255`
- Docs: `apps/docs/content/docs/api-reference/integrasi.mdx:67-72`, the `GET /ai/models` row in `apps/docs/content/docs/api-reference/` (find with `rg "ai/models" apps/docs/content`)

**Interfaces:**
- Produces: `ProviderService.models(tenantId, instanceId): Promise<{ freeOnly: boolean; models: CatalogModel[]; locked: CatalogModel[] }>`
- Produces: `AiAccountService.models(tenantId, planId?): Promise<{ baseUrl: string; freeOnly: boolean; models: CatalogModel[]; locked: CatalogModel[] }>`

- [ ] **Step 1: Change the expectations first**

```ts
// provider-service.test.ts, 'lists the free models only on a free plan ...'
expect(await routerSvc.models(s.tenant.id, inst.id)).toEqual({ freeOnly: true, models: [FREE], locked: [PAID] });
expect(await withBalance.models(s.tenant.id, inst.id)).toEqual({ freeOnly: false, models: [FREE, PAID], locked: [] });
// after paidPlan()
expect(await routerSvc.models(s.tenant.id, inst.id)).toEqual({ freeOnly: false, models: [FREE, PAID], locked: [] });
// still refused:
await expect(routerSvc.setModel(s.tenant.id, inst.id, PAID.id)).rejects.toThrow('A free plan without AI balance can only use the free models');
```

`integration-routes.test.ts:178`: `toEqual({ freeOnly: true, models: [CATALOG[0]], locked: CATALOG.filter((m) => !m.free) })`. `ai-account.test.ts`: the two helpers return `[body.freeOnly, body.models.map((m) => m.id), body.locked.map((m) => m.id)]`; free tenant gets the paid ids in the third slot, paid plan or balance gets `[]`.

- [ ] **Step 2: Run, expect failures on the missing `locked` key**

Run: `pnpm vitest run test/integration/provider-service.test.ts test/integration/integration-routes.test.ts test/integration/ai-account.test.ts`
Expected: FAIL, received object has no `locked`.

- [ ] **Step 3: Add `locked: freeOnly ? all.filter((m) => !m.free) : []` to both `models` returns; update the two doc comments and the two MDX rows (`{ "freeOnly": true, "models": [ … ], "locked": [ … ] }`, one sentence: locked models are shown, not usable).**

- [ ] **Step 4: Run again, plus the type-check**

Run: `pnpm build && pnpm vitest run test/integration/provider-service.test.ts test/integration/integration-routes.test.ts test/integration/ai-account.test.ts`
Expected: PASS. If Postgres/Docker is unreachable, record "type-checked, not run" in Task 6.

- [ ] **Step 5: Commit** `feat(api): list locked paid models for free plans`

### Task 2: Web types and mock

**Files:**
- Modify: `apps/web/src/lib/api/types.ts:133-141`
- Modify: `apps/web/src/lib/api/mock.ts:584-588` (`routerModels`), `mock.ts:920-927` (`aiModels`)
- Test: `apps/web/test/mock-api.test.ts:137-152`

**Interfaces:**
- Produces: `RouterModels { freeOnly: boolean; models: RouterModel[]; locked?: RouterModel[] }` (doc comment: "Paid models a free plan sees but cannot choose; absent from older backends.")
- Produces: mock `routerModels(id)` follows the instance's plan like `aiModels` does: free plan → `{ freeOnly: true, models: free, locked: paid }`.

- [ ] **Step 1: Extend the mock catalog test**

```ts
expect(free?.locked).toEqual(all?.models.filter((m) => !m.free))
expect(paid?.locked).toEqual([])
```

Add `it("routerModels locks paid models on a free-plan instance")`: create a mock instance on `PLANS[0]` (free), expect `freeOnly: true`, `locked` non-empty and all `!free`.

- [ ] **Step 2: Run** `pnpm vitest run test/mock-api.test.ts` (in `apps/web`). Expected: FAIL.
- [ ] **Step 3: Implement** the type and both mock methods (`routerModels` reads the instance row's plan; `monthlyPriceIdr === null` means free).
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): add locked models to the router model types and mock`

### Task 3: `ModelUpsell` card and plan choice

**Files:**
- Create: `apps/web/src/lib/upsell-plan.ts`
- Create: `apps/web/src/components/app/model-upsell.tsx`
- Modify: `apps/web/src/components/app/free-upsell.tsx:34-35` (use `upsellPlan`)
- Modify: `apps/web/src/lib/i18n-id.ts`
- Test: `apps/web/test/model-upsell.test.ts`, `apps/web/test/free-upsell.test.ts` (must stay green unchanged)

**Interfaces:**
- Produces: `upsellPlan(plans: Plan[] | undefined): Plan | null` (rule in Global Constraints).
- Produces: `ModelUpsell(props: { lockedCount: number; plans?: Plan[]; walletOn: boolean; planAction?: { href: string } | { onChoose: (planId: string) => void }; className?: string })`. Renders nothing when `lockedCount === 0`. Otherwise a shadcn `Alert` with Lucide `Lock`:
  - Title: `t("{count} paid models are locked on the free plan", { count })`
  - With a plan: `t("{plan} costs {price} per month and includes US${credit} AI credit every month.")` and an outline button: `t("See paid plans")` (href) or `t("Switch to {plan}")` (onChoose with the plan id).
  - With `walletOn`: `t("Or buy AI credit from your wallet; paid models unlock while you have AI balance.")` and an outline link button `t("Buy AI credit")` to `/billing`.
  - Neither: the existing sentence `"Your plan includes the free models. Paid models unlock with a paid plan or AI balance."`, no buttons.

- [ ] **Step 1: Write `model-upsell.test.ts`** (same fixtures style as `free-upsell.test.ts`):
  - `renders nothing when nothing is locked` → `""`.
  - `offers the Kredit plan with its price and credit` → contains `2 paid models are locked`, `Hosting + Kredit AI`, `50.000`, `US$2`, `href="/instances/inst-1/billing"`; no `href="/billing"` when `walletOn: false`.
  - `adds the AI credit link only when the wallet is on` → contains `href="/billing"` and `Buy AI credit`.
  - `falls back to the plain sentence when Kredit is sold out and the wallet is off` → contains `Paid models unlock with a paid plan or AI balance.`, contains no `<a`.
  - `onChoose renders a button, not a link` → contains `Switch to Hosting + Kredit AI`, no `href="/instances`.
  - `renders Indonesian copy` with `FixedLang value="id"`.
  - `upsellPlan` unit cases: prefers `hosting-kredit`; skips it when `available: false`; falls back to the cheapest credited plan; returns `null` for `[FREE_PLAN, PAID_PLAN]`.
- [ ] **Step 2: Run** `pnpm vitest run test/model-upsell.test.ts test/free-upsell.test.ts`. Expected: model-upsell FAIL (module missing), free-upsell PASS.
- [ ] **Step 3: Implement** `upsell-plan.ts`, `model-upsell.tsx`, switch `FreeUpsell` to `upsellPlan`, add the Indonesian strings.
- [ ] **Step 4: Run again.** Expected: both PASS.
- [ ] **Step 5: Commit** `feat(web): add the model upsell card`

### Task 4: Locked rows in the pickers

**Files:**
- Modify: `apps/web/src/components/app/router-model-list.tsx`
- Modify: `apps/web/src/app/(app)/instances/[id]/configuration/page.tsx:209-212`
- Modify: `apps/web/src/app/(app)/deploy/deploy-form.tsx:257-263`
- Modify: `apps/web/src/app/(app)/ai-models/ai-models-view.tsx:72-116`
- Modify: `apps/web/src/lib/i18n-id.ts`
- Test: `apps/web/test/router-model-list.test.ts` (create)

**Interfaces:**
- Consumes: `RouterModels.locked` (Task 2), `ModelUpsell`, `upsellPlan` (Task 3), `useWallet` (`use-hermes.ts:246`, `data === null` means wallet off), `usePlans` (`use-hermes.ts:154`).
- Produces: `RouterModelList` prop `locked?: RouterModel[]`. Locked models are filtered by the same search query and rendered after the `RadioGroup` as a `<ul aria-label={t("Locked paid models")}>`: name, id, price line, `Lock` icon (`aria-hidden`) and `<Badge variant="outline">{t("Locked")}</Badge>`; no radio, no `htmlFor`, `text-muted-foreground`. The "No model matches" line shows only when free and locked matches are both empty.

- [ ] **Step 1: Write `router-model-list.test.ts`** (`renderToStaticMarkup`, `MOCK_ROUTER_MODELS`):
  - `renders locked models without a radio` → contains `Sample Pro` and `Locked`; does not contain `value="sample-pro"`.
  - `shows the 5 cheapest locked models and a count of the rest` → with 8 locked models: 5 rows plus `and 3 more paid models`.
  - `renders exactly as before without locked` → markup equals the markup rendered with `locked: []`, and contains no `Locked`.
- [ ] **Step 2: Run** `pnpm vitest run test/router-model-list.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `RouterModelList`, then wire the three screens:
  - Configuration: replace the `freeOnly` sentence with `<ModelUpsell lockedCount={locked.length} plans={plans.data} walletOn={!!wallet.data} planAction={{ href: `/instances/${id}/billing` }} />` below the list; pass `locked`. Keep the sentence when `freeOnly && locked.length === 0` (older backend).
  - Deploy: same, with `planAction={{ onChoose: (pid) => { setPlanId(pid); setModel("") } }}`; the models query already refetches by `planId`, so the paid models unlock in place.
  - AI models page: locked rows in the same table with the Price cell `<Badge variant="outline">{t("Locked")}</Badge>` and no copy button; `ModelUpsell` without `planAction` (credit is what unlocks API-key use).
- [ ] **Step 4: Run** `pnpm vitest run test/router-model-list.test.ts test/model-upsell.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): show locked paid models with the upsell in model pickers`

### Task 5: Checks and manual pass

- [ ] **5.1** `apps/web`: `pnpm typecheck && pnpm lint && pnpm test && pnpm build` → all pass.
- [ ] **5.2** `apps/docs`: `pnpm typecheck && pnpm lint` → pass.
- [ ] **5.3** Root: `pnpm build && pnpm test:unit` → pass, except the known Windows-only `egress-canary` / `egress-rules` failures.
- [ ] **5.4** `git diff --check` → no output.
- [ ] **5.5** `pnpm dev` in `apps/web` (mock mode, `http://localhost:3100/dashboard`): on a free mock instance open Configuration, Deploy (free plan selected, then click "Switch to …"), and AI models; check the locked rows, the card, keyboard tab order (locked rows are not tab stops; buttons are), and the `id` language.
- [ ] **5.6** `rg region_not_for_paid apps/web/src/hooks/use-hermes.ts` → the existing support-message mapping (line ~103) is still there; the card adds no new path to that error.

### Task 6: State record

- [ ] Add a dated section on top of `docs/CURRENT_STATE.md`: what changed (both endpoints return `locked`, the three screens, `ModelUpsell`, `upsellPlan`), checks run with counts, what was not run, and the owner step: none (no env change).
- [ ] Commit `docs: record the model picker upsell`.
