# Browser end-to-end tests (`e2e`)

Playwright tests that drive a real Chromium against the landing page, the dashboard and the backend.
Plan and reasoning (Indonesian): [`docs/superpowers/plans/2026-11-15-browser-automation-testing.md`](../docs/superpowers/plans/2026-11-15-browser-automation-testing.md). Standalone package (own `package.json` and lockfile).

| Tier | What runs | Secrets | Command |
| --- | --- | --- | --- |
| **T0** | Landing export + dashboard on mock data | none | `pnpm test:t0` |
| **T1** | Dashboard (customer mode) + real backend + Postgres + Redis + stub containers + a Supabase project (shared with production by default, see T1) | yes | `pnpm stack:prep && pnpm test:t1` |
| **T2** | Read-only smoke test of production | smoke account only | `pnpm test:t2` |

## T0 (no secrets)

```bash
cd e2e && pnpm install
pnpm exec playwright install chromium     # once
pnpm build:t0                             # builds apps/landing (static export) and apps/web (mock mode)
pnpm test:t0
```

`playwright.config.ts` starts the servers itself: the landing export through `support/static-server.mjs` on 3300
(clean URLs and a 404 page, like Cloudflare) and `next start` for the dashboard on 3100. A server that already
runs on those ports is reused outside CI. Rebuild after changing app code; `pnpm build:t0` always rebuilds the
dashboard in mock mode, so run it again if `pnpm stack:prep` built the customer-mode variant last.

What T0 checks: every public page (status, title, heading, no console errors, no horizontal overflow at desktop and
phone width), the 404 page, the prices and plan links, the dashboard list, empty and error states, the deploy
flow, Stop / Start / Restart / Delete with their confirmations, keyboard behaviour, and axe accessibility (serious
and critical WCAG A/AA violations fail). Findings that were reported and are not fixed yet are listed in the spec
files (`KNOWN`, `test.fixme`) and show up as `known-a11y-issue` annotations in the report. When one is fixed the
test fails until its entry is removed.

## T1 (needs a Supabase project)

T1 signs in to real Supabase Auth, so it needs a project. Two ways:

- **Shared project, no secret key anywhere (current choice).** The tests use the existing customer project
  (`nibie-cloud-sgp`) and touch it as little as possible: three confirmed accounts and a few password sign-ins per run.
  The service-role key is never given to the tests or to GitHub. The backend under test runs on the runner against its own
  throw-away database and only reads the project's public signing keys. The three accounts are not in the production
  `BETA_ALLOWED_EMAILS`, so they cannot create a production instance.
- **Dedicated test project.** Also set `E2E_SUPABASE_SECRET_KEY`; the setup project then creates and recreates the users itself.

One-time setup for the shared project (Supabase dashboard, project `nibie-cloud-sgp`):
1. **Authentication** → **Users** → **Add user** → **Create new user**.
2. Create three users, with **Auto Confirm User** ticked and the **same** long random password (kept in the password manager):
   the addresses are the pattern `E2E_EMAIL_TEMPLATE` with `{key}` replaced by `e2e-lifecycle`, `e2e-outsider` and `e2e-login`
   (for example `yourname+e2e-lifecycle@gmail.com`).
3. Put these in `e2e/.env.e2e` locally, or as GitHub repository secrets (**Settings** → **Secrets and variables** → **Actions**):
   `E2E_SUPABASE_URL`, `E2E_SUPABASE_PUBLISHABLE_KEY`, `E2E_USER_PASSWORD`, `E2E_EMAIL_TEMPLATE`.
   Until the first three exist the T1 job skips itself with a notice. **The job still shows green**: read the "Run T1" step, not the job result.

Without any secret, T1 also runs against the local Auth service in `compose.local.yaml` (last run 2026-12-29, 12/12). Set `E2E_SUPABASE_URL=http://127.0.0.1:55321`,
any publishable key, a random password, a `service_role` JWT signed with the local key as `E2E_SUPABASE_SECRET_KEY`, and the 55433 / 56380 database and Redis
URLs. With Colima, start the Compose files directly (`pnpm dev:local` accepts only the default Docker socket) and set `DOCKER_SOCKET_PATH`.

Then: Docker must be running (Docker Desktop is fine), and `pnpm install` must have been run in the repository root and in `apps/web`.
- `pnpm stack:prep` brings up Postgres and Redis (`compose.yaml`), creates and migrates the `hermes_e2e` database,
  seeds the `demo-small` plan and the `local` node, builds `hermes-stub:0.2.0` if missing and builds the dashboard
  in customer mode against `http://127.0.0.1:3000` and the Supabase project.
- `pnpm test:t1` starts the backend (`pnpm --dir .. dev`, development mode, no disk quota, no egress rules, no
  billing, no router) and the dashboard, then runs: sign-in setup, login/logout, the beta gate, and the real
  deploy -> Stop -> Start -> Restart -> Delete lifecycle with Docker checks (`hermes-<id>` container and
  `hermes-data-<id>` volume).

Not covered yet: the Duitku checkout and callback (needs a billing-enabled backend and `https` return URL, see the
plan, section 7), provider and Telegram configuration, subscription grace and suspension.

## T2 (production, read-only)

Set `PROD_SMOKE_EMAIL` and `PROD_SMOKE_PASSWORD` (an account without instances that is not in
`BETA_ALLOWED_EMAILS`); without them the sign-in test is skipped. `PROD_BASE_URL` and `PROD_API_URL` default to
`https://cloud.nibie.app` and `https://api.cloud.nibie.app`. Nothing is created, changed or deleted.

## Rules

- No secret in the repository. `.env.e2e` and `.auth/` are git-ignored. The sign-in setup runs with trace, video and
  screenshots off, and so does everything in T1 and T2: the repository is public and CI artifacts can be downloaded.
- Locators use role and label only (`getByRole`, `getByLabel`), no CSS selectors, no `waitForTimeout`.
- T1 runs with one worker: one Docker daemon, one database, and the customer API rate limits creates (5 per 10 minutes).
- `pnpm typecheck` must pass before every commit.
