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

Use the agreed Console CTA targets from Cloud (`habiibullahm/nibie-cloud#183` and `habiibullahm/nibie-console#25`):

- General assisted implementation intake: `https://console.nibie.app/#mulai`
- Preselected service intake: `https://console.nibie.app/?layanan=<key>#mulai` (keys: `ai-agent`, `ai-crm`, `ai-marketing`, `ai-support`, `ai-operations`, `white-label`)
- Console pricing section: `https://console.nibie.app/#harga`

Release Nibie Console **before** deploying Cloud PR `#183` so `#mulai` resolves to the live intake section.

## 4. Manual founder-assisted delivery workflow

1. **Capacity check before committing a start date.** Run a read-only capacity check on the runtime host (see [capacity.md](capacity.md)) and confirm plan stock (`stockLeft`) and whole-server cap headroom before confirming a deployment date. Prefer upgrading an existing eligible trial instance in place rather than creating a replacement instance.
2. **Cloud customer account.** The customer registers directly in the Cloud dashboard (`/dashboard/register`). Never collect or store the customer's Cloud password in Console.
3. **Existing hosting subscription.** The customer selects an available hosting plan (or upgrades an existing trial instance) and pays directly through Cloud (QRIS or wallet).
4. **Agent provisioning.** Confirm the instance reaches `ACTIVE`, verify `Hermes v0.23.1`, and confirm allocated CPU, RAM, storage, and AI provider health on the Overview screen.
5. **Authorized configuration and channel setup.** The customer supplies their own credentials directly in Cloud or the approved Hermes interface. Apply only the approved implementation instructions, non-sensitive knowledge files, or supported local skill workflow for the agreed scope.
6. **Verified AI task and handover.** Run at least one real approved task and verify a useful LLM reply with the customer (a running container or non-empty session list alone does not prove successful AI inference). Hand over ownership of the Cloud account, billing renewals, credentials, and ongoing usage limits to the customer.

## 5. Free-trial cutoff and customer obligations

- New Starter Free trials close at `2027-01-01 00:00 WIB` (`FREE_TRIAL_CLOSES_AT`, default `2027-01-01T00:00:00+07:00`).
- Do **not** set `FREE_TRIAL_DAYS=0` to close trials (that would stop ending existing trials).
- Trials started on or before `2026-12-31 23:59:59 WIB` keep their full 14-day runtime and 14-day data retention window. Do not delete live instances or shorten retention to free capacity.

## 6. Release order and rollback

Recommended order (each production step requires explicit founder authorization):

1. **Cloud `#206`** (`fix/order-return-recovery`): backend first, then dashboard (`apps/web`). No database migration.
2. **Nibie Console** (`habiibullahm/nibie-console#25`): deploy before Cloud `#183`.
3. **Cloud `#183`** (`feat/month3-landing-repositioning`): rebuild/deploy static landing (`apps/landing`).
4. **Cloud `#207`** (`feat/agent-activation-guidance`): dashboard (`apps/web`), conflict-free with `#206`. No backend change or migration.
5. **Cloud docs PR** (`docs/launch-readiness-console-handoff`): docs only.

Rollback:
- **Backend (`#206`):** redeploy the previous backend image tag; zero schema changes to revert.
- **Dashboard (`#206` / `#207`):** roll back the `nibie-cloud-web` Cloudflare Workers deployment to the prior version.
- **Landing (`#183`):** roll back the `nibie-cloud-landing` Cloudflare Workers deployment to the prior version.

## 7. Related runbooks

- [capacity.md](capacity.md) — host measurement format and expansion thresholds.
- [runbook-payments.md](runbook-payments.md) — SumoPod webhook checks and payment outcomes.
- [billing-go-live.md](billing-go-live.md) — billing env variables and rollback notes.
- [runbook-tenant-restore.md](runbook-tenant-restore.md) — daily volume backups and instance restore.
- [runbook-egress.md](runbook-egress.md) — egress policy checks and canary recovery.
- [runbook-free-first.md](runbook-free-first.md) — reversible `HIDE_PRO_PLANS` switch.
