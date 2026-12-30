# Nibie Cloud dashboard (`apps/web`)

Customer dashboard for Nibie Cloud, built from `docs/prd.md` §4 and the root `DESIGN.md`.
Next.js (App Router) + TypeScript + Tailwind v4 + shadcn/ui (Radix, new-york style), Lucide icons,
TanStack Query. Dark-neutral theme only.

Status: **preview**. It runs fully on mock data, or against the backend's existing instance
endpoints in live mode. Customer sign-in uses Supabase Auth only when `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are set (publishable key only); otherwise the auth screens stay a preview. Billing is a UI shell. The app is served under `basePath` `/dashboard`.

## Run

```bash
cd apps/web
pnpm install            # or: npx pnpm@10.28.0 install
pnpm dev                # http://localhost:3100/dashboard
```

Checks: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`.

Tips: `/instances?empty` shows the empty state, and adding `?fail` to any page makes every preview
endpoint fail so you can see the error states. Mock data lives in the browser and resets on reload
(the three seeded instances keep fixed ids so deep links work; instances you deploy do not).

## Data modes

Set `NEXT_PUBLIC_HERMES_API_MODE` in `.env.local` (see `.env.example`).

| Mode | Instances (list, get, status, events, create, start, stop, restart, delete) | Everything else |
| --- | --- | --- |
| `mock` (default) | In-browser mock (`src/lib/api/mock.ts`) that follows the backend's action guards | Mock |
| `live` | Backend `/api/v1/tenants/:tenantId/instances…` via the dev bridge | Mock, labelled "Preview data" |

The **dev bridge** (`src/app/api/hermes/[...path]/route.ts`) keeps `HERMES_ADMIN_TOKEN` on the
server, pins one tenant from `HERMES_DEV_TENANT_ID`, and forwards only the allowlisted method/path
pairs in `src/lib/api/proxy-rules.ts` (UUID ids only). It never runs in a production build: it
holds the operator token and has no user authentication. Local development only.

Sections without a backend endpoint yet (PRD §15): regions, usage, files, console, backups, custom
domain, account (in `customer` mode provider config, Telegram and logs are real, see below). In `mock` and `live` each is
marked with a "Preview data" tag. `customer` mode never shows sample data: those pages are hidden
(`CUSTOMER_SECTIONS` in `instance-frame.tsx`) and their API calls answer empty or reject with `501 not_available`
(`src/lib/api/customer.ts`, tested in `test/customer-api.test.ts`).

## Design system

[DESIGN.md](../../DESIGN.md) defines typography, tokens, themes and composition.
The dashboard imports [the shared theme](../cloud-ui/theme.css) and re-exports shared
shadcn/ui primitives from `@hermes-cloud/ui`. Keep app-specific controls in `src/components/ui`
until another surface needs them. Test Light, Dark and System with the landing page.

## Design read

Written down so each choice has a reason (antislop R-31, R-37). The full review is in
[`anti-slop/`](anti-slop/).

- **Job of the screens:** an operator-style console for one person's agents. The decision on most
  screens is "is my agent healthy, and what do I do next", so status and the next action lead.
- **Touch targets:** on coarse pointers every control gets at least a 44x44px hit area through the
  `hit-area` utility in `globals.css` (an invisible `::after`, so nothing moves on desktop). Text
  inputs grow to 44px on touch.
- **Honest placeholders:** Sections
  without a backend carry a "Preview data" note (tap to read why); controls with no backend carry a
  "Coming soon" label and a `TODO` in code.

## Layout

```
src/app/(auth)/            sign-in, register (email code + Google + Turnstile), set-password, auth/confirm (email link
                           landing for invites and resets), auth/callback (Google return); real when Supabase is configured
src/app/(app)/instances/   list, and [id]/ with overview, access, monitor, logs, configuration,
                           files, console, backups, billing (Upgrade & Renew), domain
src/app/(app)/deploy/      deployment page (PRD §4.2)
src/app/(app)/account/     account shell
src/app/api/hermes/        dev bridge to the backend
src/components/ui/         shadcn/ui primitives
src/components/app/        domain components (status badge, actions, progress, chart…)
src/lib/api/               types, status mapping, mock, live client, proxy rules
src/hooks/use-hermes.ts    TanStack Query hooks
test/                      Vitest unit tests
```

## Deploy to Cloudflare (Worker)

The dashboard runs as a Cloudflare Worker (`nibie-cloud-web`) through the OpenNext adapter, at
`https://cloud.nibie.app/dashboard`. `wrangler.jsonc` and `open-next.config.ts` hold the setup.

```bash
pnpm cf:build      # Next build + Worker bundle in .open-next/
pnpm cf:preview    # same, then serves it locally with wrangler dev (workerd)
pnpm cf:deploy     # build + deploy (needs a logged-in wrangler or CLOUDFLARE_API_TOKEN)
```

`NEXT_PUBLIC_*` values are inlined at build time, so they must be set where the build runs (the
Workers Builds settings, or your shell for `cf:deploy`). Set `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; the publishable key is public, never use a secret key.
The Worker must be routed to `cloud.nibie.app/dashboard*` (Workers & Pages, the Worker, Settings,
Domains & Routes). Verified locally with `wrangler dev`; not yet deployed to a real account.

## Sign-up and sign-in

With the Supabase variables set, `src/app/(auth)/auth-card.tsx` is real:

- **Email.** Register sends Supabase's "Confirm signup" email; the person types the code from it and `verifyOtp` signs
  them in, then `/deploy`. The field takes exactly `NEXT_PUBLIC_EMAIL_CODE_LENGTH` digits (default 6), which must match
  the project's "Email OTP length" in Supabase. Signing in with an email
  that was never confirmed opens the same code step. "Send a new code" waits 60 seconds. The email template must contain
  `{{ .Token }}`. Error texts come from `src/lib/auth/signup.ts`, never from Supabase's own wording.
- **Google.** `signInWithOAuth` with PKCE returns to `/dashboard/auth/callback`, which exchanges the code and opens
  `/deploy` for an account created in the last two minutes, `/instances` otherwise. Supabase's Redirect URLs must allow
  `https://cloud.nibie.app/**` and, for local work, `http://localhost:3500/**`. On register the terms box (first on the
  card) must be ticked before either button works.
- **Turnstile.** With `NEXT_PUBLIC_TURNSTILE_SITE_KEY` every email call carries a token
  (`src/components/auth/turnstile.tsx`, no npm package). Supabase enforces it only after "Enable Captcha protection" is
  switched on there; do that after this dashboard is live, or every older client is refused.

After a deploy the dashboard opens the instance overview, where provisioning is shown live. NibieRouter is attached by
the backend within about 30 seconds (the AI provider tab says so and refreshes by itself), so the bot token is the one
thing left to add: "Connect Telegram" is the overview's primary button until a bot is set, and Telegram is the first
Configuration tab.

## Customer API mode

`NEXT_PUBLIC_HERMES_API_MODE=customer` talks to the backend customer API (`src/http/customer-routes.ts`)
straight from the browser, with the signed-in user's Supabase access token as a bearer header; the backend
derives the tenant from the token. Set `NEXT_PUBLIC_HERMES_API_URL` (public origin, no path) next to the two
Supabase variables, all at build time. Real: instance list, get, status, events, create, start, stop,
restart, delete, `/me`, `/plans`, billing, the AI provider and Telegram settings
(`src/http/integration-routes.ts`, mapped in `src/lib/api/integrations.ts`) and the container logs. The
Configuration page needs a model name and numeric Telegram user IDs (the backend denies everyone else by
default), asks for the key or token again on every save (the backend never returns them), and shows a
restart notice while `restartRequired` is true. BYOK presets (`src/lib/api/providers.ts`) are NibieRouter
(own account), OpenAI, OpenRouter, Google Gemini, DeepSeek, Groq, Mistral AI, xAI and a custom URL; Anthropic is left out because the backend tests a provider with a Bearer
`GET /models`. NibieRouter is attached by Nibie Cloud; a customer on their own key picks NibieRouter and saves to get it
back (`POST /instances/:id/providers/nibierouter`: a new key, the instance restarts). Once it is attached, a
"NibieRouter model" card lists the router's models with prices (free models only on a free plan) and saves the choice
(`GET /instances/:id/models`, `PUT /instances/:id/providers/model`). The plan of an instance comes from its own
`planId` (or its subscription), never from sample metadata. Features without a backend are hidden, not faked. Without the URL or the
Supabase variables the app falls back to labelled mock data. Backend prerequisites: `SUPABASE_URL`,
`DASHBOARD_ORIGIN` (exact origin, for CORS), `BETA_ALLOWED_EMAILS` (creation is refused with 403
`provisioning_not_enabled` for other accounts) and at least one active plan row.
