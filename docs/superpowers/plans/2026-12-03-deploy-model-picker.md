# Deploy-Form Model Picker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a customer pick the NibieRouter model on the Deploy page, so a new instance starts on that model instead of `NIBIEROUTER_DEFAULT_MODEL`.

**Architecture:** The chosen model id is validated at the HTTP boundary against the router catalog and the selected plan, then stored as an intent: `Instance.requestedModel` (free/admin create) or `Subscription.intendedModel` (paid checkout, copied to the instance when the first payment creates it). `RouterProvisioner.attachNewKey` uses `requestedModel ?? cfg.defaultModel`. The dashboard gets a plan-scoped model list (`GET /ai/models?planId=`) and an optional "AI model" step in `deploy-form.tsx` that reuses the list UI of the existing "NibieRouter model" card.

**Tech Stack:** Fastify, Prisma 6 + PostgreSQL, Zod 4, Vitest (backend root); Next.js 16, React 19, TanStack Query, shadcn/ui, Vitest (`apps/web`).

**Spec:** None written. Decisions come from the owner chat on 2026-12-03 ("Yes, deploy-form step") and are recorded under Global Constraints. Background: `docs/CURRENT_STATE.md` sections "NibieRouter step 1: the customer chooses the model" and "Customer AI models page".

## Global Constraints

- Work in a new worktree on branch `feat/deploy-model-picker` from `main`. Never commit to `main`.
- The model step is optional. No model chosen means the request body has no `model` field and the instance gets `NIBIEROUTER_DEFAULT_MODEL`, exactly as today.
- Free-only rule, same as `ProviderService.freeModelsOnly`: a plan with `monthlyPriceIdr === null` gets only free models unless the tenant has AI balance (`AiAccountService.hasBalance`). A priced plan gets all models.
- Model id format: reuse `validateModel` from `src/modules/integrations/provider-service.ts` (regex `^[A-Za-z0-9._:/@+-]{1,100}$`). Do not write a second regex.
- Error texts: reuse the strings from `ProviderService.setModel`: `NibieRouter does not offer this model` and `A free plan without AI balance can only use the free models` (both `ValidationError`, HTTP 400).
- The model is not part of the Idempotency-Key binding. A replay with a different `model` returns the original instance/order, not 409.
- The operator route (`src/http/operator-routes.ts` `createBody`) stays unchanged and still rejects `model`.
- No new dependency. Dashboard UI uses shadcn/ui primitives only (`DESIGN.md`). Every new `t("...")` string gets an Indonesian entry in `apps/web/src/lib/i18n-id.ts`.
- Never commit host addresses, emails or secrets (public repo). Update `docs/CURRENT_STATE.md` before finishing.

## Review Focus

1. Router catalog down while deploying: deploy without a model still works. With a model, `POST /instances` and checkout answer 503 `router_unavailable`, and the form hides the model step when the list fails to load. Test: Task 2 Step 1, `catalog down` case.
2. Customer picks a paid model, then switches to the free plan: the form resets the choice to Default, and the backend rejects a paid model on a free plan without balance (400). Tests: Task 4 `keepModel`, Task 2 Step 1.
3. NibieRouter not configured (`deps.ai` null): `model` in the body gives 400 `NibieRouter is not available`. The form shows no model step because `aiModels` returns null on 404. Test: Task 2 Step 1.
4. Same Idempotency-Key sent again with another model: the original is returned and nothing is overwritten. Test: Task 1 Step 1 (checkout replay).
5. Customer moves to BYOK and later restores NibieRouter: `restore` → `attachNewKey` gets `requestedModel` again, not the default. Test: Task 1 Step 1 (`restore` case).

---

### Task 1: Store the requested model and use it at attach time

**Files:**
- Create: `prisma/migrations/20261203100000_requested_model/migration.sql`
- Modify: `prisma/schema.prisma` (`model Instance`, `model Subscription`)
- Modify: `src/modules/instances/instance-service.ts` (`ProvisionInput`, plain create `data` near line 197, `createPlaced` `data` near line 254)
- Modify: `src/modules/billing/billing-service.ts` (`checkout` input + `subscription.create` near line 197; `ensureInstance` near line 846)
- Modify: `src/modules/nibierouter/router-provisioner.ts` (`attachNewKey`)
- Test: `test/integration/router-provisioner.test.ts`, `test/integration/billing-service.test.ts`

**Interfaces:**
- Produces: `Instance.requestedModel: string | null`; `Subscription.intendedModel: string | null`; `ProvisionInput.model?: string`; `BillingService.checkout(i: { …existing, model?: string })`. Callers pass an already validated id; these layers only store it.

- [ ] **Step 1: Write the failing tests**

`router-provisioner.test.ts`:
- `it('attaches the requested model instead of the default')`: create the instance via `mk()`, set `requestedModel: 'chosen-model'` with `prisma.instance.update`, run `prov.begin(...)`, expect `providerConfig` `toMatchObject({ kind: 'NIBIEROUTER', model: 'chosen-model' })`.
- `it('restore attaches the requested model again')`: same instance with `requestedModel: 'chosen-model'`, `begin`, then `providers.put(...)` BYOK, then `prov.restore(tenantId, instanceId)`. Expect the model `'chosen-model'`.
- The existing `'model-x'` assertions stay unchanged and cover the default path.

`billing-service.test.ts`:
- `it('carries the checkout model to the instance created by the first payment')`: `env.billing.checkout({ …, model: 'chosen-model' })`, mark the payment paid the way the existing paid-path tests do, run `ensureInstance`. Expect `subscription.intendedModel === 'chosen-model'` and the created instance's `requestedModel === 'chosen-model'`.
- `it('a checkout replay with another model keeps the first one')`: same key twice, `model: 'a'` then `model: 'b'`. Expect no throw, the same subscription id, and `intendedModel === 'a'`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run test/integration/router-provisioner.test.ts test/integration/billing-service.test.ts`
Expected: FAIL. The Prisma client has no `requestedModel` / `intendedModel` (type or "Unknown argument" error).

- [ ] **Step 3: Add the columns**

Schema: `requestedModel String?` on `Instance`, with doc comment `/// NibieRouter model chosen at deploy; null means NIBIEROUTER_DEFAULT_MODEL. Read only when the router key is attached.`. Add `intendedModel String?` on `Subscription`, next to `intendedName`.

Migration SQL:
```sql
-- Model chosen on the Deploy page; null keeps NIBIEROUTER_DEFAULT_MODEL.
ALTER TABLE "Instance" ADD COLUMN "requestedModel" TEXT;
ALTER TABLE "Subscription" ADD COLUMN "intendedModel" TEXT;
```
Run `pnpm prisma generate`.

- [ ] **Step 4: Thread the value through**

- `ProvisionInput.model?: string`. Both `instance.create` `data` objects add `requestedModel: input.model ?? null`. The P2002 replay check stays on `name`/`planId` only.
- `BillingService.checkout`: `subscription.create` data adds `intendedModel: i.model ?? null`. The replay check stays on `intendedName`/`planId`. `upgrade` is unchanged.
- `ensureInstance`: pass `...(sub.intendedModel ? { model: sub.intendedModel } : {})` to `commands.provision`.
- `attachNewKey`: read `prisma.instance.findUnique({ where: { id: instanceId }, select: { requestedModel: true } })` and pass `model: row?.requestedModel ?? this.d.cfg.defaultModel`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm build && pnpm vitest run test/integration/router-provisioner.test.ts test/integration/billing-service.test.ts test/integration/instance-commands.test.ts`
Expected: tsc clean, all PASS.

- [ ] **Step 6: Commit**

```bash
git add prisma src/modules test/integration
git commit -m "feat(nibierouter): store the deploy model choice and attach it"
```

---

### Task 2: Plan-scoped model list and validation on create and checkout

**Files:**
- Modify: `src/modules/nibierouter/ai-account.ts` (`models`, new `checkModel`)
- Modify: `src/http/ai-routes.ts` (`GET /ai/models` query)
- Modify: `src/http/customer-routes.ts` (`POST /instances` body and model check; pass `deps.ai` to `registerBillingRoutes`)
- Modify: `src/http/billing-routes.ts` (`checkoutBody`, new last parameter)
- Modify: `apps/docs/content/docs/api-reference/instances.mdx`, `apps/docs/content/docs/api-reference/langganan.mdx`, `apps/docs/content/docs/api-reference/integrasi.mdx` (document `model` and `?planId=`)
- Test: `test/integration/ai-account.test.ts`, `test/integration/customer-api.test.ts`, `test/integration/billing-api.test.ts`

**Interfaces:**
- Consumes: Task 1 `ProvisionInput.model`, `BillingService.checkout({ model })`.
- Produces:
  - `AiAccountService.models(tenantId: string, planId?: string): Promise<{ baseUrl: string; freeOnly: boolean; models: CatalogModel[] }>`. With `planId`: `NotFoundError('Plan not found')` for an unknown or inactive plan. `freeOnly = plan.monthlyPriceIdr === null && !(await this.hasBalance(tenantId))`. Without `planId`: current behavior unchanged.
  - `AiAccountService.checkModel(tenantId: string, planId: string, raw: unknown): Promise<string>`. It runs `validateModel(raw)`, then `models(tenantId, planId)`, and returns the id or throws the two `ValidationError`s from Global Constraints. Unknown id → "does not offer". Id in the full catalog but filtered out → "free plan" message.
  - HTTP: `GET /api/v1/ai/models?planId=<uuid>`; `POST /api/v1/instances` and `POST /api/v1/subscriptions/checkout` accept optional `model` (string, max 100).
  - `registerBillingRoutes(api, billing, gate, captcha, ai: Pick<AiAccountService, 'checkModel'> | null = null)`.

- [ ] **Step 1: Write the failing tests**

`ai-account.test.ts`, new `it('GET /ai/models?planId: priced plan lists all, free plan lists free unless the tenant has balance; unknown plan 404')`: reuse that file's `ids()` pattern with `?planId=`. A priced `plan` gives `[false, ['free-model','paid-model']]` for a tenant with no instance. `freePlan` gives `[true, ['free-model']]`, then `[false, …both]` after `router.balances.set(..., 2n * NANO_PER_USD)` and `clock += 61_000`. A random uuid gives 404. `planId=nope` gives 400.

`customer-api.test.ts` (`POST /api/v1/instances` on the free plan, invited/free-slot setup as existing tests do):
- `model: 'free-model'` → 202, row `requestedModel === 'free-model'`.
- `model: 'paid-model'` → 400 with `A free plan without AI balance can only use the free models`.
- `model: 'nope'` → 400 `NibieRouter does not offer this model`. `model: 'bad id!'` → 400.
- No `model` → 202, `requestedModel === null`.
- `extra: 1` → 400 (strict body kept).
- App built without `ai` and with `model` → 400 `NibieRouter is not available`. Without `model` → 202.
- Catalog down: build the catalog with a fetcher that throws `OutboundFailedError`, then send with a model → 503, code `router_unavailable`.

`billing-api.test.ts`, under `customer routes`: checkout with `model: 'paid-model'` on the priced plan → 201 and `subscription.intendedModel === 'paid-model'`. `model: 'nope'` → 400, and no subscription row is created.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run test/integration/ai-account.test.ts test/integration/customer-api.test.ts test/integration/billing-api.test.ts`
Expected: FAIL. `planId` is ignored, and `model` hits the strict-body 400 or is ignored.

- [ ] **Step 3: Implement**

- `ai-routes.ts`: parse `req.query` with `z.object({ planId: z.string().uuid().optional() })`, then call `ai.models(tenantId, q.planId)`.
- `customer-routes.ts`: local `customerCreateBody = z.object({ name: z.string(), planId: z.string().uuid(), model: z.string().max(100).optional() }).strict()`. Do not use `.extend` on the operator schema. After the existing plan/paid checks, run `const model = body.model === undefined ? undefined : deps.ai ? await deps.ai.checkModel(p.tenantId, body.planId, body.model) : (() => { throw new ValidationError('NibieRouter is not available') })()`. A plain `if` is fine too. Then pass `...(model ? { model } : {})` to `commands.provision`. Pass `deps.ai ?? null` as the new last argument of `registerBillingRoutes`.
- `billing-routes.ts`: add `model: z.string().max(100).optional()` to `checkoutBody`. Validate with the same three-way rule before `billing.checkout`, then pass `model`.
- Docs: one row/line per new field in the three `.mdx` pages, in Indonesian like the surrounding text.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm build && pnpm test:unit && pnpm vitest run test/integration/ai-account.test.ts test/integration/customer-api.test.ts test/integration/billing-api.test.ts`
Expected: all PASS. Exception: the 2 known Windows-only `egress-canary` unit failures. Report them separately.

- [ ] **Step 5: Commit**

```bash
git add src/http src/modules/nibierouter apps/docs/content test/integration
git commit -m "feat(api): accept a NibieRouter model on deploy and checkout"
```

---

### Task 3: Dashboard API layer

**Files:**
- Modify: `apps/web/src/lib/api/types.ts` (`CreateInstanceInput`)
- Modify: `apps/web/src/lib/api/client.ts` (`BillingApi.aiModels`)
- Modify: `apps/web/src/lib/api/live.ts` (`checkout` body, `aiModels`; the refusing stub keeps `async () => null`)
- Modify: `apps/web/src/lib/api/mock.ts` (`checkout`, `create`, `aiModels`)
- Modify: `apps/web/src/hooks/use-hermes.ts` (`useAiModels`)
- Test: `apps/web/test/customer-api.test.ts`, `apps/web/test/mock-api.test.ts`

**Interfaces:**
- Consumes: Task 2 HTTP contract.
- Produces: `CreateInstanceInput { name: string; planId: string; model?: string }`; `BillingApi.aiModels(planId?: string): Promise<AiModels | null>`; `useAiModels(planId?: string)` with query key `[...keys.aiModels, planId ?? null]`. Callers with no argument (`ai-models-view.tsx`) behave as before.

- [ ] **Step 1: Write the failing tests**

`customer-api.test.ts`:
- Rename the existing `"starts a checkout with the idempotency key and only name and planId in the body"` test. Keep its assertions; it still sends no `model`, so the body must equal `{ name, planId }`.
- Add `"sends the chosen model with the checkout"`: the body equals `{ name: "agent", planId: ID, model: "m-1" }`.
- Add `"asks for the models of one plan"`: `api.billing.aiModels(ID)` fetches `https://api.example.test/api/v1/ai/models?planId=${ID}`. `aiModels()` still fetches `/ai/models`, and a 404 still gives `null`.

`mock-api.test.ts`: `aiModels(freePlanId)` returns only `free` models with `freeOnly: true`, and `aiModels(paidPlanId)` returns all. Take plan ids from the mock's own plan list.

- [ ] **Step 2: Run tests to verify they fail**

Run (in `apps/web`): `pnpm vitest run test/customer-api.test.ts test/mock-api.test.ts`
Expected: FAIL. The URL has no `?planId` and the body has no `model`.

- [ ] **Step 3: Implement** as the Interfaces block says. `live.checkout` body: `{ name, planId, ...(input.model ? { model: input.model } : {}) }`. `planId` goes through `encodeURIComponent`. Mock `create`/`checkout` accept and ignore `model`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm typecheck && pnpm vitest run test/customer-api.test.ts test/mock-api.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/api apps/web/src/hooks apps/web/test
git commit -m "feat(web): plan-scoped model list and model on create/checkout"
```

---

### Task 4: Deploy-form "AI model" step

**Files:**
- Create: `apps/web/src/components/app/router-model-list.tsx`
- Create: `apps/web/src/app/(app)/deploy/model-choice.ts`
- Modify: `apps/web/src/app/(app)/instances/[id]/configuration/page.tsx` (`RouterModelCard` uses the new list)
- Modify: `apps/web/src/app/(app)/deploy/deploy-form.tsx`
- Modify: `apps/web/src/lib/i18n-id.ts`
- Modify: `docs/CURRENT_STATE.md`, `AGENTS.md` (one sentence in the "NibieRouter provisioning" bullet: the Deploy page may set the model, else `NIBIEROUTER_DEFAULT_MODEL`)
- Test: `apps/web/test/deploy-model.test.ts`, existing `apps/web/test/i18n.test.ts`

**Interfaces:**
- Consumes: Task 3 `useAiModels(planId)`, `CreateInstanceInput.model`, `RouterModel`.
- Produces:
  - `RouterModelList(props: { models: RouterModel[]; value: string; onChange: (id: string) => void; currentId?: string | null; idPrefix: string; defaultOption?: { label: string } })`. This moves the search input, the radio list and the price line out of `RouterModelCard` unchanged. `defaultOption` renders a first radio item with value `""`. `currentId` shows the "Current" badge.
  - `keepModel(selected: string, models: readonly RouterModel[] | undefined): string`. It returns `selected` when it is in `models`, otherwise `""`.

- [ ] **Step 1: Write the failing test**

`apps/web/test/deploy-model.test.ts`:
```ts
expect(keepModel("", models)).toBe("")
expect(keepModel("paid-1", models)).toBe("paid-1")
expect(keepModel("paid-1", models.filter((m) => m.free))).toBe("")   // switched to the free plan
expect(keepModel("paid-1", undefined)).toBe("")                    // list not loaded / unavailable
```

- [ ] **Step 2: Run test to verify it fails**

Run (in `apps/web`): `pnpm vitest run test/deploy-model.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

- `model-choice.ts`: `keepModel` as specified.
- `router-model-list.tsx`: move the list from `RouterModelCard`. The card then renders `<RouterModelList models={catalog.data.models} value={selected} onChange={setSelected} currentId={cfg.model} idPrefix="router-model" />` and looks the same as before.
- `deploy-form.tsx`:
  - `const aiModels = useAiModels(plan?.id)`, `const [model, setModel] = useState("")`, `const chosenModel = keepModel(model, aiModels.data?.models)`.
  - Send `...(chosenModel ? { model: chosenModel } : {})` in both the `checkout` and the `create` input.
  - Render a new `<section aria-labelledby="sec-model">` after the billing-cycle section. Number it `{step(priced ? 5 : 4)} · {t("AI model")}`. Render it only when `aiModels.data` is truthy. Loading, error and `null` render nothing, so deploy is never blocked.
  - Inside the section: one line `t("Hermes uses this model through NibieRouter. You can change it later in Configuration.")`, then the free-only note when `aiModels.data.freeOnly` (reuse the card's sentence in `t()`), then `<RouterModelList … idPrefix="deploy-model" defaultOption={{ label: t("Default model") }} />`.
  - Summary `KeyValue`: add `{ k: t("AI model"), v: chosen?.name ?? t("Default model") }`, shown only when the step is shown.
- `i18n-id.ts`: Indonesian for every new `t()` literal. Examples: "Model AI", "Model bawaan".
- `docs/CURRENT_STATE.md`: new dated section "Deploy page: choose the NibieRouter model (2026-12-03, branch `feat/deploy-model-picker`)". Cover the backend fields, routes, dashboard step, checks run, and what was not seen in a browser.

- [ ] **Step 4: Run all dashboard checks**

Run (in `apps/web`): `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
Expected: all pass, including `i18n.test.ts` "has an entry for every t(\"...\") literal".

- [ ] **Step 5: Check it in mock mode**

Build in mock mode, as the CURRENT_STATE "AI models page" check did. Open `/deploy` in headless Chromium at 400 px and 1280 px. Expected: the model step shows the default plus 4 sample models. Picking a paid model and then the free plan resets the choice to Default. No console errors and no page overflow.

- [ ] **Step 6: Commit**

```bash
git add apps/web docs/CURRENT_STATE.md
git commit -m "feat(web): choose the NibieRouter model on the Deploy page"
```

---

## Finish

- [ ] Run `git diff --check main...` and the full backend checks (`pnpm build && pnpm test:unit`), plus the integration files touched above.
- [ ] Hand off with superpowers:finishing-a-development-branch. Do not push, open a PR or deploy unless the owner asks.
