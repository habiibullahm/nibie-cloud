# Free-to-paid roadmap (2026-12-05)

## Status (2026-12-29): Final product direction & 1 Jan 2027 launch readiness

- **Product boundary:** Nibie Cloud remains an actively maintained managed AI agent hosting SaaS for individuals and businesses (same existing plans, zero new Business SKU). Optional assisted AI implementation services live in Nibie Console (`https://console.nibie.app/`), documented in [handoff-console-operations.md](../../handoff-console-operations.md).
- **Single benchmark:** Hostinger Managed Hermes (outcome-first clarity, in-dashboard AI credits and BYOK, guided connection setup, without multi-year billing lock-in).
- **Active release candidates (ahead of 2027-01-01 WIB):**
  - `#206`: verified order-specific payment return and 320px billing recovery.
  - `#183`: Cloud positioning ("Asisten AI pribadi yang aktif 24 jam." / "Buat AI Agent") and Console referral CTA (`https://console.nibie.app/#mulai`).
  - `#207`: agent-first overview (AI model, AI credit balance, allocated resources), EN/ID deploy localization, and retention clarity.
  - `#186`: free-trial cutoff live (`2027-01-01 00:00 WIB`); post-midnight rejection check remains.
- **Deferred / frozen out of scope:** `#184` (first-party analytics migration, closed/deferred), standalone CRM, managed n8n, application hosting, WhatsApp integration, custom chat frontend, broad Hermes `v1.0.8` rollout, and VPS/infrastructure expansion (`Rp 0` incremental budget).

---

Index of the upgrade levers from the 2026-12-05 funnel review and the owner decisions the same day. Each code lever
has its own plan; the owner-only levers have a checklist here or in a private note. Customer data (emails, ids,
counts) and cost or margin figures stay out of this public repository: they live in the private note
`nibie-workspace/notes/2026-12-05-free-user-outreach.md` (not in git).

| # | Lever | Kind | Plan | Owner decision |
| --- | --- | --- | --- | --- |
| 1 | Locked paid models plus upsell in every model picker | code (backend + web) | [2026-12-05-model-picker-upsell.md](2026-12-05-model-picker-upsell.md) | none |
| 2 | AI credit as the first purchase ("Isi saldo AI mulai Rp 10.000") | code (web) | [2026-12-05-upgrade-offers.md](2026-12-05-upgrade-offers.md), Task 2 | none |
| 3 | Hosting + Kredit as the recommended plan, with the credit math | code (web) | [2026-12-05-upgrade-offers.md](2026-12-05-upgrade-offers.md), Task 1 | none |
| 4 | Beta price lock (`BETA_PRICE_UNTIL`) | code (backend + web + landing) | [2026-12-05-beta-price-lock.md](2026-12-05-beta-price-lock.md) | the date; how long the lock lasts (default: while the subscription is alive) |
| 5 | Personal emails: free users, sign-ups without an instance, the abandoned checkout, the trial announcement | owner action | private note | send from the owner's mailbox |
| 6 | Move free instances off the Singapore node | operator action | [2026-12-05-singapore-free-moves.md](2026-12-05-singapore-free-moves.md) | downtime window per customer |
| 7 | Pricing ladder: plain plans vs Kredit plans | owner decision + landing | [2026-12-05-pricing-ladder.md](2026-12-05-pricing-ladder.md) | option A, B or C (C recommended) |
| 8 | First month Rp 10.000 on Hosting; Hosting disk 10 GB | code (backend + web + landing) + SQL | [2026-12-05-first-month-promo.md](2026-12-05-first-month-promo.md) | decided; check node storage budget and stock first |
| 9 | Kredit credit US$1.5 / US$2; free disk 3 GB | SQL + display fixes | [2026-12-05-credit-and-free-disk.md](2026-12-05-credit-and-free-disk.md) | decided; SQL only with the owner's go |
| 10 | Free plan becomes a 14-day trial, 14 days of kept data, one per account; existing free users end 30 days after the announcement | code (backend + web + landing) | [2026-12-05-free-trial.md](2026-12-05-free-trial.md) | decided; needs lever 6 first |

## Order

1. **Now, no code:** lever 6 (Singapore moves), lever 7 decision, lever 5 emails A to C.
2. **Display base:** lever 9 Task 1 to 3 (`formatUsdAmount` and copy). Levers 1, 2 and 3 use its helper.
3. **Pickers and offers:** lever 1 (`feat/model-picker-upsell`), then lever 2 and 3 (`feat/upgrade-offers`, on top of lever 1).
4. **Billing changes, one branch at a time** (all touch `billing-service.ts` and `schema.prisma`; migration names sort in merge order):
   lever 8 (`20261205200000_first_month_promo`), lever 10 (`20261205300000_free_trial`), lever 4 (`20261205400000_subscription_locked_price`, only once the owner sets the date).
5. **Production SQL and settings** after each deploy: lever 9 SQL, lever 8 disk, stock and promo SQL, lever 10 announcement (template F), backfill script, then `FREE_TRIAL_DAYS=14`.

Files several plans touch, so merge in the order above and rebase each branch: `apps/web/src/lib/i18n-id.ts`,
`apps/web/src/components/app/free-upsell.tsx`, `apps/web/src/app/(app)/instances/[id]/billing/page.tsx`,
`apps/web/src/app/(app)/deploy/deploy-form.tsx`, `src/modules/billing/billing-service.ts`, `prisma/schema.prisma`,
`src/http/customer-routes.ts`, `apps/landing/src/lib/plans.ts`, `apps/landing/src/app/syarat-layanan/page.tsx`.

## Measuring

No analytics exist in the dashboard. Measure with the admin tools already there: paid `Payment` rows by purpose
(`NEW`, `PLAN_CHANGE`, `RENEWAL`; a free-to-paid upgrade is a `NEW` payment on a subscription that already has an
`instanceId`), payments with `firstMonth` (lever 8), trial stops and upgrades within the 14 kept days (lever 10),
wallet top-ups and `AI_CREDIT` wallet entries per week, before and after each lever ships. Write the numbers in the
private note, not here.
