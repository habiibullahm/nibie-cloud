# Operational handover: Nibie Cloud and Nibie Console

Effective date: 2026-12-29. Target launch: 2027-01-01 WIB.

This guide defines how Nibie Console (`https://console.nibie.app/`) delivers assisted AI agent implementations on top of Nibie Cloud (`https://cloud.nibie.app/`) using manual founder-assisted handoff. There is no shared database, no shared authentication or SSO merger, and no automated cross-product provisioning API.

## 1. Product ownership boundaries

| Product | Owns |
| --- | --- |
| **Nibie Cloud** | Managed AI agent hosting SaaS (Hermes `v0.23.1` runtime), dedicated container + volume isolation, self-service onboarding, customer dashboard, recurring hosting billing (QRIS and wallet), backups, monitoring, egress controls, and Web/Mobile/Telegram connection setup. |
| **Nibie Console** | Optional assisted AI implementation services, service catalog, inquiries, discovery, scoping, quotation, manual implementation-fee confirmation, delivery checklist, and handover. |
| **NibieRouter** | AI model access, included credits, API keys, and pay-as-you-go AI usage. |
| **AI CRM** | An implementation use case delivered through Console on top of Cloud, not a standalone Nibie product. |

## 2. Supported plans and commercial boundary

Individuals and businesses use the same existing Nibie Cloud hosting plans. Do not create a separate Business recurring SKU or add implementation fees into Cloud checkout.

| Plan | Monthly price | Specs (Jakarta) | AI usage |
| --- | --- | --- | --- |
| `Hosting` | Rp 25.000 / month (Rp 10.000 first month for eligible accounts) | 1 CPU, 1 GiB RAM, 10 GiB XFS | Bring your own API key (BYOK) or separate NibieRouter AI balance |
| `Hosting + Kredit AI` | Rp 50.000 / month | 1 CPU, 1 GiB RAM, 10 GiB XFS | Includes US$1.5 NibieRouter credit per paid period |

- Assisted implementation fees are quoted and collected exclusively by Nibie Console.
- Hosting subscriptions and renewals are billed exclusively inside Nibie Cloud.
- Supported access channels: Hermes Webapp, Hermes Mobile, and optional Telegram bot.
- Out of scope for this launch: WhatsApp integration, managed n8n, general application hosting, custom chat frontends, broad Hermes `v1.0.8` rollout, and VPS/infrastructure expansion.

## 3. Link contract

Use the agreed Console CTA targets from Cloud (`habiibullahm/nibie-cloud#183` and `habiibullahm/nibie-console#26`, superseding the earlier `#25` release reference; `#25` remains the Console tracking issue):

- General assisted implementation intake: `https://console.nibie.app/#mulai`
- Preselected service intake: `https://console.nibie.app/?layanan=<key>#mulai` (keys: `ai-agent`, `ai-crm`, `ai-marketing`, `ai-support`, `ai-operations`, `white-label`)
- Console pricing section: `https://console.nibie.app/#harga`

Release Nibie Console (`#26`) **before** deploying Cloud PR `#183` so `#mulai` resolves to the live intake section.

## 4. Manual founder-assisted delivery workflow

1. **Capacity check before committing a start date.** Run a read-only capacity check on the runtime host (see [capacity.md](capacity.md)) and confirm plan stock (`stockLeft`) and whole-server cap headroom before confirming a deployment date. Prefer upgrading an existing eligible trial instance in place rather than creating a replacement instance.
2. **Cloud customer account.** The customer registers directly in the Cloud dashboard (`/dashboard/register`). Never collect or store the customer's Cloud password in Console.
3. **Existing hosting subscription.** The customer selects an available hosting plan (or upgrades an existing trial instance) and pays directly through Cloud (QRIS or wallet).
4. **Agent provisioning.** Confirm the instance reaches `ACTIVE`, verify `Hermes v0.23.1`, and confirm allocated CPU, RAM, storage, and AI provider health on the Overview screen.
5. **Authorized configuration and channel setup.** The customer supplies their own credentials directly in Cloud or the approved Hermes interface. Apply only the approved implementation instructions, non-sensitive knowledge files, or supported local skill workflow for the agreed scope.
6. **Verified AI task and handover.** Run at least one real approved task and verify a useful LLM reply with the customer (a running container or non-empty session list alone does not prove successful AI inference). Hand over ownership of the Cloud account, billing renewals, credentials, and ongoing usage limits to the customer.

## 4a. Founder-owned live Cloud agent acceptance gate

Console verified chat-only AI CRM template installation with real inference (`16/16` checks) in a local Hermes `v0.23.1` container using Cloud's hardening flags. Do not repeat those local tests unless the template or image changes.

Local container checks are **not** production proof. Before accepting pilot implementation deliveries, run one repeatable acceptance test on a **founder-owned Cloud agent only** (never modify customer agents):

1. Install the approved chat-only AI CRM template inside the founder-owned Cloud agent.
2. Execute real upstream LLM inference and confirm a coherent reply (do not treat container boot or non-empty `/api/sessions` as proof).
3. Run one representative business workflow end to end.
4. Restart the instance and verify persistent state and configuration survive.
5. Verify tenant and credential isolation (no shared credentials, no host secrets exposed, no cross-tenant access).
6. Record idle and active CPU, RAM, and XFS storage consumption.
7. Roll back the template configuration cleanly to the baseline state.
8. Remove all temporary synthetic test records.

## 5. Free-trial cutoff and post-cutoff verification

- New Starter Free trials close at `2027-01-01 00:00 WIB` (`FREE_TRIAL_CLOSES_AT`, default `2027-01-01T00:00:00+07:00`).
- Do **not** set `FREE_TRIAL_DAYS=0` to close trials (that would stop ending existing trials).
- Trials started on or before `2026-12-31 23:59:59 WIB` keep their full 14-day runtime and 14-day data retention window. Do not delete live instances or shorten retention to free capacity.

Safe post-cutoff verification at `2027-01-01 00:05 WIB`:

1. Confirm `GET /api/v1/public/beta-slots` returns `{"total":0,"remaining":0}` (read-only).
2. Using an authorized founder or test account without an active free trial, confirm new Starter Free creation fails with `409 free_trial_closed`.
3. Confirm existing running trials and paid subscriptions remain `ACTIVE` and unaffected via `/healthz` and read-only status checks.
4. If any check diverges, halt new outreach immediately, verify `FREE_TRIAL_CLOSES_AT` on the backend host (never swap to `FREE_TRIAL_DAYS=0`), and escalate to the founder before any config change.

## 5a. Capacity gate (`2027-01-03 WIB`) and sequential pilot rollout

Keep provisioning five Business pilot customers on **HOLD** until a read-only capacity recheck on the runtime host verifies actual headroom on or after `2027-01-03 WIB`:

- Check actual trial expirations, retained volumes, and scheduler reservations (do not assume expiration immediately frees every resource).
- Record running and suspended instances, `NodeScheduler` admission limits, host available RAM against the mandatory 2 GiB safety buffer, XFS storage headroom, concurrent inference resource usage, and existing customer service health.
- Recalculate all three five-customer scenarios: **(A)** 5 existing trial conversions, **(B)** 3 conversions + 2 new deployments, and **(C)** 5 new deployments.
- Do **not** raise scheduler limits, shorten retention, delete customer data, or purchase infrastructure to force a GO verdict.
- Once both the capacity recheck and the founder-owned live Cloud agent test pass, roll out **sequentially**: start with **1 pilot customer**, confirm stability and real inference, then expand up to 5.

## 6. Release order, deployment timing, and rollback

Canonical order (each production step requires explicit founder authorization):

1. **Cloud `#206`** (`fix/order-return-recovery`): backend first, then dashboard (`apps/web`). No database migration.
2. **Nibie Console** (`habiibullahm/nibie-console#26`, superseding earlier `#25` release ref): merging deploys Console; must be live **before** Cloud `#183`.
3. **Cloud `#183`** (`feat/month3-landing-repositioning`): rebuild/deploy static landing (`apps/landing`).
4. **Cloud `#207`** (`feat/agent-activation-guidance`): dashboard (`apps/web`), conflict-free with `#206`. No backend change or migration.
5. **Cloud docs PR `#209`** (`docs/launch-readiness-console-handoff`): docs only.

Deployment timing note for `#206`: the VPS pull timer (`ops/host/hermes-auto-deploy.sh`) waits for `main` CI before building and recreating the backend (~7–12 min), while Cloudflare Workers Builds publishes `apps/web` faster (~2–3 min). Either deploy `#206`'s backend commit first using `ops/host/deploy.sh` before merging `#206`, or accept the short fail-closed payment-return banner window while SumoPod webhooks remain unaffected.

Rollback:
- **Backend (`#206`):** pause `hermes-pull-deploy.timer` (or revert `main`) so the 2-minute timer does not redeploy the commit, keep `-f deploy/compose.fleet.yaml` whenever `/etc/hermes-cloud/fleet/fleet.json` exists, set `BACKEND_TAG` to the previous image tag, and run `up -d --force-recreate backend`. Zero schema changes to revert.
- **Dashboard (`#206` / `#207`):** roll back the `nibie-cloud-web` Cloudflare Workers deployment to the prior version.
- **Landing (`#183`):** roll back the `nibie-cloud-landing` Cloudflare Workers deployment to the prior version.

## 7. Maintenance-first operating model (post-launch)

Feature freeze remains active until the `2027-01-01` launch stabilizes (only release blockers, security patches, regressions, and critical operational issues). Afterwards, Nibie Cloud operates maintenance-first using existing monitoring, CI/CD, GitHub issues, and runbooks (no new monitoring platform or admin app):

- **Priorities:** availability, customer activation, payment reliability, security, resource utilization, backup and recovery, upstream Hermes compatibility, support, and infrastructure cost efficiency.
- **Minimal metrics (actual values and financial data stay in private founder records, never in Git):** paying customers, monthly recurring revenue, trial-to-paid conversion, successful agent activation, successful first AI response, payment failures, infrastructure utilization, agent availability, customer support incidents, and hosting/inference contribution margin.

## 8. Related runbooks

- [capacity.md](capacity.md) — host measurement format and expansion thresholds.
- [runbook-payments.md](runbook-payments.md) — SumoPod webhook checks and payment outcomes.
- [billing-go-live.md](billing-go-live.md) — billing env variables and rollback notes.
- [runbook-tenant-restore.md](runbook-tenant-restore.md) — daily volume backups and instance restore.
- [runbook-egress.md](runbook-egress.md) — egress policy checks and canary recovery.
- [runbook-free-first.md](runbook-free-first.md) — reversible `HIDE_PRO_PLANS` switch.
