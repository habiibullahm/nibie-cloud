# @hermes-cloud/landing

Public landing page for **https://cloud.nibie.app** (the root). Product name: Nibie Cloud, published by
Nibie (`nibie.app`). The homepage is available in Indonesian and English. Other routes use Indonesian. It also carries the pages a payment-provider merchant review asks
for: prices in rupiah, contact, Terms of Service, refund policy and privacy policy.

Standalone package, like `apps/web` and `apps/docs` (own `package.json`, own lockfile, no pnpm workspace).
Read the root `DESIGN.md` before any UI change. shadcn/ui is the only component foundation.

| Route | Page |
| --- | --- |
| `/` | Hero, features, how it works, prices, FAQ |
| `/en` | English homepage with plan summaries and links to Indonesian plan selection |
| `/harga` | Prices |
| `/kontak` | Contact |
| `/syarat-layanan`, `/kebijakan-refund`, `/kebijakan-privasi` | Legal (drafts: the owner reads them before publishing) |

## Commands

```bash
cd apps/landing
pnpm install
pnpm dev                 # http://localhost:3300
pnpm typecheck && pnpm lint && pnpm test
pnpm build               # static export into out/
npx wrangler dev         # serves out/ exactly like the Worker (run pnpm build first)
```

## Where the content lives

- Prices, plan specs and the beta size: `src/lib/plans.ts` (the only place with numbers; covered by tests).
- Product name, operator, links, legal date: `src/lib/site.ts`. Update `legalUpdated` whenever a legal text changes.
- Copy: `src/components/site/*` and `src/app/*/page.tsx`.
- The hero grid and the light motion (CSS only, off under `prefers-reduced-motion`): the bottom of `src/app/globals.css`.
- `display`, `h2` and `lead` are marketing type tokens added to `DESIGN.md` for this package only.

## Public contact email: never in the repository

The repository is public. The contact address is read from the build variable `NEXT_PUBLIC_CONTACT_EMAIL`
(`.env.example` has the name only). Next.js inlines it at build time, so changing it needs a rebuild. When it
is empty or malformed the site hides the address and the "Minta akses beta" buttons open Telegram instead.

## Sign-up switch: `NEXT_PUBLIC_SIGNUP_OPEN`

Sign-up is open by default (owner decision, 2026-11-15): the main buttons ("Daftar dan pilih paket", "Pilih ...")
go to `/dashboard/register`. The build variable `NEXT_PUBLIC_SIGNUP_OPEN=false` closes it: the buttons then open an
email or Telegram invite request again (`ctaHref` in `src/lib/site.ts`; the hero badge and the closing text change
with it). It is inlined at build time, so a rebuild is needed in both directions. Close it if billing breaks.

## Free beta mode: `NEXT_PUBLIC_FREE_BETA_OPEN` and `NEXT_PUBLIC_API_URL`

While `NEXT_PUBLIC_SIGNUP_OPEN=false`, setting `NEXT_PUBLIC_FREE_BETA_OPEN=true` turns the main buttons into "Daftar beta gratis"
(`/dashboard/register`) and shows a live counter ("Sisa N dari 10 slot gratis"). The counter is fetched in the browser from
`${NEXT_PUBLIC_API_URL}/api/v1/public/beta-slots` (no secret; the public API address). When no slot is left the button becomes "Masuk
daftar tunggu" and a form (name, email, use case; `src/components/site/waitlist-form.tsx`) appears above the closing section, posting to
`${NEXT_PUBLIC_API_URL}/api/v1/public/waitlist`. The backend emails a confirmation link to `/daftar-tunggu/konfirmasi#t=<token>`, a
no-index page that posts the token after one click (`src/components/site/waitlist-confirm.tsx`); only confirmed people are invited by email as
slots open (`docs/setup.md`, "Waiting list").
Without `NEXT_PUBLIC_API_URL` the button falls back to the access-request email. If the counter cannot be read the page shows the button
without a number. Both variables are
inlined at build time, so a rebuild is needed in both directions. Without `NEXT_PUBLIC_FREE_BETA_OPEN`, the closed copy and the
access-request email are shown as before. The number of free slots itself is the backend setting `FREE_BETA_SLOTS`.

## Free trial label: `NEXT_PUBLIC_FREE_TRIAL_DAYS`

Set to the backend's `FREE_TRIAL_DAYS` (for example `14`) when the trial is switched on: the hero badge and the main button then say
"Coba gratis 14 hari". Unset, `0` or anything that is not a whole number leaves the page as it was. Inlined at build time. The terms
and privacy pages describe the trial unconditionally (draft text, see `docs/CURRENT_STATE.md`).

## Dashboard address: `NEXT_PUBLIC_DASHBOARD_URL`

The "Daftar" and "Masuk" links go to `/dashboard/register` and `/dashboard/sign-in` on the same origin, which is right in
production. For local development, where the dashboard runs on its own port, set `NEXT_PUBLIC_DASHBOARD_URL=http://localhost:3500/dashboard`
(`dashboardBase` in `src/lib/site.ts`; anything that is not an http(s) URL falls back to `/dashboard`). The local backend then
also needs `CORS_EXTRA_ORIGINS=http://localhost:3300` for the counter (`docs/setup.md`).

## Deploy: Cloudflare Worker `nibie-cloud-landing`

Static assets only (`wrangler.jsonc`, no `main`). The Worker name in the dashboard must equal `name` there.

1. Workers Builds, new project from `habiibullahm/nibie-cloud`, **root directory `apps/landing`**,
   build command `pnpm install && pnpm build`, deploy command `pnpm exec wrangler deploy`, preview builds off.
2. Build variable `NEXT_PUBLIC_CONTACT_EMAIL` (the public address). Rebuild after changing it.
3. Route `cloud.nibie.app/*` to `nibie-cloud-landing`. The dashboard route `cloud.nibie.app/dashboard*` and
   the future `/docs*` route are more specific, so they keep winning. The proxied `cloud` DNS record already exists.

Not verified yet: the real Cloudflare build and route (everything above was checked locally with `wrangler dev`).
