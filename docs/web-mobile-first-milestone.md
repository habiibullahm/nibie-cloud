# Web & Mobile-first repositioning milestone

**Status:** local branch `feat/web-mobile-first` (stacked on PR #153 release preparation). Not merged or deployed.
Telegram remains fully supported and optional. Prices unchanged (Hosting Rp25.000/month; Web & Mobile included; AI
inference separate). Stop at founder visual approval.

## Architecture and onboarding audit

- Customer entry: landing CTA → `/dashboard/register` → `/deploy` → instance Overview. Provider is NibieRouter
  (auto) or BYOK; provider and Telegram settings are per instance and applied on container recreate.
- Telegram-first surfaces found: Quickstart headline and third step; Overview Health row and primary Telegram button;
  Configuration default tab `telegram` and free-plan hint; payment-success, upgrade, support and docs CTA copy;
  landing hero/features/how-it-works/metadata/pricing metadata/privacy/invite email; docs quickstart/index/kelola
  instance/bantuan/keamanan; mock data and `i18n-id.ts` entries.
- Backend Telegram integration (`src/http/integration-routes.ts`, `src/modules/integrations/telegram-service.ts`,
  `runtime-env.ts`, `purge.ts`, `redact.ts`, `TelegramConnection`, `Secret`) is unchanged. Existing bots keep working.
- Web & Mobile Access (PR #153) is the primary channel: per-instance opaque HTTPS host, verified Nous ownership,
  Webapp + official Hermes Mobile, BYOK/NibieRouter untouched, no API keys created on activation.

## Implemented in this milestone

- **Quickstart:** three steps Deploy → AI provider → Open Hermes on Web & Mobile. Web & Mobile READY completes the
  channel; a legacy verified Telegram bot also completes it for existing customers. Telegram link is secondary and
  optional; never required for new onboarding.
- **Overview:** Web & Mobile Access card moved above status/health as the primary experience. Health labels Telegram
  as optional; AI provider button becomes primary when provider is not configured (unless a late-payment notice owns
  the primary action); Telegram button is optional.
- **Configuration:** default tab is AI provider; Telegram tab labeled optional and `?tab=telegram` deep link preserved;
  free-plan hint points to Web & Mobile first.
- **Copy:** payment success, upgrade, support and docs CTA point to Web/Mobile; landing hero, features, how-it-works,
  metadata, privacy and invite form updated; docs quickstart/index/kelola-instance/bantuan/keamanan updated and a new
  Indonesian `web-mobile.mdx` guide added with screenshots. Pricing/plans data unchanged.
- **Preview data:** mock API models Web & Mobile states (READY for active seeded instance, AUTH_REQUIRED for degraded,
  DISABLED for stopped) so the dashboard preview is interactive (activate → Client ID → verify/confirm → READY → disable).

## Migration impact on existing customers

- No database, API, secret purpose, or container config migration. Telegram routes, token encryption, allowlist,
  restart semantics, purge and redaction are untouched.
- Existing verified Telegram bots still count as a completed channel in Quickstart; Telegram health/settings remain
  reachable via Overview and `?tab=telegram`.
- Existing NibieRouter/BYOK configuration and instance volumes are preserved. Hosting price and AI billing unchanged.
- New customers no longer need Telegram; they can use Web & Mobile and optionally add Telegram later.

## Advanced configuration — Hermes Console assessment

- **First-party chat/Webapp console:** use the official Hermes Webapp and Mobile as the console experience (link from
  the dashboard). Do not embed chat in the Nibie dashboard; it would duplicate upstream auth and add cookie/Origin/CSP
  complexity. This is the recommended direction.
- **Shell console:** keep hidden/out of scope. A secure future version would need a control-plane intermediary with
  tenant ownership checks, idle/session timeouts, rate limits, audit logging, no Docker socket/host paths, and no public
  exposure of container port 8642; do not introduce unrestricted terminal access.
- **Additional upstream messaging platforms:** avoid custom Nibie forms per platform. Preferred path is Hermes-native
  configuration through the official Webapp/Console where upstream supports it. If Nibie must broker credentials, use a
  single metadata-driven connection form backed by the existing encrypted SecretStore + runtime env injection, OWNER-only
  and gated on verified Web & Mobile ownership, with allowlisted env keys per platform and no raw token display. Validate
  upstream support before implementing; do not invent provider APIs.

## Previews and verification

- Dashboard interactive preview: `pnpm dev` in `apps/web` (port 3100) with
  `NEXT_PUBLIC_MOBILE_ACCESS_ENABLED=true`; open `/dashboard/quickstart`, `/dashboard/instances/<active-id>`,
  `/dashboard/instances/<active-id>/configuration`. Mock mode simulates Web & Mobile states.
- Landing interactive preview: `pnpm dev` in `apps/landing` (port 3300); check `/`, `/harga`, `/kebijakan-privasi`.
- Checks: dashboard typecheck, lint, 305 tests and build pass; landing/docs/CI checked on push; backend untouched.
- **Founder visual approval is required before merge/deploy.** No production changes were made.
