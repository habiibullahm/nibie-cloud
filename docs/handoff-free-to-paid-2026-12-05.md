# Handoff: free-to-paid funnel (2026-12-05)

This page lets a new person or agent session continue the free-to-paid work without the earlier conversation. Facts were read
from the repository and tool output on 2026-12-05. **Not verified** marks anything that was not checked. The repository and
real tool output win over this page; then [CURRENT_STATE.md](CURRENT_STATE.md).

The repository is public. No customer data, secret, host address, cost or margin figure belongs here. Those live in the
owner's private note (`nibie-workspace/notes/2026-12-05-free-user-outreach.md`, outside git).

## 1. Where the work is

| What | Where |
| --- | --- |
| Pull request | [#146](https://github.com/habiibullahm/nibie-cloud/pull/146), `feat/free-to-paid-funnel` into `main`, open |
| Code | branch `feat/free-to-paid-funnel`, worktree `../nibie-cloud-integrate`, based on `main` at `2a7ee4c` (#145) |
| Plans | `docs/superpowers/plans/2026-12-05-*.md`; index: [free-to-paid roadmap](superpowers/plans/2026-12-05-free-to-paid-roadmap.md) |
| Status entry | [CURRENT_STATE.md](CURRENT_STATE.md), "Free-to-paid integration" and the five dated sections under it |

The five source branches were merged into `feat/free-to-paid-funnel` and are kept locally:
- `feat/model-picker-upsell`
- `feat/upgrade-offers`
- `chore/credit-and-free-disk`
- `feat/first-month-promo`
- `feat/free-trial`

They are fully contained in the PR branch. Delete them with `git branch -d` once the PR is merged.

## 2. Why

**The funnel review (2026-12-05) found:**
- Every instance was on the free plan.
- Free users stay far below their CPU, RAM and disk limits, so the only limit they feel is "free models only".
- The free plan never ended, so its 10 slots never freed up.

**Owner decisions the same day:**
- Free plan becomes a 14-day trial, with data kept 14 days after the stop.
- One trial per account.
- Existing free users end 30 days after the announcement.
- Hosting: first month Rp 10.000 and 10 GB disk.
- Kredit credit: US$2 to US$1,5 (Hosting + Kredit) and US$3 to US$2 (Pro + Kredit).
- Free plan disk: 1 GB to 3 GB, because Hermes warns in chat when less than 2 GiB is free.

## 3. What PR #146 contains

| Lever | Change | Switch | Plan |
| --- | --- | --- | --- |
| Locked models | `GET /instances/:id/models` and `GET /ai/models` return `locked`; locked rows plus a `ModelUpsell` card in Configuration, Deploy and the AI models page. The server still refuses paid models. | always on | [model picker upsell](superpowers/plans/2026-12-05-model-picker-upsell.md) |
| Upgrade offers | "Recommended to start" badge and credit value in Rupiah on the Kredit plan; AI credit first purchase on free instances (`creditOffer`); `UpgradeCard` | always on | [upgrade offers](superpowers/plans/2026-12-05-upgrade-offers.md) |
| Credit display | `formatUsdAmount` ("US$1,5"); landing, docs and admin copy read the credit from data | copy only; data changes by SQL | [credit and free disk](superpowers/plans/2026-12-05-credit-and-free-disk.md) |
| First-month promo | `Plan.firstMonthPriceIdr`, `Payment.firstMonth`; decided under the per-tenant lock in `checkout` and `upgrade`, once per account | off until the column is set by SQL | [first month promo](superpowers/plans/2026-12-05-first-month-promo.md) |
| 14-day trial | `Instance.trialEndsAt`, `Tenant.freeTrialUsedAt`, `TrialNotice`, `TrialTick` (reminders, stop, delete), `409 free_trial_ended` / `free_trial_used`, backfill script | off: `FREE_TRIAL_DAYS=0` | [free trial](superpowers/plans/2026-12-05-free-trial.md) |

New migrations, hand-written because no database was reachable (no data in either):
- `20261205200000_first_month_promo`
- `20261205300000_free_trial`

## 4. Verified and not verified

**Verified on Windows, on the PR branch:**
- Backend: `pnpm build` passes. `test/unit`: 616 passed, 2 failed, 6 skipped. The 2 failures are the `egress-canary` tests, which are known to fail on Windows.
- `apps/web`: typecheck, lint, 299 tests and build pass.
- `apps/landing`: typecheck, lint, 85 tests and build pass.
- `apps/docs`: typecheck and lint pass.

**Not verified:**
1. **Backend integration tests have never run for this work.** This machine had no Docker or Postgres, and CI runs unit tests only. They cover all the billing and trial logic:
   - `first-month`
   - `billing-service`, `billing-upgrade`, `billing-plan-change`, `billing-api`
   - `customer-api`
   - `trial-tick`, `free-trial-capacity`, `free-trial-backfill`
   - `provider-service`, `integration-routes`, `ai-account`
2. **The two migrations have never been applied to a database.**
3. **Browser checks covered mock mode only.** The plan offer, the credit math and the trial banner are covered by unit tests only, because the mock data has no credited plan.
4. **No real payment of a promo price has been tested.**

## 5. Next steps, in order

1. **Run the integration tests.** On a machine with Docker:
   ```bash
   docker compose up -d postgres redis
   # create hermes_test as in docs/setup.md
   pnpm test:integration
   ```
   Fix what fails on `feat/free-to-paid-funnel`, then push.
2. **Owner approves the legal drafts:**
   - Syarat Layanan section "3a. Uji coba gratis" and the promo paragraph.
   - Kebijakan Privasi section 5 (trial retention).
   - `SITE.legalUpdated` is unchanged, because the refund page shares it. Set the date when approving.
3. **Merge PR #146.** Workers Builds deploy the dashboard, landing and docs from `main`. Deploy the backend on the VPS with `ops/host/deploy.sh`; it runs `prisma migrate deploy`.
4. **Production SQL**, after deploy, by hand (exact statements in [setup.md](setup.md), "Plan prices and credit" and "First month price"):
   1. Check `list_subscriptions`: stop if a Kredit subscription is live.
   2. Credit: `hosting-kredit` to 1500000000 nano, `pro-kredit` to 2000000000 nano.
   3. Disk: `beta-starter` to 3072 MB, `hosting` to 10240 MB. Check the node `storageMb` budget in the host-private fleet file first, then confirm the XFS quota grew on `jkt-1` and `jkt-2`.
   4. Raise `hosting` stock: it was 3 on 2026-12-05.
   5. Turn on the promo: `firstMonthPriceIdr = 10000` on `hosting`. Do this together with the landing deploy, because the landing page states the promo.
5. **Free trial go-live**, following [setup.md](setup.md), "Free trial":
   1. Move free instances off the Singapore node first ([checklist](superpowers/plans/2026-12-05-singapore-free-moves.md)). Otherwise their upgrade fails with `region_not_for_paid`.
   2. Send the announcement (template F in the private note) at least 14 days before the end date.
   3. Run `pnpm tsx scripts/set-free-trial-end.ts <announcement + 30 days, 23:59 WIB>` on production.
   4. Set `FREE_TRIAL_DAYS=14` and `FREE_RETENTION_DAYS=14`, then restart the backend.
   5. Set `NEXT_PUBLIC_FREE_TRIAL_DAYS=14` in the landing build, then retry the build.
   6. Watch the first `trial_7d` emails and the first stop in the admin Audit and Instance pages.

## 6. Not built yet

| Item | Blocked on | Plan |
| --- | --- | --- |
| Beta price lock (`BETA_PRICE_UNTIL`, `Subscription.lockedPriceIdr`) | owner sets the date and the lock length | [beta price lock](superpowers/plans/2026-12-05-beta-price-lock.md); its migration name `20261205400000` sorts after this PR's |
| Pricing ladder | owner picks option A, B or C (C recommended: label plain plans "Untuk kunci API sendiri") | [pricing ladder](superpowers/plans/2026-12-05-pricing-ladder.md) |
| Personal outreach emails | owner sends from their own mailbox | private note, templates A to F |

## 7. Known small issues (not blocking)

- With Kredit sold out, the free-instance card shows only the AI credit line, which starts "Or start small: ...". It needs its own wording.
- `RouterModelList` still has hard-coded English labels ("Search models", "Free", "Current"); only the new locked-row text is translated. This was already the case before this work.
- A plan change during a promo month is prorated from the monthly price, not the promo price. That is accepted; the most it can lose is one month's difference.
- The mock API has no plan with credit, so the plan offer cannot be seen in mock mode.
- Ended trials count toward their node's disk budget for 14 days, by design.

## 8. Workspace state on 2026-12-05

- The agent worktrees under `nibie-cloud/.claude/worktrees/` were removed, and their temporary `worktree-agent-*` branches deleted.
- These other worktrees belong to other work and were not touched:
  - `fix/deploy-model-followups`
  - `claude/go-port-m0`, `claude/go-port-m1`
  - `claude/support-bot`
  - `fix/security-hardening`
- The main checkout (`nibie-cloud`, on `main`) still has untracked copies of the 2026-12-05 plan files. Once this PR is merged they duplicate `main`, and can be deleted.
