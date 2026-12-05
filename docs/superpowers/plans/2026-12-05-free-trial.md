# 14-Day Free Trial Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (default) or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A free instance runs for 14 days, then stops with its data kept for 14 more days. Upgrading in that window restarts the same instance on a paid plan. After it, the instance is deleted and the slot goes back to the waiting list. One trial per account.

**Architecture:**
- `Instance.trialEndsAt` is set when a free instance is created; the data deadline is `trialEndsAt + FREE_RETENTION_DAYS`.
- A `TrialTick`, run inside the existing locked billing tick, sends reminder emails (deduplicated by a `TrialNotice` row), stops the instance at the end and deletes it after retention. It reuses the same `InstanceCommands`, `sendEmail` and claim-then-send pattern as subscription notices.
- `Tenant.freeTrialUsedAt` enforces one trial per account.
- The start button refuses an ended trial. The existing free-to-paid `upgrade` flow keeps the data.
- Ended trials stop counting against `FREE_BETA_SLOTS`, so the waiting list moves.

**Tech Stack:** Fastify, Prisma + PostgreSQL (one migration), BullMQ jobs through `InstanceCommands`, SumoPod SMTP mail, Next.js 16 dashboard, static landing, Vitest.

**Spec:** Owner decisions 2026-12-05:
- Trial lasts 14 days. Data is kept 14 days after the stop.
- Existing free users get one shared end date, 30 days after the announcement.
- One trial per account.
- Today the free plan never ends (no expiry in code; the terms only say beta access can be revoked).

## Global Constraints

- Branch `feat/free-trial`, own worktree.
- Settings:
  - `FREE_TRIAL_DAYS`: integer, default `0`. `0` means off, and the behaviour is exactly as today.
  - `FREE_RETENTION_DAYS`: integer, default `14`.
  - Production values: `14` and `14`.
- Migration `prisma/migrations/20261205300000_free_trial/migration.sql`:
  - `Instance.trialEndsAt TIMESTAMPTZ(3) NULL`
  - `Tenant.freeTrialUsedAt TIMESTAMPTZ(3) NULL`
  - table `TrialNotice (id uuid pk, instanceId uuid fk Instance, kind text, sentAt timestamptz default now(), unique (instanceId, kind))`
  - No data in the migration. Existing rows are backfilled by the script in Task 6.
- Notice kinds and when each one sends (`trial_deleted` is sent by the tick itself, like `deleted` for subscriptions):

  | Kind | When |
  | --- | --- |
  | `trial_7d` | 7 days before the end |
  | `trial_1d` | 1 day before |
  | `trial_ended` | at the stop |
  | `trial_deletion_warning` | 7 days before the deletion |
  | `trial_deleted` | at the deletion |

- Every trial email names the instance and has a button to `/dashboard/instances/<id>/billing`. The `trial_7d`, `trial_1d` and `trial_ended` emails name the cheapest offer from `GET /plans` data (first-month price when [2026-12-05-first-month-promo.md](2026-12-05-first-month-promo.md) is live, else the monthly price), read from the database, never hard-coded.
- New error codes: `409 free_trial_ended` (start or restart of an ended trial) and `409 free_trial_used` (a second free instance on the same account).
- Deletion never runs while the instance has an upgrade subscription with an unexpired `PENDING` payment; the next tick checks again.
- Indonesian customer copy; no em or en dash. Update `docs/CURRENT_STATE.md`, `docs/setup.md` (settings), `docs/runbook-payments.md` (support answers) before finishing.

## Review Focus

- **Payment lands in the last minutes before deletion:** the tick skips deletion while an upgrade payment is pending and unexpired. A payment that is verified after deletion follows the existing "paid for a deleted instance" path (`applyPlanChange` logs it for an operator refund). Integration tests in Task 3.
- **Upgrade of a stopped trial instance:** after payment the instance must end `ACTIVE` on the paid plan with its data. `applyPlanChange` restarts; a `STOPPED` instance needs a start, not a restart. Integration test in Task 4.
- **Customer deletes their trial instance and tries again:** `free_trial_used`. Integration test in Task 2.
- **Mail not configured or failing:** the stop and the deletion still happen on time, and notices are retried on the next tick (claim released on failure). The stop does not wait for the email. Integration test in Task 3.
- **Trial instance on the Singapore node:** the upgrade answers `region_not_for_paid` (see [2026-12-05-singapore-free-moves.md](2026-12-05-singapore-free-moves.md)). Run those moves before `FREE_TRIAL_DAYS` is set in production (Task 6 checklist).

---

### Task 1: Settings, schema, pure lifecycle

**Files:**
- Modify: `src/config/env.ts` (near `FREE_BETA_SLOTS`, ~118 and ~375), `.env.example`, `deploy/backend.env.example`
- Modify: `prisma/schema.prisma` (`Instance` ~107, `Tenant`, new `TrialNotice`)
- Create: `prisma/migrations/20261205300000_free_trial/migration.sql`
- Create: `src/modules/instances/free-trial.ts`
- Test: `test/unit/config.test.ts`, `test/unit/free-trial.test.ts`

**Interfaces:**
- Produces: `config.freeTrialDays: number`, `config.freeRetentionDays: number`.
- Produces: `type TrialNoticeKind = 'trial_7d' | 'trial_1d' | 'trial_ended' | 'trial_deletion_warning' | 'trial_deleted'`.
- Produces: `trialDataUntil(trialEndsAt: Date, retentionDays: number): Date`.
- Produces: `trialAction(i: { trialEndsAt: Date | null; status: InstanceStatus }, now: Date, retentionDays: number): 'stop' | 'delete' | null`. It returns `'delete'` once `now >= dataUntil` (any status but `DELETING`/`DELETED`), `'stop'` once `now >= trialEndsAt` while the status is `ACTIVE`, `DEGRADED`, `STARTING` or `CONFIGURING`, else `null`.
- Produces: `dueTrialNotice(trialEndsAt: Date, now: Date, retentionDays: number, sent: TrialNoticeKind[]): TrialNoticeKind | null`. It follows the chain order: never an earlier kind after a later one has been sent, and `trial_deleted` is never returned.

- [ ] **Step 1: Tests:**
  - Config defaults (`0`, `14`) and a negative value refused.
  - `trialAction`: before the end gives `null`; at the end with `ACTIVE` gives `'stop'`; at the end with `STOPPED` gives `null`; at `dataUntil` with `STOPPED` gives `'delete'`; `trialEndsAt: null` gives `null`.
  - `dueTrialNotice`: gives `trial_7d` at day 7; gives `trial_1d` at day 13 even if `trial_7d` was missed; gives no `trial_7d` after `trial_1d` was sent; gives `trial_deletion_warning` at `dataUntil - 7d`.
- [ ] **Step 2: Run** `pnpm vitest run test/unit/config.test.ts test/unit/free-trial.test.ts` → FAIL.
- [ ] **Step 3: Implement** the settings, the schema, the migration (`--create-only`, fixed folder name), `pnpm prisma generate`, and the pure functions.
- [ ] **Step 4: Run** → PASS; `pnpm build`.
- [ ] **Step 5: Commit** `feat(instances): free trial settings, schema and lifecycle`

### Task 2: Creation sets the trial; one per account; slots

**Files:**
- Modify: `src/http/customer-routes.ts:114-147` (free instance creation)
- Modify: `src/modules/instances/free-beta.ts:9-28` (`freeBetaUsed`, `reservedInvites` SQL)
- Modify: `src/modules/instances/node-scheduler.ts:50-51,85` (an ended trial, `trialEndsAt <= now` on a free plan, counts its `storageMb` only, not CPU or RAM: it is stopped and can only come back through a paid upgrade, which reserves its own capacity through `select`. Without this, ended trials hold full node budget for 14 days after their slot was handed to someone new, and new trials fail placement.)
- Test: `test/integration/free-beta.test.ts` (or the file covering free creation), `test/integration/customer-auth.test.ts` if creation lives there

**Interfaces:**
- Free creation with `freeTrialDays > 0`, in the same transaction as the instance row:
  - Refuse with `409 free_trial_used` when `Tenant.freeTrialUsedAt` is set, unless this is a replay of the same `Idempotency-Key`.
  - Otherwise set `Instance.trialEndsAt = createdAt + freeTrialDays` and `Tenant.freeTrialUsedAt = now`.
- `freeBetaUsed` counts free instances that are not `DELETED` and have `trialEndsAt` null or in the future. `reservedInvites` mirrors this in its `NOT EXISTS` clause. `now` is passed in.

- [ ] **Step 1: Tests:**
  - A new free instance gets `trialEndsAt` 14 days out, and the tenant is marked.
  - A second free instance on the same account answers `free_trial_used`, also after the first was deleted.
  - A replay returns the same instance.
  - With `FREE_TRIAL_DAYS=0`, nothing changes.
  - An ended trial does not count in `freeBetaRemaining`.
  - `NodeScheduler.select` on a node holding an ended trial counts its disk but not its CPU or RAM (`test/integration/multi-node-fleet.test.ts` or `test/unit/node-scheduler.test.ts`).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(instances): start a 14-day trial on free instances, one per account`

### Task 3: Trial tick (emails, stop, delete) and the start guard

**Files:**
- Create: `src/modules/instances/trial-tick.ts`
- Modify: `src/modules/billing/billing-tick.ts:75-133` (call `TrialTick.runOnce(now)` after the subscription pass; add `trialStopped`, `trialDeleted` and `trialEmails` to `TickSummary`)
- Modify: `src/modules/billing/email-templates.ts` (`EmailKind` gains the five trial kinds, `EmailContext` gains `trialEndsAt?`, `dataUntil?`, `offer?: { planName: string; firstIdr: number; monthlyIdr: number } | null`; Indonesian copy for each)
- Modify: `src/modules/billing/billing-service.ts:911` (`sendEmail` accepts `instanceId?` and uses the instance name when there is no subscription)
- Modify: `src/http/customer-routes.ts:166-177` (start/restart guard: free instance with `trialEndsAt <= now` → `409 free_trial_ended`)
- Modify: `src/main.ts` (wire `TrialTick` with prisma, commands, billing, config)
- Test: `test/integration/trial-tick.test.ts`, `test/unit/email-templates.test.ts`, `test/integration/customer-routes*.test.ts` (start guard)

**Interfaces:**
- Produces: `class TrialTick { constructor(d: { prisma; commands: InstanceCommands; billing: Pick<BillingService, 'sendEmail'>; mailerEnabled: boolean; retentionDays: number; logger; offer: () => Promise<{ planName: string; firstIdr: number; monthlyIdr: number } | null> }); runOnce(now: Date): Promise<{ stopped: number; deleted: number; emails: number }> }`.
- It works in batches of free instances with `trialEndsAt` set and status not `DELETED`. For each one it runs `trialAction`, records `InstanceEvent` rows (`trial.ended`, `trial.retention_elapsed`), and sends the due notice with claim-then-send on `TrialNotice` (release the claim when sending fails).

- [ ] **Step 1: Tests** in `trial-tick.test.ts`, each with an injected clock:
  - `sends trial_7d once`.
  - `stops the instance at the end and sends trial_ended`.
  - `a stopped trial cannot be started (free_trial_ended)`.
  - `deletes after 14 days and sends trial_deleted once`.
  - `does not delete while an upgrade payment is pending`.
  - `mail off: stop and delete still happen`.
  - `a failed send is retried next tick`.
  - `instances with trialEndsAt null are never touched`.
  - Email template snapshot tests for the five kinds, with and without `offer`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS (or "type-checked, not run" if Postgres or Docker is unreachable).
- [ ] **Step 5: Commit** `feat(instances): trial reminders, stop and deletion`

### Task 4: Upgrade brings a stopped trial back

**Files:**
- Modify: `src/modules/billing/billing-service.ts:868+` (`applyPlanChange`: clear `trialEndsAt`; start a `STOPPED` instance instead of restarting it)
- Test: `test/integration/billing-upgrade.test.ts`

- [ ] **Step 1: Tests:**
  - `upgrade of an ended trial: after payment the instance is ACTIVE on the paid plan, trialEndsAt is null, data volume unchanged`.
  - `upgrade during the trial clears trialEndsAt`.
  - `the trial tick ignores an instance once it is on a paid plan`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(billing): upgrading an ended trial restarts the same instance`

### Task 5: Dashboard, landing, docs, terms

**Files:**
- Modify: instance view (`InstanceView` in `src/modules/instances/instance-service.ts`) gains `trialEndsAt` and `trialDataUntil` (ISO or null); `apps/web/src/lib/api/types.ts`, `customer.ts`, `mock.ts`
- Create: `apps/web/src/components/app/trial-banner.tsx`:
  - During the trial: `t("Free trial ends on {date} ({days} days left).")` plus the offer and an outline button `t("Keep it running")` linking to `/instances/{id}/billing`.
  - After it: `t("Your free trial has ended. The agent is stopped and your data is kept until {date}.")` plus the button `t("Continue with {plan}")`.
- Modify: `apps/web/src/app/(app)/instances/[id]/page.tsx` (render the banner above `FreeUpsell`), the start control (shows the banner's button instead of Start when ended), `use-hermes.ts` error mapping for `free_trial_ended` and `free_trial_used`, `i18n-id.ts`
- Modify: `apps/landing/src/components/site/free-beta.tsx`, `hero.tsx` ("Coba gratis 14 hari"), `apps/landing/src/app/syarat-layanan/page.tsx` (trial terms: 14 days, stop, 14 days of kept data, deletion, one trial per account), `apps/landing/src/app/kebijakan-privasi/page.tsx:95-104` (section 5 retention list gains the trial line: stopped after 14 days, deleted 14 days later), waiting-list invite email copy in `src/modules/waitlist/`
- Modify: `apps/docs/content/docs/(panduan)/paket-dan-penagihan.mdx`, API reference rows for the instance object and the two error codes
- Test: `apps/web/test/trial-banner.test.ts`, `apps/landing/test/site.test.ts`

- [ ] **Step 1: Tests:**
  - The banner shows the days left and the offer during the trial.
  - The banner shows the stopped text and the "Continue" link after the end.
  - No banner when `trialEndsAt` is null.
  - The `id` copy reads right.
  - The landing hero says "Coba gratis 14 hari".
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(web,landing): show the free trial and its end`

### Task 6: Checks, existing users, go-live

- [ ] Run all checks:
  - Root: `pnpm build && pnpm test:unit`.
  - `apps/web` and `apps/landing`: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`.
  - `apps/docs`: `pnpm typecheck && pnpm lint`.
  - `git diff --check`.
- [ ] Create `scripts/set-free-trial-end.ts <ISO date>`. For every live free instance with `trialEndsAt` null, it sets `trialEndsAt` to the given date and marks its tenant `freeTrialUsedAt`. It prints counts only, and is idempotent.
- [ ] Update `docs/CURRENT_STATE.md` and `docs/setup.md` (settings, script, go-live order).
- [ ] Commit `docs: record the free trial`.
- [ ] Go-live (owner, in this order):
  1. Run the Singapore moves.
  2. Deploy the backend (migration), then the dashboard, landing and docs, with `FREE_TRIAL_DAYS` still `0`.
  3. Send the announcement to existing free users (private outreach note, template F). The terms change is in it, at least 14 days before their date.
  4. Run `pnpm tsx scripts/set-free-trial-end.ts <announcement + 30 days, 23:59 WIB>`.
  5. Set `FREE_TRIAL_DAYS=14`, `FREE_RETENTION_DAYS=14`, and restart the backend.
  6. Watch the first `trial_7d` emails and the first stop in the admin Audit and Instance pages.
