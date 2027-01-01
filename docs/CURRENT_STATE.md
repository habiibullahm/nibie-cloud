# Current State — Hermes Cloud

## 2027-01-01 · SEO recovery phase 3 (#236)

- **Dynamic docs sitemap (`apps/landing/src/app/sitemap.ts`).** Derives all public `/docs/*` URLs from `apps/docs/content/docs`, stripping route groups (such as `(panduan)`), mapping `index.mdx` to its parent route, excluding `meta.json` and dotfiles, and reading `lastModified` from `git log -1 --format=%cI` (omitted when unavailable). Output: 31 URLs (7 landing + 24 docs, 24 `lastmod` dates).
- **Docs canonical/redirect consistency (`apps/docs/wrangler.jsonc`).** Switched `assets.html_handling` from `auto-trailing-slash` to `drop-trailing-slash` so `/docs` and `/docs/api-reference` serve HTTP 200 directly without redirecting to a trailing slash, matching their Next.js canonical tags (`https://cloud.nibie.app/docs`, `https://cloud.nibie.app/docs/api-reference`).
- **Structured data (`apps/landing/src/lib/json-ld.ts`, `src/components/site/json-ld.tsx`).** Added `SoftwareApplication` + IDR `Offer` entries derived from `visiblePlans()` on `/`, `/en`, and `/harga`, plus `FAQPage` derived from the visible FAQ arrays on `/` (`getFaqItems()`) and `/en`.
- **Mobile CLS mitigations (`apps/landing`).** Reserved responsive minimum heights on `TrialNotice` (`min-h-[4.5rem] sm:min-h-14 md:min-h-10`) so post-hydration cutoff copy changes do not shift `<main>` vertically, and changed `FreeTierCta`'s live note from `empty:hidden` to `min-h-5` so dynamic slot/cutoff notes do not jump the layout.
- **Contextual Router links (`apps/landing`).** Linked `"NibieRouter"` to `https://router.nibie.app/models` in both ID and EN `HowItWorks` and `Features` copy.
- **Heading hierarchy (`apps/landing`).** Changed nav group labels in `SiteSearch` (`"Halaman"`, `"Produk"`) and the preview header in `HeroPreview` (`"Agen saya"`) from `<h2>` to `<p>` with unchanged visual styles.
- **Verification.** `apps/docs`: `pnpm typecheck`, `pnpm lint`, `pnpm cf:build` passed. `apps/landing`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (`9` files, `110/110` passed), `pnpm build` passed (17 CSP inline script hashes, header line 1329/2000 chars). Verified `out/sitemap.xml`, parsed JSON-LD on `index.html`/`en.html`/`harga.html`, docs canonicals in `apps/docs/out/`, and `0` nav `<h2>` tags.

## 2027-01-01 · New Year 2027 celebration overlay on customer dashboard (#234)

- Added a lazy-loaded, isolated New Year 2027 celebration overlay in `apps/web` (`NewYear2027Gate` + `NewYear2027Overlay`, dynamic `ssr: false` chunk) mounted in `(app)/layout.tsx` and restricted to non-admin customer dashboard routes.
- Renders custom metallic gold foil balloon SVG digits (`2027`) with staggered GPU CSS transform entrance and organic floating, Canvas 2D fireworks with glowing trails and falling multicolor confetti (stars, ellipses, ribbons), dark translucent backdrop, and "Happy New Year" caption.
- Triggers automatically once per browser during January 1-3, 2027 (`Asia/Jakarta`, UTC+07:00) via `localStorage` (`nibie:cloud:new-year-2027:seen:v1`, fail-closed), auto-dismisses at 8 seconds with smooth fade-out, supports immediate Close button (44x44px) and `Escape` dismissal with focus trap/restoration, respects `prefers-reduced-motion: reduce` (static frame, zero RAF/animations), and keeps dev-only replay (`?replayNewYear2027=1`, `window.__nibieReplayNewYear2027`) stripped from production builds.
- Verified locally in `apps/web`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (`48` files, `372/372` passed), `pnpm build`, and browser verification across desktop (`1280x800`) and mobile (`375x812`) in light and dark modes. No backend, auth, admin, billing, landing, or docs changes.

## 2026-12-31 · Compact authentication layouts (#230)

Auth pages place the language switch beside the logo and inherit the saved or system theme. The desktop form is centered without a separate toolbar. Sign-in and registration use compact form and feature spacing at every viewport height. The shared authentication layout also reduces padding around the brand and secondary forms. Both columns fit at 860 × 600 and 880 × 600 in local Chromium with 71px for verification. Shorter screens can still scroll.

## 2026-12-31 · Landing UI 0.3.4 (#227)

The theme switch moved from the footer to the landing header and phone menu. The footer ends in the shared row: copyright, terms, privacy and the Nibie mark, with the Rupiah note above it. The refund policy link is in the support column. The compatibility patch is unchanged except for its version.

## 2026-12-31 · Compact sign-in and registration (#230)

Below 860px, sign-in and registration share one wrapping header for the brand, language and theme controls. The mobile tagline is omitted. Registration omits the trial and paid-plan subtitle and the repeated checkbox instruction. Registration follows NibieRouter with a linked terms, privacy and refund notice below the submit button. Google and email signup no longer require a checkbox. Both forms fit at 410 × 600 in English and Indonesian with the local Turnstile test widget. Longer forms can still scroll.

## 2026-12-31 · Landing UI 0.3.3 (#227)

The landing header searches public navigation and products. The footer uses the shared controls slot with Cloud's theme switch. The compatibility patch suppresses beta labels and carries the Console menu copy from #211.

## 2026-12-30 · Optional Starter Free admission limits

- Set MAX_ACTIVE_FREE_TRIALS to cap unexpired trials and RESERVED_PAID_SLOTS to withhold slots from MAX_TOTAL_INSTANCES for paid demand. Defaults leave admission unchanged. These are instance counts, not guarantees of CPU, memory or disk.
- Public and signed-in quotes apply the limits. Creation rechecks inside the capacity lock. Paid checkout and upgrades use their existing checks. No cutoff or live configuration changed.

## 2026-12-30 · Console menu and landing CSP (#211)

- Updated the landing's existing UI package patch so the Products menu describes Console as an AI implementation partner.
- Added `Cache-Control: no-transform` to the eight public HTML routes only, `/en` included. This asks the edge to leave hash-protected HTML intact, including skipping automatic Web Analytics and JavaScript Detections injection. The CSP, Turnstile allowlist and asset caching are unchanged.
- Before release, check that edge rules tolerate missing JavaScript Detections results on these pages. After release, verify both injected scripts are absent and check the browser console and Turnstile on production.
- Local checks passed in `apps/landing`: frozen install, typecheck, lint, 103 tests and static build. Wrangler served all seven routes with HTTP 200, the new header and 11 CSP hashes. The updated menu fit at 390 and 1440 px without horizontal overflow.

## 2026-12-30 · Starter Free catalog retirement & cutoff safety (PR #224, stacked on #223)

- **Landing & pricing (`apps/landing`).** Finished PR #224 (`fix/222-retire-starter-catalog`) so Starter Free disappears from `/` and `/harga` at `2027-01-01T00:00:00+07:00` (including open tabs via `pageshow`, `focus`, and `visibilitychange`, and no-JS via SSR `<div hidden>`). Moved `mt-8` off `#paket-berbayar` onto `<TrialOffer className="mb-8">` to avoid a 56px dead gap on `/harga` after cutoff, removed unreachable `closed` branch in `StarterFreeStatus`, switched `WaitlistSection` to `useTrialClosure()`, skipped `/beta-slots` fetches post-cutoff, and cleaned up undated/stale Starter Free copy in `how-it-works.tsx` and `faq.tsx`.
- **Dashboard, deploy & auth (`apps/web`).** Added `FREE_TRIAL_CLOSES_AT`, `freeTrialClosed`, chunked `subscribeTrialCutoff`, and `useTrialClosed` (`useSyncExternalStore`) in `apps/web/src/lib/trial-cutoff.ts`. Added pure `resolveDeployPlans` in `initial-plan.ts` so returning `trial_used` users and stale `infrastructure_full` responses also retire Starter Free on/after cutoff (guarded by `hasPaidPlans` so unpriced-only default mock / T1 seeds stay safe in 2027+), while never auto-selecting a paid plan when an open tab started on Starter Free or followed a retired Starter Free query parameter. Added page-resume and midnight refetching (`{ cancelRefetch: false }`), submit/run cutoff guards, dismissible open free confirmation dialog, `role="status"` alerts with `Contact support` on all-sold-out, consistent `"Sold out right now"` copy, post-cutoff `/register` copy, and filtered free plans out of `PlanChangeSection`.
- **Synthetic fixtures & local preview.** Added `trial-used` and `all-paid-sold-out` to `MOCK_SCENARIOS`, made scenario-mode `mock.ts` dynamically respect `freeTrialClosed(Date.now())` and `free_trial_ended` on start/restart (leaving default non-scenario `PLANS` untouched), and added zero-dependency `scripts/local-cutoff-preview.mjs` (`http://127.0.0.1:3400/__preview`) for founder inspection of `before`, `cutoff`, `after`, and 5s live `rollover` states with zero production diff.
- **Verification.**
  - `apps/landing`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (`8` files, `104/104` passed), `NEXT_PUBLIC_CONTACT_EMAIL=contact@example.invalid pnpm build` (CSP hashes generated).
  - `apps/web`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (`47` files, `367/367` passed), `pnpm build`.
  - `e2e`: `NEXT_PUBLIC_CONTACT_EMAIL=contact@example.invalid pnpm build:t0`, `pnpm typecheck`, `NEXT_PUBLIC_CONTACT_EMAIL=contact@example.invalid pnpm test:t0` (`106/106` passed in 3.5m; fixed `pricing.spec.ts:61`, Jan 1 `layout.spec.ts:81` time-bomb, and `customer-journey.spec.ts` `deploy-error` clock pin; added open-tab rollover, resume, no-JS, `trial-used`, retired-query, active/expired/paid post-cutoff, all-paid-sold-out, and `/register` tests).
  - Rendered visual & responsive audit (`cutoff-preview-audit.mjs` via `scripts/local-cutoff-preview.mjs`): 5 mandatory views x before (`2026-12-31 23:55 WIB`) / after (`2027-01-01 00:05 WIB`) x `320`, `390`, `768`, and `1440` px in Light and Dark (`0` horizontal overflow, `0` console/page errors, `0` serious/critical axe violations).
  - Backend (`src/`, `prisma/`, `deploy/`) and `apps/docs` untouched (run on GitHub CI; root/`docs` `node_modules` not installed in this worktree).
- **Scope.** Synthetic fixtures only; no changes to `src/`, `prisma/`, `deploy/`, `DESIGN.md`, `apps/cloud-ui/`, PR #221 files, `pnpm-lock.yaml`, pricing, billing, entitlement, or trial cutoff (`2027-01-01T00:00:00+07:00`). No merge, deploy, or real transactions.

## 2026-12-30 · Customer journey sprint: pricing, trial-to-paid, billing & deploy (#222)

- **Pricing & landing (`apps/landing`).** Added `StarterFreeStatus` status badge on the Starter Free card (`Ditutup untuk agen baru`, `Slot penuh`, `Sisa N slot`), moved the Hosting first-month promo notice directly inside the Hosting card, clarified Hosting vs AI inference separation on every plan card, and tightened `Paket berbayar` purchase expectations while keeping existing pricing/cutoff disclosures intact.
- **Plan handoff & auth continuity (`apps/web`, `e2e`).** Included peer commits `39878ce` (`e2e/tests/dashboard-mock/plan-handoff.spec.ts`) and `fad9913` (`apps/web/src/app/(auth)/auth-card.tsx`) so `?package=` stays visible and preserved across `/register` -> `/sign-in` -> `/deploy`. Added `src/lib/plan-choice.ts` and preserved normalized `?package=` in `auth-gate.tsx`, `callback-view.tsx`, `deploy/initial-plan.ts`, `deploy/account-limit.tsx`, `trial-banner.tsx`, `instance-actions.tsx`, and instance billing links.
- **Trial-to-paid, billing & deploy UX (`apps/web`).** Added a structured `Order summary` (`Due now`, Hosting vs AI credit), compact specs, locked paid-model upsell, unavailable-plan alternative CTA, and failure recovery actions on `/deploy`. Highlighted selected/pending upgrades on `/instances/[id]/billing` (opening the existing invoice to avoid duplicate checkout), added `Agents without a paid plan` on `/billing`, surfaced pending upgrade status on `/instances`, added `View logs` / `See paid plans` links on `/instances/[id]`, and localized `ProvisionProgress`, `RouterModelList`, and common billing/deploy error messages. Updated failed/expired payment return alerts to neutral copy (`Payment not confirmed`: *"Payment was not confirmed. If you already paid, check billing or contact support before trying again."*) without altering `evaluateReturn` or settlement logic.
- **Synthetic fixtures.** Added opt-in mock-only `?scenario=` states in `apps/web/src/lib/api/mock.ts` (ignored in `customer` mode; default mock data unchanged).
- **Verification.**
  - `apps/landing`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (`8` files, `104/104` passed), `pnpm build` (CSP hashes generated).
  - `apps/web`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (`46` files, `357/357` passed), `pnpm build`.
  - `e2e`: `pnpm typecheck`, `pnpm build:t0`, `pnpm test:t0` (`95/95` passed in 2.4m, including `plan-handoff.spec.ts`, `pricing-journey.spec.ts`, and `customer-journey.spec.ts`).
  - Rendered audit (`audit-pages.mjs after`): `19` routes/scenarios checked at `320`, `390`, `768`, and `1440` px in Light/Dark (`0` horizontal overflow, `0` console/page errors, `0` serious/critical axe violations; verified `/register?package=...` -> `/sign-in?package=...` -> `/deploy?package=...`).
- **Scope.** Synthetic fixtures only; no changes to `src/`, `prisma/`, `deploy/`, `DESIGN.md`, `apps/cloud-ui/`, trial cutoff (`2027-01-01T00:00:00+07:00`), pricing, capacity, payment settlement, auth-provider config, or PR #221 files. No real transactions, merge, or deployment.

## 2026-12-30 · Cinematic home and English copy (#225)

- Updated `/` and added `/en` with localized navigation, metadata, a shared dashboard demo and a three-step walkthrough. The English plan summary uses the public catalog and links to Indonesian plan selection. Other routes remain Indonesian.
- Both homepages use compact setup rows, Updraft contours and theme-aware blue gradients. The landing footer places the labeled theme switch below the Cloud description through the local Nibie UI patch.
- Reused the Updraft curves beside the feature headline and behind the closing actions. Setup now pairs a labeled example conversation with scroll-drawn lines between numbered steps. Text stays readable at intermediate positions. Reviewed 202 scroll frames, including reduced motion and blocked image requests. A post-change mobile Lighthouse spot check with Brotli scored 99 on each route (CLS 0).
- Both homepages display hero copy immediately and schedule GSAP, ScrollTrigger and Lenis during idle time only with motion enabled. Wheel and touch input use native scrolling. Same-page links use a 550ms transition. Static HTML preserves the content. The native menus pause scrolling and the site respects changes to reduced motion.
- Local mobile Lighthouse medians with Brotli (three runs per language) reached 99 for both pages. English LCP fell from 3.22s to 1.05s. Indonesian LCP stayed at 1.05s on the announcement. Six desktop wheel sessions measured a median 17.5ms from final input to final position change, down from 984ms. These are lab results.
- Verified locally with landing typecheck, lint, 101 unit tests, static build and CSP generation (10 pages), design lint and export, E2E typecheck and 46 landing Playwright tests. Chrome checks covered both languages at 1440, 768, 448, 390 and 320px. No release or live verification yet.

## 2026-12-30 · Landing link previews (#219)

- Refreshed the 1200×630 social card and its alt text. The homepage has dedicated Indonesian Open Graph and Twitter copy. Public landing pages share a versioned image URL and retain their canonical URLs.
- Verified locally in `apps/landing` with `pnpm typecheck`, `pnpm lint`, `pnpm test` (101 passed), `pnpm build` and exported metadata checks on six public pages. Release and live sharing checks remain pending.

## 2026-12-30 · Hero contours, landing motion, pricing trim & art directions (#217)

- Added Updraft-inspired flowing SVG/CSS hero contours (`apps/landing/src/components/site/hero-contours.tsx`): monochrome-first with restrained identity-blue accents, quiet-center mask behind the headline/disclosure, soft edge fade toward the product preview, Light/Dark/System support, and ~30s ambient drift frozen under `prefers-reduced-motion`.
- Added shared motion tokens (`--motion-micro` 150ms, `--motion-standard` 200ms, `--motion-reveal` 460ms, `--motion-stagger` 60ms, `--motion-distance` 10px, `--motion-ease` `cubic-bezier(0.22, 1, 0.36, 1)`, `--motion-ambient` 30s) in `apps/cloud-ui/theme.css` and `apps/cloud-ui/button.tsx` (verified hardlinked/identical in `apps/landing` and `apps/web`). Added staggered CSS hero entrance, one-shot `SectionMotion` scroll reveals, scroll-aware header chrome, and smooth FAQ accordion transitions.
- Documented both contextual art directions in `DESIGN.md` under one shared design system: **Technical Editorial Minimalism** (landing) and **Refined Operational Minimalism** (dashboard).
- Trimmed redundant Pricing footnote prose and collapsed `UseCases` into a single compact Nibie Console row while keeping all commercial/legal disclosures intact.
- Verified `apps/landing` typecheck, lint, unit tests (`100/100`), static build; `apps/web` typecheck, lint, unit tests (`348/348`); `e2e` typecheck and Playwright landing suite (`39/39`, desktop + mobile, including motion & reduced-motion checks). Ready for release PR; no merge or deployment.

## 2026-12-30 · Closing CTA panel (#217, pending founder review)

- Refactored `ClosingCta` (`apps/landing/src/components/site/closing-cta.tsx`) into a compact, hairline-bordered `Card` (`bg-elevated`) aligned to `.cloud-container`: horizontal desktop split, stacked mobile layout, neutral primary CTA (`Buat AI Agent` via `FreeTierCta`) and outlined secondary CTA (`Hubungi kami` -> `/kontak`), without hardcoding free availability or touching the footer or other sections.
- Preserved `signupOpen()`, live beta-slot capacity, post-deadline switching (`Lihat paket berbayar` -> `/harga#paket-berbayar`), and closed-signup contact behavior.
- Verified `apps/landing` typecheck, lint, unit tests (`100/100`), static build, and Playwright landing E2E (`37/37` across desktop and mobile, including Light/Dark/System themes, axe, overflow, and horizontal/stacked CTA layout). Inspected rendered desktop Light/Dark, tablet, mobile Light/Dark, and post-deadline screenshots.
- Local commit on `feat/unified-ui-redesign` only. No push, merge, or deployment.

## 2026-12-30 · Landing and shared UI review (#217)

- Refined the floating header, product features, three onboarding steps, pricing, FAQ, closing action and footer. Setup options now sit beside the pricing disclosures. Registration, waitlist and paid plan destinations retain their existing eligibility rules.
- Reconciled DESIGN.md and AGENTS.md. Both apps use the neutral primary pair, typography, theme preference and utility exports from `@hermes-cloud/ui`. Landing uses the official `@nibie/ui` navigation and lockup. Dashboard Updraft paths match the ecosystem artwork.
- Both packages passed typecheck, lint, tests (98 landing and 348 dashboard) and builds. Design lint and export passed with zero warnings. E2E typecheck and all 81 T0 Playwright tests passed, including the computed-style comparison in both themes.
- Inspected the full landing page, mock dashboard and registration at 390, 768, 1280 and 1440px in Light and Dark. No horizontal overflow. System preference, keyboard navigation, FAQ interaction and pricing paths passed. The compact action and heading matched in all eight comparisons.
- Awaiting founder review. Local static preview only. No production authentication, payments, merge or deployment.

## 2026-12-30 · Hero polish (#217, pending founder review)

- Reduced the main vertical gaps by 21% in total. The existing notice shows both prices. Eligibility, AI charges and access requirements stay by the actions. Documentation and implementation links follow the demo. No routing or business logic changes.
- The full demo fits at 1440×900 (y=540–837). At 390px it starts at y=504. Light and dark checks at 320, 390, 768, 1280 and 1440px found no horizontal overflow. Landing typecheck, lint, 96 unit tests and static build passed. E2E typecheck and 30 landing Playwright tests passed, including System theme, keyboard and axe checks. Design lint and export passed.
- Static LAN preview updated for founder review. No production changes.

## 2026-12-30 · Main landing hero (#217, pending founder review)

- Centered the hero and replaced the conversation example with a labeled dashboard demo. The preview uses isolated examples and the shared Card, Button, ResourceName and ResourceStatus. The price link keeps the paid-plan anchor. Trial availability, account requirements, separate AI charges and the eligible first-month and renewal prices remain next to the actions.
- Landing typecheck, lint, 96 unit tests and static build passed. E2E typecheck and all 30 landing Playwright tests passed, including keyboard, theme persistence and System mode. At 390, 768, 1280 and 1440px in both palettes, visual checks found no horizontal overflow and axe reported no serious or critical violations. Design lint and export passed.
- Local review only. No changes to other landing sections, dashboard behavior or production.

## 2026-12-29 · Precision UI refinement (#217, pending founder review)

- Tightened shared tokens and primitives in `apps/cloud-ui` and `DESIGN.md` to Geist/Vercel proportions: 32px controls with 6px radius (`rounded.control`), 1.375rem `h1`, 0.75rem `mono`, 1200px container, and shared `ResourceName` / `ResourceStatus` with theme-aware semantic status icon colors.
- Compacted dashboard shell (208px sidebar, 48px header, 61px instance rows with hairline dividers, compact tabs/select/table headers, dev-only data mode chip) and landing page (52px navbar, tighter hero/section spacing, shared resource preview).
- Verified in an isolated staged copy without restarting the live preview: `DESIGN.md` lint (0 errors, 0 warnings), dashboard and landing production builds, typechecks, lint, unit tests (348 web, 95 landing), Playwright T0 (72/72), and 29 routes × 4 widths × 2 themes (0 overflow/console/HTTP errors). Shared component parity confirmed across 9 `@hermes-cloud/ui` modules.
- Isolated full-stack T1 remains unavailable in this checkout. No push, merge, or deployment. Founder visual approval remains required.

## 2026-12-29 · UI correction (#217, pending founder review)

- Supersedes the earlier visual pass. Shared System, Light and Dark controls, neutral surfaces, compact dashboard rows and revised landing layout. Theme selection persists across both apps on the same origin.
- Local production builds, typechecks, lint and unit tests passed (348 dashboard, 95 landing). Playwright T0 passed 72/72 after correcting footer contrast and header overflow. Both themes checked across 29 routes at 390, 768, 1280 and 1440px, plus 40 dashboard axe checks.
- No isolated T1 stack configured for this checkout. No production or release actions. Founder visual approval remains required.

## 2026-12-29 · Customer UI and landing refresh (#217)

- Local review branch only. Dashboard and landing use the theme and six shadcn primitives from `apps/cloud-ui`. Reinstall both packages after changing the local dependency. No API, deployment, pricing or authentication changes.
- Both apps passed typecheck, lint, tests (348 web, 95 landing) and production builds. E2E typecheck and T0 passed (67/67, baseline 63/63). Added mock coverage for preview sign-in and mobile navigation, model and Telegram controls, account preferences and keyboard access to billing tables.
- Local Chromium checks covered 390, 768, 1280 and 1440px. Web and Mobile used a separate feature-enabled mock build. T1, real identity providers, external integrations and production checks remain unverified for this branch.

## 2026-12-29 · First reply and recovery released (#210, PR #213)

- **Live.** #213 (head `94dce23`) merged as `830a5ea`, identical tree. Cloudflare built landing (version `3a82d2dd`), web (`12fa25db`) and docs (`c1748699`) from
  that commit. No change under `src`, `prisma` or `deploy`, so the backend was not redeployed. No migration, price or auth change.
- **Production checks (read-only).** 9 routes x 3 widths x 2 themes: all 200, no page overflow. Axe at 390 and 768 px found no serious or critical violation after
  the rollout. One early load of sign-in mixed old HTML with new assets (404 on CSS and JS); 24 of 24 repeats were clean. Unsigned webhook 400, operator routes 404,
  customer and admin routes 401 without a token. The CSP console errors were there before (#211).
- **T1 ran for real for the first time in this release, locally.** 12/12 on the merged tree with the Auth service from `compose.local.yaml`, PostgreSQL, Redis and stub
  containers. **In CI the `t1` job shows success while its "Run T1" step is skipped**, because the `E2E_*` secrets are not set. Do not count it as a pass.
- **T2: 3 passed, 1 skipped.** The signed-in check needs `PROD_SMOKE_EMAIL` and `PROD_SMOKE_PASSWORD`, also not set in CI.
- **Payment, simulated only.** Browser checkout created the invoice; the local simulator then applied the webhook path: `PAID`, subscription and instance `ACTIVE`. A
  second submit added nothing. The simulator's "Bayar simulasi" button answered 415 in a browser; fixed after the release (branch `fix/local-payment-form`, local
  route only). With the fix, a hosting checkout and a wallet top-up both complete in the browser.
- **Later the same day.** #214 (`a97bfe4`) and #215 (`d4c37d6`) are live. The host deployed backend `d4c37d6` (previous tag `af2ca73`); the API was away for about
  4 seconds and no payment or top-up was opened in that window.
- **Founder-owned production agent (read-only check).** A real QRIS payment of Rp 25.000 on 2026-12-06 was applied by the webhook 41 seconds after the invoice, and
  the stopped agent was `ACTIVE` 20 seconds later. On 2026-12-29 the owner restarted the agent and it answered in Telegram a minute later through the free NibieRouter
  model. It runs on gVisor, unprivileged, read-only root, own network, loopback ports, about 390 MiB of 1 GiB.
- **Still open for the pilot.** A representative business task and the AI CRM template on that agent, stored data after a restart, a cross-tenant check, and the capacity
  check from 2027-01-03 ([gates](handoff-console-operations.md)). Signed-in T2, admin MFA and physical devices are not covered either.
- **Rollback.** Revert `830a5ea` through a PR, or promote the previous Worker versions: landing `02c51830`, web `04e46e8a`, docs `a7ba76ab`. No database step.
- [Review and screenshots](product-review-2026-12-29.md).

## 2026-12-29 · Final product direction & 1 Jan 2027 launch readiness (draft PR stack, not deployed)

- **Baseline.** Remote `main` is `75416f9`. Live production runs `0924d91` (includes `#194` free-trial cutoff, `#195`, `#198`, `#200`, `#201`, and `#203`). Live `/syarat-layanan` section 3a states the `31 Desember 2026 pukul 23.59 WIB` cutoff; `/healthz` returns `200`.
- **Product boundaries.** Nibie Cloud remains an actively maintained managed AI agent hosting SaaS for individuals and businesses using the existing plans (no new Business recurring SKU). Nibie Console (`https://console.nibie.app/`) owns optional assisted AI implementation services, sales/CRM, and manual setup fees. NibieRouter provides AI model access. AI CRM is an implementation use case delivered through Console, not a standalone Nibie product. See [handoff-console-operations.md](handoff-console-operations.md).
- **Single benchmark.** Hostinger Managed Hermes (`https://www.hostinger.com/id/managed-hermes-agent`). Focus is monthly QRIS flexibility without multi-year lock-in, outcome-first positioning, clear AI model and credit visibility on Agent Overview, and clean EN/ID self-service setup.
- **Feature freeze & maintenance transition.** Feature freeze is active until the `2027-01-01` launch stabilizes (release blockers, security patches, regressions, and critical ops issues only). Post-launch, Nibie Cloud transitions to maintenance-first operations using existing monitoring, CI/CD, issues, and runbooks (see [handoff-console-operations.md](handoff-console-operations.md)).
- **Draft PR stack & canonical release order (none merged or deployed yet; tracking `#208`):**
  1. `#206` (`892317d`, backend first then `apps/web`) — tenant-scoped order-return verification (`GET /api/v1/payments/:merchantOrderId`, fail-closed on missing/stale/unrelated order) and 320 px suspended billing recovery. No migration.
  2. Nibie Console release (`habiibullahm/nibie-console#26`, `9e69eac`, supersedes earlier `#25` release reference; `#25` remains the Console issue) — deploy before Cloud `#183` so `https://console.nibie.app/#mulai` lands on the live intake form.
  3. `#183` (`ad0d7a0`, `apps/landing`) — Cloud positioning ("Asisten AI pribadi yang aktif 24 jam." / "Buat AI Agent"), tagline ("Kamu istirahat. Hermes tetap bekerja."), and Console referral CTA (`https://console.nibie.app/#mulai`). Setup fees stay out of Cloud checkout.
  4. `#207` (`0649b74`, `apps/web`) — agent-first overview surfacing AI model, AI credit balance, and allocated resources, EN/ID deploy localization, and retention vs deletion clarity. Conflict-free with `#206`; no backend change or migration.
  5. This docs PR (`#209`, `docs/launch-readiness-console-handoff`) — operational handover guide, roadmap update, `feature-spec.md` superseded banner, and this state entry.
  - `#184` (first-party analytics migration) remains closed and deferred; `#159` is closed.
- **Verification (local + GitHub CI, synthetic fixtures only):**
  - Backend: `712/712` unit tests (`#206`) and `459/459` tests across 28 targeted integration suites.
  - Frontends: `apps/web` `346/346` unit tests (`#207`), `apps/landing` `95/95` unit tests (`#183`), Playwright T0 `58/58` on combined RC.
  - Real `customer`-mode RC browser QA (`#183 + #206 + #207`): `170/170` responsive checks (`320`–`1440 px`, ID/EN, dark/light), `0` horizontal overflows, `0` serious/critical WCAG 2.1 AA axe violations, `0` page errors; exact paid order return confirmed and unrelated order return failed closed.
  - GitHub CI: `7/7` green on `#206` (`892317d`), `#183` (`ad0d7a0`), and `#207` (`0649b74`); Console `#26` (`9e69eac`) `verify` green.
  - CI skipped jobs & gaps: `e2e/t1` is skipped on pull requests (runs on `main` only when Supabase test secrets are configured), `e2e/t2` runs only on schedule/manual dispatch, and `ci/Nibie security gate` is advisory unless `HARNESS_ENFORCE=true`. Host-only XFS/`runsc`/egress enforcement, real-money QRIS settlement, founder-owned live Cloud agent inference, and multi-session concurrent RAM remain outside CI.
  - Local hardened Hermes `v0.23.1`: boot, unauthenticated `401` / authenticated `200` on `/api/sessions`, and restart readiness passed under the `hardening.ts` baseline.
- **Honest AI inference boundary.** Container boot, readiness, and non-empty `/api/sessions` do not prove successful LLM inference. Real upstream LLM inference was not run in this Cloud pass. Console separately verified `16/16` chat-only AI CRM template installation checks with real inference on a local hardened `v0.23.1` container; one real founder-owned Cloud agent test remains required as the live acceptance gate before customer delivery (see [handoff-console-operations.md](handoff-console-operations.md)).
- **Capacity note.** Production admission remains gated by `NodeScheduler` CPU/RAM/storage budgets and the 2 GiB host RAM safety buffer. Five-customer pilot provisioning stays on hold pending a read-only capacity recheck on or after `2027-01-03 WIB`, followed by sequential rollout starting with one customer. Broad Hermes `v1.0.8` rollout remains paused and incremental infrastructure budget stays `Rp 0`.

## 2026-12-28 · Database on Supabase Micro, shared with Nibie Moment (production, no code)

- **Compute.** The Supabase project moved from Nano to Micro (0.5 to 1 GB memory). The database was offline from 10:19:59 to 10:21:13 UTC. The backend
  reconnected by itself, and all active instances reported healthy afterwards. No extra cost; Spend Cap stays on.
- **Shared project.** Nibie Moment now lives in the schema `moment` of the same project, with its own roles. Those cannot read `hermes` or `auth`, and
  their connections are capped. The Hermes schema, roles and settings are unchanged.
- **What this means here.** A restart or a compute change affects both products. Count connections of both before raising a pool size (60 in total).

## 2026-12-28 · An account that already has an agent is sent to its upgrade page (release `release/2026-12-28-account-limit`)

- **Before.** `GET /plans` reported `infrastructure_full` for every plan when the account had reached `MAX_INSTANCES_PER_TENANT`, so the deploy page said
  "Kapasitas penuh" while the upgrade on the billing page was open.
- **Now.** It reports `account_limit`, and the deploy page shows "Kamu sudah punya agen" with a button to the upgrade page of that agent. The paid plan offer
  below the locked models on the Configuration page is judged for that agent, so it shows again. Limits, stock, prices and checkout are unchanged.

## 2026-12-28 · Deploy form starts on a plan that can be bought (release `release/2026-12-28-6`)

- When the free trial cannot start (closed, already used, or full), the form starts on the cheapest paid plan for sale and shows all plans. Before, nothing was
  selected and the button read "Get Started for Free" but was off. A plan picked on the landing page still wins. Paying still needs the usual confirmation.

## 2026-12-29 · Payment returns and suspended billing, #205 (draft)

The gateway order reference is resolved through the existing tenant-scoped payment read. Only the matching current invoice can confirm the return. Unknown or stale references fail closed. Recovery controls wrap on narrow screens. No change to settlement, plans or callback handling.

## 2026-12-28 · Trial to paid journey (branch `feat/trial-to-paid-journey`)

- **Instance list.** A trial instance shows when its trial ends, or until when its data is kept. From three days before the end it has a button to the paid plans.
- **Trial banner.** The button is the primary one from three days before the end.
- **Upgrade page.** It shows the trial date, says that the 30 days start at payment and that left trial days are not added, and tells "server full" and
  "sold out" apart. After the payment page it confirms the paid plan, or says not to pay again while the confirmation is on its way.
- **Overview.** The status card no longer says "stopped by you, start it again" for an ended trial. The status, health and activity cards are in Indonesian too
  (event messages come from the server and stay English).
- Frontend only. Prices, stock, periods and checkout are unchanged.

## 2026-12-28 · Sign-in and sign-up pages in one language (release `release/2026-12-28-4`)

- **What.** Every text on the auth pages follows the viewer's language: consent line, Google button, email code step, set-password, link and NibieRouter
  sign-in pages, and all error messages. Before, Indonesian visitors got the email code step and all errors in English, and English visitors got parts in Indonesian.
- **How.** The texts go through `useT()` and `i18n-id.ts`. `test/i18n.test.ts` fails when an auth message has no translation. Auth logic is unchanged.

## 2026-12-28 · Trial banner names the first month price (release `release/2026-12-28-4`)

- **What.** The trial banner on the instance page shows the first month price when this account would get it at checkout, as the trial emails and the
  billing page already do. Before, it named only the monthly price.

## 2026-12-26 · New free trials close after 31 December 2026 (branch `feat/free-trial-cutoff`, not merged, not deployed)

- **Rule (owner decision).** No new Starter Free trial starts from 2027-01-01 00:00 WIB. What counts is when the instance is created, not when the
  account is. Trials that already run keep their full 14 days, their emails and their 14 days of retention.
- **Server.** New `FREE_TRIAL_CLOSES_AT` (default is that moment, so no production setting is needed). Creation answers `409 free_trial_closed`; a
  replay of an earlier request still returns its instance. Waiting-list joins and admin invitations close too, `GET /plans` reports `trial_closed`,
  and the public counter returns 0. An invitation that is still open at the deadline can no longer be used.
- **Do not use `FREE_TRIAL_DAYS=0` for this.** It would stop ending the running trials and make new free instances endless.
- **Landing, dashboard, docs.** The date and the paid plans are stated everywhere a trial is offered. The pages are static: the text stays true after the
  deadline and the buttons and notice switch in the browser. The terms gained one rule under 3a.
- **Deploy order.** Backend first, then the frontends. No migration.

## 2026-12-28 · Two-panel sign-in and registration layout (branch `feat/auth-two-panel`, not merged, not deployed)

- **What.** Added `apps/web/src/app/(auth)/auth-shell.tsx` and wrapped `apps/web/src/app/(auth)/layout.tsx` so `/sign-in` and `/register` render a two-panel split from `860px` up: a fixed dark-neutral brand panel on the left (using the approved `Brand` lockup, `#4ca5de` Cloud accent rule, factual container/channel/model points in ID and EN, and a link back to `cloud.nibie.app`) and the existing auth card with `PreferenceToggles` on the right. Below `860px`, a compact dark banner stacks above the form. Other auth routes (`/set-password`, `/auth/callback`, `/auth/confirm`, `/auth/nibie-sso`) keep the centered single-column shell. Auth forms and logic are unchanged.

## 2026-12-27 · Nibie Brand System v2 (branch `feat/brand-system-v2`, not merged, not deployed)

- **What.** Adopted the approved Nibie Cloud Updraft mark and joined two-color `NibieCloud` wordmark (`Nibie` neutral, `Cloud` identity blue `#4CA5DE` dark / `#19679B` light; Bricolage Grotesque 600) across `apps/landing`, `apps/web`, and `apps/docs`. Primary buttons stay terracotta (`#AD5B3C`).
- **Landing (`apps/landing`).** Bumped `@nibie/ui` to `0.3.0`, refreshed `pnpm-lock.yaml`, and updated the pnpm patch to `@habiibullahm/ui@0.3.0` so the shared Products panel continues hiding the `"Beta"` badge. Moved the header `Masuk` button into the mobile menu sheet below 640px to eliminate the pre-existing 320px header overflow. Updated `public/mark-paper.svg`, `src/app/{icon.svg,favicon.ico,icon.png,apple-icon.png}`, `public/og-image.png`, and staged `public/brand/cloud-mark.png` (96x96 PNG) for the future email header swap.
- **Dashboard (`apps/web`).** Replaced `<img>` and the light-mode ink-tile workaround in `src/components/app/brand.tsx` with an inline theme-adaptive SVG and `--hc-identity-cloud` token (`#4ca5de` dark, `#19679b` light). Updated `public/brand/mark-paper.svg`, `src/app/{icon.svg,favicon.ico,icon.png,apple-icon.png}`, and `public/og-image.png`.
- **Docs (`apps/docs`).** Updated `src/lib/layout.shared.tsx`, `src/app/global.css`, `src/assets/mark-paper.svg`, `src/app/{icon.svg,favicon.ico,icon.png,apple-icon.png}`, and `public/og-image.png`.
- **Two-step email safety.** `src/modules/billing/email-templates.ts` still points at `https://nibie.app/brand/nibie-mark.png` so transactional emails never show a broken image. After deploying `apps/landing/public/brand/cloud-mark.png` and confirming HTTP 200 `image/png`, swap that single URL to `https://cloud.nibie.app/brand/cloud-mark.png` in a follow-up PR.
- **Status.** Locked to published `@habiibullahm/ui@0.3.0`; not merged, not deployed.
- **Billing email follow-up (`fix/cloud-email-brand-mark`, pending approval).** After `https://cloud.nibie.app/brand/cloud-mark.png` went live (HTTP 200 `image/png`), updated `src/modules/billing/email-templates.ts` header to use `cloud-mark.png` (`28x28`) and the `NibieCloud` wordmark (`#4ca5de` suffix), keeping the footer and text copy as `Nibie Cloud`.

## 2026-12-27 · Billing and sign-in corrections (branch `fix/billing-and-sso-replay`, not merged, not deployed)

- **Billing tick.** Each run now goes through every active, grace and suspended subscription in pages. Before, only the 200 oldest were read.
- **Plan change paid too late.** When the new plan can no longer be applied, the invoice says wallet top-up, because that is where the money went.
- **Trial emails.** They name the first-month price when the customer would still get it at checkout, otherwise the monthly price.
- **Sign-in with NibieRouter.** A ticket issued in the same second as the last one used is refused.
- **Docs.** The billing guide describes plan change, which is already in the dashboard. No migration, no new setting.
- **Not verified.** A deployed instance or a real payment.

## 2026-12-25 · Security Center and limits on admin keys (branch `fix/security-remediation`, not merged, not deployed)

- **Security Center (Admin → Keamanan).** Founder-only page for the state of Nibie's own repositories, servers and backups: summary, findings,
  checks and scan history. It only stores and shows reports. The checks belong to Nibie Stack and run elsewhere; no button starts a scan or changes a
  server. Audit findings are kept apart from live scan results. A check that failed or did not finish is never shown as passed.
- **Sending a report.** `POST /api/v1/admin/security/scans` takes gate or infrastructure evidence, or a written audit. Secrets and addresses are removed
  again before storage, a repeated report changes nothing, and an older one is refused. Accepting a risk needs a panel session, a reason and a date
  within 180 days. Alerts go through the existing alert scanner (`security-` prefix).
- **Admin keys.** New `scope`: `FULL`, `READ` or `SECURITY_INGEST` (may only send reports). Existing keys stay `FULL`. New keys last 30 or 90 days; the
  options "365 days" and "none" are gone.
- **Wallet limit per key.** One admin key can add or remove at most Rp 2.000.000 in 24 hours (`KEY_DAILY_ADJUST_MAX_IDR`); after that `409 key_daily_limit`.
- **Sign-in with NibieRouter.** An account is linked only when the verified identity matches. A mismatch answers 409, and a ticket works once.
- **Deploy order.** Migration `20261225090000_security_center`, backend, then dashboard. Rollback: the older backend ignores the new tables and column.
- **Not verified.** A deployed instance, a real report from the server, and real alert mails. The page was viewed with real reports on a local
  database, behind a stand-in for sign-in.

## 2026-12-23 · First chat onboarding and one-click waiting list (not deployed)

- **Telegram first.** The ready email explains the Telegram steps, the instance overview starts with one Telegram card (connect, restart, open the
  bot), and Quickstart step 3 is Telegram. Web & Mobile stays available as the second option. The Telegram form guide is in Indonesian.
- **One-click waiting list.** New customer routes `GET/POST /api/v1/waitlist`: a signed-in customer who finds Starter Free full joins as `WAITING`
  without a second form or confirmation email. Refused with 409 while a free slot is open, after a used trial, or at the instance limit.
  The admin invitation sends people who already have an account to `/dashboard/deploy`. Approval stays manual.
- **Effect to know.** Any `WAITING` entry closes Starter Free for everybody not invited until an admin invites it (existing rule). With an easier
  join, check "Daftar tunggu" often.
- **Deploy order.** Backend and the host's Caddyfile (`/api/v1/waitlist` is new in the allowlist) first, then the dashboard. No migration, no new setting.
- **Not verified.** A real Telegram bot and a real invitation email; the dashboard was checked in mock mode only.

## 2026-12-23 · Memory-saving start for Hermes v1.x (PR #178, deployed)

- **What.** New optional `HERMES_LEAN_START_IMAGES` (default empty: no change for any container). A container created from a
  listed image gets `HERMES_STARTUP_WARMUP_TIMEOUT=0` and, once per volume, unused chat platforms in `plugins.disabled` and the
  `google`, `qqbot` and `weixin` default plugins marked as already installed. Telegram and the Hermes Mobile connector stay on, as
  does any platform the customer configured. Details: `docs/setup.md`.
- **Measured on a laptop with `runc`, real v1.0.8 image, 1 GiB limit.** Idle after the first start 454 MiB standard and 316 MiB lean;
  after a recreate 379 and 276 MiB; after two chats 457 and 405 MiB. The saving is mostly for idle instances. **Not measured under `runsc`.**
- **Checks.** Type-check clean; new unit and Docker tests plus 8 related integration files pass (96 tests). Two `egress-canary` unit
  tests fail on Windows only, also on `main`. The full integration suite was not run locally.
- **Deployed (2026-12-23, checked 02:20Z, owner approval).** Backend `c780a22` on `jkt-1` with the v1.0.8 digest in `HERMES_LEAN_START_IMAGES`
  (backup `backend.env.bak-pre-lean-20261223T020818Z`). `/readyz` 200, 0 failed jobs, 0 warning or error log lines in the first seconds; all 33
  running tenant containers kept their id. No container uses the mode yet.
- **Next.** Measure on the founder canary under `runsc`. Its volume already started on
  v1.0.8, so it gets the plugin defaults only after a rollback and a new upgrade.

## 2026-12-22 · Managed image upgrade: Gate 3 in progress, memory blocks the customer rollout (production)

- **Canary upgraded (19:25:51Z to 19:26:59Z, owner approval).** `founder-canary` went from v0.23.1 to v1.0.8 in 67 s (upgrade
  `9c7e4ae0-daa7-4184-83c2-19288cb93266`, `COMPLETED`). It is the only instance on v1.0.8; the other 43 tenant containers did not change.
- **Passed.** Gateway (`/health` 1.0.8, authenticated `/api/sessions` 200, anonymous 401); real NibieRouter chat before and after; conversation,
  memory, skill, SOUL, `.env`, uploaded file and model block kept through the upgrade and one extra restart; SQLite `integrity_check` ok on 4 databases;
  config schema 53 to 60; backup verified (372 files, no `.env*`); `runsc`, read-only rootfs and bridge name; metadata and private addresses
  blocked while router, Telegram and Nous HTTPS are reachable; no provider or gateway key in logs or backup; 0 failed jobs.
- **Blocker for Gates 4 and 5: memory.** Idle v1.0.8 uses about 460 to 470 MiB after a restart. Most v0.23.1 tenants use about 240 MiB. Moving the 31
  other running tenants would need roughly 7 GiB more, with 4.9 GiB available; the 2,000 MiB halt line would be reached after about 12 upgrades.
  The 42-instance budget above was sized on 287 MiB per tenant and does not hold for v1.0.8. One canary was measured, so treat this as an estimate.
  The canary peaked at 935 MiB of its 1,024 MiB limit during the first start and two chats.
- **Memory cause and mitigation (local Docker, `runc`, mock model, 2026-12-23; not yet tried on `runsc` or in production).** v1.0.8 loads every chat
  platform SDK, installs four default plugins and warms up the OpenAI SDK and tools at start, which v0.23.1 does not. Idle / after two chats:
  v0.23.1 199 / 258 MiB, v1.0.8 default 423 / 433 MiB, v1.0.8 tuned 290 / 378 MiB. Tuned means `HERMES_STARTUP_WARMUP_TIMEOUT=0`, unused platforms
  in `plugins.disabled` (Telegram kept) and `google`, `qqbot`, `weixin` pre-recorded in `_default_plugins_installed`; the Hermes Mobile connector
  stays. `MALLOC_ARENA_MAX=2` saved only about 10 MiB. No running tenant had a platform other than Telegram configured.
  Tuning lowers the extra memory but does not remove it: about 80 MiB more per idle tenant and 120 MiB more after a chat, so all 32 other running
  tenants would need about 2.7 to 3.8 GiB with 4.7 GiB available. The slot budget must be lowered too. The settings need a backend change.
- **Observed twice in two starts.** 11 to 19 s after v1.0.8 became `ACTIVE`, one health check failed while the gateway was still warming up; the canary
  was `DEGRADED` for about 12 s and recovered without a restart (19:27:18Z after the upgrade, 19:29:48Z after a manual restart).
- **Not done.** Telegram round-trip, Webapp and Nous sign-in (founder), and the manual rollback drill. The upgrade backup is kept for 7 days.

## 2026-12-22 · Managed image upgrade: Gate 2 complete, v1.0.8 candidate active for the founder canary (production)

- **Change (16:36Z, owner approval).** v1.0.8 (`sha256:9e2becbb852d…`) pulled on `jkt-1` and set as `HERMES_CANDIDATE_IMAGE` for instance
  `507d3565-0318-40d7-b15d-cb48ae3228e4` only, `IMAGE_UPGRADE_MAX_ACTIVE=1`, both digests in `MOBILE_ACCESS_IMAGES`. `HERMES_IMAGE` stays v0.23.1
  and `HERMES_STABLE_IMAGE` stays unset. Backup: `backend.env.bak-pre-gate2-20261222T163606Z`. Only the backend was recreated (ready in about 8 s).
- **Verified.** `/readyz` 200, 0 failed jobs, 0 error log lines; all 44 tenant containers kept their id, state and start time. Admin settings show
  approved v0.23.1, candidate v1.0.8 and the canary id. The canary is `upgradeEligible`; the other 43 instances are `up_to_date` with no candidate
  field, and no instance has an upgrade row. RAM 5,198 MiB available, root 153,138 MiB free.
- **Not run in production:** the `409 canary_restricted` request against a customer instance (covered by `test/integration/image-upgrade.test.ts`), and
  provisioning a new instance after the change (the loaded config keeps v0.23.1 for new instances).
- **Seen once.** Three router warnings in the first seconds after the restart; the router rate was readable again within a minute.
- **Next.** Gate 3 upgrades the canary to v1.0.8 and needs separate owner approval. The canary still runs v0.23.1.

## 2026-12-22 · Free slots raised to leave a 2 GiB RAM buffer (production)

- **Change (14:03Z, owner request).** `jkt-1` manifest: `cpuMillis` 33,000 to 42,000, `memoryMb` 33,792 to 43,008, `storageMb` 131,072 to
  147,398 (90% of the 163,776 MiB XFS volume, the ceiling the code enforces). `MAX_TOTAL_INSTANCES` 33 to 41. Backups:
  `fleet.json.bak-20261222T140309Z` and `backend.env.bak-capacity-20261222T140309Z`. Only the backend was recreated.
- **Sizing.** 5,379 MiB was available with 30 tenants running at 287 MiB on average. Subtracting the 2,048 MiB buffer and about 735 MiB
  for three stopped instances that may start again leaves room for 9 instances. The storage ceiling also allows 9.
- **Result.** `/readyz` 200, all 42 tenant containers kept their start time, and `GET /api/v1/public/beta-slots` went from 0 to 8.
  The founder canary then took one place under the same cap, so `MAX_TOTAL_INSTANCES` was raised from 41 to 42 at 14:44Z (second
  `backend.env.bak-capacity-*` backup) to keep 8 public slots. The scheduler budget is also 42.
- **Founder canary created (14:42Z, owner approval).** Instance `507d3565-0318-40d7-b15d-cb48ae3228e4`, Starter Free on `jkt-1`, no trial
  end, v0.23.1. `ACTIVE`, `/health` reports 0.23.1, anonymous `/api/sessions` 401, `runsc`, read-only rootfs, 3,072 MiB volume quota,
  bridge `hn507d35650318`. The free NibieRouter key was attached with one automatic restart. No candidate setting was active at that time.
- **Limits.** The budgets are based on measured use, not on the 1,024 MiB each plan allows. If many tenants grow at once the buffer
  shrinks, so watch `memAvailableMb`; image upgrades stop below 2,000 MiB. To undo, restore both 14:03Z backups and recreate the backend.

## 2026-12-22 · Managed image upgrade: Gate 1 live, Gate 2 started

- **Gate 1 is deployed.** PR #173 merged as `3602390` (2026-12-20T09:20Z), followed by PR #175 `3aed0c6` and PR #176
  `fabbf8c`. CI and e2e passed on `fabbf8c`; the `ci` run on `3aed0c6` failed and PR #176 fixed the flaky isolation probe.
  This supersedes the "not merged/deployed" status in the 2026-12-20 entries below.
- **Checked read-only on `jkt-1` (2026-12-22T13:46Z to 13:50Z).** Backend `hermes-cloud-backend:fabbf8c` healthy, `/readyz` 200,
  `0` failed jobs. `42` live instances (`30 ACTIVE`, `12 STOPPED`); all 42 tenant containers on v0.23.1. Stable, candidate and
  canary settings are unset: `GET /admin/system` shows `candidate: null`, `canaryInstanceId: null`, `maxActiveUpgrades: 1`.
  RAM `5,385` MiB available, root `158,604` MiB free, tenant XFS peak `4,813 / 163,776` MiB, `load1 = 0.85`.
  The 41-migration count and `0` `ImageUpgrade` rows come from the operator handoff of 13:45Z and were not re-read in this pass.
- **v1.0.7 is no longer the latest stable.** v1.0.8 was published 2026-12-20; the Docker Hub tags `v1.0.8`, `stable` and `latest`
  all resolve to `sha256:9e2becbb852d515be0261ae813bffbfc5bd0389446e90e7518f93b4d58be90a0`. `Dockerfile` and `docker/` are
  identical between the two tags, but the release has 2,058 commits and adds config migration v60 (resets `lsp.enabled` and
  `lsp.install_strategy` from their old defaults). The owner chose v1.0.8 as the Gate 2 target.
- **v1.0.8 passed local staging (2026-12-22, 14:53Z to 15:06Z): 52/52 checks.** The scenarios of `test/validation/image-upgrade-staging.ts` ran
  from temporary copies with the v1.0.8 digest and label, split in two parallel parts (41 + 11), on Docker Desktop with the official
  v0.23.1 and v1.0.8 images. Covered: `ACTIVE` and `STOPPED` upgrades, data and SQLite integrity, manual and automatic rollback, backup
  failure, interrupted-upgrade recovery, the Webapp listener and fresh provisioning. The `ACTIVE` upgrade took 75 s and a fresh start 80 s.
  Not covered: `runsc`, the production egress policy, disk quota enforcement, real model providers, Telegram and Nous sign-in (Gate 3).
- **Gate 2 progress.** Completed later the same day; see the Gate 2 entry above.

## 2026-12-20 · Retired `jkt-2` runtime node fully removed (production DB, `jkt-1` and former host verified)

- **Production DB (`jkt-1`).** Took a fresh backup (`/var/backups/hermes-cloud/hermes-20261220T091200Z.dump`, `525,975` bytes), then ran an atomic Prisma transaction deleting the `jkt-2` `RuntimeNode` row (`0982a95f-18c8-4851-852b-7b3c16469bf3`), its only two referencing Nov 23 internal `DELETED` test rows (`1649186e-bcc2-4515-ae65-dd79a20a767a` / `fleet-recovery-drill` and `b0b33751-537f-4dcb-90b8-42aff8e0d814` / `fleet-test-jkt2`), and their `27` `InstanceEvent` rows after asserting zero live, recovery, retired, reservation, provider, Telegram, mobile-access, subscription, notification, ticket, or router-provisioning references. Verified `RuntimeNode` now contains only `jkt-1` (`c65b7971-63b2-46f8-9026-7ff5f98d3f69`, `id-jakarta`, `schedulable: true`, `agentManaged: false`), loopback `GET /api/v1/runtime-nodes` returns only `jkt-1` (`online: true`), `/readyz` returns `200`, and single-node baseline is **41 live instances** (`30 ACTIVE`, `11 STOPPED`) + **`18 DELETED`**.
- **`jkt-1` cleanup.** Disabled/removed `hermes-fleet-tunnel-jkt-2.service` (`daemon-reload`), deleted `hermes_fleet_jkt2`, `hermes_fleet_jkt2.pub`, and `known_hosts_fleet` from `/home/ubuntu/.ssh`, and removed the 4 pre-retirement manifest backups (`fleet.json.bak-20261123-cpu`, `fleet.json.bak-20261123-region`, `fleet.json.bak-20261206`, `fleet.json.bak-20261211T061008Z`). Kept live `/etc/hermes-cloud/fleet/fleet.json` (`local: jkt-1`, `remote: []`) and post-retirement backups intact. Case-insensitive grep across `/etc/hermes-cloud` and `/etc/systemd/system` returned no `jkt-2`/`jkt2`/`sg-singapore` matches; `/readyz` `200` and all `41` tenant containers (`30 running`, `11 exited` on `276d44685c65`) remained untouched.
- **Former `jkt-2` host cleanup.** Disabled/stopped `hermes-egress.service` and removed leftover Nibie Cloud fleet units/drop-ins (`hermes-egress.service`, `hermes-tenant-backup.{service,timer}`, `hermes-tenant-verify.{service,timer}`, `hermes-usage.{service,timer}`, `hermes-volume-quota.{service,timer}`, `hermes-watchdog.{service,timer}`), `/usr/local/sbin` fleet scripts (`hermes-tenant-backup*`, `hermes-tenant-restore`, `hermes-usage`, `hermes-volume-quota`, `hermes-watchdog`), `/etc/hermes-cloud`, `/etc/hermes-egress`, `/opt/hermes-cloud`, `/var/lib/hermes-usage`, `/var/lib/hermes-backup-metadata`, usage/quota logs and logrotate config, Docker volume `hermes-dns-resolv-conf`, and images `hermes-cloud-backend:b604968` and `nibie-canary:binding1`. Personal services remained `active` (`hermes-dash.service`, `hermes-ops.service`, `hermes-backup.timer`) and `systemctl list-unit-files 'hermes-*'` lists only personal units.
- **Intentionally left unchanged.** The `/srv/hermes-node-volumes.img` XFS mount on `/var/lib/docker/volumes` (holds a non-Hermes Docker volume), the local workstation SSH config alias (shared host block), and generic multi-node test/E2E fixtures in `test/` and `e2e/`. No PR #173 deployment, `backend.env`, or Hermes image changes were made.

## 2026-12-20 · PR #173 candidate-image isolation, founder canary restriction & full 74-file regression (branch `feat/managed-image-upgrade`; not merged/deployed)

This entry supersedes the earlier PR #173 status notes below for candidate/canary isolation, default
concurrency, live production telemetry, billing timeout investigation and the complete 74-file integration
regression.

- **Gate status.** PR #173 remains a draft; **no merge, no production deploy, no migration, no env change and
  no customer container change were made.** Ready for founder review / **GO for Gate 1 (pending founder
  approval)**; **NO-GO for unapproved merge, activation or customer upgrades**.
- **Resolved release blockers on branch.**
  - **Candidate vs. stable provisioning isolation:** added optional `HERMES_CANDIDATE_IMAGE`,
    `HERMES_CANDIDATE_IMAGE_LABEL` and `IMAGE_UPGRADE_CANARY_INSTANCE_ID` (digest-pinned in production;
    candidate requires canary UUID; production canary requires `ADMIN_EMAILS`). `InstanceService` stays
    strictly on `HERMES_STABLE_IMAGE`/`HERMES_IMAGE` and never receives the candidate digest.
  - **Single founder-owned canary enforcement & concurrency=1:** `IMAGE_UPGRADE_MAX_ACTIVE` now defaults to
    **1** (config rejects `> 1` while `IMAGE_UPGRADE_CANARY_INSTANCE_ID` is set; service forces `1` in canary
    mode). Non-canary instances fail closed with `409 canary_restricted` before target comparison (individual
    and batch); non-admin/non-founder owners on the canary UUID fail closed with `409 canary_owner_required`.
    Non-canary `ImageInfo` omits candidate metadata.
  - **Shared config & backup/rollback fixes:** extracted `imageInfoConfigFrom` (shared by `main.ts` and
    `admin-routes.ts`), extended admin `GET /system` `settings.images` and MCP `upgrade_instance_image`
    optional `targetImage`, updated dashboard admin UI (canary label, candidate rows, rollback retry button,
    Indonesian error/reason mappings), scoped `reservedBackupStorageMb` by `nodeId`, preserved `STOPPED` status
    when retrying a `ROLLBACK_FAILED` rollback, and recreated undersized upgrade backup volumes when enforced
    quota `< Plan.storageMb`.
  - **Runbook (`docs/runbook-image-upgrade.md`):** rewritten with exact **Gate 1–5** sequencing, env diffs,
    Gate 2 founder-canary provisioning step (0 admin-owned live instances exist), browser-assisted founder
    canary protocol (Webapp, Nous auth, Telegram, BYOK/NibieRouter, persistence, egress, backup, manual
    rollback), rollback commands, and quantitative halt thresholds.
- **Read-only production inspection (`jkt-1`, `2026-12-20T08:01:01Z`, re-checked after cleanup).**
  Backend `hermes-cloud-backend:da2b3e2` running/healthy; `40` migrations applied; no `ImageUpgrade` table;
  `HERMES_STABLE_IMAGE`, `HERMES_STABLE_IMAGE_LABEL`, `HERMES_CANDIDATE_IMAGE`, `HERMES_CANDIDATE_IMAGE_LABEL`,
  `IMAGE_UPGRADE_CANARY_INSTANCE_ID` and `IMAGE_UPGRADE_MAX_ACTIVE` all unset; `HERMES_IMAGE` and single
  `MOBILE_ACCESS_IMAGES` entry remain v0.23.1 digest `276d44685c65…bda08`. **41 live instances**
  (`30 ACTIVE`, `11 STOPPED`) + `20 DELETED`; 41 tenant containers (`30 running`, `11 exited`) all on
  `276d44685c65`. Plans: `40 beta-starter` (`3,072 MiB`) + `1 hosting` (`10,240 MiB`); `4 ACTIVE`
  `configRevision` gaps; `MobileAccess`: `3 READY`, `5 AUTH_REQUIRED`; `0` admin-owned live instances.
  Nodes: `jkt-1` local/schedulable, `jkt-2` `agentManaged`/unschedulable (offline, 0 instances).
  Host: `4` vCPU, `load1 = 0.41`; RAM `15,485` total / `9,857` used / **`5,627 MiB` available** (30 tenants =
  `8,589 MiB`); root `221,621` total / `55,596` used / **`156,896 MiB (~153 GiB)` free**; XFS `/dev/loop0`
  `163,776` total / `4,736` used / `4,753` peak -> **`159,023 MiB` free after peak** (`df -BM`: `159,041 MiB`).
  Backup reservation: 1 `beta-starter` canary = `3,072 MiB` (`1.9%` of free XFS); worst-case all-41 retained
  backups = `133,120 MiB` -> **`25,903 MiB` margin (`~16.3%`)**.
- **Billing timeout investigation.** Ran all 5 billing integration suites individually with `DATABASE_URL` and
  `REDIS_URL`: **138/138 passed in 147.88s wall time** (`billing-api` 27/27 in 26.55s, `billing-plan-change`
  16/16 in 21.81s, `billing-service` 55/55 in 23.83s, `billing-tick` 20/20 in 18.36s, `billing-upgrade` 20/20
  in 41.80s). No hang, leak or assertion failure was found; the earlier 1500 s all-in-one timeout was
  cumulative serial runtime across 74 files under Docker Desktop load (plus 7x `1500 ms` `settle()` sleeps in
  `billing-api.test.ts`).
- **Complete verification evidence (final code head; temporary Docker resources cleaned up).**
  - Backend `pnpm build` (`tsc --noEmit`): passed.
  - Linux/WSL backend unit suite (`/home/dans/nibie-ci`): **64/64 files, 691/691 tests passed, 0 failed,
    0 skipped** (includes `egress-canary`, `egress-rules`, `secrets-boundary`, `image-upgrade-release`).
  - Migration compatibility (fresh PG16, 40 pre-PR migrations + existing `ACTIVE` v0.23.1 `Instance` +
    migration `20261219110000_image_upgrades`): existing row intact, `UPGRADING` enum present, `ImageUpgrade`
    RLS enabled, historic `COMPLETED` allowed, one active `PENDING` allowed, duplicate active `PENDING`
    rejected by `ImageUpgrade_one_active_per_instance`.
  - **All 74/74 integration test files passed (855 passed, 2 skipped, 0 failed):**
    - Batch 0 (8 files, Windows + PG16 + Redis7 + Docker): `image-upgrade` **22/22**, `image-upgrade-docker`
      **1/1**, `admin-api-keys` **7/7**, 5 billing suites **138/138** (subtotal **168 passed, 0 failed**).
    - Batch 1 (22 files, Windows + PG16 + Redis7 + Docker): **210 passed, 2 skipped** (`egress-canary.test.ts`
      host-rules cases requiring `HERMES_CANARY_IMAGE` + `HERMES_EGRESS_RULES`; **not counted as passed**).
    - Batch 2 (22 files): 21 files Windows (**177 passed**) + `job-shutdown.test.ts` WSL with `redis-server`
      (**3 passed**; Windows `ENOENT`) -> subtotal **180 passed, 0 failed**.
    - Batch 3 (22 files): 21 files Windows (**273 passed**) + `safe-fetch.test.ts` WSL with `openssl`
      (**24 passed**; Windows `ENOENT`) -> subtotal **297 passed, 0 failed**.
  - Dashboard (`apps/web`): `pnpm typecheck`, `pnpm lint`, **40/40 files (325/325 tests)**, `pnpm build`
    passed.
  - Landing (`apps/landing`): `pnpm typecheck`, `pnpm lint`, **6/6 files (91/91 tests)**, `pnpm build`
    (static export + 20 CSP hashes) passed.
  - Docs (`apps/docs`): `node_modules` not installed in this worktree (`fumadocs-mdx` unavailable locally);
    verified by GitHub CI `docs` job.
  - E2E (`e2e`): `pnpm typecheck` and `pnpm test:t0` **57/57 passed** (3.6m) against fresh builds.
  - Real official-image staging acceptance (prior code head, unchanged image/backup/health paths): 41/41
    persisted checks + `--final-only` **11/11** passed (STOPPED Webapp port 9120 + fresh v1.0.7 provisioning
    70.9 s).
- **Remaining non-technical gates / blockers.** Founder approval for Gate 1 (merge & backend-only deploy with
  stable/candidate/canary vars unset); Gate 2 founder-owned canary instance creation + candidate env activation;
  Gate 3 live browser-assisted verification (Nous Portal sign-in/ownership, Telegram test bot, real BYOK/
  NibieRouter inference, production egress policy during v1.0.7 first-start plugin setup, manual rollback drill).
  (`jkt-2` was fully removed on 2026-12-20; see entry above.)

## 2026-12-20 · PR #173 release preparation and controlled rollout gate (superseded by entry above)

This entry supersedes the earlier PR #173 verification record below for timeout defaults, staging final
checks, rollout concurrency, node/agent eligibility and deployment/canary preparation.

- **Gate status.** PR #173 is still a draft; **no merge, no production deploy, no migration, no env change and
  no customer container change were made.** Founder approval is required before Gate 1 (backend-only deploy
  with `HERMES_STABLE_IMAGE` unset) and a separate explicit decision is required for Gate 2 (setting
  `HERMES_STABLE_IMAGE=v1.0.7` for the canary; this also switches new provisioning to v1.0.7, so it is not
  activated before canary acceptance). Production state at inspection:
- **Read-only production inspection (2026-12-20 01:23 WIB / 2026-12-19T18:23Z).** `jkt-1` backend
  `hermes-cloud-backend:da2b3e2` running/healthy; `HERMES_STABLE_IMAGE` and `HERMES_STABLE_IMAGE_LABEL` are
  unset, `HERMES_IMAGE` and the single `MOBILE_ACCESS_IMAGES` entry are the v0.23.1 digest
  `276d44685c65…bda08`, `HERMES_RUNTIME=runsc`, `HERMES_DISK_QUOTA=enforce`, `HERMES_EGRESS_POLICY=enforce`.
  42 live instances (30 `ACTIVE`, 12 `STOPPED`) plus 19 `DELETED`; 42 tenant containers all on the old image;
  plans 41 `beta-starter` 3072 MiB + 1 `hosting` 10240 MiB; 40 migrations and no `ImageUpgrade` table.
  Nodes `jkt-1` local/schedulable and `jkt-2` `agentManaged`/unschedulable (offline). Host: 4 vCPU, 15,485 MiB
  RAM total / 9,877 used / **5,608 available**, root 217G/55G used/154G available, XFS volumes 163,776 MiB
  total / 4,721 used / 4,724 peak (free after peak 159,052 MiB; all-42 backup reservation 136,192 MiB ->
  margin **22,860 MiB ≈14.4%**), `hermes-egress.service` and `hermes-pull-deploy.timer` active.
- **Release controls implemented on branch.** Upgrade-specific target readiness timeout raised to **600 s**
  (`ImageUpgradeService`), rollback/recovery verification stays bounded at **360 s**, and `InstanceService` /
  `Reconciler` keep their **360 s** global defaults; upgrade operation lease backstop is 25 minutes. Initial
  rollout concurrency is enforced in code at `IMAGE_UPGRADE_MAX_ACTIVE` (default **2** active
  upgrade/rollback rows, serialized under advisory lock `image-upgrade-concurrency`, excess requests answer
  `409 image_upgrade_concurrency_limit`). Offline runtime nodes and outdated agents (`agent_outdated`, rejected
  by `AGENT_VERSION=2` handshake) are excluded from upgrade eligibility (`upgradeEligible=false` with
  `upgradeBlockedReason`), excluded from admin selection, and fail closed on requests with `runtime_unavailable`.
  Admin UI shows eligibility/blocked reasons and error mapping; runbook prepares Gate 1 backend-only deployment
  (`HERMES_STABLE_IMAGE` unset, `IMAGE_UPGRADE_MAX_ACTIVE=2`) and the full production canary checklist
  (Webapp, gateway, real BYOK, Telegram, Nous auth, egress policy, persistence, backup verification, manual
  rollback).
- **Official-image staging final checks (`--final-only`, real v0.23.1 -> v1.0.7 digests).** Completed on
  fresh isolated PostgreSQL 16 + Docker Desktop with official digests `276d4468…bda08` -> `23c880e…3c68f`
  and synthetic BYOK mock (no customer credentials/data): **11/11 checks passed, 0 failed**
  (`C:\Users\muhammad.habiibullah\AppData\Local\Temp\opencode\staging-final-checks.log`).
  STOPPED-instance Webapp check: v0.23.1 provisioned/stopped, upgrade to v1.0.7 completed in ~196 s
  (`18:42:30.812Z` -> `18:45:46.280Z`), the v1.0.7 Webapp listener answered loopback `GET /api/status`
  with `auth_required: true` and `auth_providers: ["nous"]` during the upgrade health check, the container
  stayed stopped (`exited`) on the new digest, port `9120/tcp` was exposed and bound to
  `127.0.0.1:25123`, and `config.yaml` retained the webapp block/port `9120`. Fresh v1.0.7 provisioning
  using the unchanged `InstanceService` default 360 s health timeout reached `ACTIVE` in **70,959 ms** on
  the actual v1.0.7 digest, reported version `1.0.7`, and a fresh synthetic BYOK/mock chat completion
  succeeded. Combined with the earlier full acceptance run's 41/41 persisted checks (upgrade, rollback,
  backup/readiness recovery, interrupted reconciliation), both previously unfinished real-image checks are
  now verified.
- **Regression and migration compatibility.** Backend `pnpm build` passed after release-control edits; Linux/WSL
  full backend unit suite **64 files / 688 tests passed** (no skips; includes new eligibility/config tests).
  Migration compatibility re-checked on fresh PostgreSQL 16 with the 40 pre-PR migrations + an existing ACTIVE
  `Instance` row, then `20261219110000_image_upgrades`: row intact (ACTIVE/old image), `UPGRADING` enum
  present, RLS enabled, historic `COMPLETED` row allowed, one active `PENDING` row allowed, duplicate active
  `PENDING` rejected by `ImageUpgrade_one_active_per_instance`. Current-tree targeted integration **5 files /
  49 tests passed**: image-upgrade **19/19** (17 prior + rollout concurrency cap + offline/outdated agent
  eligibility), free-first 3/3, admin-api-keys 7/7, admin-api and multi-node-fleet; `image-upgrade-docker.test.ts`
  1/1 and the full 73-file integration regression passed on the merged tree before release-control edits.
  Dashboard `pnpm typecheck`, `pnpm lint`, **324/324 tests**; landing **91/91** (unchanged) and e2e typecheck
  passed. CI on code head `55520a1`: `ci` run `50527324171` succeeded (backend, web, landing, docs);
  `e2e` run `50527324269` succeeded (`t0` passed; `t1`/`t2` skipped on `pull_request`). PR head: final docs
  update on `feat/managed-image-upgrade` (code head `55520a1`).
- **Remaining blockers before merge/production.** Founder approval for Gate 1 and Gate 2; Gate 2 stable-image
  activation also changes new provisioning (separate provisioning-image override is not implemented; requires
  explicit founder decision); real production canary checks (production egress policy with v1.0.7 first-start
  plugin setup, dedicated Telegram/Nous/BYOK/NibieRouter credentials and founder browser participation) are
  prepared but **not run**; `jkt-2` remains offline and remote agents require the updated backend image;
  single founder-owned canary first is a rollout gate (operator must request only that instance; no batch or
  customer upgrade). Do not merge, deploy, activate or upgrade production without founder approval.

## 2026-12-19 · PR #174 merged, deployed and Free-first flags activated (production verified, founder-approved)

- **Approval / merge.** Founder approval granted. PR #174 head `4fb91ba` was ready and merged as merge commit `da2b3e296654459cedf52e8eac4749a685cba054` at 2026-12-19T16:10:24Z (`main`). Main push CI run `50509290405` (backend, web, landing, docs) and e2e run `50509290320` (T0 and T1 passed; T2 skipped on push) all succeeded. No PR #173 files, capacity, quotas or Hermes image config were touched.
- **Backend deploy.** Host auto-deploy (`hermes-pull-deploy.service` → `hermes-auto-deploy` → `deploy.sh`) deployed `origin/main` (`da2b3e2`, previous tag `259eb82` kept on disk) using `/var/log/hermes-deploy/20261219T161348Z-da2b3e2.log`: `40 migrations found... No pending migrations to apply.`; image built, backend/caddy recreated, `OK: backend da2b3e2 is ready`. Before activation `/healthz` 200, `/readyz` 200, `/api/v1/public/beta-slots` 200 `{"total":0,"remaining":0}`; `hermes-cloud-backend-1` `da2b3e2` running/healthy. `HERMES_IMAGE=nousresearch/hermes-agent@sha256:276d44685c65c0cb2a25f190b63c65c8906f9dc76486fb1c05ae71b5826bda08`, `HERMES_RUNTIME=runsc`, `MAX_TOTAL_INSTANCES=33`, `MAX_INSTANCES_PER_TENANT=1` unchanged.
- **Backend flag activation (backend-first).** Saved `/etc/hermes-cloud/backend.env` to `/etc/hermes-cloud/backend.env.bak-freefirst-20261219T161440Z` (mode 600, 3836 bytes, no `HIDE_PRO_PLANS` line), appended `HIDE_PRO_PLANS=true`, and recreated backend with `deploy/compose.prod.yaml` + `deploy/compose.fleet.yaml` (`--force-recreate backend`, started 16:14:49Z). Verified container env `BACKEND_TAG=da2b3e2`, `HIDE_PRO_PLANS=true`; container healthy; `/healthz` and `/readyz` 200; `/api/v1/public/beta-slots` unchanged `{"total":0,"remaining":0}`. No migrations/data/config besides this flag.
- **Cloudflare Workers Builds activation.** With an owner-provided user API token (Workers Builds Configuration Edit + Workers Scripts Read), PATCHed `production_settings.environment_variables.NEXT_PUBLIC_HIDE_PRO_PLANS = {value:"true", is_secret:false}` on both `nibie-cloud-landing` (tag `05f9c0f90a324b5997a2541661463620`) and `nibie-cloud-web` (tag `bcf7492dd86344558ad2faafa88c2cac`); GET after PATCH confirmed the flag `true` and all existing variables preserved, including secret `NODE_AUTH_TOKEN` on landing and `NEXT_PUBLIC_HERMES_API_MODE=customer`, Supabase/Turnstile variables on web. Triggered production builds from `main`: landing build `97a6a481-8d4d-47be-956c-0e8e2f3293bf` success (stopped 16:50:28Z; deployed version `8f776622-dddf-4738-b80b-f7a94560f4b9`, deployment created 16:50:25Z); web build `6c26f04a-4544-4628-b26b-15cc99ddba8c` success (stopped 16:50:48Z; deployed version `e52e0369-b0d2-4b57-8330-c87cd1a514eb`, deployment created 16:50:43Z). Both build trigger metadata carried `NEXT_PUBLIC_HIDE_PRO_PLANS: "true"`.
- **Live production verification (16:51–16:59 UTC).** `https://cloud.nibie.app/` and `/harga` return 200; `/harga` HTML and Playwright checks at 1440×1000 and 390×844 have no Pro/Pro + Kredit AI headings, show Starter Free first, capacity caveat, CTA `Masuk daftar tunggu` href `/#daftar-tunggu`, and home renders `Starter Free sedang penuh` + `#daftar-tunggu` form (no submit sent to production); no horizontal overflow; `/kontak`, `/syarat-layanan`, `/kebijakan-refund`, `/kebijakan-privasi`, `/docs/quickstart` 200; `/docs` 307 (existing docs redirect). Dashboard `/dashboard/sign-in` 200; `/dashboard/register?package=Pro` does not preselect/show Pro (`Pilihanmu · Pro` absent) while `?package=Hosting` shows `Pilihanmu · Hosting`. Evidence: `docs/verification/free-first/prod-browser-checks.json` and `prod-landing-{desktop,mobile}-{harga,home}-full.png`. Production browser console reports pre-existing CSP blocks on Cloudflare-injected `static.cloudflareinsights.com` beacon/inline script (landing and dashboard); app functionality unaffected (not introduced by this PR).
- **Production smoke and read-only data checks.** `pnpm exec playwright test --project=prod-smoke` (with `E2E_TIER=none`) passed 3/4 tests (landing/legal 200, sign-in page, API health); smoke-account sign-in skipped because `PROD_SMOKE_EMAIL`/`PROD_SMOKE_PASSWORD` are not configured. Read-only Prisma snapshot via backend container before activation (16:14Z) and after activation (16:59Z) identical: 195 tenants / 195 users / 46 `freeTrialUsedAt`; active plan prices/stock unchanged (`hosting` 25000/stock 6, `hosting-kredit` 50000/stock 6, `pro` 49000/stock 2, `pro-kredit` 79000/stock 2, `beta-starter` null); instances `ACTIVE 30 / STOPPED 12 / DELETED 19`; subscriptions `PENDING_PAYMENT 1 / ACTIVE 1 / ENDED 4`; payments `PAID:NEW 2 / PAID:RENEWAL 1 / EXPIRED:NEW 4 / EXPIRED:RENEWAL 1`; waitlist 0. (Earlier pre-deploy read-only baseline 13:48Z had 175 tenants; the 20 new tenants/users and 30→30 ACTIVE change were live signups before the 16:14Z snapshot, not caused by this deploy; no instance, subscription, payment or waitlist change occurred across deploy/activation.) Docker shows 42 tenant containers on the unchanged image `276d44685c65` (30 running / 12 exited) plus backend `da2b3e2`, caddy and redis; tenant isolation/runtime image untouched.
- **Remaining verification gaps.** Direct production Pro checkout/upgrade/changePlan 409 and the admin MFA funnel page were not exercised against live production because no production smoke/customer credentials or admin AAL2/API key are configured, and creating a temporary production user or test purchase was intentionally avoided; those paths are covered by CI and the re-run local integration `free-first` 3/3 and deterministic DB read-only checks (`/api/v1/admin/overview` counts + `/system` flag tested in integration). Landing pageview analytics still require an external edge/pageview source.
- **Rollback readiness (non-disruptive validation).** Backup env `/etc/hermes-cloud/backend.env.bak-freefirst-20261219T161440Z` exists (no HIDE line), previous backend image `hermes-cloud-backend:259eb82` remains on disk (`sha256:a2dea6d676e6…`), and the Cloudflare build variable can be toggled false via the same API/config. Non-disruptive validation performed locally without touching live traffic: `pnpm test:billing:local free-first` passed 3/3 (flag capture/rollback reopens Pro listing/checkout; flag-off landing build passed and `/harga` contains Pro/Pro + Kredit headings). Production was not flipped to false for a live rollback drill; see `docs/runbook-free-first.md` for exact rollback commands.

## 2026-12-19 · Free-first acquisition and Pro plan hide switch (pre-merge record; merged/deployed — see above)

- **Change.** Branch `feat/free-first-acquisition` from `origin/main` `79ba610`. Reversible flag `HIDE_PRO_PLANS` (backend env, default `false`) with matching build variables `NEXT_PUBLIC_HIDE_PRO_PLANS` for landing and dashboard. When true, it hides the Pro plans (`pro`, `pro-kredit`) from landing/pricing/FAQ/legal pages, customer `/api/v1/plans` for accounts without a live Pro instance, and dashboard deploy/register preselection (public docs copy is updated statically, not by the flag); Starter Free / the 14-day trial is the primary offer and CTA (landing "Mulai gratis", dashboard English "Get Started for Free"; when the public quote is 0 the existing `#daftar-tunggu` waitlist form and "Masuk daftar tunggu"/"Join Waitlist" show). A tenant with an existing Pro instance still gets its current plan in `/plans?instanceId=...` as non-purchasable so billing price/credit details, renewals and history stay intact. Copy states that free and paid availability follow server capacity and never promises immediate deployment when capacity is exhausted.
- **Server-side enforcement.** `BillingService.checkout`, `upgrade` and `changePlan` throw the existing `PlanNotForSaleError` (409 `plan_not_for_sale`) for a hidden Pro target; same-key replays of an existing order still work. `renew`, payment webhooks, wallet auto-renew, existing subscriptions and instances are untouched; `cheapestOffer` skips hidden Pro plans. No migration, plan deletion, price, stock, quota, trial, rate-limit or capacity change.
- **Analytics / measurement.** Reused the existing admin overview (`GET /api/v1/admin/overview` -> Ringkasan tiles): added `registrations` (`User` rows; unique Supabase user id), `waitlistJoins` / `waitlistConfirmed` (`WaitlistEntry`; email unique/normalized so re-joins do not duplicate, confirmed means status other than `UNCONFIRMED`), `provisionedInstances` (instances with an `instance.active` event, relational `some`), and `activatedUsers` (distinct tenant ids among those instances; beta one user = one tenant), plus `hideProPlans` in admin `/system` settings. Counts are lifetime, not date-bounded. No third-party analytics or script was added (the privacy policy and CSP keep analytics off); landing pageviews still need an edge/pageview source, so registration and waitlist counts are the DB-side conversion evidence.
- **Production read-only inspection (2026-12-19 13:48-13:51 UTC).** Host alias `nibie-cloud`, `BACKEND_TAG=259eb82`, `NODE_ENV=production`, `PAID_CHECKOUT_OPEN=true`, `FREE_TRIAL_DAYS=14`, `FREE_RETENTION_DAYS=14`, `FREE_BETA_SLOTS=27` (legacy), `MAX_TOTAL_INSTANCES=33`, `MAX_INSTANCES_PER_TENANT=1`, `WALLET_ENABLED=true`, `WALLET_AUTO_RENEW=true`, `INVOICE_EXPIRY_MINUTES=360`, `MOBILE_ACCESS_ENABLED=true`, `SUMOPOD_ENV=production`; `HIDE_PRO_PLANS` absent (default off). Public `/healthz` 200 and `/api/v1/public/beta-slots` returned `{"total":0,"remaining":0}` (whole-server cap: `totalLoad` 33/33; no capacity added). DB counts: 175 tenants / 175 users / 46 with `freeTrialUsedAt`; active plans hosting Rp25.000, hosting-kredit Rp50.000, pro Rp49.000, pro-kredit Rp79.000, beta-starter null; instances 29 ACTIVE free, 12 STOPPED free, 1 ACTIVE hosting, 19 DELETED; subscriptions 1 ACTIVE hosting, 1 PENDING_PAYMENT hosting-kredit, 4 ENDED; payments 3 PAID (2 NEW, 1 RENEWAL), 5 EXPIRED (4 NEW, 1 RENEWAL); waitlist rows 0. No live Pro subscription or instance exists. Production config and data were not changed. Node telemetry 13:45Z: 30 containers, 4 CPU, load1 1.61, RAM 9,934 / 15,485 MiB used, tenant XFS 4,714 / 163,776 MiB used (peak 4,715), root disk 55,568 / 221,621 MiB.
- **Verification (local, final release-readiness pass 2026-12-19).** Backend `pnpm build` passed; focused unit `config.test.ts` + `plan-visibility.test.ts` 105/105 passed. The full backend unit suite on Windows ran 665 passed, 8 skipped, 14 failed (`egress-canary` + `egress-rules` only, 2 files; these files and `ops/egress` are unchanged from `main`, and the same suite passes 100% on Linux CI). Integration (`pnpm test:billing:local ...`, temporary PostgreSQL 16.6, 40 migrations): 7 suites / 148 tests passed (free-first 3, customer-api, billing-api, billing-upgrade, billing-plan-change, waitlist, revenue-capacity-waitlist); `free-first` now also asserts exact funnel counts (`registrations: 2`, `waitlistJoins: 1`, `waitlistConfirmed: 1`, `provisionedInstances: 1`, `activatedUsers: 1`) with a duplicate `instance.active` event and duplicate waitlist join proving dedup. Landing typecheck/lint/test 91/91 and flag-on build passed (`/harga` has no Pro headings/`Pro + Kredit AI` and shows the capacity caveat); flag-off build passed and `/harga` shows Pro heading and `Rp 49.000`. Web typecheck/lint/test 324/324 passed with default flag-off (mock test exercises Pro change-plan), and flag-on build passed. Docs typecheck/lint passed. E2E typecheck and `pnpm test:t0` 57/57 passed with flag-on builds. Browser checks at 1440 px and 390 px (`docs/verification/free-first/*.png`, `browser-checks.json`) found no Pro plans, no horizontal overflow and no console errors for available (3) and full (0) capacity; with capacity 0 the CTA is `Masuk daftar tunggu` (href `/#daftar-tunggu`), the `#daftar-tunggu` form renders and a test submission reaches the success state on desktop and mobile; public copy says paid availability also follows server capacity; dashboard mock deploy shows Starter Free / `Get Started for Free` with no Pro and ignores a stale `?package=Pro`; flag mismatch matrix documented in `docs/runbook-free-first.md`. Not run: real T1/T2 browser flows, SumoPod sandbox/live payment, production deploy/rollout. Code head `9ae6bf7` CI (run `50506678741`, e2e run `50506678681`): Linux full backend unit suite 685/685 passed (63 files; the 14 Windows-only egress failures do not reproduce), web 324/324, landing 91/91, docs checks and T0 57/57 all passed; T1/T2 skipped on PR.
- **Compatibility with PR #173 (`feat/managed-image-upgrade`, head `6d3d348`).** Both branches add the top entry to `docs/CURRENT_STATE.md`; that is the only merge conflict. Shared code (`src/config/env.ts`, `src/http/admin-routes.ts`, `src/main.ts`, `src/modules/billing/billing-service.ts`, `apps/web/src/lib/i18n-id.ts`, `apps/web/src/lib/api/admin-types.ts`, `docs/setup.md`, env examples) auto-merges with both features intact. On a temporary merge branch, after `pnpm exec prisma generate` (needed because #173 adds `ImageUpgrade` models/migration), root `pnpm build` passed, focused backend unit tests 113/113 passed, web 324/324 passed and landing 91/91 passed. Either merge order works; the second branch resolves the docs conflict, and #173 brings a migration plus `HERMES_STABLE_IMAGE` env. No runtime interaction between image upgrades and plan visibility was found.
- **Release-readiness recommendation: GO for founder review / approval-gated merge; no code blockers remain (copy fixes included in this pass).** Activation is not done and must wait for founder approval; follow [runbook-free-first.md](runbook-free-first.md) (backend `HIDE_PRO_PLANS=true` first and verify, then Cloudflare Workers build variables `NEXT_PUBLIC_HIDE_PRO_PLANS=true` on landing and dashboard). Remaining non-code blockers/risks: founder approval; production currently quotes `{"total":0,"remaining":0}` so the live landing shows the waitlist state until capacity frees; no landing pageview source exists (only DB-side funnel counts); T1/T2 were not run in this environment and live post-activation verification and rollback drill are still required. Production config/data were not changed.

## 2026-12-19 — Managed Hermes image upgrade (branch `feat/managed-image-upgrade`, not merged or deployed)

- **Production inspection (read-only SSH).** Snapshot taken before PR #174 deployed (main is now `da2b3e2`;
  PR #174 verification found the same 42 tenant containers on v0.23.1 and 40 migrations; this branch adds
  migration 41). `jkt-1` ran backend `hermes-cloud-backend:259eb82`; host
  `backend.env` had `HERMES_IMAGE=nousresearch/hermes-agent@sha256:276d44685c65c0cb2a25f190b63c65c8906f9dc76486fb1c05ae71b5826bda08`
  (v0.23.1), `MOBILE_ACCESS_ENABLED=true`, and the same v0.23.1 digest in `MOBILE_ACCESS_IMAGES`. Docker showed 42
  managed tenant containers, all created from image ID `276d44685c65` (30 running, 12 exited). DB `Instance.image`:
  30 ACTIVE + 12 STOPPED + 19 DELETED all on that digest; 4 ACTIVE had a config revision gap, 3 ACTIVE had MobileAccess
  READY, 5 had MobileAccess AUTH_REQUIRED. **Root cause:** instances store `Instance.image` at creation;
  changing `HERMES_IMAGE` never recreated existing containers, and there was no automatic/managed image upgrade
  job. Latest official stable release checked 2026-12-19: **v1.0.7** (published 2026-12-18),
  digest `nousresearch/hermes-agent@sha256:23c880e74ba785f7a6a39455a712bf2a1d4c798d63aa29034919a1464383c68f`;
  release notes say pull + recreate, no explicit migration step. Production env was not changed and no instance was
  upgraded.
- **Implementation.** Migration `20261219110000_image_upgrades` adds `InstanceStatus.UPGRADING`, `ImageUpgradeStatus`,
  `ImageUpgrade` (unique partial index: one active upgrade per instance, RLS on). `HERMES_STABLE_IMAGE` /
  `HERMES_STABLE_IMAGE_LABEL` select the approved digest (new provisioning uses it). `ImageUpgradeService` +
  `ImageUpgradeCommands` + worker ops `image_upgrade`/`image_rollback` reuse instance leases/status machine:
  preflight (approved digest, `imageAvailable` on node, `MOBILE_ACCESS_IMAGES` compatibility for MobileAccess
  instances, fresh fleet host telemetry + plan-sized free XFS space), stop container, verified per-instance Docker
  volume backup (`hermes-upgrade-backup-<uuid>`), recreate with existing runtime config/env/model/webapp/quotas,
  start + authenticated readiness + image/volume inspection, then commit `Instance.image`; failures after recreate
  restore backup + previous image; `ROLLBACK_FAILED` keeps backup, leaves `DEGRADED` (`image_rollback_failed`, skipped
  by the normal reconciler) and can be retried through the same rollback endpoint with the kept `upgradeId`.
  Stale reaper reconciles abandoned `UPGRADING` rows by inspecting container image; maintenance re-enqueues pending
  rows after Redis loss. Active upgrades block start/stop/restart/delete, provider/Telegram/Mobile Access changes, plan
  changes/upgrades and checkout plan changes (`409 image_upgrade_in_progress`). Admin/operator routes and MCP tools
  added; audit rows + sanitized instance events/codes recorded. Customer overview shows version/status/Web & Mobile
  compatibility; admin instance list/detail adds version inventory, individual upgrade/retry/rollback and controlled
  selection rollout.
- **Release hardening (commit `6d3d348` + follow-ups).** Backup failures now restart and re-verify the old image
  (or mark `DEGRADED`/`backup_recovery_failed`; STOPPED stays stopped); `.env*` is excluded from the archive and
  restore preserves the live `.env*` files while runtime secrets are re-injected from the encrypted `SecretStore`;
  backup verification extracts the full archive and compares restored file/symlink counts; retention defaults to
  7 days (`IMAGE_UPGRADE_BACKUP_RETENTION_DAYS`), prunes backup volumes with `ImageUpgrade.backupPrunedAt`, and
  rollback after expiry returns `backup_missing`; capacity admission is serialized under PostgreSQL advisory lock
  `image-upgrade-capacity` and reserves plan storage for active upgrades + unexpired retained backups; stale
  `DELETING` cleanup removes backup volumes; `AGENT_VERSION=2` makes older runtime agents fail closed.
  **Staging finding:** first v1.0.7 start on a volume took ~1.5–5.8 minutes on local Docker staging (bundled plugin
  discovery/updates in `01-hermes-setup`, 1 CPU/1 GiB); the original 120 s health timeout aborted a healthy upgrade,
  so the defaults for `ImageUpgradeService`, `InstanceService` and `Reconciler` were raised to **360 s**. One
  STOPPED-instance Webapp run became ready at ~5m50s under local load, leaving little timeout margin; watch the
  production canary startup time and consider raising the default if host starts approach 360 s.
- **Verification (branch head, merged with `origin/main` `9a04bd6` in merge commit `8262c3e`).** The merge resolved
  only the `docs/CURRENT_STATE.md` conflict (PR #173 entry kept alongside PR #174 entries) and aligned
  `test/integration/admin-api-keys.test.ts` with PR #174's `hideProPlans` admin setting. Backend `pnpm build`
  passed. Linux/WSL full backend unit suite: 62 files / 678 tests (pre-merge) and 63 files / 685 tests (merged tree),
  including Linux-only egress suites, no skips. Merged tree also passed web typecheck/lint/tests 324/324, landing
  typecheck/lint/tests 91/91, e2e typecheck, and targeted integration tests (image-upgrade 17/17, free-first 3/3,
  admin-api-keys 7/7). CI on code head `303c3b5`: `ci` run `50519556512` succeeded (backend, web,
  landing, docs); `e2e` run `50519556529` succeeded (`t0` passed; `t1`/`t2` skipped on `pull_request`).
  Migration compatibility was checked on a fresh PostgreSQL database with the 40 pre-PR migrations and an existing
  `ACTIVE` `Instance` row, then `20261219110000_image_upgrades`: existing row intact, `UPGRADING` enum added,
  partial unique active index rejects a second active row while allowing a historic `COMPLETED` row, RLS enabled.
  New integration tests passed (`test/integration/image-upgrade.test.ts` 17/17 and
  `test/integration/image-upgrade-docker.test.ts` 1/1 against real Docker + stub archive/verify/restore, `.env`
  preservation, tenant volume kept, backup volume cleanup). Integration regression across all 73 files (batches): 17 files / 408 tests passed initially, then the full run caught a real expected-shape assertion in `test/integration/admin-api-keys.test.ts` for `settings.images` (fixed); 45 non-Docker files / 347 tests passed (including the fixed file); 11 Docker files / 92 tests passed with 2 skipped (`egress-canary` real-daemon cases needing a canary image/rules; skipped cases are not counted as passed).
  Dashboard `pnpm typecheck`, `pnpm lint` passed with 319 tests on `6d3d348` and 324 tests on the merged tree. UI preview screenshots were captured locally with
  mock fixtures (temporary fixture patches reverted; not customer/production data): customer version card and
  operator instance list/detail at desktop 1440px and mobile 390px under
  `C:\Users\muhammad.habiibullah\AppData\Local\Temp\opencode\screenshots\`.
  Real official-image staging acceptance (`test/validation/image-upgrade-staging.ts`, isolated PostgreSQL 16 + Docker Desktop, official v0.23.1 digest `276d4468…bda08` -> v1.0.7 digest `23c880e…3c68f`, no customer credentials/data): 41/41 persisted checks passed (0 failed) before the host/Docker Desktop restart cut the run off without a final summary: ACTIVE v0.23.1 provisioning/health; synthetic BYOK conversation persisted in SQLite `state.db`; managed upgrade to v1.0.7 (verified backup, container digest/version 1.0.7, SOUL/memories/skills/config/live `.env`/model block, SQLite 44→46 tables integrity + conversation, gateway sessions, BYOK inference); manual rollback to v0.23.1 (backup restore, post-upgrade file removed, live `.env` preserved, SQLite integrity/conversation, inference); STOPPED instance upgrade/rollback preserving STOPPED state and data; backup-failure recovery (ACTIVE restored, STOPPED stays stopped); readiness-timeout automatic rollback; interrupted-upgrade reconciliation committing the healthy v1.0.7 container. The two optional final checks (real v1.0.7 Webapp listener port 9120 on a STOPPED instance, and fresh v1.0.7 provisioning via InstanceService) did not finish after the restart; they remain real-image follow-ups (Webapp block and provisioning paths are covered by fake-runtime integration tests).
- **Capacity / rollout plan (read-only snapshot).** 42 live instances (30 ACTIVE / 12 STOPPED) on one `jkt-1`
  node; 41 `beta-starter` storage 3072 MiB + 1 `hosting` storage 10240 MiB. All-42 backup reservation = 136,192 MiB;
  free XFS after peak = 159,060 MiB (margin 22,868 MiB ≈14.4%); available RAM 5,595 MB; 4 vCPU; root disk ≈166 GB
  free. The instance worker defaults to concurrency 4; recommend an initial rollout cap of **2 active upgrades**
  (1 canary first, then pairs), checking disk/RAM/events/failed jobs and exercising rollback on the canary before
  expanding. Detailed deployment/activation split, concurrency, monitoring and rollback steps:
  [runbook-image-upgrade.md](runbook-image-upgrade.md).
- **Blockers / next gates.** Migration and backend not deployed; production env `HERMES_IMAGE`, `HERMES_STABLE_IMAGE`,
  `HERMES_STABLE_IMAGE_LABEL`, `MOBILE_ACCESS_IMAGES` (old + new digest during rollout) and v1.0.7 image pull on
  `jkt-1` await founder approval. No dedicated staging credentials were available for real Telegram/Nous Portal/
  Web-Mobile/NibieRouter post-upgrade flows, so those remain unverified (inference used a synthetic local
  OpenAI-compatible mock); production egress-policy interaction with v1.0.7 first-start plugin setup is also
  unverified. Remote runtime agents need the updated backend image before upgrades on remote nodes (`jkt-2`
  offline). The 360 s health timeout has little margin against the slowest observed v1.0.7 first start
  (~5m50s locally). Draft PR: https://github.com/habiibullahm/nibie-cloud/pull/173 (branch `feat/managed-image-upgrade`);
  do not merge/deploy/upgrade production without approval.

## 2026-12-19 · Final acceptance test on isolated local staging and production deploy record (PR #171)

- **Environment.** No hosted staging environment exists in this repository, so the data-mutating acceptance ran on an isolated local staging stack (`nibie-acceptance-171`) with fresh PostgreSQL 16.6, Redis, GoTrue and Mailpit volumes, all 40 migrations, loopback API `127.0.0.1:3000`, dashboard `:3100`, landing `:3300`, and the PR #171 code at `259eb82`. A synthetic node budget fitted exactly one instance, with one free and one paid plan of the same shape; the backend used the local mailer and local payment simulator. Six synthetic local-auth users (`example.test`) were created. No production credentials, production data or production configuration were used or changed.
- **Result: PASS, 16/16 checks (isolated local acceptance only).** All staging containers, volumes, networks and temporary secrets were removed after the run; the check summary below is the durable record.
  - **Customer sign-in.** The real dashboard sign-in form succeeded for the existing customer, the invited customer and the paid customer, each landing on `/dashboard/instances`.
  - **Free full state.** The existing customer deployed Starter Free through the dashboard Deploy page: instance `d6b8e1cb-c8aa-475a-b67b-1bf277314c0c` reached `ACTIVE` with `trialEndsAt` `2027-01-02T10:06:26.446Z`. Public `GET /api/v1/public/beta-slots` moved from `{"total":1,"remaining":1}` to `{"total":0,"remaining":0}`.
  - **Waitlist submission and double opt-in.** The landing `#daftar-tunggu` form submitted `waitlist.171@example.test` as `UNCONFIRMED`; the Mailpit confirmation mail `Konfirmasi email daftar tunggu - Nibie Cloud` linked to `/daftar-tunggu/konfirmasi` and clicking `Konfirmasi` made the entry `WAITING` (`abc67fb7-a969-44f3-82e9-88061b11db89`).
  - **Manual invite while full.** In the admin Daftar tunggu page, the invite dialog showed `Slot gratis sedang penuh. Undangan tidak dikirim sampai ada kapasitas.`; the entry stayed `WAITING` with no reserved node and no invitation email was sent.
  - **Queue-first after a slot opens.** After the existing customer deleted that instance, public beta-slots stayed `{"total":0,"remaining":0}`; a non-invited free `POST /api/v1/instances` returned `409 capacity_full` and left the account's `freeTrialUsedAt` null; admin `freeHeadroom` became `1`.
  - **Manual admin invite.** Reloaded admin page showed `Slot gratis yang bisa dipesan sekarang: 1.`; `Kirim undangan` succeeded, sending `Slot beta gratis Anda sudah siap - Nibie Cloud` with the register link and recording the audit reason `slot dibuka setelah validasi staging`. The entry became `INVITED`, reserved node `d416e682-46cb-40e1-87be-3c583c8ad764` until `2026-12-21T10:06:58.274Z` (48 hours).
  - **Invitee claim and conversion.** The invited customer signed in and deployed Starter Free from the dashboard: instance `51841a99-fad4-443a-bc41-6078bc2b384c` reached `ACTIVE`; the waitlist entry became `REGISTERED` with `registeredAt` `2026-12-19T10:07:03.348Z` and `reservedNodeId` cleared.
  - **Paid checkout on a full node.** The paid plan showed unavailable (`infrastructure_full`). `POST /api/v1/subscriptions/checkout` returned `409 capacity_full`; payment, subscription and invoice counts stayed `0/0/0` (no invoice created, no payment taken).
  - **Paid reservation protection.** After freeing the node and adding a second confirmed `WAITING` entry, paid checkout returned `201` with a local simulator payment URL and `Subscription.reservedNodeId = d416e682-46cb-40e1-87be-3c583c8ad764`, while public beta-slots stayed `{"total":0,"remaining":0}` because the free queue waited. A manual admin invite of the second waiting entry was refused `409 capacity_full`; that entry stayed `WAITING`.
  - **Paid payment outcome.** The simulator page returned 200 with `Bayar simulasi`; `POST /pay` answered `303` to the dashboard billing URL. The payment became `PAID`, the subscription `ACTIVE`, and paid instance `93a24f18-8ce1-4fa9-a231-a8c79fca2eba` reached `ACTIVE` on the `local-paid` plan; it appears in the paid customer's `GET /api/v1/instances`.
- **Production deployment evidence (separate from isolated acceptance).** PR #171 merged to `main` as `259eb82` at 2026-12-19T09:02:35Z; push CI run `50468431064` (54s) and E2E run `50468431098` (2m45s) both succeeded. Host auto-deploy log `20261219T090735Z-259eb82.log` recorded `No pending migrations to apply.` and `OK: backend 259eb82 is ready (previous tag was 387e608, kept on disk for a manual rollback)`; `hermes-cloud-backend:259eb82` was healthy and loopback `/readyz` returned `{"status":"ok"}`. Production smoke passed 3 tests and skipped 1 account sign-in because `PROD_SMOKE_EMAIL`/`PROD_SMOKE_PASSWORD` are unset. Live landing and admin Daftar tunggu showed the new copy; `GET /healthz` returned `200 {"status":"ok"}` and `/api/v1/public/beta-slots` returned `200 {"total":0,"remaining":0}`. No resize, quota, budget, data or payment setting changed.
- **Remaining verification limits and operational risks.** Paid checkout capacity was verified against the local payment simulator only; SumoPod sandbox/live payment, production customer sign-in, production waitlist submission and production admin invitation were not exercised end to end. The staging capacity checks used a synthetic one-instance node budget, so they prove admission and reservation ordering rather than live gateway behavior. The manual invitation path requires the fleet placement scheduler (present in production), `FREE_BETA_SLOTS` remains accepted as legacy config, and an SMTP failure during a manual invitation leaves the entry `INVITED` for 48 hours with `emailSent: false` instead of retrying automatically.

## 2026-12-19 · Revenue-first capacity and manual waitlist (PR #171, merged as 259eb82)

- **Free-tier waitlist restored.** The landing page (`apps/landing`) fetches the public free quote again and shows the `#daftar-tunggu` form only when it is zero. Hero, Starter Free pricing and closing CTA switch to **Masuk daftar tunggu** when full while paid plan buttons stay on `/dashboard/register?package=...`. Copy states that invitations are reviewed and sent manually by an admin after capacity is available, and that paid plans remain available independently. The dashboard Deploy page explains when Starter Free is full and links to the waitlist.
- **Server-side admission and queue-first quote.** `GET /api/v1/public/beta-slots` returns zero while confirmed `WAITING` entries exist and email is configured; `/plans` marks free unavailable to non-invited accounts in the same state. `POST /instances` passes the owner email and a queue-first flag for free plans; `InstanceService.createPlaced` refuses non-invited free requests under the capacity lock while confirmed entries wait, lets an active invitation claim its reserved node, and marks the entry `REGISTERED` with `registeredAt` in the same transaction that creates the instance. Paid plans and checkout do not use the free quote or queue. Existing users, subscriptions, instances, storage and retention rules are untouched; no migration, infrastructure or quota change.
- **Manual admin invitation.** `inviteWaitlistEntry()` claims a `WAITING` (or lapsed `INVITED`) entry under the `waitlist-invite` and `runtime-capacity` locks, checks the free plan with `NodeScheduler.select()` (so paid reservations and concurrent checkouts are respected), reserves the slot for 48 hours and sends the invitation email. `POST /api/v1/admin/waitlist/:entryId/invite` (aal2 or admin key, audited with reason) returns `emailSent`; `GET /api/v1/admin/waitlist` adds live `freeHeadroom`, counts and `registeredAt`. The admin panel `/dashboard/admin/daftar-tunggu` is operational again with queue status, conversion timestamps, **Undang** / **Undang ulang**, reason confirmation and error messages; admin MCP adds `invite_waitlist_entry`. `WaitlistInviter` defaults to manual mode (`automatic` opt-in only) and is not started in `src/main.ts`. Paid checkout validates stock and node capacity before invoice and holds `Subscription.reservedNodeId`; `capacity_full` returns before payment/invoice when the last slot is gone.
- **Tests and local verification.** Backend `pnpm build` passed; new `test/integration/revenue-capacity-waitlist.test.ts` passed 3/3 (manual invite, duplicate/unconfirmed rejection, conversion, paid independence/reservation protection, concurrent free vs paid checkout); `test/integration/waitlist.test.ts` passed 44/44, `test/integration/multi-node-fleet.test.ts` 5/5 and `test/integration/customer-api.test.ts` 35/35 against temporary PostgreSQL 16.6 with 40 migrations; `pnpm test:unit` had 656 passed, 8 skipped and the same 14 Windows-only egress-script failures (`egress-canary`, `egress-rules`) as `main`; `apps/landing` typecheck/lint/86 tests/build and `apps/web` typecheck/lint/319 tests/build passed. Local QA screenshots (not production) live in `docs/verification/revenue-capacity/`: `landing-desktop-hero.png`, `landing-desktop-waitlist.png`, `landing-mobile-hero.png`, `landing-mobile-waitlist.png`, `admin-waitlist-desktop.png`, `admin-waitlist-mobile.png`.
- **Deployed.** PR #171 merged to `main` as `259eb82` at 2026-12-19T09:02:35Z; push CI `50468431064` and E2E `50468431098` passed. The host auto-deploy log `20261219T090735Z-259eb82.log` shows `No pending migrations to apply.` and `OK: backend 259eb82 is ready`; landing and dashboard were verified live with the new waitlist/queue UI, and production smoke passed 3 tests (sign-in skipped without credentials). Remaining risks: `FREE_BETA_SLOTS` remains accepted only as legacy config; manual invitation requires the fleet placement scheduler (production has it); manual email failure leaves the entry `INVITED` for 48h with `emailSent: false`.

## 2026-12-19 · Free trial capacity expansion (production)

- **Why the public counter was 0 at 03:10Z.** The scheduler held 74,752 MiB of full reservations (18 ACTIVE free instances, 3 STOPPED free with valid trials, 1 paid Hosting), a 6,768 MiB retention pool for 9 STOPPED ended trials, and 10,240 MiB for one open `PENDING_PAYMENT` `hosting-kredit` checkout (`ciki`, pending payment expires 2026-12-19T08:38Z). Total storage commitments were 91,760 MiB against the effective 92,102 MiB ceiling (90% of the 102,336 MiB XFS volume), leaving 342 MiB: enough for no 3,072 MiB Starter Free slot. CPU/RAM budgets had room (23,000/29,000 millis, 23,552/29,696 MiB). Actual tenant memory was 5,754 MiB (`memAvailableMb` 8,740) and XFS used was 3,384 MiB. Admission reserves plan quotas, not current usage.
- **Storage expansion.** Online-grew `/srv/hermes-volumes.img` from 100 GiB to 160 GiB, refreshed loop0 and ran `xfs_growfs /var/lib/docker/volumes`. The refreshed host snapshot reported `volumesTotalMb` 163,776, `volumesUsedMb`/`volumesPeakMb` 4,562, and 19 running tenant containers. Root disk remained healthy (`diskUsedMb` 55,465 / `diskTotalMb` 221,621).
- **Admission budgets.** Backed up the host manifest and env (`fleet.json.bak-20261219T031516Z`, `backend.env.bak-20261219T031516Z`). Raised the `jkt-1` manifest from `cpuMillis` 29,000 / `memoryMb` 29,696 to 33,000 / 33,792 (storage budget stayed 131,072) and `MAX_TOTAL_INSTANCES` from 30 to 33. Recreated `hermes-cloud-backend:6631822`; `/readyz` and `/healthz` returned 200, backend was healthy, and all 19 tenant containers stayed running.
- **Result.** `GET /api/v1/public/beta-slots` changed from `{total:0,remaining:0}` to `{total:10,remaining:10}` (an 11-slot reading was observed while one active instance was transitioning). The pending 10,240 MiB checkout still holds one reservation until 08:38Z; releasing it adds one more slot, subject to live instance state. No pricing, trial length, customer data or retention rule changed.
## 2026-12-19 · Backup compatibility, access audit, and local payment simulator

- **Tenant backup compatibility fix.** The 2026-12-19 backup failure on `df7ab9ba-8279-404d-a1ce-b148ffa8f5c0` was not a corrupt database: `home/.platformio/.cache/downloads/usage.db` is a 280-byte JSON cache file. `ops/host/hermes-tenant-backup.sh` treated every `*.db` as SQLite and opened it with `sqlite3`. The script now checks the 16-byte SQLite header, uses the online backup API only for real SQLite files, and copies other `.db` files as ordinary regular files; `--verify` skips non-SQLite `.db` files for `PRAGMA integrity_check`. The raw-copy path rejects symlinks and entries outside the volume, opens with `O_NOFOLLOW`, and retries or fails if the file changes while copying. `ops/host/hermes-tenant-restore.sh` applies the same header distinction in its offline integrity check. Installed on `jkt-1` with backups of the previous scripts. Full backup run at 2026-12-19T04:09:49Z: `done: 31 ok, 0 failed` (`df7ab9ba` OK with 7 `.db` files). After installing the symlink-safe revision, `hermes-tenant-verify.service` succeeded; regression tests added in `test/unit/tenant-backup-files.test.ts` (Linux CI).
- **Post-launch access audit (production aggregate, 2026-11-19T03:34Z–2026-12-19T03:34Z).** `BETA_ALLOWED_EMAILS` has 1 address. `BetaInvite` has 16 rows: 6 active, 10 expired, 0 revoked; active rows overlapping the env list: 0. In the 30-day window there were 18 successful grant audit events and 0 revocations: 10 grants came through an admin API key (`detail.via=key`, covering direct API or key-based MCP) and 8 through a session-authenticated path (panel or session MCP; the audit record does not distinguish them). All 18 grants are also the all-time total. The legacy waiting list table is empty. On current `main`, `isInvited` is not called by customer routes; official launch made registration and Starter Free admission independent of manual invites, so no current provisioning, checkout or upgrade decision can depend on them. Keep `/admin/beta`, its audit history and the registration email; no data or route removal. Outstanding product decision: whether to retire the legacy invite API/MCP contract in a future change.
- **Production smoke E2E.** `E2E_TIER=none pnpm exec playwright test --project=prod-smoke` passed 3 tests (landing/legal pages, dashboard sign-in page, API health). The signed-in smoke test was skipped because `PROD_SMOKE_EMAIL` and `PROD_SMOKE_PASSWORD` are not configured. T1 remains skipped/blocked without the dedicated E2E Supabase test-project credentials; no T1 lifecycle run was performed.
- **Local payment simulator.** Added `LOCAL_PAYMENT_SIMULATOR` (default off; accepted only with the exact loopback local QA profile and requires `LOCAL_PREVIEW_BILLING=true`). When enabled, local checkout is opened for the local stack, fake invoices point to a loopback `/api/v1/local-payments/:orderId` page, and submitting it applies the real `handleSumoPodWebhook` + `postActions` flow with the local admin token instead of calling SumoPod. `pnpm dev:local` enables it. `apps/web/src/lib/pay.ts` allows `http` payment URLs only when both page and target are loopback; production still requires HTTPS. `test/integration/local-payment-simulator.test.ts` passed 2/2: paid plans are available and checkout → simulator page 200 → POST 303 → subscription ACTIVE, payment PAID, instance ACTIVE; with the simulator off paid plans stay unavailable and the local route is 404. Focused config validation also passed: production, open checkout and non-local paths reject the simulator; simulator without preview billing is rejected. Backend build, dashboard typecheck/lint/316 tests/build, and focused backend unit tests (108) passed.
- **Cleanup review.** `jkt-2` remains an offline, cordoned `RuntimeNode` with two historical `DELETED` instances, zero live instances, zero recovery/retired/subscription/waitlist references, and its tunnel unit disabled; the row stays under the runbook's stop-on-reference rule. No stale one-off containers were found beyond the 19 tenant containers and three cloud services. Temporary provider firewall cleanup needs the provider console/owner credentials and was not changed. The old `nibie-cloud` checkout was left intact because the existing local 3100/3101 stack still runs from it.

## 2026-12-19 · Local QA stack and post-launch terminology cleanup (not deployed)

- **Local QA stack.** `pnpm dev:local` starts the loopback Compose project `nibie-cloud-local` (PostgreSQL 55433, Redis 56380, Supabase Auth 55321, Mailpit 55324), the API on 3000 and the dashboard on 3100. `pnpm dev:local:status`, `pnpm dev:local:stop`, `pnpm dev:local:seed` and `pnpm dev:local:mock` (mock dashboard on 3101) support local QA. The mock build stays under `.superpowers/web-mock`; local keys stay under `~/.nibie-cloud-local` and are never in the repository. `pnpm test:smoke:local` checks the local endpoints; `pnpm test:billing:local` runs selected integration suites against a temporary PostgreSQL container without touching the local QA database.
- **Local-only switches.** `LOCAL_QA_PASSWORD_ONLY` allows a password-only admin session only for `admin@example.test` on the exact local stack configuration; configuration validation rejects it in production or with any other auth, database, queue, dashboard, image or admin setting. `LOCAL_PREVIEW_BILLING` exposes seeded billing history with checkout closed, no payment provider and no billing or trial scheduler; it rejects an open checkout or configured provider. Both default off and never apply to production.
- **Admin and email copy.** Admin navigation no longer lists Undangan beta; Pengaturan links to Akses khusus at `/admin/beta`. The page explains that invitations are historical/registration emails and do not bypass capacity, free-trial limits or payment rules. Daftar tunggu is labelled read-only history. Admin MCP descriptions and the admin Plan page match capacity-based admission. Waitlist, special-access and upgrade-offer email bodies use trial or special-access wording; subjects locked by existing tests remain unchanged. Promotional prices, legal terms and stable API identifiers are untouched.
- **Verification (local worktree, 2026-12-19).** Backend `pnpm build` passed. `pnpm test:unit` had 656 passed, 6 skipped and the same 14 known Windows-only egress-script failures as `main`; focused tests for local config, email templates, admin auth rules, admin API keys and the secrets boundary passed 151/151. `pnpm test:billing:local` applied all 40 migrations to a temporary PostgreSQL 16.6 database and ran 18 suites: 323/324 passed on the first run; the single stale `admin-beta-invites` expectation (invites still gating customer plans) contradicted official-launch behavior and `beta-invites`; it was updated and rerun 9/9. Dashboard typecheck, lint, 316 tests and build passed. Landing typecheck, lint, 84 tests and build passed. Docs typecheck and lint passed; E2E typecheck passed. `seed-local-preview` was exercised twice on a temporary migrated database: first run created both accounts, second run created none and reported the same Rp125,000 balance. A direct config check confirmed local flags are accepted only for the exact local profile, rejected in production or with other database/checkout/provider settings, and the MFA bypass applies only to `admin@example.test` at `aal1` with the local flag enabled.
- **Not deployed.** This change has no production migration or deployment. The owner's existing local stack from the previous working tree was left running; full `pnpm dev:local` was not restarted from this worktree because it would reuse the same loopback ports.

## 2026-12-19 · PR #165 and PR #166 released to production

- **Merges and CI.** PR #165 merged as `b9672ad13ca378f5948f4bce0e49fd68103336bf`; push CI `50422145893` and E2E `50422145915` passed. PR #166 merged as `6af50c5a1d89bd99da6c17f3f9e03cd3b17c23f3`; push CI `50425331454` and E2E `50425331460` passed. No pricing, existing customer data, hardware or infrastructure changed.
- **Production deploy #165 (2026-12-19T01:05Z).** The host auto-deploy pipeline deployed `hermes-cloud-backend:b9672ad` after taking `/var/backups/hermes-cloud/hermes-20261219T010503Z.dump` (~423 KB). `.env` reported `BACKEND_TAG=b9672ad`; the backend was healthy with 0 restarts. The updated `hermes-usage` collector was installed and produced a fresh snapshot with positive `volumesPeakMb`; `/healthz`, loopback `/readyz` and public `/beta-slots` were healthy. The previous image `7880fe8` remains on disk for rollback.
- **Production deploy #166 (2026-12-19T01:32Z).** Build, migration, recreate and readiness completed in the automatic deploy (`/var/log/hermes-deploy/20261219T013201Z-6af50c5.log`, status 0). The database dump is `/var/backups/hermes-cloud/hermes-20261219T013201Z.dump` (424,948 bytes). Host checkout and `BACKEND_TAG` are `6af50c5`; `hermes-cloud-backend:6af50c5` is healthy with 0 restarts. All 40 migrations are applied, including `20261218150000_customer_notifications` and `20261219090000_email_templates`; RLS is enabled on `CustomerNotification` and `EmailTemplate`. `/healthz` and loopback `/readyz` return 200, the failed-jobs API returns `{ "jobs": [] }`, and no backend errors were logged after rollout.
- **Live capacity.** The `jkt-1` manifest budget is unchanged (`29,000` CPU millis, `29,696` MiB RAM, `131,072` MiB storage configured; `remote` is empty). At 01:36Z the fresh host snapshot reported `volumesTotalMb=102336`, `volumesUsedMb=3373`, `volumesPeakMb=3374`, `memAvailableMb=9233`, 17 ACTIVE tenant containers and 12 STOPPED. Public `/api/v1/public/beta-slots` returned `{ "total": 5, "remaining": 5 }`; one additional ACTIVE instance appeared after the #165 snapshot (17 ACTIVE / 12 STOPPED vs 16 / 12), which accounts for the counter moving from 6 to 5. Existing tenant containers stayed running across both backend recreates.
- **Founder SMTP acceptance and campaign.** `notify-availability.ts --founder-test` through the configured SumoPod SMTP (`MAIL_FROM=noreply@nibie.app`) returned `{ mode: "--founder-test", accepted: 1 }`, and the reviewer confirmed receipt in the founder mailbox. Dry-run reported `owners: 107, skipped: 90, free: 5, upgrade: 12` (founder address suppression did not change the cohort). The first `--send` run recorded 17 accepted (`free: 5`, `upgrade: 12`, `uncertain: 0`). A second `--send` run made as a deduplication check sent 5 additional free-slot invitations (`free: 5`, `upgrade: 0`, `uncertain: 0`): existing claims blocked all previous recipients and all 12 upgrade offers, but the per-run free headroom allowed a new batch of free owners. Outbox result: 22 SENT rows (10 `availability_free`, 12 `availability_upgrade`), 22 distinct recipients, 22 distinct `dedupeKey` values, every row with a `messageId`; no duplicates and no FAILED or `CAMPAIGN_UNKNOWN` rows. **Do not rerun `--send` as an idempotency test; cumulative capacity accounting for free availability claims is a follow-up.** Brevo was not configured and no Brevo credentials were available, so the verified SumoPod SMTP path was used; Resend was not used.
- **Rollback readiness.** `hermes-cloud-backend:b9672ad` is still on disk and is the documented rollback target for #166; `7880fe8` remains for a manual rollback. Migrations are forward-only: rollback leaves the new tables and claims intact. Deploy logs and database dumps are present on the host.
- **Cleanup and residual items.** Local dev Postgres/Redis containers are stopped, temporary cookie/profile artifacts and host `/tmp/notify-availability.ts` were removed, and no one-off containers remain. `jkt-2` was not deleted from the database: two historical DELETED instances (`fleet-recovery-drill`, `fleet-test-jkt2`) still reference it, so the runbook's stop-on-reference rule applies; it is already absent from the manifest (`remote: []`, `remoteCount: 0`) and `hermes-fleet-tunnel-jkt-2.service` is disabled. The pre-existing `hermes-tenant-backup` run failed at 04:31 CST on 1 of 28 volumes (SQLite "file is not a database"), before this release; follow up separately without touching tenant data. Temporary SSH firewall access for the workstation remains a provider-level cleanup item to revoke after the session.

## 2026-12-19 · Combined release candidate, production blocked

- PR #166 integrates the capacity candidate `644f6ba` in `3253cca`. The main branch was still
  `0d0bf16` at integration. Neither release had been deployed. Review the live manifest, current
  and previous images, automatic rollback, host telemetry and operator access before rollout.
- At 00:33 UTC, the production API returned 200 for health and 401 for unauthenticated plans.
  Dashboard and registration returned 200. The public counter reported zero available.
  The 19 full reservations held 65,536 MiB. Nine stopped expired trials would hold a 6,732 MiB
  pool under the new policy if all qualified. Six slots remain an estimate conditional on the
  scheduler budgets and peak measurements. No retention deadline had passed.
- Local PostgreSQL applied 40 migrations with RLS enabled on both new tables. Admin sessions
  with MFA can edit 18 lifecycle templates with audited changes, synthetic previews, a protected
  content slot and version checks. Supabase authentication emails remain managed separately.
- Backend type checking and the three focused PostgreSQL suites passed (28 tests covering
  template permissions, concurrent send claims, stale recovery, suppression and capacity).
  Dashboard type checking, lint and 316 tests passed. SMTP was simulated. Browser interaction
  and production delivery have not been verified.
- [Notification runbook](runbook-payments.md#customer-email-release-and-reconciliation).
  No live SMTP or inbox acceptance, customer campaign, cleanup or host changes were performed.
  The previous campaign recorded ten offers. Resolve ambiguous sends before any retry.

## 2026-12-19 · Customer notification reliability audit and outbox

- **Production audit (read-only, 2026-12-18T21:50Z).** Live Admin MCP data: 28 live instances (16 ACTIVE, 12 STOPPED), 27 Starter Free trials and 1 paid Hosting subscription; SMTP configured (`noreply@nibie.app`). All currently-due trial reminders and retention warnings are recorded: the 9 expired-trial rows in retention have `trial_ended`, and the one within 7 days of deletion (`78f2f426`) also has `trial_deletion_warning`. Historical gap: `78f2f426` lacks `trial_7d`/`trial_1d` from the trial backfill; no bulk mail was sent. Active paid renewal reminders are not due yet (period ends 2027-01-05). No production emails were sent by this work.
- **Missing/broken paths fixed.** (1) New free instance provisioning queues an Indonesian activation mail (`instance_ready`) with trial end, deletion deadline, cheapest-offer price and instance link. (2) Payment, free-to-paid upgrade and top-up receipts are queued in the new `CustomerNotification` outbox inside the business transaction, delivered immediately with `messageId` stored, and retried by the billing tick (max 12 attempts, stale `SENDING` recovered). Free-to-paid/plan-change upgrades get their own `upgrade_completed` mail naming the plan and amount. (3) Billing reminder buttons now deep-link to `/dashboard/instances/<id>/billing` instead of the instance list. (4) Paid final `deleted` notice waits until the instance row is actually `DELETED` and is retried if SMTP fails. (5) Mailer rejects SMTP answers with empty `accepted`/non-empty `rejected`; admin customer/instance detail and MCP now include unified notification history (outbox rows including failures plus legacy trial/billing claims), rendered in the admin panel.
- **Schema/migration.** `20261218150000_customer_notifications`: `CustomerNotification` (unique `dedupeKey`, recipient, non-secret JSON context, status/attempts/lastAttemptAt/sentAt/messageId/lastError, RLS on). No pricing, quotas, infrastructure or customer data changed.
- **Checks (local, 2026-12-19).** Backend `pnpm build` passed. New unit tests (`email-notifications`, `mailer-acceptance`) 7/7 passed; full `pnpm test:unit` 649 passed, 6 skipped, same 14 known Windows-only egress failures. Isolated Postgres 16.6 on temporary `127.0.0.1:55433`: all 39 migrations applied; new `notification-reliability` integration suite 9/9 passed; affected `billing-service`, `billing-upgrade`, `wallet`, `admin-api`, `admin-api-keys` 113/113 passed. `billing-tick` and `trial-tick` still hit only the two pre-existing 60-vs-360-minute invoice-expiry assertion failures. Dashboard `typecheck`, `lint`, `test` (39 files, 316 tests) and `build` passed.
- **Not deployed and not verified live.** PR open for review; migration not applied to production; real SMTP delivery, bounce/webhook telemetry and production admin history remain unverified until approved. Rollback before deployment: revert PR (no data). After migration: leave table or drop `CustomerNotification` explicitly in an approved rollback.

## 2026-12-19 · Dynamic admission release gate (unreleased)

- The fleet excludes nodes without valid fresh XFS measurements from new placement. Any future timestamp, a missing or zero total, a stale sample or an inconsistent peak fails closed. The host collector checks the mount type. The whole-server guard holds expired trials until STOPPED, and a pre-stop sample cannot discount the retained volume. Staged recovery retains the larger of the current and reserved upgrade plan.
- Local verification on the release candidate passed backend type checking, collector shell syntax and 135 tests across nine suites with isolated PostgreSQL 16.6 and synthetic customer accounts. This includes concurrent placement, expired-trial upgrades, recovery holds, no-cap registration, invalid telemetry and reclaiming disk after deletion. CI and live verification must refer to the final revision.
- Production baseline at 2026-12-18 22:56 UTC had 16 active and 12 stopped instances, nine retained trials, no pending payments and no failed jobs. The public counter returned zero. The old quota ledger held 93,184 MiB against the measured 92,102 MiB ceiling. The candidate estimate of six depends on fresh telemetry, actual host budgets, pending reservations and physical peaks. It is not a production availability claim.
- The personal VPS is out of scope for runtime or SSH access. Its retired registration still appears offline and cordoned with zero live instances. The example manifest is local-only. Follow the [control-plane removal procedure](runbook-multi-node.md#disconnect-a-retired-remote-node) before declaring it removed. Direct control-plane SSH timed out, so the live manifest, installed collector, running SHA and previous image remain unverified. No production changes made.

## 2026-12-19 · Dynamic capacity admission (PR review, not deployed)

- **Starter Free admission.** `FREE_BETA_SLOTS` no longer gates Starter Free in `/plans`, `POST /instances`, or public availability; registration remains open when capacity is exhausted and provisioning returns scheduler `capacity_full` / `infrastructure_full`. The config value remains accepted for older environments and legacy waitlist/admin displays only. Public `GET /api/v1/public/beta-slots` reports scheduler free headroom capped by `MAX_TOTAL_INSTANCES` and fails closed to 0 when the scheduler cannot confirm capacity.
- **Storage reservation accounting.** Runnable, valid-trial, paid, recovery, pending-purchase and new instances still reserve their full plan quotas (CPU/RAM/storage) and the 90% XFS admission ceiling (`92,102 MiB` on the current 102,336 MiB volume) is unchanged. Stopped expired-trial retention rows reserve a measured/peak-bound pool of `max(rows × 256 MiB, ceil(max(volumesUsedMb, volumesPeakMb) × 2))`, capped by each plan quota. Missing, invalid, stale (older than 15 minutes) or future telemetry cannot reduce reservations. Expired trials keep full CPU/RAM reservations until status is `STOPPED` (runtime.stop succeeded).
- **Upgrade projection.** Upgrading a retention row removes that row from the aggregate retention pool, recalculates the pool over the remaining rows, and reserves the full target plan both during an open upgrade purchase and after the plan change commits. Unit and real-PostgreSQL tests verify the in-transaction projection equals the post-commit ledger and the exact admission budget cannot be exceeded.
- **Host telemetry.** Host usage snapshot accepts optional `volumesPeakMb`; `ops/host/hermes-usage.sh` records a high-water mark. `RuntimeFleet` only passes fresh, non-future, valid, non-zero-total measurements; otherwise scheduler falls back to full quota reservations.
- **Archive evaluation.** Not implemented: existing Restic tenant backups retain deleted volumes for only 7 days (shorter than trial retention), exclude `.env`/secrets, and restores are operator-run offline rather than self-service on upgrade. Keeping retention volumes local with the measured reserve preserves upgrade/restore obligations safely without new infrastructure or credentials.
- **Production-shaped measurement (read-only, 2026-12-18T22:26Z).** Host snapshot 22:23Z fresh; 19 runnable/valid rows reserve 65,536 MiB + 9 stopped expired trials reserve 6,726 MiB (3,363 measured × 2) = 72,262 MiB against 92,102 MiB → **6 additional Starter Free agents fit** (7th would need 93,766 MiB). CPU 19,000 + 6,000 = 25,000 / 29,000 millis; RAM 19,456 + 6,144 = 25,600 / 29,696 MiB; `totalLoad` 19 + 6 = 25 / 30. Physical host after 6 active additions (avg 310.5 MiB/tenant): ~8,063 / 15,485 MiB RAM (52.1%, 74% of 70% ceiling), load 0.51/4 cores, XFS used 3.29%. Public counter would report 6 after deployment. No production deployment, pricing, hardware, quota or infrastructure change in this PR review.
- **Checks.** `pnpm build` passed; focused scheduler/capacity tests 38/38; `pnpm test:unit` 649 passed, 6 skipped and the same 14 Windows-only egress failures; `bash -n ops/host/hermes-usage.sh` passed. Real PostgreSQL integration: new dynamic-capacity suite 3/3, billing-upgrade 20/20, free-trial-capacity 5/5, multi-node-fleet 5/5, instance-service 31/31, recovery 20/20 (local dev Postgres/Redis/Docker).

## 2026-12-19 · Capacity cleanup revalidation and public slot sync

- **Retention revalidation, no deletion.** All 9 STOPPED Starter Free instances with ended trials (`78f2f426`, `d3a6246e`, `8e5afe56`, `346c63c1`, `90555c60`, `1cb9c373`, `36fb4319`, `eadb5e6a`, `ac8609f2`) were still inside the 14-day retention window at 2026-12-18T21:27Z: `trialDataUntil` ran from 2026-12-20T07:50Z to 2027-01-01T08:40Z (1.43–13.47 days remaining). No supported customer archive/export exists; the operational Restic backup keeps deleted volumes only 7 days and excludes `.env`/secrets, so it cannot preserve the remaining retention commitment. No lifecycle delete was called and no resource cleanup was required. All 28 live rows remain: 16 ACTIVE, 3 STOPPED with valid trials, 9 STOPPED expired trials in retention. The existing `TrialTick` will delete each expired trial at `trialDataUntil` through `InstanceCommands.delete`; the first is `78f2f426` at 2026-12-20T07:50Z.
- **Public availability sync (PR #163).** Merged `7880fe83e90ebb0a0ee22e5a62541e72e7136a06` at 2026-12-18T21:26:03Z. `NodeScheduler.freeHeadroom()` counts whole free-plan placements against the same snapshot as placement; public `GET /api/v1/public/beta-slots` now returns `min(slotCount, schedulerFreeHeadroom)` and fails closed to 0 when headroom cannot be computed in fleet mode. No stock, pricing, quotas, overcommit or infrastructure changed. `pnpm build` passed; focused tests 31/31; `pnpm test:unit` 642 passed, 6 skipped and the same 14 known Windows-only egress failures. Push CI run `50391720747` passed.
- **Production verification.** The host auto-deploy pipeline picked up the merge; `/healthz` returned 200 and `/api/v1/public/beta-slots` changed from 200 `{total:27,remaining:9}` to 200 `{total:27,remaining:0}` by 2026-12-18T21:27:18Z, confirming the scheduler-aware backend is live. Direct host image tag/log remains unread because SSH to the production host is blocked. Before/after capacity unchanged: storage commitments 93,184 MiB vs 92,102 MiB effective budget (-1,082 MiB headroom); held CPU 19,000 millis, held RAM 19,456 MiB; deployable Starter Free slots now 0; plan stock unchanged; `jkt-1` snapshot at 21:27Z load 0.23, RAM 6,194/15,485 MiB used, XFS 3,360/102,336 MiB used; failed jobs 0. Rollback: revert PR #163; no migration or data change.

## 2026-12-19 · PR #161 released to production

- **Merge.** PR #161 merged into `main` as `fc8c6cbfac8c527077d7f707a8b45dc1ec3f7f72` (2026-12-18T20:10:32Z; source head `0eea3771c8cf86609d37f12b927af1f011b87db8`). No migration or dependency changes; pricing, subscriptions, existing customer data and security controls unchanged.
- **CI / E2E.** Push CI run `50378876142` passed backend, web, landing and docs; push E2E run `50378876112` passed T0 (T1 gate skipped because `E2E_SUPABASE_URL`/`E2E_SUPABASE_PUBLISHABLE_KEY`/`E2E_USER_PASSWORD` Actions secrets are not configured; T2 skipped by push policy). Manual dispatch run `50379686605` passed T0 and production T2 read-only smoke (3 public tests passed; smoke-account sign-in skipped because `PROD_SMOKE_EMAIL`/`PROD_SMOKE_PASSWORD` secrets are not configured).
- **Frontends.** Cloudflare Workers Builds checks on `fc8c6cb` completed successfully for `nibie-cloud-web`, `nibie-cloud-landing` and `nibie-cloud-docs`. Production checks: landing and `/harga` show the new Starter Free copy; `/dashboard/register` shows the Indonesian onboarding copy; `/docs/quickstart` and `/docs/kelola-instance` return 200 with updated copy; `/docs/changelog` is updated.
- **Backend.** Merge triggered the existing host auto-deploy pipeline (`hermes-pull-deploy.timer` → `hermes-auto-deploy` → `deploy.sh`) after push CI success; `deploy.sh` takes a database dump, keeps the previous image for rollback, and had no migrations to apply. SSH from this workstation to the production host is blocked at port 22, so the host-side container tag and deploy log could not be read directly. Public monitoring during and after the deploy window stayed healthy: `/healthz` 200 `{status:"ok"}`, `/api/v1/public/beta-slots` 200 (`total 27, remaining 9`), `/api/v1/plans` 401 without token, landing/dashboard/docs 200; no release-blocking regression observed.
- **Pre-merge acceptance evidence.** Stage A T1 12/12; targeted integration 393/396 with the 3 failures reproduced unchanged on `origin/main`; last-slot race PASS; official Hermes v1.0.6 + automatic NibieRouter first real reply `READY` (T0→T7 164.4s on the API path); browser optimistic lifecycle verification across API failure, lost-response timeout, delayed queue and refresh; NibieRouter revocation enforcement confirmed (200→401). Rollback: revert merge in a reviewed PR or redeploy the previous backend image/static bundles; `deploy.sh` automatically restores the previous backend image if `/readyz` fails within 2 minutes; database dump taken first; no schema changes to reverse.
- **Cleanup / residual.** Temporary staging Compose stack, local GoTrue/Caddy, test DBs, `.env.e2e`, `e2e/.local`, Playwright `.auth`/test-results and staging secrets removed; local preview servers stopped and merged development worktrees pruned. The throwaway NibieRouter user `37e8bc97-fd5d-46c1-a30b-9885fe563f91` remains because the admin API answers 405 to user deletion; all its keys are revoked (original key `b0939426-…` and control key `00523e33-…`), balance/spend 0. Founder confirmed end-to-end acceptance and approved production release.

## 2026-12-19 · Local-first isolated staging acceptance (PR #161 pre-release)

- **Environment.** Docker Desktop/WSL were wedged (daemon unresponsive); safe restart restored Docker server 28.1.1. An isolated Compose project (`nibie-acceptance-161`, Postgres 16.6 on 5433, Redis 7.4 on 6380), the repo's local GoTrue/Caddy auth stack (same GoTrue v2.197.0 image and JWKS contract, on free loopback ports 54521/54522 because Windows excluded 54345–54444) and a synthetic local-auth account were used. Pre-existing previews on 3320 (dashboard mock) and 3321 (landing export) were preserved and restored after the run.
- **Stage A (authenticated T1) PASS.** Isolated `hermes_e2e` DB, 12/12 Playwright customers tests passed: auth setup, beta gate, deploy/stop/start/restart/delete with real containers and volumes, login/logout. Two Windows test-runner issues were worked around without weakening assertions: `DOCKER_SOCKET_PATH=//./pipe/docker_engine` and the `.cmd` pnpm shim. Targeted DB/Docker integration suites passed 393/396; the 3 failures are pre-existing on `origin/main` and unchanged files (billing-tick and trial-tick assume a 60-minute invoice expiry while main uses 360 minutes; waitlist test expects invite priority that main retired at launch). Real last-slot acceptance script passed: two synthetic tenants racing for `FREE_BETA_SLOTS=1` returned one 202 and one 409 `beta_full` in 112 ms, loser trial untouched, one instance/container/volume/network, idempotent replay same id, cross-tenant 404s, clean delete and freed-slot reuse with full cleanup. Recovery/config/lease suites passed 40/40.
- **Stage B (real Hermes) PARTIAL.** Pinned `nousresearch/hermes-agent@sha256:31757ca…` started under the hardening contract (1 CPU/1 GiB); measured ready at 70.5s. Automatic NibieRouter provisioning created a throwaway router user, attached key `inst-<id>` (rpm 20) and `deepseek-v4.1-flash-1214-free`; RouterProvisioning DONE; official Hermes gateway authenticated `/api/sessions` 200 and anonymous 401; first real chat completion returned `READY` (model `deepseek-v4.1-flash-1214-free`, 15.1s, 12,471 tokens, cost 0 confirmed by router usage). T0→T7 measured 164.4s on the API path (<300s): T2−T1 78.3s, T3−T2 70.4s, T7−T3 15.6s. `POST /mobile-access` returned AUTH_REQUIRED with no URL (fail closed). **Blocked before Production Approval Gate:** Google OAuth needs client credentials + founder browser login; Nous OAuth/ownership binding/authenticated Webapp/Mobile need a public HTTPS agent wildcard origin (Cloudflare Tunnel/domain) and founder Nous Portal registration/login; SumoPod sandbox credentials are absent; paid upgrade/renewal/restore and physical mobile were not run.
- **Stabilization fixes (committed on `feat/customer-onboarding`):** (1) Health timeouts: `src/modules/instances/instance-service.ts` and `reconciler.ts` defaults raised from 30s/15s to 120s (official Hermes measured 70.5s locally, 45–77s in the canary). `InstanceService.waitHealthy` now also fails early when the container is `exited`/`dead`/`absent` instead of waiting the full timeout. Verified with an isolated integration check: early readiness ACTIVE in under 2s with the default, dead container failed in under 2s, unhealthy container stopped at its timeout, and Reconciler returned early for ready/dead containers with the 120s default. (2) Optimistic lifecycle reconciliation: `InstanceView` now exposes an additive `updatedAt` timestamp; new `apps/web/src/lib/pending-actions.ts` (plus 10 Vitest cases) stores a per-instance marker in `sessionStorage` while the server row still matches the pre-action `updatedAt`/status, continues polling, expires after 120s (30s for ambiguous network/timeout errors), prunes deleted rows, and clears on progress or error. `useInstanceAction` onSuccess uses the actual status when the response already moved (inline mode) and onError clears/reconciles; `useInstance`/`useInstances` wrap their queries with reconciliation. Verified in a real browser against the T1 stack: clear 500 failure stayed Active and retryable; lost-response timeout after the server processed Stop reconciled to Stopped; delayed-queue stale ACTIVE responses kept the UI Stopping across four seconds of polls; browser refresh during that state kept Stopping via `sessionStorage` and then reconciled to Stopped on release. Web typecheck/lint and 316/316 tests passed; T1 passed 12/12; affected integration suites `customer-api`, `api`, `instance-service`, `key-wiring` passed 84/84. (3) `e2e/tests/dashboard-customer/beta-gate.spec.ts` uses an exact plan-label locator and `test/integration/customer-api.test.ts` expects the new `availability` field. Root build passed.
- **Origin/main reproduction.** In an independent detached worktree at `f94e738` with the tests unchanged, the three reported failures reproduced with the same assertions: `billing-tick` "expires unpaid invoices…" (`expiredPayments` 0 vs 1), `trial-tick` "does not delete while an upgrade payment is pending…" (`deleted` 0 vs 1) — both because `INVOICE_EXPIRY_MINUTES` is 360 on main while the tests assume 60 — and `waitlist` "holds the freed slot for the invited person…" (`undefined` error code because main retired invite priority). They are pre-existing baseline drift, not caused by PR #161; assertions were not weakened or skipped.
- **Cleanup / residual.** Isolated containers, volumes, networks, test DBs and local auth stack removed; `.env.e2e`, `e2e/.local`, Playwright `.auth`/test-results and staging secrets removed; 3320/3321 previews restored. One throwaway NibieRouter user (`37e8bc97-fd5d-46c1-a30b-9885fe563f91`, `t-8435a6f4-…@staging.nibie.app`) remains because the router admin API answered 405 to user deletion. Its original key `b0939426-…` is revoked (`revoked_at` 2026-12-18T18:53:40Z); a controlled sibling key on the same user returned HTTP 200 on a free-model chat before revocation and HTTP 401 with the same secret after `DELETE` (both keys now show `revoked_at`, balance/spend 0), confirming router revocation enforcement. No production mutations, merge or deployment. Release status: Stage A PASS; Stage B core PASS, interactive OAuth/billing sandbox BLOCKED; **NO-GO for production** until founder credentials/HTTPS ingress are supplied and CI is green on the pushed revision. Repro scripts and evidence: `NibieAudit-1218/Founder-review/local-staging-161/` and `Local-staging-acceptance-161.md`.

## 2026-12-18 · Customer onboarding review (unreleased)

- Branch `feat/customer-onboarding` from `f94e738`. Customer plans now quote scheduler capacity without reserving it. Upgrade quotes use the existing node and held resources. Creation still checks inside the transaction. No migration, pricing change or production rollout.
- Starter Free and paid package context, compact deployment, automatic AI setup and guided Nous access. Mock readiness is not evidence of inference. Founder visual approval required before merge.
- Local verification: backend build passed, targeted Vitest 29 passed. Full Windows suite had 14 egress failures and 6 skipped. Web mock build, landing and docs builds passed. Live registration, capacity races, OAuth ownership, first reply, native clients, payments and restore remain unverified.
- Rollback: revert the onboarding commits in reverse order in a reviewed PR, rebuild the affected packages, then deploy the previous approved images and static bundles. No database changes to reverse. Keep existing tenant data and authentication settings intact.

## 2026-12-18 - Customer changelog published

- Customer-facing [changelog](apps/docs/content/docs/changelog.mdx) (PR #160) starts with the 18 December 2026 official launch. It covers Web & Mobile Access, self-service onboarding and public registration, Starter Free, and the launch security/reliability fixes. It is linked from the docs navigation (`apps/docs/content/docs/meta.json`) and the landing footer (`apps/landing/src/components/site/site-footer.tsx`), and live at https://cloud.nibie.app/docs/changelog. `README.md` status and links are updated to the post-launch state. Pricing, Starter Free, Telegram, BYOK, authentication and the production architecture are unchanged; only documentation and the landing footer link change.
- **Checks (local, 2026-12-18).** `apps/docs`: typecheck, lint and build passed (30 static pages including `/docs/changelog`). `apps/landing`: typecheck, lint, test (5 files, 84 tests) and build passed (CSP hashes written for 9 pages). Playwright checks against the built exports at 1440 px and 390 px: `/docs/changelog` returned 200 with the heading and sidebar link, the Web & Mobile link opened `/docs/web-mobile`, the landing footer showed Changelog linking to `/docs/changelog` and opened it; no horizontal overflow, console errors or failed requests. These local checks used a static server for the export.
- **CI on PR #160 (`9d7eb9f`).** Passed: backend, web, landing, docs and T0. Skipped on the pull request: T1 and T2. T1 runs on pushes to main and T2 on schedule or dispatch. Docs and landing deploy through Cloudflare Workers Builds on merge; this change touches no backend or runtime files.

## 2026-12-18 - Release gates: storage admission cap and subsequent owner binding (branch `fix/mobile-owner-storage-gates`, PR #158 merged as `deb30f4`)

- **Storage P0 fix.** `storageAdmissionBudget` in `src/modules/instances/capacity.ts` caps a node's configured `storageMb` at 90% of the tenant XFS `volumesTotalMb` from the host usage snapshot; `RuntimeFleet.placementNodes()` applies it. With `jkt-1` at 102,336 MiB physical, the effective budget is 92,102 MiB even while the host-private fleet file still says 131,072 MiB. Existing instances and reservations are untouched; at the current 93,184 MiB of plan caps, new commitments wait for ended-trial retention (eight expired trials, 24 GiB of caps) to release space. No storage was resized and no overcommit was increased.
- **Authentication P0 fix.** New `src/modules/mobile-access/portal-token.ts` verifies Nous Portal RS256 access tokens against Portal JWKS (issuer, bare client ID audience, expiry, subject, instance/contract claims) and hashes `nous:<sub>`. `MobileAccessService.routeDecision()` checks Cookie, Bearer and WebSocket `?token=` credentials against `verifiedSubjectHash` on every READY request; a valid token for another subject returns `403`, JWKS unavailability fails closed with `503`, while expired/invalid tokens and refresh-only/anonymous requests still reach Hermes to refresh or redirect to login. `src/modules/mobile-access/auth-proxy.ts` filters `/auth/callback`, `/auth/native/token` and `/auth/native/refresh` for READY instances so only the verified subject can receive session cookies or native tokens; `deploy/Caddyfile.mobile-access` forwards Cookie/Authorization/query only to the loopback lookup. No existing READY rows existed in production (both were DISABLED).
- **Checks.** `pnpm build` passed; focused tests `portal-token`, `auth-proxy`, `mobile-owner-session`, `mobile-access-verifier` and `node-scheduler` passed (`18/18`). Full `pnpm test:unit` passed 631 tests with the same 14 known Windows-only `egress-canary`/`egress-rules` failures and 6 skipped. Integration `test/integration/mobile-access.test.ts` passed (`9/9`, including the new READY ingress/auth-proxy test) and `free-trial-capacity.test.ts` passed (`5/5`) against local Postgres; `test/validation/mobile-access-ingress.mjs` passed against the real Caddy image.
- **Cleanup (founder-approved).** `launch-fresh-1218` (`1d23cebf-3ad0-4fb2-86ca-dd0a7a0922cf`) and `web-mobile-smoke` (`e7e0322b-2d87-4467-8cc6-38144c9685f6`) are `DELETED`; no matching containers, volumes or networks remain. Both `MobileAccess` rows are `DISABLED` with client and binding cleared. The unpaid Rp10,000 QRIS payment is `PENDING` until its 6-hour expiry (subscription `ENDED`). The two temporary Nous Portal test registrations are no longer present; the pre-existing `hermes-nibie` and `webapp_electric_raven` registrations were left untouched.
- **Deployment.** PR #158 merged as `deb30f4` on 2026-12-17 19:16 UTC. On that commit, CI passed for backend, web, landing and docs; the push e2e run passed T0 and T1 and skipped T2. Workers Builds deployed dashboard, landing and docs at 19:18 UTC. Backend deployment through the `hermes-pull-deploy` timer could not be read from this workstation (SSH to `jkt-1` timed out); production clearance still needs confirmation that `hermes-cloud-backend:deb30f4` is running with both P0 fixes.

## 2026-12-18 - Official launch deployed, release clearance withheld

Production snapshot taken around 01:06 WIB. PR #156 merged as 14817d1. Backend image hermes-cloud-backend:14817d1, automatic deploy timer active, pre-deploy dump present, 38 migrations current, /readyz and public /healthz returned 200. Workers deployments (short IDs, 100% traffic each) were landing ae5a6220, dashboard 2d185b06 and docs c000d0d8. On the pull request, checks passed for backend, web, landing, docs and T0; T1 and T2 were skipped. On the merge push, T0 and T1 passed and T2 was skipped; the scheduled e2e run at 21:56 UTC passed T0, T1 and T2.

- Live desktop and mobile-width checks found the public signup form without an invitation field, Web & Mobile setup guide, optional Telegram, separate inference terms and Rp25,000 monthly Hosting. The launch run reported a fresh signup, personal Nous verification, an AI response and persistence after refresh and restart. This review checked the disabled state and deployment records, not a second full OAuth run or physical-device acceptance. The test instance is ACTIVE, Starter Free for 14 days, revision 3 applied, NibieRouter Free configured and MobileAccess DISABLED with client and binding cleared. The initial Rp10,000 QRIS upgrade was still PENDING at review time and was not paid. No settlement claim.
- **Storage blocker.** The local node has 17 active and 11 stopped free instances, including eight ended trials in retention, plus one active paid instance. All 29 volumes matched. Remote placement is off. XFS reports 102,336 MiB total and 2,859 MiB used with project quotas enforced. Plan commitments are 28 x 3,072 + 10,240 = 96,256 MiB. One pending upgrade adds 7,168 MiB, for 103,424 MiB, 1,088 MiB over physical capacity. The 131,072 MiB scheduling budget is unsafe. The prior 98,304 MiB budget was raised after capacity_full. Seven remaining trial slots represent eligibility only. Do not treat these as deployable stock.
- **Recommended action.** Pause capacity increases, honor existing reservations and let unpaid invoices expire normally. Restore a conservative admission ceiling no higher than 90% of measured XFS (92,102 MiB) with further allowance for metadata and recovery. Resume only when committed storage including the next reservation fits. Do not grow the image or remove customer volumes without approval. Per-instance disk usage was unknown for all 29 live rows. Docker system df returned no matching tenant volumes. Use host XFS monitoring until telemetry is repaired. Alert on commitment above budget and physical use at 80% warning / 90% critical. Backup jobs reported success. No restore drill or reliable growth rate established in this review.
- **Authentication blocker.** Mobile access is enabled without an email allowlist. Both access records were disabled. The READY lookup checks presence of a verified subject hash, revision and current owner membership. It relies on upstream for later logins and does not compare the current Nous subject against the saved hash. Do not infer subsequent owner-only enforcement, team exclusion or immediate live socket revocation from the initial exchange. Require an independent session check and active-connection test before release clearance.
- The temporary canary DNS record is absent. A proxied zone wildcard still points at the production mobile tunnel. No shared records or security policies were changed during review. Test-resource deletion requires positive ownership and approval. The following sections describe earlier milestones.

## 2026-12-17 - Mobile & Web Access draft, local only

Phase 2B reached an external HTTPS registration-only checkpoint with a dedicated temporary connector and explicit first-level DNS record. On the isolated canary, fresh Google PKCE login, MFA, native Nous OAuth exchange and persistent identity binding succeeded (`MobileAccess` status READY with hashed subject, verifying user, timestamps and verified revision). The confirmed browser failure was `Origin: null` from `Referrer-Policy: no-referrer`; the canary fix switched the verification origin to `Referrer-Policy: same-origin` and validated the single-use ticket directly. BYOK was stored through `ProviderService`/`SecretStore` with an isolated temporary KEK and a free NibieRouter model. The authenticated Hermes Webapp loaded, sent a message and received a real AI reply; history survived refresh and an instance restart. The founder connected official Hermes Mobile as owner and confirmed a non-owner account was blocked. Revocation passed: binding cleared, status DISABLED, public route 403, instance recreated at revision 3 without the Webapp listener. Canary cleanup was verified after expiry: no canary containers, volumes, networks, user/systemd units, timers or iptables rules remain.

Production release preparation (not deployed, not merged, flags off): first-party backend owner verification routes replace localhost/operator handoff; session-bound five-minute single-use transactions validate exact `https://<host>` Origin, state/cookie, OAuth client/redirect/S256 and `/api/auth/me` subject; `MobileAccessService.route()` is the loopback ingress lookup with fail-closed checks for READY, verified revision, current OWNER, ACTIVE local instance and allowlisted image; unverified hosts only reach `/auth/login` and `/auth/callback`; disable/delete clear client and binding and recreate without the Webapp listener. Config requires ingress key, dashboard origin, image allowlist, production owner allowlist and digest-pinned images; production already uses `HERMES_DNS_RESOLVERS` + `HERMES-EGRESS` so no `/etc/hosts` pins are needed. Dashboard card implements the two-step verify/confirm flow and customer copy. See [production beta runbook](runbook-mobile-access.md), [customer guide](customer-web-mobile.md), [canary workflow](mobile-access-workflow.md) and [evidence](mobile-owner-canary.md).

Last updated: 2026-12-19 (PR #161 merged and released to production). Earlier entries below keep their own dates, and
several still describe branches as "not committed" or billing as "OFF" that have since merged or changed; the first section and
[HANDOFF.md](HANDOFF.md) win. Index of all docs: [README.md](README.md). New session? Start with [HANDOFF.md](HANDOFF.md) and [START_PROMPT.md](START_PROMPT.md).

## Shared Nibie header and footer on the landing page (2026-12-14, `feat/nibie-ui-shared-chrome`, pull request, not merged or deployed)

- `apps/landing` header and footer now render `SiteHeader` and `SiteFooter` from `@nibie/ui` (published privately as `@habiibullahm/ui` 0.2.0, installed through an npm alias and `apps/landing/.npmrc`). Same links as before, plus a Products panel and a "Produk Nibie lainnya" footer row. The phone menu is a native popover; `mobile-menu.tsx` is gone.
- Colors come from DESIGN.md through a token mapping at the end of `apps/landing/src/app/globals.css`. DESIGN.md has a Proposed exception entry for it.
- Checks: `apps/landing` typecheck, lint, 85 tests and build passed, built against a local `npm pack` of the package because 0.2.0 is not published yet.
- Owner steps before merge: publish `@habiibullahm/ui` 0.2.0 (nibie-ui repo, tag `v0.2.0`); add `NODE_AUTH_TOKEN` (GitHub token with `read:packages`) to the `nibie-cloud-landing` Workers Builds settings and to CI; run `pnpm install` in `apps/landing` and commit the lockfile.

## Admin API & MCP trial/invite visibility (2026-12-09, `fix/admin-mcp-trial-expiry-visibility`, local)

- **Admin API & MCP (`src/http/admin-routes.ts`, `src/http/admin-mcp.ts`, `src/modules/beta/invites.ts`):**
  - `GET /api/v1/admin/system` (`get_settings`): exposes `freeTrialDays` and `freeRetentionDays` under `settings.signIn` (alongside `walletAutoRenew` under `settings.billing`).
  - `GET /api/v1/admin/instances` (`list_instances`), `GET /api/v1/admin/instances/:instanceId` (`get_instance`), and `GET /api/v1/admin/customers/:tenantId` (`get_customer`): expose `trialEndsAt`, `trialDataUntil`, and ordered `trialNotices` (`kind`, `sentAt`) on instances, plus `freeTrialUsedAt` on `customer` and `autoRenew` on customer subscriptions.
  - `GET /api/v1/admin/subscriptions` (`list_subscriptions`): exposes `autoRenew`.
  - `GET /api/v1/admin/beta-invites` (`list_beta_invites`): adds per-row `expired` boolean (`isInviteExpired`) and summary `counts: { active, expired, revoked }` (`inviteCounts`).
  - Updated `apps/web/src/lib/api/admin-types.ts` with matching optional wire fields so older backends remain compatible.
- **Checks (Windows):**
  - Backend: `pnpm build` (`tsc --noEmit`) passed; `test/unit/beta-invites.test.ts` and `test/unit/secrets-boundary.test.ts` passed (`5/5`); `pnpm test:unit` passed `47` non-egress files (`606` passed, `6` skipped, `2` known Windows Linux-shell failures in `egress-canary` and `egress-rules` totaling `14` tests).
  - Integration tests (`test/integration/admin-api.test.ts`, `admin-beta-invites.test.ts`, `admin-api-keys.test.ts`): updated and type-checked via `pnpm build`, not run locally (`docker info` unavailable on this machine).
  - Dashboard (`apps/web`): `pnpm typecheck`, `pnpm lint`, `pnpm test` (`37` files, `300` tests), and `pnpm build` passed.

## Free trial live, `jkt-2` moves and expired-trial upgrade (2026-12-06, deployed at `9c72a18`)

- **PR #147 deployed (`9c72a18`):** merged to `main` (`ci` and `e2e` passed). Backend deployed via `ops/host/deploy.sh` (database dump taken first, migration `20261206100000_beta_invite_expires_at` applied, `/readyz` and `/healthz` returned `200`). Live env on `jkt-1`: `INVOICE_EXPIRY_MINUTES=360`, `WALLET_AUTO_RENEW=true`, `PAID_NODE_REGIONS=id-jakarta`. Backfilled `BetaInvite.expiresAt` (14 days from `createdAt`) on 14 existing rows (`1` expired immediately, `13` active). Official waitlist `#daftar-tunggu`, 6-hour QRIS copy, and wallet/auto-renew clauses on `/syarat-layanan` and `/kebijakan-refund` verified live.
- **Fleet consolidation (`jkt-2` -> `jkt-1`):** Raised `jkt-1` `cpuMillis` budget from `8000` to `12000` in the host-private `fleet.json` and installed `sqlite3` on `jkt-1` for offline restore verification. Moved both remaining free instances from `jkt-2` (`sg-singapore`) to `jkt-1` (`id-jakarta`), verified `ACTIVE` (`/health` `200`), and retired their `jkt-2` copies (`jkt-2` now has `0` containers and `0` tenant volumes; all `10` instances run on `jkt-1`).
- **14-day free trial active:** Enabled `FREE_TRIAL_DAYS=14` and `FREE_RETENTION_DAYS=14` on backend (`enforced: true`) and set `NEXT_PUBLIC_FREE_TRIAL_DAYS=14` on `nibie-cloud-landing` Workers Builds (verified `"Coba gratis 14 hari"` live at `https://cloud.nibie.app/`). Backfilled `Instance.trialEndsAt` (14 days from first `instance.active`) and `Tenant.freeTrialUsedAt` across all `10` existing `beta-starter` instances. First `TrialTick` stopped the `2` elapsed instances (`trial_ended` sent, opening `2` free slots on `/api/v1/public/beta-slots`) and sent `trial_7d` notices to `2` approaching instances.
- **Upgrade offer outreach:** `scripts/send-beta-upgrade-offer.ts --send` delivered to all `10/10` `beta-starter` tenants (`8` on `jkt-1`, then `2` after moving from `jkt-2`; `0` failed, audited as `beta.upgrade_offer_sent`).
- **Live expired-trial -> paid `hosting` upgrade verified (2026-12-06):** Paid one real QRIS invoice on an expired-trial `beta-starter` instance (`4819e2fc`) for `Rp 25.000` (`firstMonth: false`, tenant had prior `PAID` hosting payments; 6-hour invoice expiry verified). SumoPod webhook activated the `hosting` subscription (`autoRenew: true`, 30-day period), started the container on `jkt-1` (`1024 MB` RAM, `1` vCPU, `256` PIDs, `/health` `200` in ~20 s), cleared `trialEndsAt`, and `hermes-volume-quota` auto-resized its XFS project quota from `3G` to `10G`.
- **Not yet verified live:** A real `Rp 10.000` first-month promo (`firstMonth: true`) QRIS payment on an eligible first-time tenant, and a live `WALLET_AUTO_RENEW` renewal cycle.

## Funnel conversion, payment expiry & official waitlist (2026-12-06, PR #147 merged & deployed at `9c72a18`)

- **PR #146 deployed (`43a8266`):** backend migrations `20261205200000_first_month_promo` and `20261205300000_free_trial` applied; production SQL updated `hosting-kredit` to US$1,5, `pro-kredit` to US$2, `beta-starter` to 3072 MB, `hosting` to 10240 MB / Rp 10.000 first month / stock 6. XFS quotas grew to `3G` on both `jkt-1` (`8` instances) and `jkt-2` (`2` instances).
- **`BetaInvite.expiresAt` (14-day default):** Migration `20261206100000_beta_invite_expires_at` adds nullable `expiresAt` + index to `BetaInvite`. `addInvite` defaults to 14 days (`DEFAULT_INVITE_EXPIRY_DAYS`), `isInvited` rejects expired rows, invite emails state the validity date, and Admin → Beta displays `Berlaku sampai` and `Kedaluwarsa` status.
- **Official waitlist (`#daftar-tunggu`):** `WaitlistSection` in `apps/landing` now renders whenever `NEXT_PUBLIC_API_URL` is configured and free slots are full (`remaining === 0`), even while `NEXT_PUBLIC_SIGNUP_OPEN` is true (paid checkout open), offering both the automatic 48h waitlist and immediate Hosting Rp 10.000 signup. Dashboard Deploy out-of-stock alert links directly to `https://cloud.nibie.app/#daftar-tunggu`.
- **Payment expiry & starter webhook renewal:** `INVOICE_EXPIRY_MINUTES` is now configurable (`60..1440`, default `360` = 6 hours) for both hosting invoices and wallet top-ups; QRIS dialog shows the 6-hour validity and expiry timestamp; expired upgrade banner offers one-click "Buat tagihan baru". Integration tests in `billing-upgrade.test.ts` pin the full `beta-starter` upgrade webhook (including late-paid recovery) → monthly renewal webhook (`HOSTING_RENEWAL`) → wallet auto-renew path. Landing legal pages (`syarat-layanan`, `kebijakan-refund`) include the non-refundable wallet balance and auto-renew clauses required before turning on `WALLET_AUTO_RENEW=true`.
- **`beta-starter` → paid upgrade initiative:** `FreeUpsell` now surfaces the first-month promo (`Hosting` Rp 10.000) directly on free instances' Overview page. Added dry-run-by-default `scripts/send-beta-upgrade-offer.ts` (idempotent via `AuditLog` `beta.upgrade_offer_sent`, flags non-Jakarta nodes until moved).

## Free-to-paid integration (2026-12-05, `feat/free-to-paid-funnel`, PR #146, merged & deployed at `43a8266`)

- 2026-12-06: PR CI passed on `3ecb587` (backend, web, landing, docs and T0; T1 and T2 skipped). Both new migrations applied to a fresh local test database. On Windows with Docker, Postgres and Redis, 58 integration files passed in the suite run; `safe-fetch` and `persistence` passed separately after fixing local OpenSSL PATH and a container readiness race. `reap-pending` passed separately. The run was interrupted in `job-shutdown`: its private `redis-server` executable was absent, so those three cases remain unverified. Two Linux egress-canary cases were skipped. Local test fixture fixes use distinct webhook references, align a database timestamp with the injected clock, and wait for container readiness. Full integration suite is not yet green.
- The owner approved publication of the promo and trial legal text on 2026-12-06 and authorized production SQL after the handoff prerequisites pass. The legal date is updated on all three legal pages. Merge remains pending verification of those prerequisites; SSH to the backend timed out from this workstation.

- Handoff with next steps in order: [handoff-free-to-paid-2026-12-05.md](handoff-free-to-paid-2026-12-05.md).

- Merged in order: `feat/model-picker-upsell`, `feat/upgrade-offers`, `chore/credit-and-free-disk`, `feat/first-month-promo`,
  `feat/free-trial`, on top of `main` at `2a7ee4c` (#145; `AiAccountService.models` keeps #145's `freeModelsOnly` and adds `locked`).
  The billing page's `UpgradeCard` shows the first-month price and pays `firstChargeIdr`; landing and docs carry Hosting 10 GB,
  the Rp 10.000 first month and Kredit credit US$1,5 / US$2 together.
- Fixes after the merge:
  - `firstMonthEligible` no longer counts an open promo invoice whose subscription is `ENDED` (an upgrade the customer replaced),
    so the new request gets the promo; a `PAID` payment on an ended subscription still blocks.
  - The free-instance AI credit offer uses `creditOffer` (`apps/web/src/lib/credit-offer.ts`): wallet on, buying on, a router
    account and a known rate (the AI balance card's own buy rule), and no AI balance yet.
  - `totalLoad` (`MAX_TOTAL_INSTANCES`, plan stock) leaves out ended free trials, like `FREE_BETA_SLOTS` and `NodeScheduler`; an
    open upgrade invoice of one is still counted as a purchase in progress.
- Checks (Windows): backend `pnpm build` passed, `test/unit` 616 passed, 2 failed (`egress-canary`, known on Windows), 6 skipped;
  dashboard typecheck, lint, 299 tests and build passed; landing typecheck, lint, 85 tests and build passed; docs typecheck and lint passed.
- **Not run: every backend integration test** (no Docker or Postgres on this machine), including the new cases in
  `test/integration/first-month.test.ts` and `free-trial-capacity.test.ts`. Run `pnpm test:integration` before merging to `main`.

## Free trial (2026-12-05, `feat/free-trial`, local, not pushed or deployed)

Plan: `docs/superpowers/plans/2026-12-05-free-trial.md` (Tasks 1 to 5 and the checks, script and docs of Task 6). Off by default: `FREE_TRIAL_DAYS=0` keeps today's behaviour. Setup, notices and go-live order: [setup.md](setup.md), "Free trial"; support answers: [runbook-payments.md](runbook-payments.md), playbook D.

- **Rules.** A free instance runs `FREE_TRIAL_DAYS` (production `14`), is stopped, and deleted `FREE_RETENTION_DAYS` (production `14`) later. One trial per account (`Tenant.freeTrialUsedAt`, `409 free_trial_used`, also after deleting). An ended trial refuses start and restart (`409 free_trial_ended`). The existing upgrade restarts the same instance on the paid plan and clears the end date. Ended trials stop counting against `FREE_BETA_SLOTS` and hold only their disk in `NodeScheduler`.
- **Schema.** Migration `20261205300000_free_trial`: `Instance.trialEndsAt`, `Tenant.freeTrialUsedAt`, table `TrialNotice` (unique instance and kind, RLS on like the newer tables), no data. Written by hand (no database was reachable for `migrate dev`) and compared with `prisma migrate diff` against the previous schema: same statements apart from the RLS line.
- **Code.** `src/modules/instances/free-trial.ts` (pure rules), `trial-tick.ts` (`TrialTick`, called from `BillingTick.runOnce`, wired in `src/main.ts` only when `FREE_TRIAL_DAYS > 0`), `free-trial-backfill.ts` and `scripts/set-free-trial-end.ts` (existing free users, counts only, idempotent). Five Indonesian notice mails (`email-templates.ts`), the cheapest priced plan for sale named in the first three (`cheapestOffer`, read from the plan table). `InstanceView` gains `trialEndsAt` and `trialDataUntil`. The waiting-list invitation names the trial when it is on.
- **Dashboard and landing.** `TrialBanner` on the instance overview, a "Continue with {plan}" link in place of Start once the trial ended, error texts, Indonesian dictionary entries (`apps/web`). Landing hero and main button say "Coba gratis 14 hari" only when the build variable `NEXT_PUBLIC_FREE_TRIAL_DAYS` is set. Docs: plans page and API reference.
- **Terms and privacy are drafts the owner must approve.** `apps/landing/src/app/syarat-layanan/page.tsx` (new section "3a. Uji coba gratis") and `kebijakan-privasi/page.tsx` (one line in section 5) are written but not approved, and `SITE.legalUpdated` (shared by the refund page) was left unchanged for the owner to set. They state the trial unconditionally, so approve them before the step 2 deploy of the go-live order.
- **Deviations from the plan, and why.** (1) The tick, the start guard and the landing label are all off while `FREE_TRIAL_DAYS` is 0 (the plan says 0 means behaviour as today); dates already set are then ignored by them, but slot counting still reads them. (2) `trial_deleted` is sent after the deletion, found by the `trial.retention_elapsed` event the tick leaves, retried for 3 days; its button opens the instance list because a deleted instance has no billing page. (3) The upgrade clears `trialEndsAt` after the start, not in the plan-change transaction, so a crash leaves it set and the billing tick finishes the job (it now also looks at paid instances that still carry a trial end). (4) The tick skips any instance with an active upgrade subscription, not only one with a pending payment, so a paid but not yet applied upgrade is never deleted. (5) `MAX_TOTAL_INSTANCES` (`totalLoad`) still counts ended trials: the plan only changes the free slots and node capacity.
- **Checks run (Windows, 2026-12-05).** Backend `pnpm build` passed. `pnpm test:unit`: 612 passed, 6 skipped, 2 failed (`egress-canary`, the known Windows-only failures, same as `main`). `apps/web`: typecheck, lint, 253 tests (31 files), build passed. `apps/landing`: typecheck, lint, 82 tests (5 files), build passed. `apps/docs`: typecheck and lint passed. `git diff --check main...HEAD` clean.
- **Not run.** All integration tests were added or changed but only type-checked (`pnpm build`), not run: the Docker daemon was not running (`dockerDesktopLinuxEngine` pipe missing) and nothing listened on Postgres `127.0.0.1:5433` or Redis. New or extended files: `trial-tick.test.ts`, `free-trial-capacity.test.ts`, `free-trial-backfill.test.ts`, `customer-api.test.ts` (describe "free trial"), `billing-upgrade.test.ts` (describe "a free trial"). Run them with `pnpm test:integration` before merging. The Playwright e2e package was not touched.
- **Owner steps left (nothing was done on a server).** Approve the terms and privacy drafts; run the Singapore moves; deploy backend (migration), dashboard, landing and docs with `FREE_TRIAL_DAYS=0`; send the announcement; run `scripts/set-free-trial-end.ts` on production; set `FREE_TRIAL_DAYS=14`, `FREE_RETENTION_DAYS=14` and `NEXT_PUBLIC_FREE_TRIAL_DAYS=14`; watch the first `trial_7d` mails and the first stop.

## First month promo and Hosting 10 GB (2026-12-05, `feat/first-month-promo`, local)

- Plan: `docs/superpowers/plans/2026-12-05-first-month-promo.md`. Migration `20261205200000_first_month_promo`: nullable `Plan.firstMonthPriceIdr` (CHECK >= 1000) and `Payment.firstMonth BOOLEAN NOT NULL DEFAULT false`; no price in the migration.
- `src/modules/billing/first-month.ts`: `firstMonthEligible(tx, tenantId, now)` (no `PAID` payment on any subscription of the tenant, no unexpired `PENDING` promo payment) and `priceFor(plan, eligible)` (promo only when set and lower than the monthly price). `BillingService.checkout` and `upgrade` decide the amount inside the existing per-tenant advisory lock, after any earlier unpaid checkout was released, and store `firstMonth`. `replay` of a live invoice returns it unchanged; a replay that must make a fresh invoice prices again under the lock. `renew`, auto-renew and `changePlan` never use the promo (the plan change quote still reads `monthlyPriceIdr`).
- `GET /plans` adds `firstMonthPriceIdr` per plan: the promo price for a tenant it still applies to, else `null`. Dashboard: Deploy plan card, Summary, pay confirmation and the free-to-paid upgrade cards show "First month X, then Y per month" and pass the promo amount to the payment confirmation (`firstChargeIdr`, `firstMonthText` in `apps/web/src/lib/billing.ts`). Landing: Hosting card line, pricing note and terms paragraph (legal copy, owner to review); docs: `paket-dan-penagihan.mdx` and the `GET /plans` reference row (no amounts, as that page requires).
- Hosting disk is 10 GB on the landing (`plans.ts`, `site.test.ts`) and in the docs plan table. The database column `Plan.storageMb` for `hosting` is still an owner SQL step.
- Interaction: the beta price lock (`2026-12-05-beta-price-lock.md`) must lock the plan's `monthlyPriceIdr`, never `payment.amountIdr`, so a promo month never locks Rp 10.000.
- Owner steps, not done here: (1) capacity check of the Hosting 10 GB worst case against the node `storageMb` budget in the host-private fleet file; (2) `UPDATE hermes."Plan" SET "storageMb" = 10240 WHERE slug = 'hosting';`; (3) set `hosting` stock (admin Plan page or `set_plan_stock`, with a reason); (4) after deploying backend, dashboard and landing: `UPDATE hermes."Plan" SET "firstMonthPriceIdr" = 10000 WHERE slug = 'hosting';` (stop: `NULL`); (5) check the first real promo payment (invoice Rp 10.000 `HOSTING_NEW`, the instance, next renewal amount in the admin panel).
- Checks (Windows): root `pnpm build` (tsc) passed; `pnpm test:unit` 565 passed, 2 failed (`egress-canary` shell tests, known on Windows), 6 skipped. Integration tests (new `first-month.test.ts`, extended `billing-service`, `billing-upgrade`, `billing-plan-change`, `billing-api`, `customer-api`) are type-checked by `pnpm build` but were not run: no Postgres on 127.0.0.1:5433 and the Docker daemon was not running. They need a run on a machine with Docker before merge. `apps/web` typecheck, lint, 246 tests and build passed; `apps/landing` typecheck, lint, 78 tests and build passed; `apps/docs` typecheck and lint passed.

## Kredit credit cut and free disk 3 GB (2026-12-05, branch `chore/credit-and-free-disk`, local)

- Plan: `docs/superpowers/plans/2026-12-05-credit-and-free-disk.md`. Owner decision: Hosting + Kredit AI credit US$2 to US$1.5, Pro + Kredit AI US$3 to US$2, free plan disk 1 GB to 3 GB (Hermes warns in chat below 2 GiB free).
- **Code only, no production change.** The plan rows are changed by hand with SQL after deploy (see the plan, Task 4); until then the database still has the old credit and `beta-starter` still has 1024 MB, so the new copy runs ahead of the data. The SQL has not been run, nothing was deployed, no host quota was changed.
- **Dashboard (`apps/web`):** `formatUsdAmount(amount, lang)` in `src/lib/format.ts` (no trailing zeros, at most 2 decimals, decimal comma in Indonesian). The Deploy form, the billing page, `FreeUpsell` and the admin Plan page (`admin-format.ts` `formatUsd`, now `US$1,5` instead of `US$1,50`) print credit through it. `useLocale()` in `src/lib/i18n.ts` returns the language including a `FixedLang` pin; `useT` uses it.
- **Landing and docs:** `creditUsd` is 1.5 and 2 in `apps/landing/src/lib/plans.ts`; `formatUsd`, `creditText` and `CREDIT_AMOUNTS_TEXT` build the pricing card, the pricing note, the FAQ, Syarat Layanan and Kebijakan Refund copy from `PLANS`. Docs (`index.mdx`, `paket-dan-penagihan.mdx`, `provider-ai.mdx`) say US$1,5 and US$2. `docs/setup.md` SQL examples use the new values.
- **Checks (Windows):** `apps/web` typecheck, lint, 244 tests (30 files) and build passed; `apps/landing` typecheck, lint, 79 tests (5 files) and build passed (built `/harga` shows "Kredit $1,5 atau $2"); `apps/docs` typecheck and lint passed; `git diff --check` clean. Backend untouched, so backend tests were not run.
- **Owner steps left (Task 4):** deploy dashboard, landing and docs; check `list_subscriptions` for live Kredit subscriptions (stop if any); check node storage budget (free caps 10 GB to 30 GB); run the three `UPDATE hermes."Plan"` statements; confirm `list_plans`; confirm 3 GB quota limits on `jkt-1` and `jkt-2` within 15 minutes and record them here; confirm a free instance no longer gets "Low disk space".

## Upgrade offers (2026-12-05, `feat/upgrade-offers`, local, based on `feat/model-picker-upsell`)

- Dashboard only, no backend change. `lib/credit-value.ts`: `creditValueIdr(creditUsd, idrPerUsd)` (whole rupiah, `null` without a rate or a positive credit) and `hostingShareIdr(priceIdr, creditIdr)` (`null` unless the result is above 0). The rate is `useAiAccount().data.rate.idrPerUsd`; nothing is hard-coded.
- `components/app/plan-offer.tsx`: `RecommendedBadge` ("Recommended to start", outline badge) and `CreditValueLine` ("US$x AI credit is worth about Rp a, so hosting costs about Rp b."; only the first half when the credit is worth at least the price; nothing when the rate is unknown). The badge goes on `upsellPlan(plans)`. Used by the instance billing upgrade cards (extracted to `instances/[id]/billing/upgrade-card.tsx`, same buttons, pay flow and disabled states) and by the Deploy plan option cards. Deploy's default plan selection is unchanged.
- `FreeUpsell` takes `credit?: { minIdr } | null`. The instance overview passes it when the wallet is on, `ai.buy` is set and `ai.balanceUsd` is 0. It renders the plan offer, the AI credit offer ("Buy AI credit", `/billing#ai-credit`, minimum from `ai.buy.minIdr`), both, or nothing; a sold-out Kredit plan with the wallet on now still shows the credit offer. Its plan line now formats the credit with `formatUsdAmount`.
- `AiCreditCard` has `id="ai-credit"` and scrolls itself into view when the URL hash is `#ai-credit` (the card mounts after `/ai` answers, so the browser's own jump finds nothing). `ModelUpsell`'s "Buy AI credit" link now points at `/billing#ai-credit`.
- Checks (Windows, `apps/web`): `pnpm typecheck`, `pnpm lint` (0 warnings), `pnpm test` (34 files, 275 tests) and `pnpm build` passed. New tests: `credit-value.test.ts`, `upgrade-offers.test.ts` (named so to avoid clashing with `upgrade-cards.test.ts` on `feat/first-month-promo`), and new cases in `free-upsell.test.ts`.
- Browser check (mock mode, `pnpm dev`): `/billing#ai-credit` scrolls to the AI balance card (Indonesian text read right). Not seen in the browser: the badge, the math line and the two offers. The mock has no priced plan and a US$1,62 AI balance, and every mock instance has a subscription, so none of these render there; they are covered by the unit tests only. Not run: backend checks (nothing in `src/` changed).
- Open: the Top up button on the AI balance card needs `ai.hasAccount` and a rate, while the overview offer only needs `ai.buy`; a tenant with no router account yet would land on the card without that button. The credit-only offer reads "Or start small: ..." even with no plan offer above it (copy as written in the plan).
- Owner step: none (no env change).

## Model picker upsell (2026-12-05, `feat/model-picker-upsell`, local)

- `GET /instances/:id/models` and `GET /ai/models` also return `locked: CatalogModel[]`: the paid models of a catalogue a free plan without AI balance sees but cannot use. `[]` whenever `freeOnly` is false, same order as the catalogue. `ProviderService.setModel` and `AiAccountService.checkModel` are unchanged and still refuse paid models, so the server stays the guard. API docs (`integrasi.mdx`) list the new field.
- Dashboard: `RouterModels.locked?` (optional; an older backend renders as before). `RouterModelList` shows locked models as non-selectable rows (Lock icon, "Locked" badge, no radio): the 5 cheapest by input plus output price and a line "and {n} more paid models", or every match while a search is typed. New `ModelUpsell` card (`components/app/model-upsell.tsx`) offers the plan from `upsellPlan` (`lib/upsell-plan.ts`: available priced `hosting-kredit`, else the cheapest available priced plan with credit, else none; `FreeUpsell` uses it too) and, when the wallet is on, AI credit on `/billing`. Wired into Configuration (link to the instance billing page), Deploy ("Switch to {plan}" picks the plan in place and refetches the models) and the AI models table (locked rows with a "Locked" badge, credit offer only). `formatUsdAmount` added to `lib/format.ts` (same code as `chore/credit-and-free-disk`; keep one copy when merging).
- Not included: `firstMonthPriceIdr` is not on `Plan` yet, so the card names the monthly price; showing a first-month price needs its own copy line, not a one-line change.
- Checks (Windows): backend `pnpm build` passed; `pnpm test:unit` 561 passed, 2 failed (`egress-canary`, known on Windows), 6 skipped. Dashboard `pnpm typecheck`, `pnpm lint`, `pnpm test` (32 files, 260 tests) and mock-mode `pnpm build` passed. Docs `pnpm typecheck` and `pnpm lint` passed.
- Not run: the three changed integration files (`provider-service`, `integration-routes`, `ai-account`) were updated and type-checked but not run: no Postgres on 127.0.0.1:5433 and no Docker daemon on this machine.
- Browser check (mock mode, `pnpm dev`): Configuration (AI provider tab) and Deploy on a free plan showed the two locked models, the "Locked" badge in Indonesian, and the credit card; locked rows hold no tab stop. The bundled mock plans have no credited plan, so the plan offer, the "Switch to {plan}" button and the AI models page locked rows (the mock lists every model without a plan id) were not seen in the browser; they are covered by `model-upsell.test.ts` and the backend tests. A Singapore-node instance clicking "See paid plans" still goes through the existing `region_not_for_paid` support message (`use-hermes.ts`); the card adds no new path to it.
- Owner step: none (no env change).

## Deploy model follow-up (2026-12-04, `fix/deploy-model-followups`, local)

- Owner decision: restoring NibieRouter uses the last router model selected in Configuration, falling back to the deploy choice or server default. BYOK model choices do not overwrite it. Saving a router model updates the provider and `Instance.requestedModel` in one transaction; switching to BYOK or removing the router provider preserves its current model, including legacy configurations.
- A configuration already replaced by BYOK before this change cannot recover a former router model that was never saved in `requestedModel`.
- `checkModel` reads the catalog once per validation; customer API reference documents model selection and errors.
- Backend `pnpm build` passed after regression tests were added. Unit tests: 549 passed, 6 skipped, 14 failed in the two known Linux-shell suites on Windows. Docs typecheck, lint, and build passed. Integration regression tests were added and typechecked but could not be run: Docker Desktop Linux engine and local Postgres on port 5433 were unavailable; a bounded run was interrupted. Paid-model browser flow, full Docker integration, and live balance-zero behavior remain unverified.
- Pending production migration: `20261203100000_requested_model`. `ops/host/deploy.sh` backs up the database, runs `prisma migrate deploy`, then recreates the backend. No deployment or production migration was performed.

## Deploy model choice API (2026-12-04, PR #144 merged to main at `8d9fd70`)

- Instance provisioning stores the optional NibieRouter model, and paid checkout carries its first choice to the instance after payment.
- Router key attachment and BYOK restoration use the stored choice, or the configured default when absent. Idempotency remains bound to name and plan.
- The customer API lists models for a selected active plan and validates optional model choices on instance creation and checkout. A free plan without AI balance accepts free models only; omitting the model keeps the default.
- The dashboard Deploy page offers an optional plan-scoped model picker and summary. Changing plans resets the choice; loading or unavailable catalogs leave deployment available with the default. The Configuration page shares the same model list.
- Dashboard typecheck, lint, 236 tests and mock-mode production build passed. At 400 px and 1280 px, the free-plan picker rendered without horizontal overflow or console errors; switching plans reset a selected free model. All bundled mock plans are free, so the paid-model selection path was not seen in the browser.
- Final-review fix: the Deploy form now sends a new `Idempotency-Key` whenever name, plan or model changes (`deploy/idempotency-key.ts`), so a model changed after an unpaid order is no longer replaced by the first choice; a retry of the same body keeps its key. Model search ignores Enter. Dashboard typecheck, lint, 241 tests and build, and backend `pnpm build`, passed after the fix.
- Backend build passed. Windows unit checks had 2 canary and 12 egress shell failures (549 passed, 6 skipped); the five changed integration files were started but interrupted after no result. Earlier task checks reported docs typecheck and lint and three targeted integration files passed.

## Sales funnel branch checks (2026-11-25, `claude/sales-funnel`, local)

- One branch carries the plan `docs/superpowers/plans/2026-11-25-sales-funnel.md`: AI credit every paid period, paid
  plans limited to `PAID_NODE_REGIONS`, paid-to-paid plan change with prorated price and credit, landing copy (hero
  unchanged on owner request), free-instance upsell notice, landing and docs marked live.
- Checks on the merged branch (Windows, Docker Desktop Postgres and Redis): backend `pnpm build`; `pnpm test:unit` 561
  passed, 2 failed (`egress-canary`, known on Windows); integration `billing-plan-change`, `billing-service`,
  `billing-upgrade`, `billing-api`, `sumopod-webhook`, `billing-tick`, `ai-credit-purchase`, `router-provisioner`,
  `multi-node-fleet`: 172 passed; web typecheck, lint, 231 tests; landing typecheck, lint, 77 tests; docs typecheck, lint.
- Not done: real-money payment, deploy. After deploy the owner sets `PAID_NODE_REGIONS=id-jakarta` on the control plane.

## Paid-to-paid plan changes (2026-11-25, branch `feat/paid-plan-change`)

- **Schema & migration:** Added `PaymentPurpose.PLAN_CHANGE`, `InvoiceKind.HOSTING_PLAN_CHANGE`, and nullable `Payment.fromPlanId`, `Payment.targetPlanId`, and `Payment.creditNano` (`prisma/schema.prisma`, `prisma/migrations/20261125200000_plan_change_payment/migration.sql`). Regenerated Prisma client (`pnpm prisma generate`).
- **Quote & decisions (`src/modules/billing/plan-change.ts`, `src/modules/billing/billing-service.ts`):**
  - Only active paid subscriptions with an active period end (`ACTIVE`, `currentPeriodEnd > now`) may change plan; `SUSPENDED`, `GRACE`, `ENDED`, or expired periods return `409 subscription_not_changeable`.
  - No downgrade (`canChangePlan`): target plan must be priced, differ from the current plan, and have `cpuMillis`, `memoryMb`, and `storageMb` all >= the current plan's (`409 plan_change_not_allowed`), so XFS disk quotas never shrink.
  - Refuses with `409 renewal_open` while an unexpired `PENDING` `RENEWAL` payment exists on the subscription.
  - Prorated price and credit: charge is `ceil((targetPrice - currentPrice) * remainingMs / 30d)` (clamped >= 0) and period end stays unchanged. When the charge is under Rp 1.000 (`SUMOPOD_MIN_AMOUNT_IDR`, including price decreases), the plan switches immediately without an invoice and without prorated AI credit (`creditNano = 0n`). Otherwise `creditNano = max(0n, (targetCredit - currentCredit) * remainingMs / 30d)` rounded down in nano-USD.
  - Requesting a plan change checks target stock (`assertStock`) and node capacity (`NodeScheduler.select` with `paidNodeRegions`), and expires prior `PENDING` `PLAN_CHANGE` payments on the subscription.
  - Payment activation (`activate`, both SumoPod QRIS webhook and `payWithWallet`): issues `HOSTING_PLAN_CHANGE` invoice, does not extend `currentPeriodEnd`, updates `Subscription.planId`, upserts a `PENDING` `CreditGrant` keyed on `paymentId` when `creditNano > 0n` (delivered by `AiAccountService.retryPurchases`), and runs `applyPlanChange` (which logs `Plan changed after payment`). Stale plan-change payments (after subscription ended, replaced by a newer plan change, or plan already moved) do not change the plan and credit `payment.amountIdr` to the tenant's wallet (`credited_to_wallet`, ref `plan-change:<paymentId>`).
- **HTTP route & docs:** Added `POST /api/v1/subscriptions/:subscriptionId/change-plan` (`src/http/billing-routes.ts`), gated behind `gate(p.email)` (`PAID_CHECKOUT_OPEN` / sandbox beta gate) with `Idempotency-Key` and 10 req / 10 min rate limit; documented in `apps/docs/content/docs/api-reference/langganan.mdx` and removed the stale placeholder in `endpoint-berikutnya.mdx`.
- **Dashboard (`apps/web`):** Added `billing.changePlan` (`types.ts`, `client.ts`, `live.ts`, `mock.ts`), `useChangePlan` and `renewal_open` / `plan_change_not_allowed` / `subscription_not_changeable` error mapping (`src/hooks/use-hermes.ts`), `HOSTING_PLAN_CHANGE` invoice label (`src/lib/invoice.ts`), `PLAN_CHANGE` admin label (`src/lib/admin-format.ts`), `PlanChangeSection` (`src/app/(app)/instances/[id]/billing/plan-change-section.tsx` and `page.tsx`), and Indonesian translations (`src/lib/i18n-id.ts`). Plan change is live behind the existing checkout gate.
- **Checks run (Windows):**
  - Root: `pnpm prisma generate`, `pnpm build` (`tsc -p tsconfig.json --noEmit`), and `pnpm test:unit` (43 non-egress files passed, 2 skipped, 549 tests passed, 6 skipped, including 8 new tests in `test/unit/plan-change.test.ts`; the 2 pre-existing Windows-only Linux-shell failures in `test/unit/egress-rules.test.ts` and `test/unit/egress-canary.test.ts` totaling 14 tests failed as on `main`).
  - Integration tests (`test/integration/billing-plan-change.test.ts`, `billing-upgrade.test.ts`, `billing-service.test.ts`, `billing-api.test.ts`, `sumopod-webhook.test.ts`): type-checked via `pnpm build`, not run (`docker info` timed out and Postgres at `127.0.0.1:5433` was unreachable).
  - `apps/docs`: `pnpm typecheck` and `pnpm lint` passed.
  - `apps/web`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (26 files, 226 tests), and `pnpm build` passed.

## Paid plans pinned to `PAID_NODE_REGIONS` (2026-11-25, local)

- **Backend placement and billing:** Added `PAID_NODE_REGIONS` (`src/config/env.ts`, `.env.example`, `deploy/backend.env.example`; comma-separated list, unset or empty keeps any-region behaviour). `NodeScheduler.select` (`src/modules/instances/node-scheduler.ts`) accepts `regions?: readonly string[]` to filter candidate nodes by `RuntimeNode.region`. `BillingService` (`src/modules/billing/billing-service.ts`, wired in `src/main.ts`) passes `paidNodeRegions` on priced-plan `select` calls (`checkout`, `upgrade`, `applyPlanChange`, `replay`), and `upgrade` refuses free instances on nodes outside `paidNodeRegions` with `409 region_not_for_paid` before `select`. `WaitlistInviter` and `NodeRecovery` stay unrestricted.
- **Dashboard & landing:** `apps/web` (`src/hooks/use-hermes.ts`, `src/lib/i18n-id.ts`) maps `region_not_for_paid` to an English/Indonesian message instructing the customer to contact support to move the instance first. `apps/landing` updates `kebijakan-privasi/page.tsx` (legal copy pending owner approval) and `lib/metadata.ts` so paid plans state Jakarta while free beta instances state Jakarta or Singapore.
- **Ops step (owner action after merge):** Set `PAID_NODE_REGIONS=id-jakarta` on the control plane (`jkt-1`). A free instance on `jkt-2` (`sg-singapore`) requesting an upgrade must be moved by the operator first via [runbook-multi-node.md](runbook-multi-node.md).
- **Checks run:**
  - Backend: `pnpm build` (`tsc -p tsconfig.json --noEmit`) passed; `pnpm test:unit` passed 42/44 non-Linux-shell unit files (541 passed, 6 skipped), including new `test/unit/node-scheduler.test.ts` and `PAID_NODE_REGIONS` tests in `test/unit/config.test.ts`; the 2 pre-existing Windows-failing files (`test/unit/egress-rules.test.ts`, `test/unit/egress-canary.test.ts`, 14 tests) failed as on `main`. Integration tests (`test/integration/multi-node-fleet.test.ts`, `billing-upgrade.test.ts`, `billing-service.test.ts`) were added and type-checked, not run (`docker info` timed out and Postgres at `127.0.0.1:5433` was unreachable).
  - Dashboard (`apps/web`): `pnpm typecheck`, `pnpm lint`, `pnpm test` (26 files, 221 tests), and `pnpm build` passed.
  - Landing (`apps/landing`): `pnpm typecheck`, `pnpm lint`, `pnpm test` (5 files, 77 tests), and `pnpm build` passed.

## AI credit on every paid period (2026-11-25, branch `feat/plan-credit-every-period`)

- **Schema & migration:** Added nullable unique `CreditGrant.paymentId` (`prisma/schema.prisma`, `prisma/migrations/20261125100000_credit_grant_payment/migration.sql`) and updated `CreditGrant_purchase_shape` so payment-keyed grants (with `subscriptionId` null, `amountIdr` null, and `idempotencyKey` null) pass the check constraint. Regenerated Prisma client (`pnpm prisma generate`).
- **Billing:** `BillingService.activate` (`src/modules/billing/billing-service.ts`) now upserts a `PENDING` `CreditGrant` keyed on `paymentId` on paid `RENEWAL` payments when `plan.includedCreditNano > 0n` and the subscription has not ended (both QRIS/wallet payments and `autoRenew`). Existing `AiAccountService.retryPurchases` picks up `subscriptionId: null` grants on the billing tick. Added five renewal-credit integration test cases in `test/integration/billing-service.test.ts`.
- **Copy:** Updated landing (`apps/landing/src/components/site/pricing.tsx`, `faq.tsx`, `apps/landing/src/app/syarat-layanan/page.tsx`), docs (`apps/docs/content/docs/(panduan)/index.mdx`, `paket-dan-penagihan.mdx`, `provider-ai.mdx`, `api-reference/akun-dan-paket.mdx`), and dashboard (`apps/web/src/app/(app)/instances/[id]/billing/page.tsx`, `deploy/deploy-form.tsx`, `apps/web/src/lib/i18n-id.ts`) so Kredit plans state the NibieRouter credit is granted every paid period (and unused credit stays in the AI balance).
- **Checks run (Windows):**
  - Root: `pnpm prisma generate` and `pnpm build` (`tsc --noEmit`) passed; `pnpm test:unit` ran 45 files (41 passed, 538 tests passed, 6 skipped; 2 pre-existing Windows-only Linux-shell failures in `test/unit/egress-canary.test.ts` and `test/unit/egress-rules.test.ts` totaling 14 tests).
  - Integration tests (`billing-service`, `billing-tick`, `ai-credit-purchase`, `router-provisioner`): not run (`127.0.0.1:5433` Postgres and Docker daemon were unreachable on this host).
  - `apps/landing`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (5 files, 77 tests), and `pnpm build` passed.
  - `apps/docs`: `pnpm typecheck` and `pnpm lint` passed.
  - `apps/web`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (26 files, 220 tests), and `pnpm build` passed.
Last updated: 2026-11-25 (outcome-led landing copy on `feat/landing-outcome-copy`, not deployed). Earlier entries below keep their own dates, and
several still describe branches as "not committed" or billing as "OFF" that have since merged or changed; the first section and
[HANDOFF.md](HANDOFF.md) win. Index of all docs: [README.md](README.md). New session? Start with [HANDOFF.md](HANDOFF.md) and [START_PROMPT.md](START_PROMPT.md).

## Outcome-led landing copy (2026-11-25, `feat/landing-outcome-copy`, not deployed)

- Updated `apps/landing` (`src/components/site/features.tsx`, `src/components/site/pricing.tsx`, `src/app/harga/page.tsx`, `src/lib/metadata.ts`) to describe Telegram assistant outcomes, expand the isolation and volume facts in `features.tsx`, and add the outline badge `Disarankan untuk mulai` on `hosting-kredit`. The hero copy stays as it was (owner, 2026-11-25).
- Not deployed. Owner must confirm the outcome claims in the meta descriptions (summarizing links, tracking tasks, running commands) match what Hermes does before merge/deploy.
- Checks in `apps/landing`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (5 files, 77 tests), and `pnpm build` (14 static pages, 12 CSP hashes) passed.
Last updated: 2026-11-25 (upsell notice on free instances in `apps/web`). Earlier entries below keep their own dates, and
several still describe branches as "not committed" or billing as "OFF" that have since merged or changed; the first section and
[HANDOFF.md](HANDOFF.md) win. Index of all docs: [README.md](README.md). New session? Start with [HANDOFF.md](HANDOFF.md) and [START_PROMPT.md](START_PROMPT.md).

## Free instance upsell notice (2026-11-25, branch `feat/free-upsell-notice`, local)

- Added `<FreeUpsell>` (`apps/web/src/components/app/free-upsell.tsx`) to the instance overview page (`apps/web/src/app/(app)/instances/[id]/page.tsx`) with Indonesian copy in `apps/web/src/lib/i18n-id.ts`.
- Renders a shadcn `Alert` with a button linking to `/instances/{id}/billing` only when the instance is on a free plan (`monthlyPriceIdr === null`) and the `hosting-kredit` plan is available, reading its name, Rupiah price, and monthly AI credit from the plans query.
- Checks passed in `apps/web`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (27 files, 225 tests, including 5 new cases in `test/free-upsell.test.ts`), and `pnpm build`.

## Integration test alignment (2026-11-24, local)

- Updated the 3 pre-existing stale integration expectations to match `/24` IP masking and `sessions.auto_prune: true`:
  `test/integration/customer-auth.test.ts` (13/13 passed) and `test/integration/runtime-config.test.ts` (8/8 passed) against local Docker + Postgres `:5433`, plus `pnpm build` (`tsc --noEmit`).

## Watchdog on runtime nodes, `OPS_ROLE=node` (2026-11-23, installed on `jkt-2`)

- `ops/host/hermes-watchdog.sh` takes `OPS_ROLE` (`control` default, or `node`). A runtime node has no backend, Redis, Caddy
  or database dumps, so in node mode the watchdog checks the `hermes-runtime-agent-agent-1` container (`OPS_AGENT_CONTAINER`),
  disk, tenant backups (4c) and the verify/retention units, and never restarts anything. The control-plane path is unchanged.
  An unknown `OPS_ROLE` raises an hourly Telegram alert and exits 1, so a typo cannot switch the watchdog off quietly.
- Installed on `jkt-2` with the script from this branch: `/etc/hermes-cloud/ops.env` (600, root) holds only the two Telegram
  names from `jkt-1` plus `OPS_ROLE=node`, no heartbeat URL. First run: no alert. `hermes-watchdog.timer` enabled.
  `jkt-1` keeps its installed copy (same control-plane behaviour).
- Checks: `test/unit/watchdog-role.test.ts` (node raises no alert and never restarts; control still alerts on missing dump
  and R2 copy; unknown role alerts and exits 1), `pnpm build` and `pnpm test:unit` (45 files, 558 tests) passed in a
  `node:22-bookworm` container. Installed `jkt-2` copy matches the branch (sha256 `73742883c3c1c18a…`).
  The node-mode alert path to Telegram was not triggered on purpose.

## Security hardening (2026-11-23, PR #139, not deployed)

- Landing builds hash exported inline scripts and put those hashes in `script-src` in place of `unsafe-inline`. Typecheck, lint, 77 tests and the build passed. Wrangler served the generated header with 12 hashes on all seven public HTML routes tested locally. An earlier local Chromium check reported no CSP violations across the exported pages and showed that removing the hashes blocked scripts. SumoPod reported one low-severity CSP finding and three categories outside its web-configuration scan. Production `GET` and `HEAD` on `/` still returned the old inline-script policy while the PR was open. Verify the header and Turnstile after release.
- Checkout retains its per-user limit of 10 requests per 10 minutes. New process-local limits cover instance lifecycle, integration changes and router key actions. The dashboard sends password login directly to Supabase Auth. Verify the token endpoint limit and CAPTCHA in the Supabase project, and use its Auth logs to investigate failed password requests. The backend sees successful sessions only after they call its API. [Supabase Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits) and [Audit Logs](https://supabase.com/docs/guides/auth/audit-logs).
- The first admin API use of an MFA session writes one audit row, including when requests overlap. The alert scanner reports new admin sessions, denied signed-in accounts and bursts of 30 admin changes per hour. Customer sessions are logged on first API use in each process. Telegram delivery needs the operator channel configured and has been tested with an in-memory sink only.
- The local injection regression test exercises routes registered in its test server. The static guard checks for unsafe raw SQL helpers. Malformed audit cursors now return HTTP 400. The scan and three related integration suites passed against a freshly migrated local database after inconsistent results on the shared test database.
- Backend typecheck passed, and all 552 unit tests passed in a Linux container. The 14 egress unit failures on Windows also reproduced on `main`. The full integration run on WSL with Docker, Postgres and Redis had 677 passes, 2 live egress skips and 3 failures. All three reproduced on `main` at `b28c77b`: one test expects full IPs where logs mask them, and two runtime tests expect config without the existing `sessions.auto_prune` block.
- After syncing PR #139 with `main` at `7a54e81`, backend typecheck passed. All 555 unit tests passed on WSL, including the three tenant backup verification tests inherited from `main`.

## Tenant verify picks only live instances (2026-11-23, PR #137, deployed)

- **Cause:** the weekly `hermes-tenant-verify` on `jkt-1` failed (2026-11-22 21:01 UTC, `verify FAILED: the snapshot restored
  no SQLite databases in staging`). It picked at random among every instance with a snapshot from this host, including deleted
  instance `b67a2cd5`, whose last snapshot (2026-11-21 04:00 CST, before the staging fix) is kept for 7 days and holds no
  database. The watchdog (4c) alerts on the failed unit hourly until the unit succeeds again.
- **Fix:** `--verify` picks only instances whose `hermes-data-<id>` volume is on this host. No tenant volumes: exit 0, "nothing
  to verify" (an empty node such as `jkt-2`). Volumes but no snapshot of any of them: exit 1.
- **Checks:** `test/unit/tenant-backup-verify.test.ts` runs the script with fake `docker` and `restic` (Linux only; skipped on
  Windows): 3 passed in a `node:22-bookworm` container and in CI, and all 3 fail against the previous script.
- **Deployed (2026-11-23):** `hermes-tenant-backup` from `8d3235a` installed on `jkt-1` and `jkt-2` (previous copies
  `/usr/local/sbin/hermes-tenant-backup.bak-b28c77b`). `hermes-tenant-verify` run by hand: `jkt-1` verified live instance
  `4819e2fc` (377 files, databases pass `integrity_check`), unit no longer failed, watchdog `RECOVERED hermes-tenant-verify`
  and no open alerts; `jkt-2` printed `no tenant volumes on this host; nothing to verify` and exited 0.

## Tenant backup `.env` exclusion, watchdog tenant-backup alerts, `routerKeyId` (2026-11-23, PR #136, deployed)

- **Backups:** `hermes-tenant-backup` now excludes `$data/**/.env*` (any `.env` a customer or the agent wrote into the volume);
  a restored instance comes back without it. Pattern checked with restic 0.17.3 in a container: `/data/.env`, `/data/.env.bak`
  and `/data/sub/.env` excluded, other files kept.
- **Watchdog:** step 4c alerts when the last tenant backup run with `0 failed` is older than 26 hours (only where
  `hermes-tenant-backup.timer` is enabled), and when `hermes-tenant-verify` or `hermes-tenant-retention` has failed. Checked:
  `bash -n`, and the log parser on fake logs (fresh run recovers; an old good run followed by a failed one, `10 failed`, and a
  missing log alert).
- **NibieRouter:** `RouterProvisioning.routerKeyId` (migration `20261123100000_router_key_id`) records the id of each `inst-`
  key right after it is created, before the secret is attached. A run that finds our own recorded key with no provider revokes
  and replaces it instead of stopping at `orphan_key`; an unrecorded key still gives `orphan_key`. Key creation now runs under a
  per-instance advisory lock (`router-key:<instanceId>`) so two runs of one instance cannot create two keys or revoke each
  other's. `test/integration/router-provisioner.test.ts`: 32 passed (two new cases; the race case fails with the lock removed).
- **Deployed (2026-11-23 05:32 UTC):** auto-deploy put backend `b28c77b` on `jkt-1` (migration applied, `/readyz` ok).
  `hermes-tenant-backup` installed on `jkt-1` and `jkt-2`, `hermes-watchdog` on `jkt-1` (it was older than the repository and
  lacked step 4b too); previous copies kept as `/usr/local/sbin/*.bak-b604968`. `jkt-2` had no watchdog then (installed
  later, see "Watchdog on runtime nodes"). The first watchdog
  run raised only `hermes-tenant-verify` (see the entry above).
- **Owner copies done (2026-11-23):** the runtime CA folder is kept as an encrypted archive off the laptop and the restic R2
  password (same on `jkt-1` and `jkt-2`, hashes compared) in the owner's password manager.

## Multi-node fleet in production (2026-11-23)

- **State:** fleet mode is on in production. The control plane (`jkt-1`) runs backend `b604968` with
  `HERMES_RUNTIME_FLEET_FILE=/etc/hermes-cloud/fleet/fleet.json`; `jkt-1` and `jkt-2` are both online and schedulable.
  Migrations `20261122500000_runtime_node_reservations` and `20261122510000_retired_runtime_copies` were applied by the
  automatic deploy of `bfe7056` (database dump taken first; another dump was taken right before fleet mode was turned on).
- **Budgets (host-private manifest):** `jkt-1` 8000 millis CPU, 12288 MB RAM, 92160 MB disk; `jkt-2` 4000 millis CPU,
  6144 MB RAM, 20480 MB disk. CPU is 2x the cores: the first values (3000 / 1500) left `jkt-1` full with its 3 free
  instances and no node able to take a Pro plan, because the scheduler adds up plan `cpuMillis` without looking at load. Regions: `jkt-1` `id-jakarta`, `jkt-2` `sg-singapore` (relabelled 2026-11-23 in the database row and the manifest
  together). `jkt-2` is a Tencent Cloud Lighthouse server in Singapore; its name stays `jkt-2` because the agent, tunnel,
  certificate folder and backup host use it.
- **Link:** `jkt-1` runs `hermes-fleet-tunnel-jkt-2.service` (systemd, `ssh -NT` with `Restart=always`) forwarding
  `127.0.0.1:19443` to the agent on `jkt-2` `127.0.0.1:9443`. Its dedicated key is limited on `jkt-2` to
  `permitopen="127.0.0.1:9443"` and no command. The provider firewall of `jkt-2` allows SSH from `jkt-1`'s public address only.
  mTLS uses a dedicated runtime CA (EC P-256); the server and client certificates expire on 2027-11-22. The CA key is not on
  either server.
- **Agent on `jkt-2`:** `hermes-runtime-agent` (Compose project, `/opt/hermes-cloud/deploy/compose.runtime-agent.yaml`, env
  `/etc/hermes-cloud/runtime-agent.env`), image `hermes-cloud-backend:b604968` copied from `jkt-1` with `docker save | docker load`.
  **Automatic deploys update only `jkt-1`:** after a backend release that changes the runtime or agent protocol, copy the new image
  to `jkt-2`, set `HERMES_BACKEND_IMAGE` in that env file and recreate the agent.
- **Deploys keep fleet mode:** `ops/host/deploy.sh` adds `deploy/compose.fleet.yaml` when the manifest exists (PR #132).
- **Backups:** both nodes use the shared restic repository on R2 with `RESTIC_RETENTION_MODE=fleet` (drop-ins `fleet.conf` on
  `hermes-tenant-backup` and `hermes-tenant-verify`); backup hosts are `nibie-cloud` (`jkt-1`, unchanged default) and `jkt-2`.
  `hermes-tenant-retention.timer` runs on `jkt-1` only (21:30 UTC). The R2 token's IP allowlist now includes `jkt-2`.
  `jkt-1`'s host scripts (`hermes-tenant-backup`, `hermes-tenant-restore`, `hermes-volume-quota`) were updated to the fleet
  versions; the old copies are `/usr/local/sbin/*.bak-prefleet`. `jkt-2`'s `hermes-volume-quota` reads
  `DESIRED_QUOTAS_FILE=/var/lib/hermes-quota-policy/desired.json`, which the agent writes from the controller's inventory.
- **Verified in production (2026-11-23):** mTLS `ready` over the tunnel (and refused without a client certificate); one internal
  free instance placed on `jkt-2` while `jkt-1` was cordoned for about a minute: `runsc`, read-only rootfs, 1 GiB XFS project quota,
  quota inventory pushed, ACTIVE (authenticated readiness), NibieRouter key attached with restart, then deleted with container,
  volume and network removed.
- **Production drills (2026-11-23, after the cutover):** a manual fleet backup on `jkt-2` (no volumes yet, exit 0) and the
  retention run on `jkt-1` (exit 0) both succeeded; `jkt-2`'s quota inventory file is rewritten every few seconds, so the 120 s
  staleness check in fleet backups holds. Cross-node recovery in production: an internal free instance on `jkt-1` with a
  marker file was backed up (`3 ok, 0 failed`), stopped, prepared on `jkt-2`, restored offline from its snapshot (489 files,
  5 SQLite databases verified), finished and started on `jkt-2` under `runsc` (ACTIVE, marker identical), the `jkt-1` copy
  retired (container and volume removed), then the instance was deleted with nothing left on either host. restic logs
  `unable to open cache` under systemd (no `$HOME`); it only slows restic down.
- **Removed:** the internal instance "Internal restore drill 2026-11-23" (created 2026-11-22 22:39 UTC, purpose not recorded)
  was deleted on the owner's request.
- **Resizing a node, adding a node and updating agents:** [runbook-multi-node.md](runbook-multi-node.md).

## Pro plans and node A stock (2026-11-23, production DB; landing and docs live)

- Owner decision: two new plans, 2 CPU, 2 GB RAM, 20 GB storage. `pro` Rp 49.000 (normal Rp 79.000), no AI credit;
  `pro-kredit` Rp 79.000 (normal Rp 119.000), one-time NibieRouter credit US$3.
- **Applied on Supabase production** with `deploy/sql/2026-11-23-pro-plans.sql` (new rows start at stock 0). Stock was then
  set through the admin API (audited): `hosting` 10 -> 3, `hosting-kredit` 10 -> 6, `pro` 2, `pro-kredit` 2. `list_plans`
  afterwards showed these limits, nothing sold on any priced plan.
- Sizing for the one node (4 vCPU, 16 GB, Rp 513.000/month): paid RAM limits add up to 17 GB and paid storage caps to
  155 GB on the 100 GB XFS volume image, plus the free beta plan (`FREE_BETA_SLOTS` 10, 1 GB each). This overcommits
  RAM and disk and relies on real use (about 315 MB RAM per tenant so far) staying far below the caps. Not measured under load.
- Landing (`apps/landing/src/lib/plans.ts`, pricing cards, `/harga`, FAQ, terms, refund policy) and docs (`paket-dan-penagihan`,
  index, `provider-ai`) now list four plans with per-plan CPU and RAM. Checks passed: landing typecheck, lint, 72 tests, build;
  docs typecheck and lint. Live through Workers Builds from `main` (checked 2026-11-25: `/harga` and
  `/docs/paket-dan-penagihan` show four plans).
- Not done: changing an existing instance's plan to Pro (plan change is still "segera hadir"); multi-node (backlog, a second
  2 vCPU / 8 GB node is planned).

## Dashboard action confirmations (2026-11-23, local)

- Customer and admin dashboard actions that change data or send messages now ask for confirmation. Existing dialogs for
  deletion, revocation and other sensitive actions continue to collect their required inputs.
- Hosting checkout, renewal, upgrades and open invoices show the payment method and amount before opening SumoPod or
  debiting the wallet. If the invoice returns a different amount, the customer reviews it and confirms again. The balance
  and AI credit top-up dialogs show the amount on the confirm button. Auto-renewal changes and admin wallet adjustments
  show their effect before saving.
- Local checks passed: dashboard build, typecheck, lint and 220 unit tests, E2E typecheck and 34 dashboard Playwright tests
  against an isolated mock server. The payment cases cover cancelled top-ups, AI balance deductions, renewed invoice
  review and restoring keyboard focus after dismissal. Live customer billing and real-money payments were not run.

## AI balance & BYOK model discovery (2026-11-22)

- **Root cause (AI balance on free plan):** `ProviderService.models` / `ProviderService.setModel` (`src/modules/integrations/provider-service.ts`) and `AiAccountService.models` (`src/modules/nibierouter/ai-account.ts`) only checked whether the instance/tenant had a priced plan (`monthlyPriceIdr !== null`), returning `freeOnly: true` even when the tenant had a positive NibieRouter AI balance (`balanceNano > 0n`).
- **Fix (AI balance):** Added `AiAccountService.hasBalance(tenantId)` (cached router usage with `CreditGrant` fallback when the router is unreachable), wired it into `ProviderService` via `hasAiBalance` in `src/main.ts`, and unlocked paid models on `GET /instances/:id/models`, `PUT /instances/:id/providers/model`, and `GET /ai/models` whenever the tenant has a positive AI balance. Updated the `freeOnly` hint copy in `apps/web` (`ai-models-view.tsx`, `configuration/page.tsx`, `i18n-id.ts`).
- **BYOK model fetching:** Added `ProviderService.listByokModels` and `POST /api/v1/instances/:instanceId/providers/models` (`src/http/integration-routes.ts`, rate-limited, SSRF-checked via `safeFetch`, accepts `{ baseUrl, apiKey }` or `{}` to reuse saved BYOK credentials without ever sending a stored key to a different URL). Added `byokModels` to the dashboard API client (`apps/web/src/lib/api/`) and a "Fetch models" button + filterable picker to the BYOK form in `apps/web/src/app/(app)/instances/[id]/configuration/page.tsx`.

## Provider test `unreachable` hotfix (2026-11-22)

- **Root causes of `POST /api/v1/instances/:id/providers/test` returning `status: "FAILED"`, `lastErrorCode: "unreachable"` for `https://router.nibie.app/v1`:**
  1. `ProviderService.test` (`src/modules/integrations/provider-service.ts`) used `defaultFetcher`'s 64 KiB `maxBytes` cap, while `https://router.nibie.app/v1/models` currently returns 72,258 bytes (and OpenRouter's `/models` returns ~925 KB); `safeFetch` aborted with `OutboundFailedError('too_large')`, which `ProviderService.test` mapped to `lastErrorCode: 'unreachable'`.
  2. `safeFetch` (`src/modules/net/safe-fetch.ts`) validated all DNS answers from `dns.lookup(..., { all: true, verbatim: true })` and then pinned only `addresses[0]` in the custom `lookup` callback. For Cloudflare-fronted hosts (`router.nibie.app`, etc.) that return AAAA records first, an IPv4-only host had no IPv4 fallback and failed immediately with `ENETUNREACH` (`unreachable`).
- **Fix:**
  - `ProviderService.test` passes `maxBytes: 4 * 1024 * 1024` (4 MiB) to `this.fetcher` for `GET {baseUrl}/models`.
  - `safeFetch` returns all validated addresses from that single DNS resolution in `lookup` (filtering by requested family when `4` or `6` is specified), keeping anti-rebinding and SSRF blocking on every IP while letting Node's `autoSelectFamily` fall back from unreachable IPv6 to IPv4.
- **Verified locally (Windows + local Postgres/Redis):** `pnpm build` (`tsc --noEmit`), `test/integration/safe-fetch.test.ts` (24/24), `test/integration/provider-service.test.ts` (35/35), and `test/integration/integration-routes.test.ts` (14/14).

## Multi-node VPS runtime fleet (2026-11-22, local, not deployed to production)

- **Backend & agent:** Opt-in fleet mode via `HERMES_RUNTIME_FLEET_FILE` (host-private copy of `deploy/runtime-fleet.example.json`).
  Remote VPS nodes run `src/runtime-agent.ts` (`deploy/compose.runtime-agent.yaml`, `deploy/runtime-agent.env.example`) over
  private/loopback mTLS (`src/modules/runtime/agent-protocol.ts`, `agent-server.ts`, `agent-client.ts`), enforcing host `runsc`,
  XFS disk quotas, egress canary, and pinned images. `RuntimeFleet` (`src/modules/runtime/fleet.ts`) routes all `RuntimeManager`
  operations and backup metadata reads by `Instance.nodeId`, refreshes node health every 10 s, and pushes per-node desired XFS
  quota inventories (`quotaPolicy`).
- **Capacity scheduling & reservations:** Additive migrations `20261122500000_runtime_node_reservations` (`RuntimeNode.agentManaged`,
  `Instance.recoveryNodeId`, `Subscription.reservedNodeId`, `WaitlistEntry.reservedNodeId`) and
  `20261122510000_retired_runtime_copies` (`RetiredRuntime`, RLS on). `NodeScheduler` (`src/modules/instances/node-scheduler.ts`)
  enforces per-node CPU, RAM, and storage budgets under an advisory transaction lock across live instances, open checkout/upgrade
  reservations, beta waitlist invitations, staged recovery copies, and unretired source volumes.
- **Cross-node recovery & fleet backups:** `NodeRecovery` (`src/modules/instances/node-recovery.ts`) and operator routes
  (`/api/v1/runtime-nodes`, `/runtime-nodes/:name/schedulable`, `/runtime-backup-live`, and
  `/tenants/:tenantId/instances/:instanceId/recovery/{prepare,finish,cancel,retire}`) preserve instance UUID and subscription
  with source fencing and explicit old-volume retirement. `ops/host/hermes-tenant-backup.sh` adds `RESTIC_RETENTION_MODE=fleet`,
  per-node `RESTIC_BACKUP_HOST`, and control-plane `--retention` (`hermes-tenant-retention.service`/`.timer`);
  `ops/host/hermes-tenant-restore.sh` adds `--offline` with snapshot tag, symlink, and SQLite integrity verification;
  `ops/host/hermes-volume-quota.sh` reads `DESIRED_QUOTAS_FILE` on remote nodes. Runbook: [runbook-multi-node.md](runbook-multi-node.md).
- **Admin dashboard:** `GET /api/v1/admin/nodes` exposes per-node `online` and `host` snapshots when fleet mode is on; the
  Admin Node page (`apps/web/src/app/(app)/admin/node/nodes-view.tsx`) shows per-node capacity cards, connection status
  (`Terhubung` / `Terputus`), effective schedulability, and 15 s polling.
- **Staging drill on `jkt-2` (Ubuntu 24.04.4 LTS, 2 vCPU, 7.5 GiB RAM, 24 GiB XFS tenant mount, Docker CE 29.9.3, gVisor `runsc`):**
  Verified live over SSH tunnel + mTLS against an isolated staging DB: anonymous TLS rejection, parallel two-node placement,
  capacity enforcement, idempotency replay, remote stop/start/restart/delete/volume cleanup, cordon, node outage isolation,
  XFS quota enforcement (write over 128 MB rejected), checkout/webhook reservation, upgrade capacity rejection, beta waitlist
  invite reservation & claim, encrypted Restic cross-node recovery (same UUID, SQLite marker verified, backup verified, old
  source volume retired), and pinned official Hermes image smoke test (`runsc` + XFS quota + authenticated `/api/sessions`).
- **Review fixes applied (2026-11-22, local):**
  - `NodeRecovery.prepare` now reserves capacity for any open/unapplied upgrade `Subscription` on the instance, `BillingService.upgrade` blocks upgrades while `recoveryNodeId` is set, and `NodeRecovery.finish` migrates `Subscription.reservedNodeId` to the recovery node.
  - `InstanceService.delete` and `Reconciler.resolveStale` invoke `retireDeletedCopies` to best-effort remove any `RetiredRuntime` volumes/rows left on prior nodes; `AlertScanner` alerts on any remaining unretired copies for `DELETED` instances.
  - `NodeRecovery.retire` and `NodeRecovery.cancel` run remote Docker `inspect`/`remove` calls outside the global `runtime-capacity` advisory lock.
  - `RuntimeAgentClient.ensure` and `recreate` use a 300 s HTTP timeout for large image pulls, and [runbook-multi-node.md](runbook-multi-node.md) notes pre-pulling `HERMES_IMAGE`.
  - Skipped redundant single-node `totalLoad`, `readHostUsage`, and `hostRoom` work when fleet mode is active.
- **Automated checks passed:**
  - After review fixes (Windows + local Docker/Postgres/Redis): `pnpm build` (`tsc --noEmit`), 40/42 unit files (533/533 tests; `egress-canary` and `egress-rules` are the 2 Linux-shell unit files that fail on Windows), integration suites `multi-node-fleet`, `alert-scanner`, `admin-api`, `customer-api`, `billing-upgrade` (5/5 files, 60/60 tests), and `recovery` + `instance-service` (2/2 files, 51/51 tests). Dashboard (`apps/web`): `pnpm typecheck`, `pnpm lint`, 26/26 test files (219/219 tests).
  - Earlier full Linux container & `jkt-2` staging verification (before the review fixes): Linux unit suite 42/42 (547/547) and 20/20 DB+Redis integration suites (282 passed, 62 skipped). Note: pre-existing `test/integration/customer-auth.test.ts:91` still expects unmasked `203.0.113.9` after commit `90833e9` masked logged IPs to `/24` (`203.0.113.0`); left untouched.
- **Local fleet E2E harness (2026-11-23):** `cd e2e; node run-fleet-e2e.mjs [--rebuild] [--down]` runs four Playwright specs
  (`e2e/tests/fleet/`) against a local two-node fleet: `jkt-1` on the host Docker daemon, `jkt-2` as a `docker:27-dind` container
  plus `src/runtime-agent.ts` over mTLS on `127.0.0.1:19443` (`e2e/support/local-fleet.mjs`), with an isolated GoTrue on
  `127.0.0.1:54421` (TOTP MFA on, email/password only, no Google) (`e2e/support/local-auth-stack.mjs`), API `:3400` and dashboard
  `:3410`. Generated secrets and passwords live in the git-ignored `e2e/.local/`. Covers customer lifecycle on `jkt-1`, admin MFA +
  Node page, operator placement/capacity/cordon/outage/cross-node recovery, and billing/upgrade/waitlist reservations
  (`test/validation/fleet-billing-e2e.ts`). Result on Windows + Docker Desktop: 4/4 passed. Backend changes for it:
  `SUPABASE_URL` may be `http` on loopback (`127.0.0.1`, `localhost`, `[::1]`) when `NODE_ENV` is not `production`
  (unit-tested); `HERMES_HOST_USAGE_FILE` (control plane) and `HERMES_AGENT_HOST_USAGE_FILE` (agent) override the host snapshot
  path. Known quirk: with `REDIS_URL` set, a queued action returns the pre-transition status, so the dashboard stops polling until
  reload; the spec waits on DB state and reloads.
- **Cleanup & remaining production cutover:** Temporary staging containers, images, network, and staging TLS directory were
  removed locally and on `jkt-2`. `jkt-2` retains its prepared permanent host baseline (Docker CE 29.9.3, `runsc`, XFS mount,
  egress rules, `hermes-usage.timer`, `/usr/local/sbin/hermes-*`, pinned official Hermes + canary images). Production cutover
  still requires merging/deploying the backend image, applying the two additive migrations to production Postgres, provisioning
  production mTLS certs + host-private `fleet.json` + persistent SSH tunnel between `jkt-1` and `jkt-2`, starting the production
  agent on `jkt-2` with the shared R2 Restic env, and uncordoning `jkt-2` via `POST /api/v1/runtime-nodes/jkt-2/schedulable`.

## Live readiness and launch stock (2026-11-22, production)

- Paid checkout was already open in SumoPod production mode. Live stock was 10 `hosting` and 10 `hosting-kredit`, all 20
  available. Raised `FREE_BETA_SLOTS` from 0 to 10 and `MAX_TOTAL_INSTANCES` from 20 to 30, then recreated the backend on
  the same image (`d812484`). The public free-slot endpoint returned 10 total and 9 available. One free instance was already
  active, with no waiting-list reservations.
- The VPS backend answered `/readyz` (PostgreSQL, Redis and Docker), the public API answered `/healthz`, and the operator
  queue showed zero failed jobs. The landing, pricing and dashboard registration pages returned 200. The landing and pricing
  buttons still point to email; customers can register directly at `/dashboard/register`. No new paid order or signup was
  placed during this check.
- The host had 4 vCPU, 15.1 GiB RAM and about 98 GiB free on the XFS tenant volume. The 30 plans together allow up to
  30 GiB of container memory and 160 GiB of tenant disk. Load at full occupancy has not been measured.
- Rollback copy: `/etc/hermes-cloud/backend.env.bak-stock-20261122T010350Z` (mode 600).

## Website social link preview / Open Graph metadata (2026-11-22, local)

- Added 1200x630 PNG Open Graph images matching `DESIGN.md` tokens (`#0B0D0F`, `#14171A`, `#2A2F34`, `Bricolage Grotesque`,
  `Onest`, and the Nibie paper mark) for landing (`apps/landing/public/og-image.png`), dashboard (`apps/web/public/og-image.png`),
  and docs (`apps/docs/public/og-image.png`).
- Upgraded `apps/landing` default title (`Nibie Cloud — Hosting Agent AI Hermes, Tanpa Urus Server`) and description, added
  `twitter:card = summary_large_image` + `twitter:image` + full `og:image` tags, and added `apps/landing/src/lib/metadata.ts`
  so every subpage (`/harga`, `/kontak`, legal pages) keeps its own title, description, canonical URL, and the OG/Twitter image.
- Added `metadataBase`, `openGraph`, `twitter` (`summary_large_image`), and `og-image.png` to `apps/web` and `apps/docs`
  (including per-page docs `generateMetadata`).
- Local checks passed: `apps/landing` typecheck, lint, 71 tests (including new `test/metadata.test.ts`), and `next build` (verified
  generated `out/index.html` and `out/harga.html` tags); `apps/web` typecheck and lint; `apps/docs` typecheck and lint.

## C1 customer Backup & Recovery (2026-11-22, pending review and deployment)

- `GET /api/v1/instances/:id/backups` reads the host's last Restic inventory and the last verification of that instance.
  The Backup tab displays the latest snapshot, the independently recorded verification result and its snapshot time,
  and the retention policy. Recovery is operator-assisted through Support.
- Local checks passed: 23 customer API integration tests with PostgreSQL, 219 dashboard tests, dashboard typecheck,
  lint and build, and five browser fixtures at mobile and desktop widths. The Restic fixture recorded separate failed
  and passed verification results and published 7-day retention. Host installation steps are in the
  [restore runbook](runbook-tenant-restore.md).
- C2 first Telegram reply remains open. The internal source occupies its tenant's sole self-service instance slot and
  has no Telegram connection. The onboarding run needs a beta test account with a free slot and a test bot and chat.

## Tenant snapshot verification requires a SQLite database (2026-11-22, local)

- `ops/host/hermes-tenant-backup.sh --verify` exits nonzero when the restored staging directory of the sampled instance has
  no `.db` files or any database fails `PRAGMA integrity_check`. SQLite opens the staged copies read-only.
- Local fixture check with Restic 0.16.4: a files-only snapshot exited `1` (base `abf6e99` exited `0`), a snapshot with a
  corrupt SQLite copy exited `1`, and a snapshot produced by the backup script with two healthy SQLite copies exited `0`.
  A separate restore recovered the pre-backup session marker from `state.db`.
- PR #124 merged at `5e305d3`. The VPS verifier was installed and its blob checked (`a2b5ead`). A scoped run against
  an internal regular snapshot restored 376 files and passed the SQLite checks. Its manifest included staged `state.db`.
- That snapshot predates the synthetic marker written at 00:19 UTC and read back through Hermes session export.
  The next regular volume backup is due at 20:00 UTC. The restore drill is pending a snapshot that contains the marker.

## Paid checkout open, Privacy Policy updated (2026-11-21, branch `claude/privacy-policy`, not merged)

- **Paid checkout is open** since 2026-11-20 19:26 UTC (owner: "open aj kn ada stock"): `PAID_CHECKOUT_OPEN=true` on the VPS
  (backup `/etc/hermes-cloud/backend.env.bak-checkout-20261120T192641Z`), backend recreated with `up -d --no-build backend`;
  admin settings show `paidCheckoutOpen: true`. Stock 10 `hosting` + 10 `hosting-kredit`. The first real QRIS purchase was
  proven before the 2026-11-20 clear. To close: set it back to `false` and recreate the backend.
- **Month-2 lifecycle proven live with real money** (2026-11-20 19:56-23:23 UTC, owner's test account hello.nibie@, instance
  "Asistant nibie 1", dates moved forward by SQL on the one test subscription, one billing tick per step, dump
  `hermes-20261120T195848Z.dump` first): upgrade free -> Hosting + Kredit AI by QRIS (Rp 50.000, `INV/2026/11/0001`, US$2 credit);
  emails `renewal_7d`, `renewal_3d`, `renewal_1d` (all in the inbox, not spam, correct WIB dates); GRACE + `grace_started`;
  `suspension_warning`; SUSPENDED with the instance STOPPED + `suspended`; renewal paid by QRIS while suspended (Rp 50.000,
  `INV/2026/11/0002`, "Pembayaran diterima" email) -> ACTIVE, period now + 30 days, the instance restarted by itself and Hermes
  passed its health check; suspended again (one tick ACTIVE -> GRACE -> SUSPENDED sends only the latest notice, by design);
  `deletion_warning`; retention over -> ENDED, instance DELETED + `deleted` email. Volume backup `603286c1` (20:00 UTC) of the
  deleted instance is kept 7 days; restoring it found that tenant snapshots held no SQLite databases (fixed in PR #122, with the
  restore runbook).
- Found during the test and fixed in PR #119 (merged `7d4cc16`): the instance pages were English with the switch on ID; "Hosting
  only" was shown on the plan with AI credit.
- **Kebijakan Privasi** (`apps/landing/src/app/kebijakan-privasi/page.tsx`, `SITE.legalUpdated` = 21 November 2026): names every
  processor (Supabase in Singapore, Tencent Cloud Jakarta, SumoPod, Cloudflare incl. Turnstile and R2, Google sign-in,
  NibieRouter and the upstream AI providers, WhatsApp), states the cross-border storage, concrete retention (volume backups 7 days,
  database backups about 8 weeks, suspended instances 30 days, payment and invoice records 10 years: owner, 2026-11-21), the
  UU No. 27/2022 rights, breach notice within 3 x 24 hours, and browser storage (no analytics). Operator stays "nibie.app".
  Checks: landing typecheck, lint, 67 tests, build; page rendered headless at 1280 and 390 px, no overflow.

## Tenant backups now hold the SQLite databases; restore procedure (2026-11-21, PR #122, merged `dd252b5`, deployed)

Found while restoring the owner's deleted test instance "Asistant nibie 1" (owner: "restore", then "fix backup").
- **Bug:** `hermes-tenant-backup.sh` copied each volume's SQLite files consistently into the staging folder, but the same
  `restic backup` call had an unanchored `--exclude '*.db'`, which also dropped those copies. All 9 tenant snapshots held 0
  databases (`state.db` with conversation history and search, `kanban.db`, `response_store.db`, ...); `--verify` passed
  because it only checks the databases it finds.
- **Fix:** the `*.db*` excludes are anchored to the volume path (`"$data/**/*.db"`, tested with a throwaway restic repo), and
  after each backup the script counts the `.db` files in the new snapshot and fails the run when they differ from the copies.
  Run by hand on the VPS 2026-11-20 23:33 UTC: snapshot `db323efa` holds all 5 databases. Installed at
  `/usr/local/sbin/hermes-tenant-backup` (old copy `.bak-20261120T233503Z`).
- **Restore:** new `ops/host/hermes-tenant-restore.sh` (installed as `/usr/local/sbin/hermes-tenant-restore`) and
  `docs/runbook-tenant-restore.md`. Rehearsed twice on production: the deleted instance's snapshot `603286c1` into a new free
  instance `4819e2fc` (362 files; its databases were lost, see the bug), then `db323efa` back into the same instance (5
  databases, `state.db` integrity ok, ACTIVE).
- **Duplicate delete job (same branch):** when retention ended a subscription, the billing tick queued the delete and then its
  enforcement pass, in the same tick, queued a twin while the first job still ran; the twin failed with `ConflictError` and the
  watchdog sent "Job delete gagal" (2026-11-20 23:23 UTC, the instance itself was deleted correctly). `runOnce` now skips in
  the enforcement pass any subscription whose delete it queued this tick; test "queues the retention delete once per tick"
  (fails without the fix: 2 calls). The stale failed job was retried (no-op on a DELETED instance) to clear the list.

## More BYOK presets (2026-11-21, PR #120, merged `a1ed3a7`)

Owner: customers mostly want their own provider; low-risk path first (no console, no exposed Hermes dashboard). The dashboard's
BYOK provider list (`apps/web/src/lib/api/providers.ts`) gains Google Gemini, DeepSeek, Groq, Mistral AI and xAI. Each base URL,
its Bearer `GET /models` (the connection test) and OpenAI-style `POST /chat/completions` (Hermes runs `provider: custom`) were
checked in the provider's own docs. Dashboard only: no backend change. Not tested with real keys. xAI calls
`/v1/chat/completions` a legacy endpoint (still supported).

## Replaced router keys are revoked (2026-11-21, PR #118, merged `d488271`, deployed)

Saving BYOK over the NibieRouter key (or removing the provider) dropped the secret but left the `inst-<id>` key live on the
router; anyone who had read it out of the container could keep spending the tenant's AI balance. The billing tick
(`RouterProvisioner.runPending`, every 5 minutes) now revokes it for every live instance whose `RouterProvisioning` row is `DONE`
and whose provider is no longer `NIBIEROUTER`, then sets the new column `keyRevokedAt` (migration
`20261121100000_router_key_revoked`, additive, nullable) so the router is not asked again. Attaching a new key (provisioning or
`restore`) clears it. The provider is checked again right before revoking; a restore finishing in that same moment can still
lose its new key (`shortcut:` in the code; saving NibieRouter again fixes it). A router failure is retried on the next tick.
Exposure after a switch: up to 5 minutes. Owner chose this over one shared key per tenant.

## Back from BYOK to the NibieRouter key (2026-11-21, PR #117, merged `cab3c7f`, deployed)

Owner: own keys (BYOK) may use any model, the default stays NibieRouter, and a customer must be able to go back to it.
Before, saving BYOK was one-way: the dashboard disabled the NibieRouter choice and the provisioner never ran again.
- `POST /api/v1/instances/:id/providers/nibierouter` (customer, 5 per minute) calls `RouterProvisioner.restore`: revokes every
  unrevoked `inst-<id>` key of the tenant's router user (BYOK had dropped its secret but left it live), creates a new one,
  attaches it as `NIBIEROUTER` with `NIBIEROUTER_DEFAULT_MODEL` and restarts the instance if it is running (a stopped or
  suspended one is not started; the key applies on its next start). Already on NibieRouter: no change.
  A router error leaves the customer's own key in place.
- Dashboard: the NibieRouter choice on Configuration is no longer locked; saving it calls the route.
- Model rules unchanged: BYOK has no model limit; the default provider on a free plan offers free models only.
- The key left live by BYOK is now revoked by the billing tick (entry above). Two restores at the same instant can leave one extra unrevoked key whose secret nobody holds (`shortcut:` in the code).

## Router keys of deleted instances are revoked (2026-11-21, merged `36cb0d3`, deployed with `cab3c7f`)

First tick after the deploy (19:24 UTC) revoked or cleaned the 7 leftover rows of deleted instances with no warning.

Deleting an instance removed its container, volume and stored secrets, but its `inst-<id>` NibieRouter key kept working (a
customer could have read it out of the container). `RouterProvisioner.runPending` (billing tick, every 5 minutes) now revokes
the key of every `DELETED` instance that still has a `RouterProvisioning` row, then deletes the row (that marks it done; no
migration). A router failure is logged and retried on the next tick. Test: `test/integration/router-provisioner.test.ts`
("runPending revokes the key of a deleted instance once ..."). Until this is deployed, revoke by hand as on 2026-11-20.

Also done on the VPS (owner: "selesaikan yg masih terbuka"): `/opt/hermes` of the old standalone agent was archived to
`/root/opt-hermes-agent-20261120.tar.gz` (root only, 8.9 MB) and removed. Paid checkout: a real QRIS purchase was paid and
activated before the 2026-11-20 clear (the owner's test; its rows were cleared with the rest). `PAID_CHECKOUT_OPEN` is still
`false` (only `ADMIN_EMAILS` can buy).

## Host capacity on the admin Node page (2026-11-21, PR #115, merged `8104fe5`, deployed)

Owner: "buat kapasitas di Node", without adding backend load.
- `ops/host/hermes-usage.sh` (the existing 5-minute timer) also replaces `/var/lib/hermes-usage/node.json`: RAM total/used/available,
  1-minute load and core count, disk of `/` and of `/var/lib/docker/volumes`, running tenants and their summed RAM.
- `deploy/compose.prod.yaml` mounts `/var/lib/hermes-usage` read-only into the backend. `GET /api/v1/admin/nodes` adds `host`
  (`src/modules/admin/host-usage.ts`: one small file read per request, zod-checked, null when missing or malformed). The
  backend runs no `docker stats` and polls nothing for this. One snapshot for the one host (shortcut until multi-node).
- Dashboard Node page: "Kapasitas host" card with RAM, system disk and customer-volume disk bars (numbers and percent in text),
  CPU load, the snapshot age (marked old after 15 minutes) and an estimate of how many more instances fit under the 70 % RAM
  rule (`apps/web/src/lib/host-capacity.ts`: average of the running instances, or 400 MB idle when none run).
- Host scripts installed on the VPS on the owner's word ("install drill and install usage", 2026-11-20 18:39 UTC; old copies
  `/usr/local/sbin/*.bak-20261120T183928Z`). The first drill install was CRLF (from the Windows worktree) and failed
  `bash -n`; reinstalled as LF a minute later, and `.gitattributes` now forces LF for `ops/host/*`.
- Deployed by the pull-deploy timer (backend `8104fe5`, `/var/lib/hermes-usage` mounted `ro`); `GET /admin/nodes` returns `host`
  and the owner saw the card live. The `host` integration test was first run on 2026-11-21 (backend CI runs unit tests only).

## Caddy allowlist missed the AI routes (2026-11-21, PR #114, merged `16a0e33`, deployed)

The dashboard showed CORS errors on `GET /api/v1/ai` and `GET /api/v1/ai/models`. Cause: `deploy/Caddyfile` did not forward
`/api/v1/ai*`, so Caddy answered its own `404 not found` with no CORS headers. Fix: `/api/v1/ai` and `/api/v1/ai/*` added to
the `@public` matcher, plus a test in `test/integration/billing-api.test.ts`. The VPS Caddy needs the new file and a reload.

## Production test data cleaned (2026-11-20)

Owner: "clean all testing data" (all test instances; keep accounts; keep billing records; dump first).
- Dump `/var/backups/hermes-cloud/hermes-20261120T135124Z.dump` taken first (`hermes-db-backup`).
- The 3 test instances (`aaaa`, `free plan testing`, `Habib testing paid 25k`) deleted through the operator API on the host:
  all `DELETED`, no tenant container, volume or network left on jkt-1. Their subscriptions were set `ENDED` by SQL (the
  operator delete does not call `endForInstance`; only the customer route does).
- Their `inst-` NibieRouter keys, plus a leftover one of instance `8bf59a00` (deleted 2026-11-18), were revoked by hand:
  **instance delete does not revoke the router key** (gap, not fixed).
- Kept: all 6 customer accounts and router users. Later the same day the owner cleared the billing and admin history too
  (owner ran the SQL in the Supabase SQL editor after a fresh dump `hermes-20261120T180400Z.dump`): `Payment`, `PaymentEvent`,
  `Invoice`, `InvoiceCounter` (the next invoice is number 1), `WalletEntry`, `WalletTopup`, `BillingNotice`, `Subscription`,
  `WaitlistEntry`, `BetaInvite`, `AuditLog` are empty; wallet balances 0.
- Host: the old standalone `hermes-agent` (compose project `hermes` in `/opt/hermes`, from 2026-11-11, not a tenant) was
  removed with `docker compose down`; its files in `/opt/hermes` are kept. 11 unattached volumes were removed by name
  (6 Postgres data dirs, 3 old Hermes data dirs, `v-ws4b-runsc`, `ws4-runsc-vol`); left: Caddy x2, Redis,
  `hermes-dns-resolv-conf` (managed, unattached by design: never `docker volume prune`).
- Cause of the Postgres leftovers: `ops/host/hermes-restore-drill.sh` removed its container without `-v`; fixed to
  `docker rm -fv` on branch `claude/node-capacity`; the installed `/usr/local/sbin/hermes-restore-drill` needs reinstalling.

## NibieRouter step 4: buying AI credit from the wallet in Rupiah (2026-11-20, branch `claude/ai-credit-wallet`, merged `de11115`)

Plan: AI credit in Rupiah through NibieRouter, PR C of 3 (owner: "PR C, buying AI credit from saldo in Rupiah"). The customer
types Rupiah, not US$ as the older wallet plan said, matching the Rupiah AI balance of PR B.
- **Backend:** migration `20261120500000_ai_credit_purchase` (additive): `CreditGrant.subscriptionId` nullable, new
  `amountIdr`, `idempotencyKey`, unique `(tenantId, idempotencyKey)`, and a CHECK that a row is either a plan credit or a
  purchase. `POST /ai/credit` (`Idempotency-Key`, `{ amountIdr, captchaToken? }`, Rp 10.000 to 1.000.000, only with
  `WALLET_ENABLED`): one transaction under the wallet lock writes the grant and the `AI_CREDIT` wallet entry; the router call
  follows. Router down: 201 with `PENDING`, the billing tick delivers it (`AiAccountService.retryPurchases`). New
  `credit-grant.ts` `applyGrant` is used for plan credit too: `attempts` is now taken by compare-and-set, so two runs never
  post one grant twice. `GET /ai` has `buy` (limits, or null). The `credit-grant:` alert names purchases. Same gate and
  Turnstile check as `pay-with-wallet`.
- **Dashboard:** Billing page, AI balance card: "Top up saldo AI" (only with the wallet on, a router account and a rate)
  opens a dialog with presets Rp 20.000 / 50.000 / 100.000 / 200.000, a custom amount, both balances before and after, the
  US$ credit, "Saldo tidak cukup" (button off), Turnstile when configured, and a no-refund line. Mock mode moves sample
  Rupiah between the two balances.
- **Docs:** `setup.md` (NibieRouter section), `AGENTS.md`, customer API reference `api-reference/integrasi.mdx`.
- **Checks:** backend `tsc`; unit 541 pass (2 known Windows-only `egress-canary` failures); integration on a separate DB
  `hermes_test_aicredit`: `ai-credit-purchase` (6, new), `ai-account` (8), `router-provisioner` (21) pass; the full integration
  run had not finished when the PR was opened. Dashboard typecheck, lint, tests (213). Dialog seen headless in mock mode
  (desktop and 390 px): presets, short balance (button off), purchase moves Rp 50.000 between the two balances.
- **Not done:** no admin view of purchases beyond the wallet ledger and the alert; no refund path (admin adjust by hand).
  Not tried against the real router. `WALLET_ENABLED` is still off in production.

## Customer "AI models" page (2026-11-20, branch `claude/customer-ai-models`, not committed)

Owner: a page listing the NibieRouter models a customer can call with their API keys.
- **Backend:** `GET /ai/models` (customer plugin, `src/http/ai-routes.ts`) via `AiAccountService.models` answers
  `{ baseUrl, freeOnly, models }` from the existing `model-catalog.ts` (one shared catalog instance in `main.ts`, so the
  instance model picker and this page share the 10-minute cache). Same rule as `GET /instances/:id/models`, at tenant level: a
  tenant without a non-deleted instance on a priced plan gets the free models only. 404 without NibieRouter.
- **Keys unchanged (owner decision):** `usr-` keys get no `allowed_models`; they can call every model and a balance of 0 is
  relied on to refuse paid ones. **Not verified on the real router.** Check on a test tenant with balance 0 and a `usr-` key:
  `POST https://router.nibie.app/v1/chat/completions` with a paid model id must be refused (expect 402/403) and a free model id
  must answer 200; then see the balance still 0 in the router admin.
- **Dashboard:** `/ai-models` page (sidebar "AI models"/"Model AI" under Account): base URL with copy, table with model name
  and id (mono, copy button), input/output price per 1M tokens in US$, a "Free"/"Pay per use" text badge, and the free-plan
  note. "Lihat daftar model" link on the API keys page. `BillingApi.aiModels()` (customer: 404 -> null; mock: the existing
  `MOCK_ROUTER_MODELS`; unavailable: null), hook `useAiModels`.
- **Checks:** backend `tsc`; unit 542 pass, 2 known Windows-only `egress-canary` failures; integration `ai-account` (10) pass.
  Dashboard typecheck, lint, tests (210), build. Headless Chromium on the built dashboard in mock mode: page renders in
  Indonesian, 4 rows, sidebar link, link from API keys works, no console errors, no page overflow at 400 px (dark theme).

## Customer NibieRouter API keys (2026-11-20, PR #111, merged `f26b9dc`)

Owner: customers can create their own NibieRouter keys on a new "API keys" page under Akun.
- **Backend:** `AiAccountService.listKeys/createKey/revokeKey` (`modules/nibierouter/ai-account.ts`); customer routes
  `GET /ai/keys`, `POST /ai/keys` (201, the only answer with the `sk-` secret), `POST /ai/keys/:keyId/revoke` (204). Keys are
  router keys named `usr-<name>` under the tenant's router user, `rpm_limit` 20, at most 5 active (`409 key_limit`); no router
  user yet answers `409 ai_account_missing`. Only `usr-` keys are listed or revocable, so instance keys (`inst-`) cannot be
  touched; nothing is stored in our database. New client call `revokeKey` = `DELETE /api/admin/users/:id/keys/:keyId`, taken
  from docs.sumorouter.com/api/admin and **not yet tried on the real router**; `created_at` on a key row is read when present.
- **Dashboard:** `/api-keys` page (base URL with copy, create form, secret shown once in a dialog, table, revoke confirm),
  sidebar link under Account, Indonesian strings; mock mode has one sample key.
- **Checks:** backend `tsc`; unit pass except the 2 known Windows-only `egress-canary` failures; integration `ai-account` (9),
  `router-provisioner`, `customer-api` pass. Dashboard typecheck, lint, tests (210), build. Headless Chromium on the built
  dashboard in mock mode: list, name validation, create with secret shown once and gone after the dialog, revoke, 400 px width.
- **Before relying on it:** create, call `GET https://router.nibie.app/v1/models` with the key, revoke and see it refused, on a
  test tenant.

## Backup alerts for R2 and the restore drill; restore runbook (2026-11-20, branch `claude/backup-alert-runbook`, not merged, not installed)

Owner: "mulai", for the open items of the entry below.
- **Alerts:** `ops/host/hermes-watchdog.sh` step 4b raises a Telegram alert when the last `OK: uploaded` in
  `/var/log/hermes-db-offsite.log` is older than 26 hours or missing, and when `hermes-restore-drill.service` is `failed`. It
  sends a recovery message when that is fixed. Telegram is configured on the VPS (both `OPS_TELEGRAM_*` names set, checked
  without reading values). The installed watchdog matched the repository before this change.
- **Runbook:** new `docs/runbook-restore.md`: what is backed up, the daily check, a safe restore test, restoring the production
  `hermes` schema (never `auth`), and what to repair after a restore. The production restore is **not rehearsed**.
- **Checks:** `bash -n` on the watchdog. The R2 freshness parser was run on fake logs: a fresh upload recovers; an old upload,
  a log without `OK` and a missing log all alert. The quoting of the runbook's RLS query was checked in a shell.
- **To install on the VPS after merge** (the pull deploy updates only the backend):
  `cd /opt/hermes-cloud && git fetch -q origin && git show origin/main:ops/host/hermes-watchdog.sh > /tmp/hermes-watchdog && sudo install -m 755 /tmp/hermes-watchdog /usr/local/sbin/hermes-watchdog`
  (the checkout is a detached HEAD after `deploy.sh`, so `git pull` is not used). Check: `sudo /usr/local/sbin/hermes-watchdog` prints
  no `ALERT offsite` or `ALERT restore-drill`.
- **Still open:** confirming that the restic password and R2 credentials are in the password manager (owner).
  `hermes-db-backup` is installed on the VPS but not kept in this repository.

## Database backup to R2 checked, restore drill passed (2026-11-20, VPS, no code)

Owner ran the checks on the VPS with the steps from this session; all read-only, production untouched.
- **Timers:** `hermes-db-backup.timer` (03:00 CST = 19:00 UTC) and `hermes-db-offsite.timer` (03:30 CST) both active, last
  run 2026-11-19 19:00/19:30 UTC.
- **R2 upload:** `/var/log/hermes-db-offsite.log` has `OK: uploaded` every day from 2026-11-16 to 2026-11-19 and no `ERROR`.
  The `Load(<lock/...>) ... The specified key does not exist` lines at the end of the log come from the `forget --prune` /
  `check` step after the upload and resolved on retry.
- **Restore drill:** `sudo /usr/local/sbin/hermes-restore-drill --from-r2` restored `hermes-20261119T192859Z.dump` from R2
  into a throwaway Postgres with no network: rows (plans|tenants|instances|users) `3|6|10|7`, `restore drill OK`, exit 0.
- **Still open:**
  - The restic password and R2 credentials live only in `/etc/restic/r2/env` on the VPS. The owner must keep a copy in the
    password manager, or the R2 backups cannot be read if the VPS is lost. Not confirmed yet.
  - The runbook and the R2 and drill alerts are in the entry above (`claude/backup-alert-runbook`).

## NibieRouter step 3: AI balance in Rupiah and low-balance reminder (2026-11-20, branch `claude/ai-balance-rupiah`, not committed)

Plan: AI credit in Rupiah through NibieRouter, PR B of 3. Owner: the router's rate by default, an admin can override it;
reminder is a customer switch with a customer-set amount.
- **Backend:** migration `20261120400000_ai_balance` (additive): `BillingSetting` (one row, `aiCreditIdrPerUsd`, RLS on) and
  `Tenant.aiLowAlert` / `aiLowThresholdIdr` / `aiLowNotifiedAt`. New `AiAccountService` (`modules/nibierouter/ai-account.ts`);
  client `getUsage` (`GET /api/admin/users/:id`) and `getIdrPerUsd` (`GET /api/admin/settings/payment`, only `idr_per_usd`
  is read), both shapes read on the real router first. Customer `GET /ai`, `PUT /ai/alert`; admin
  `POST /settings/ai-credit-rate` (aal2, reason, audited) and `settings.ai.creditRate` on `/system`; MCP tool
  `set_ai_credit_rate`. The billing tick sends `ai_low_balance` (Indonesian) at most once an hour per drop, only to tenants
  with a DONE `CreditGrant`.
- **Dashboard:** Billing page "AI balance" card (Rupiah balance, rate and its source, 30-day spend, daily chart, per-model
  table, reminder switch and amount); the NibieRouter model card shows the balance with a link to Billing; Pengaturan shows
  the router rate and the rate in use, with a form to override or clear it.
- **Also fixed:** `test/integration/admin-api-keys.test.ts` expected `/system` without the wallet fields added earlier, so it
  failed on `main`; the expectation now includes them.
- **Checks:** backend `tsc`; unit 541 pass (2 known Windows-only `egress-canary` failures); integration on a separate DB
  `hermes_test_ai`: `ai-account` (8), `billing-tick`, `router-provisioner`, `admin-api`, `admin-api-keys`, `customer-api`,
  `billing-api`, `wallet` all pass. Dashboard typecheck, lint, tests (210). Not seen in a browser.

## NibieRouter step 2: rpm limit on instance keys, own NibieRouter key in BYOK (2026-11-20, PR #109, merged and deployed `6aeb4ea`)

Deployed by the host's pull deploy after the merge (`OK: backend 6aeb4ea is ready`, no migration). The first billing tick
gave the existing instance keys `rpm_limit` 20 (checked on 3 tenants at the router; no sweep warning in the backend log).

Plan: AI credit in Rupiah through NibieRouter, PR A of 3 (owner approved; PR B balance and reminder, PR C buying AI credit
from the wallet, follow).
- **Backend:** every new instance key is created with `rpm_limit` 20 (`KEY_RPM_LIMIT`); older `inst-*` keys without a limit get
  it once per backend start from `runPending`, keeping their other settings; a limit set by hand is left alone. Client:
  `createKey` sends `rpm_limit`, `listKeys` returns id, limit and settings, new `updateKey` (PUT). `safeFetch` allows `PUT`.
  The free models' 50 requests a day stay configured on the router worker (owner).
- **Router checked by hand** with a throwaway user (keys revoked, user disabled): create with `rpm_limit` and PUT update work
  as built. `test/validation/nibierouter-live.ts` now also tries the update and reads the user.
- **Dashboard:** BYOK offers "NibieRouter (own account)" (`https://router.nibie.app/v1`) with a "Create one at
  router.nibie.app" link; the BYOK picker still defaults to OpenAI. The locked NibieRouter card says to bring an own NibieRouter
  key instead of "Contact support". Such a key is a normal BYOK key on the customer's own router account.
- **Checks:** backend `tsc`; unit tests pass except the 2 known Windows-only `egress-canary` failures; integration
  `router-provisioner` (21 tests). Dashboard typecheck, lint, tests (206). Not seen in a browser; whether router.nibie.app
  lets anyone sign up was not checked.

## NibieRouter step 1: the customer chooses the model (2026-11-20, branch `claude/nibierouter-model-choice`, PR #105, deployed `d798b01`)

Deployed by the owner by hand on 2026-11-20 (`deploy.sh`: database dump, build, no pending migrations, backend and caddy
recreated, `OK: backend d798b01 is ready`). The image tag was already `d798b01` before that run. Not yet checked in the
dashboard by a customer.

Owner: "mulai langkah 1" of `docs/superpowers/plans/2026-11-20-nibierouter-integration.md`.
- **Backend:** new `src/modules/nibierouter/model-catalog.ts` reads the router's public `/v1/models` (no key, router host
  only, 10-minute cache, last copy served while the router is down, embedding models dropped, malformed entries
  skipped). `ProviderService.models` and `setModel`; customer routes `GET /instances/:id/models` (`{ freeOnly, models }`)
  and `PUT /instances/:id/providers/model` (`{ model }`). A free plan (`monthlyPriceIdr` null) gets the free models only;
  an unknown model or a paid one on a free plan is 400; a BYOK or unconfigured instance is `409 not_nibierouter`. Saving
  bumps `configRevision` and keeps the key; the same model again changes nothing. Default model unchanged
  (`NIBIEROUTER_DEFAULT_MODEL`).
- **Dashboard:** Configuration, AI provider tab: a "NibieRouter model" card under the provider form when NibieRouter is
  attached: search, a list with prices per 1M tokens and a "Free" label, a note on free plans, a note that a paid model
  uses the AI balance, "Save model", then the existing restart notice. Mock mode has four sample models.
- **Docs:** `setup.md` (NibieRouter section, route list), customer API reference `api-reference/integrasi.mdx`,
  `apps/web/README.md`, `AGENTS.md`.
- **Checks:** backend `tsc`; unit tests pass except the 2 known Windows-only `egress-canary` failures (new
  `model-catalog.test.ts`, 5 tests); integration (own DB `hermes_test_sumopod`) `provider-service` and
  `integration-routes`, 48 tests. Dashboard typecheck, lint, tests (206). The card was not seen in a browser.
- **Not done (later steps):** key rate limits (step 2), AI balance and usage page (step 3), buying AI credit (step 4).
  The balance is not shown next to the picker until step 3.

## Backend deploys pulled by the host (2026-11-20, branch `claude/pull-deploy`, not merged, not installed)

The GitHub deploy for #103 failed twice: `ssh: connect to host *** port 22: Connection timed out`. The host's `ufw` allows 22 and
`sshd` listens; the owner said the VPS provider now limits inbound SSH ("kena security port vps"). #103 was deployed by hand from
the owner's workstation (owner: "deploy #103"; `f34269e`, ready, no errors). Owner: "buat pull deploy", Tailscale later.
- **Built:** `ops/host/hermes-pull-deploy.service` + `.timer` (every 2 minutes, as `ubuntu`) run `hermes-auto-deploy`, which now
  also skips a commit whose `ci` run is not `success` (public GitHub API via `curl` + `jq`, both on the host) and marks a failed
  deploy (`/var/lib/hermes-deploy/failed-<commit>`) so it is not retried every 2 minutes. `.github/workflows/deploy.yml` is
  `workflow_dispatch` only until SSH reaches the host another way. Install steps: `deploy/README.md`.
- **Checks:** `bash -n` on the script; the CI query ran on the host against the current `main` and answered `success`. Not
  installed or run on the host yet.
- **Until it is installed:** each backend merge needs a manual deploy from an allowed IP.

## Balance payments: confirmation with Turnstile, open the new instance (2026-11-20, branch `claude/wallet-confirm`, PR #103, deployed `f34269e` by hand)

Owner: "should have confirmation payment with turnstile widget" and "its not redirected to overview instance".
- **Backend:** `POST /payments/:id/pay-with-wallet` takes `{ captchaToken }` and, when `TURNSTILE_SECRET_KEY` is set (it is on
  production), checks it before anything is read or written: `400 captcha_failed`, `503 captcha_unavailable` (fails closed).
  The route now creates a new purchase's instance before answering (`ensureInstance`; the post actions and the billing tick still
  repair a failure), so `subscription.instanceId` is in the response. `CaptchaFailedError` moved to `modules/waitlist/turnstile.ts`.
- **Dashboard:** a balance payment opens a dialog (amount, balance now, balance after, Turnstile widget, "Konfirmasi
  pembayaran"); the order is created only after the confirmation, and a retry reuses it (same Idempotency-Key, or the open
  renewal/upgrade invoice). After paying a purchase the dashboard opens `/instances/<id>`.
- **Checks:** backend `tsc`; integration (own DB `hermes_test_wallet`): every billing and waitlist test file plus `admin-api`, 13
  files, 230 tests, including a new route test (no token / wrong token 400, outage 503, nothing charged, then paid with
  `instanceId`); unit tests pass except the 2 known Windows-only `egress-canary` failures. Dashboard typecheck, lint, tests (203),
  `next build`. The production dashboard bundle carries a Turnstile site key. The dialog was not seen in a browser (preview
  plans have no price).

## One pay button: balance when it covers the price, else QRIS (2026-11-20, branch `claude/one-pay-button`, PR #100, merged `4af2244`)

Owner chose option A ("1"): no choice between balance and QRIS. Dashboard only (backend unchanged): Deploy, the unpaid-order
notice, the Billing table, renew and upgrade on the instance Billing tab each have one button that pays from the balance when it
covers the amount ("… from balance") and otherwise opens QRIS. Shared in `components/app/pay-button.tsx` (`usePay`, `PayButton`),
which replaces `wallet-pay-button.tsx` and the "Bayar dengan" radio. Checks: dashboard typecheck, lint, tests (203), `next build`.
Priced flows not seen in a browser (preview plans have no price).

## SumoPod gaps closed (2026-11-20, branch `claude/sumopod-gaps`, PR #99, deployed `3abc2fd`)

Deployed by the auto-deploy after the merge: the host log says "backend 3abc2fd is ready", the backend is healthy, and the
public webhook without a token answers 400.

**Resend verified on 2026-11-20.** The owner resent the `payment.completed` delivery of top-up `nw-678df…` (Rp 15.000,
paid at 00:02 UTC) from the SumoPod Webhooks tab, 14 minutes after payment. The backend log shows the resends at 00:16 UTC
answered with outcome `duplicate`, and SumoPod shows the last response as `200`. The wallet holds one Rp 15.000 entry, so
nothing was credited twice. SumoPod therefore signs every resend with a fresh timestamp, and our 5-minute Svix window does
not block resending old payments.

Owner asked to analyse SumoPod against the code and close the gaps. Facts were read from docs.sumopod.com, the
SumoPod dashboard Quick Start (Live, read-only) and the production admin MCP.
- **SumoPod facts:**
  - The documented events are `payment.completed`, `payment.failed`, `payment.expired` and `payment.test`; a paid
    payload has `status: "completed"`.
  - The invoice response always has `payment_link_url` (`https://pay.sumopod.com/pay/<payment_id>`).
  - `expires_in_hours` is optional, defaults to 24 and has a maximum of 24.
  - A failed delivery is not retried; it waits for a manual Resend in the Webhooks tab.
  - "Charge fee to customer" is OFF on the Nibie Cloud account: a Rp 10.000 top-up shows a Rp 370 fee on our side.
  - NibieRouter takes its payments (`SR-` orders) through a separate SumoPod account.
- **Production (admin MCP):** `SUMOPOD_ENV=production` with a signing secret. Real hosting invoices reached `PAID` on
  2026-11-17 and 2026-11-18, so the "not verified" note further down (2026-11-16 entry) is outdated.
- **Code:**
  - The webhook decides from a known `event_type`. A body without one still uses the status word. Anything unknown
    is answered 200, changes nothing and is logged as a warning (`ignored_event`); before, an unknown status word
    marked the invoice FAILED.
  - `amount_mismatch` is now logged as an error and `unknown_order` as a warning.
  - The `sumopod webhook processed` line now carries `merchantOrderId`.
  - The client requires `payment_link_url`; the invented `app.sumopod.com/pay/<payment_code>` fallback is gone.
  - `payment.expired` now sets EXPIRED, not FAILED. SumoPod now expires the QR together with our row, so its webhook
    often arrives before the one-minute billing tick.
  - The client now sends `expires_in_hours` (1 for our 60-minute invoices and top-ups). Before, a QR stayed payable
    for 24 hours after our row expired: on 2026-11-20, three `nc-` invoices that had expired on our side were still
    Pending at SumoPod.
- **Docs:**
  - New [runbook-payments.md](runbook-payments.md).
  - [billing-go-live.md](billing-go-live.md): the webhook answers 400, not 401/403. The stale "uncommitted checkout
    fix" line is removed. Fee setting and account note added.
  - `SUMOPOD_CALLBACK_URL` is described as what it is: never sent to SumoPod.
- **Checks (Windows, local `hermes_test`):**
  - Backend `tsc` clean.
  - Unit: 532 pass. The only failures are the 2 known Windows-only `egress-canary` tests. New:
    `test/unit/sumopod-client.test.ts` (4 tests) and 2 tests in `sumopod-webhook.test.ts`.
  - Integration: `sumopod-webhook` (17: 3 new, and the amount-mismatch test now also checks the error log), `billing-api`, `billing-service`, `wallet` (1 new), `billing-tick`,
    `billing-upgrade` and `invoices` pass, 125 tests.
  - Two early runs had 1 to 3 unrelated `billing-api` failures, a different test each time (for example "rejects a
    body over 16 KB"). Later runs passed 3 times alone and once in the full set. This looks like a flaky shared
    database. The wallet-pay entry below confirms that another session was running tests on `hermes_test` at the
    same time.
- **Open:**
  - No admin action marks a hosting invoice paid when its webhook cannot be resent. Resend works, so this is needed
    only when SumoPod has no delivery to resend.
  - `amount_mismatch` reaches only the log, not the operator alerts.
  - On 2026-11-20 the admin MCP showed `nc-f44c…` still `PENDING` after its `expiresAt` (check the billing tick).
  - `nc-0ff9…` (`PAID` 2026-11-17) does not appear in the Nibie Cloud SumoPod account's payments or webhook log
    (unexplained).
  - NibieRouter integration (low-balance alert, per-key limits, usage page, model choice, AI credit from the wallet)
    is a separate plan.

## Wallet part 2: pay hosting from the balance, auto-renew (2026-11-20, branch `claude/wallet-pay`, PR #98, deployed `5bbbc76`, `WALLET_AUTO_RENEW` off)

Owner: "lanjut part 2" and, about the unpaid-order notice on Deploy, "beli arahkan ke dompet".
- **Built:** migration `20261120300000_wallet_pay` (`Payment.method` QRIS|WALLET, `Subscription.autoRenew` default true);
  `POST /payments/:id/pay-with-wallet` (purchase, upgrade, renewal; same subscription lock as the webhook; shared `activate`
  step with the webhook, so invoices and periods are identical); a QRIS payment of an invoice already paid from the wallet goes to
  the wallet (`credited_to_wallet`); auto-renew in the billing tick behind `WALLET_AUTO_RENEW` (default off), once per period;
  `POST /subscriptions/:id/auto-renew`; `GET /wallet` says whether auto-renew is on; invoices show the payment method.
  Dashboard: "Bayar dengan" saldo/QRIS on Deploy (saldo is the default when it covers the price), "Bayar pakai saldo" on the
  unpaid-order notice, the Billing table and a pending upgrade, "Renew from balance" and "Upgrade from balance" on the instance
  Billing tab, and the auto-renew switch there (only when `WALLET_AUTO_RENEW` is on and the plan has a price).
- **Not built:** renewal reminder emails do not mention the balance or auto-renew yet; AI credit (part 3).
- **Checks (Windows, own local DB `hermes_test_wallet`, because another session was running tests on `hermes_test`):** backend
  `tsc`; integration `wallet-pay` (new, 9) plus every billing test file, `admin-api` and `schema`: 13 files, 227 tests pass; unit
  tests pass except the 2 known Windows-only `egress-canary` failures. Dashboard typecheck, lint, tests (203), `next build`. The
  priced flows were not checked in the browser: preview (mock) plans have no price.

## Invoices for every payment (2026-11-20, branch `claude/invoices`, PR #97, deployed `9291fdf`)

Owner: "yaa buatkan invoice nibie". Owner decisions: seller "Nibie Cloud / nibie.app" (no address, no NPWP), numbers sequential per
month, no PPN line.
- **Built:** migration `20261120200000_add_invoices` (`Invoice`, `InvoiceCounter`, CHECK one source, RLS) that also backfills an
  invoice for every payment and top-up already `PAID`, numbered by `paidAt`; the webhook issues one in the transaction that marks a
  hosting payment or top-up paid; customer `GET /invoices`, `GET /invoices/:id` (with the owner's email as "billed to"); Caddy
  forwards `/api/v1/invoices*`. Dashboard: "Invoice" card on Billing and `/billing/invoices/[id]` with "Cetak atau simpan PDF"
  (sidebar and top bar hidden in print, light palette while printing).
- **Not built:** the invoice number or link in the receipt emails; invoices in the admin panel; a PDF file sent by email.
- **Checks (Windows, local Postgres `hermes_test`):** backend `tsc`; integration `invoices` (new, 5), `wallet`, `sumopod-webhook`,
  `billing-service`, `billing-api`, `billing-tick`, `alert-scanner`, `admin-api`, `schema` pass; the backfill SQL re-run on the test
  data gave the same numbers as the webhook; unit tests pass except the 2 known Windows-only `egress-canary` failures. Dashboard
  typecheck, lint, tests (203), `next build`; mock-mode screenshots at desktop, 400px and a printed A4 PDF.

## Wallet top-up saldo, part 1 of 3 (2026-11-20, branch `claude/wallet-topup`, PR #96, deployed `829eb4f`)

**Live since 2026-11-20:** `WALLET_ENABLED=true` on production (owner: "nyalakan wallet"); a real Rp 10.000 QRIS top-up was
credited once through the webhook (`topped_up`) with no backend warnings. The landing terms line is still missing (owner chose to
keep the wallet on).

Owner: "add billing topup saldo for users". Owner decisions: an IDR wallet per tenant (not only AI credit), custom amount
Rp 10.000 to 2.000.000, wallet cap Rp 5.000.000, admin adjust with reason and audit, non-refundable, auto-renew as a toggle
default on (part 2), AI credit rate in the database (part 3). Reference model: SumoPod's own Top Up Billing and Top Up AI
Balance. Plan: [superpowers/plans/2026-11-20-wallet-topup.md](superpowers/plans/2026-11-20-wallet-topup.md).
- **Built (part 1):** migration `20261120100000_add_wallet` (`Wallet`, `WalletEntry`, `WalletTopup`, CHECK, RLS); `WALLET_ENABLED`
  (default `false`); customer `GET /wallet`, `POST /wallet/topups`, `GET /wallet/topups/:id`; the SumoPod webhook credits
  `nw-` top-ups (`topped_up`); receipt email `topup_received`; the billing tick expires top-ups; admin customer detail shows the
  wallet, `POST /admin/customers/:tenantId/wallet/adjust` + MCP `adjust_wallet`; alert `wallet-mismatch:`; Caddy forwards
  `/api/v1/wallet*`. Dashboard: wallet card on Billing (balance, presets + custom amount, history, pending top-ups, polling),
  admin customer page wallet section with adjust dialog. Details: `docs/setup.md`, "Wallet (top-up saldo)".
- **Not built:** paying hosting from the wallet and auto-renew (part 2), buying AI credit with the live NibieRouter balance
  (part 3), a header balance chip, the landing terms line (owner wording).
- **Before `WALLET_ENABLED=true` on production:** apply the migration, verify one real SumoPod payment end to end (the Rp
  25.000 test), add the non-refundable line to the landing terms. Owner to check Bank Indonesia closed-loop e-money rules,
  SumoPod merchant terms for top-ups, and PPN timing.
- **Checks (Windows, local Postgres `hermes_test`):** backend `tsc`; integration `wallet` (new, 15), `alert-scanner`,
  `sumopod-webhook`, `billing-service`, `billing-tick`, `billing-api`, `admin-plan-stock`, `admin-api` pass; unit tests pass
  except the 2 known Windows-only `egress-canary` failures. Dashboard typecheck, lint, tests (203).

## Volume quota raised automatically after an upgrade (2026-11-20, branch `claude/auto-volume-quota`, PR #94, deployed `3952452`)

Owner: "kenapa manual? make it auto update".
- **Backend:** operator route `GET /api/v1/volume-quotas` (bearer `ADMIN_TOKEN`, refused when proxy headers are present, not in the
  Caddy allowlist) lists `{ instanceId, storageMb }` for every instance not `DELETING`/`DELETED`. `applyPlanChange` now logs at info.
- **Host:** `ops/host/hermes-volume-quota.sh` + `.service` + `.timer` (every minute, root). Reads that route over loopback, finds the
  XFS project of `hermes-data-<id>` (`xfs_io lsproj`), and raises `bsoft`/`bhard` to the plan size when the current hard limit is
  smaller; never lowers one. Install steps: `deploy/README.md`. Dry run on the VPS with sample input listed only the 1 GiB volume.
- **Installed on the VPS (owner: "install"):** script at `/usr/local/sbin/hermes-volume-quota`, units in `/etc/systemd/system/`,
  `hermes-volume-quota.timer` enabled. `DRY_RUN=1` against live data: nothing to raise. First run: `Result=success`, empty log.
  **Not verified:** a real raise after a paid upgrade (needs a real payment); check `/var/log/hermes-volume-quota.log` then.
- **Checks:** backend `tsc`; integration `operator-volume-quotas` (new) and `billing-upgrade` pass; `bash -n` on the script.

## Free instance upgrade to a paid plan; Kredit plan 10 GB (2026-11-20, branch `claude/free-upgrade`, PR #93)

Owner: "users bisa upgrade paket dari free plan dengan new payment" and "adjust plan kredit ke storage 10gb".
- **Production database (applied by hand, owner's instruction):** `hosting-kredit` `storageMb` 5120 -> 10240
  (`deploy/sql/2026-11-20-kredit-storage-10gb.sql`). No Kredit instance existed, so no volume was affected.
- **Backend:** `POST /api/v1/subscriptions/upgrade` `{ instanceId, planId }` + `Idempotency-Key` (customer API, same gate and
  rate limit as checkout). Only an instance on a plan without a price; one subscription per instance (`already_subscribed`,
  `not_free`). It creates a `PENDING_PAYMENT` subscription that already points at the instance, and a NEW invoice whose return
  URL is that instance's billing page. Only the plan's stock is checked (no new instance). A second request ends the first
  (`ENDED`, unlinked), so a late payment of the old invoice is `paid_after_end`, never applied. Deleting the instance ends an
  unpaid upgrade too. On the verified payment, `applyPlanChange` runs `router.begin` (the free key is kept; the row is linked
  to the subscription so the plan's one-time credit is granted), sets `planId`, bumps `configRevision`, records `plan.changed`
  and restarts a running instance (new CPU/memory/pids). The billing tick repairs a missed plan change.
- **Volume quota:** Docker keeps the free plan's quota on the volume; since PR #94 the host timer `hermes-volume-quota` raises it
  to the new plan size within about a minute (section above).
- **Capacity:** tenant volumes share a 100 GB XFS image (`/srv/hermes-volumes.img`). Stock 10 x 5 GB (Hosting) + 10 x 10 GB
  (Kredit) = 150 GB of caps; RAM (15 GB host, 1 GB per instance) limits the host to about 12 instances anyway.
- **Dashboard:** the billing page of a free instance lists the priced plans with an "Upgrade to ..." button (SumoPod QRIS),
  shows an open upgrade invoice with "Continue payment" and polls until it is paid. `subscriptionOfInstance` ignores an
  unpaid upgrade; `retryHref` sends any order with an instance to its billing page. A priced instance without a
  subscription (created by an admin) now says "No subscription" instead of "Free beta instance".
- **Landing:** storage per plan (Hosting 5 GB, Kredit 10 GB); intros say "penyimpanan mulai 5 GB".
- **Production switch:** `PAID_CHECKOUT_OPEN=false` also closes upgrades for everyone not invited.
- **Checks:** backend `tsc`; unit 526 pass (2 known Windows `egress-canary` failures); integration billing-upgrade (new, 9),
  billing-service, billing-tick, billing-api, sumopod-webhook, router-provisioner (+1 test) pass; web typecheck, lint, 195
  tests, build; landing typecheck, lint, 67 tests, build. Not run: full integration suite, e2e. An abandoned upgrade (7 days
  unpaid) is ended and unlinked by the billing tick.

## Dashboard shell like NibieRouter, Quickstart and Billing pages (2026-11-19, branch `claude/router-style-shell`, not committed)

Owner asked for the dashboard header to look like router.nibie.app, plus Quickstart and Billing pages, and chose the options below.
- **Shell (`app-shell.tsx`):** sidebar groups "Overview" (Quickstart, Instances, Deploy) and "Account" (Billing, Account settings,
  Support), then Admin when allowed. A sticky top bar holds a breadcrumb (group > page), the language and theme switches and an
  account menu (name/email, Account settings, Support, Sign out). No balance chip: Nibie Cloud has no credit balance. On phones the
  switches move into the navigation sheet. Logo: no ink tile in the dark theme, wordmark in sentence case (`DESIGN.md` updated).
- **`/quickstart`:** three steps checked from real data for the first running instance (`lib/quickstart.ts`, tested): deploy, AI
  provider configured, Telegram configured and verified. The first open step gets the primary button.
- **`/billing`:** every subscription on the account (plan, status, period, latest payment), with Pay for an open invoice,
  Manage (the instance's Billing tab, where renew and cancel stay) or Order again for an expired order.
- **Review fixes:** the latest-payment line is one helper (`paymentText` in `lib/billing.ts`, used by Account and Billing, tested), so
  an unpaid invoice past its expiry reads "expired" and dates follow the language; no Manage link for an ended order; Quickstart waits
  for the provider and Telegram status instead of showing those steps as open; e2e `login.spec.ts` signs out through the account menu.
- **Checks:** web typecheck, lint, 23 test files (197 tests) pass; e2e typecheck; `DESIGN.md` lint clean. Build and headless
  screenshots (mock mode, 1440px dark and light, 400px) were done before the review fixes. Not run: e2e suites, customer mode
  against a real backend.

## No preview data in customer mode (2026-11-19, branch `claude/no-preview-data`, merged as PR #90)

Owner: "pastikan no preview data lagi. we're going live prod". Before this, the customer dashboard still took an instance's plan
from sample metadata when the instance had no subscription (every free instance), so the header, the free-plan NibieRouter notice
and the Runtime tab could name the wrong plan; the Runtime tab also showed a fake image (`hermes-agent:2026.11`), a fake isolation
(`runc`), a "Preview data" tag and a "Backups coming soon" row.
- **Backend:** `InstanceView` (`toView`) now includes `planId`, on the customer and operator APIs. Additive; no migration.
- **Dashboard:** instance header, instance cards, the provider form's free-plan check and the Runtime tab use the billed plan, then
  `instance.planId`. The Runtime tab shows only the plan limits (CPU, memory, storage, processes). `createCustomerApi` no longer
  takes or spreads the mock: `meta` answers null, `regions` `[]`, and access, usage, files, file content and backups reject with
  `501 not_available` (test "never serves sample data for endpoints without a backend"). Monitor, files, console, backups, domain and
  access stay hidden in customer mode.
- **Deploy order:** backend first. A dashboard built from this branch against an older backend cannot name the plan of a free
  instance (no subscription), and its Runtime tab keeps loading.
- **Checks:** backend `tsc`; unit tests 526 pass (2 known Windows `egress-canary` failures); web typecheck, lint, 193 tests, build.
  Not run: integration suite, e2e. The owner confirmed the Worker `nibie-cloud-web` build var `NEXT_PUBLIC_HERMES_API_MODE=customer` (2026-11-19).
- **Next (owner's choice, after launch):** real Monitor (CPU, RAM, disk, traffic samples from Docker, customer endpoint).

## Instance self-management design spec (2026-11-19, branch `claude/self-manage-spec`)

Design only, nothing built: [2026-11-19-instance-self-management-design.md](superpowers/specs/2026-11-19-instance-self-management-design.md).
It covers a web shell (full shell as uid 10000; owner accepted that customers can see their own instance keys), a file manager, a
`SOUL.md`/`config.yaml` editor with history, and dashboard self-recovery for `recovery_exhausted`. Target is the current Node backend
(owner: "ignore go. focus on current codebase"). The three parts ship behind `SELF_MANAGE_CONFIG|FILES|SHELL`, off by default. The
console and file manager pages stay mock until then.

## Duitku removed; SumoPod is the only payment gateway (2026-11-19, branch `claude/remove-duitku`, not committed)

Owner: "remove Duitku payment gateway, we use SumoPod". Production was checked first through the admin MCP: gateway `sumopod`,
`duitku: null`, no open Duitku invoice. Wherever older entries below mention Duitku or `BILLING_GATEWAY`, this entry wins.
- **Backend:** deleted `duitku-client.ts`, the `POST /api/v1/billing/duitku/callback` route, `BILLING_GATEWAY`, `DUITKU_*` and the
  `both` mode. Old env files still start: those variables are now ignored. `DASHBOARD_ORIGIN` is now required whenever SumoPod
  is configured (the Duitku-only check moved over; production has it). The lowest sellable price is SumoPod's `1000` (was
  Duitku's `10000`). Admin `/system` still returns `billingGateway`/`settings.billing.gateway` (`sumopod` or null) and no
  longer `settings.billing.duitku`. No migration: `Payment`/`PaymentEvent` rows from Duitku stay valid.
- **Caddy:** the Duitku callback path is no longer forwarded. **Dashboard:** deploy page says "Bayar lewat QRIS" (SumoPod page),
  Pengaturan drops the Duitku row. **Landing:** the privacy policy lists SumoPod (QRIS) as the payment processor;
  `SITE.legalUpdated` was not changed (owner's call).
- **Tests:** payment tests now drive the SumoPod webhook (`test/helpers/billing-env.ts` `FakeSumoPod`, `webhookBody`); the
  Duitku client unit test and the Duitku sandbox live script were deleted. Checks: backend `tsc`; unit tests 526 pass (2 known
  Windows `egress-canary` failures); billing-service, billing-tick, billing-api, sumopod-webhook and admin-api-keys integration
  98 pass; web typecheck, lint, 193 tests; landing typecheck, lint, 67 tests. Not run: full integration suite, builds, e2e.
- **Open:** the Go port (`server/` on PR #71 and branch `claude/go-port-m1`) still mirrors `DUITKU_*`/`BILLING_GATEWAY` in its
  config parity goldens; regenerate them when that work resumes. The VPS env file may still hold `BILLING_GATEWAY` and empty
  `DUITKU_*` lines: harmless, can be deleted.

## Beta invite email is plain text with Reply-To (2026-11-19, branch `claude/invite-deliverability`, not committed)

The admin beta invite still landed in Gmail spam after the display-name change. NibieRouter sends through the same SumoPod SMTP and
`noreply@nibie.app` and reaches the inbox, so the cause is the mail itself: an unsolicited, generic, branded "Anda diundang" mail.
Changed: `renderBetaInvite` is plain text with no HTML layout (owner: "do not use template"), subject
`Akses beta Nibie Cloud untuk <email>`, says why it came. `Reply-To` is the support contact email from the admin panel when set
(never an admin's own address); without it the copy does not ask for a reply. `MailMessage` gained optional `replyTo`; `html` is
optional. Other emails unchanged. Checked: `pnpm build`, unit tests (547 pass, 2 known Windows `egress-canary` failures),
`test/integration/admin-beta-invites.test.ts` pass. Not verified: whether Gmail now delivers it to the inbox.

## Display name shown in the sidebar (2026-11-19, branch `claude/account-name-fixes`)

Fixes anti-slop audit 006 (N1-N4) on the Account "Nama" card from PR #81. The name (Supabase `user_metadata.full_name`) was
saved but shown nowhere; the navigation rail now shows it above the email when set, email only when empty (one shared
`useDisplayName` hook in `hooks/use-hermes.ts`, so a save updates the rail at once). The card gets loading and error states
(`QueryFallback`), its duplicate visible "Nama" label is now screen-reader only, and "Simpan" appears only once the name has
changed. Checks: web typecheck, lint, 193 tests. Not run in a browser with a signed-in user.

## WhatsApp group link next to the support contacts (2026-11-19, branch `claude/support-group-link`)

Finishes work an earlier session left uncommitted in the main checkout, ported onto `main` after #80 and #82.
`SupportContact.groupUrl` (migration `20261119500000_add_support_group_url`; the abandoned copy used `20261119400000`, which
clashed with the tickets migration). Only `https://chat.whatsapp.com/<code>` is accepted (backend) and rendered (dashboard
`safeGroupUrl`), since it is a link shown to every customer; an empty value clears it, and a body without `groupUrl` keeps the
stored link. Admin Pengaturan has a "Grup WhatsApp" field in the minimal form; Bantuan shows "Komunitas: Gabung grup WhatsApp".
Checks: backend `tsc`, support-contact/support-tickets/admin-api integration 21 pass; web typecheck, lint, 193 tests, build.
The uncommitted copy in the main checkout is superseded and can be discarded.

## Support tickets (2026-11-19, branch `claude/support-tickets`)

Owner's choices: two-way thread, email both ways, fields subject + category + optional instance + message.
- **Backend:** tables `SupportTicket` and `SupportTicketMessage` (RLS on; migration `20261119400000_add_support_tickets`).
  Status OPEN (team's turn), ANSWERED (customer's turn), CLOSED (a new customer message reopens it). Customer routes
  `GET/POST /api/v1/support/tickets`, `GET /support/tickets/:id`, `POST .../messages`, `POST .../close` (tenant-scoped: another
  tenant's ticket answers 404; opening limited to 5 per 10 minutes, replies to 20). Admin routes `GET /api/v1/admin/tickets[?status]`,
  `GET /tickets/:id`, `POST /tickets/:id/messages`, `POST /tickets/:id/close` (each write audited without the message text);
  `openTickets` in `/admin/overview`. Emails (SumoPod SMTP, best effort): new ticket and customer reply to the Kontak bantuan email
  (else the first `ADMIN_EMAILS`), team reply to the customer with a dashboard link. Caddy forwards `/api/v1/support/tickets[/*]`.
- **Dashboard:** "Tiket kamu" on Bantuan, `/support/tickets/new`, `/support/tickets/[id]` (thread, reply, close); admin tab "Tiket"
  (`/admin/tiket`, open tickets first) with detail, reply and "Tandai selesai"; Ringkasan shows "Tiket perlu dibalas". Mock mode
  keeps tickets in memory (starts empty). The contact footer ("Butuh bantuan? WhatsApp ...") was removed on the owner's word.
- **Checks:** backend `tsc`; integration `support-tickets` (4) with support-contact, admin, customer and billing API files: 70 pass;
  unit 544 pass, 2 known Windows-only `egress-canary` failures. Web typecheck, lint, 192 tests, build; mock e2e 30 pass, 1 skipped;
  mock click-through (open, validation, reply, close, list, 390px, no console errors). Not run: real emails, the admin screens in a
  browser (need the real backend and MFA).
- **Go port:** PR #71 needs goose copies of this migration and of `20261119300000_add_support_contact`.

## Admin panel polish (2026-11-19, branch `claude/admin-polish`)

Fixes A1 to A9 of the anti-slop audit 005 (kept outside git in `anti-slop/`): Ringkasan numbers at heading size and five
stats in one row, cards no longer stretched, "Mati" switches drawn dashed and muted; customer search runs on submit (each admin
read writes an audit row); table links underlined; admin tabs in one scrolling row; the admin panel stays Bahasa whatever the
language switch says (`FixedLang` in `lib/i18n.ts`); one set of Indonesian status words for customers and admins (test-enforced);
the sidebar shows only the email. The Kontak bantuan form is minimal (WhatsApp, email, Simpan): the backend's `reason` for
`POST /api/v1/admin/support-contact` is optional now (owner decision); the audit row still records who and the before/after
values. Checks: backend `tsc`, support-contact integration test, web typecheck, lint, 192 tests, build. Not seen in a browser
(the admin panel needs the real backend and MFA).

## Support contacts set from the admin panel (2026-11-19, branch `claude/support-contacts`)

On the owner's word ("fill form on admin settings"; WhatsApp and email on the dashboard, email only on the landing page),
despite the Node feature freeze during the Go port:
- **Backend:** table `SupportContact` (one row, `id` = 1, RLS on; migration `20261119300000_add_support_contact`).
  `POST /api/v1/admin/support-contact` `{whatsapp, email, reason}` (admin, `aal2`, rate limit, audit row with before and after in the
  same transaction; an unchanged save writes nothing). The number is stored as digits with the country code (`+62 812-...` is
  accepted, a leading 0 is refused); an empty value clears a field. `GET /api/v1/public/support-contact` (no auth, `max-age=60`).
  Integration test `test/integration/support-contact.test.ts`.
- **Go port:** PR #71 needs a goose copy of this migration in `server/migrations` (plus `PrismaMigrations` bump, `schema.txt`,
  `sqlc generate`) when it is rebased; `server/` is not on `main` yet.
- **Dashboard:** admin Pengaturan has a "Kontak bantuan" form; the customer Support page and the footer (sign-in screens too)
  read the public endpoint and show WhatsApp (wa.me link) and email, or nothing until set. Telegram and the build variable
  `NEXT_PUBLIC_CONTACT_EMAIL` (added in PR #75) are gone from the dashboard; mock mode shows no contacts.
- **Landing:** email only (build variable `NEXT_PUBLIC_CONTACT_EMAIL` of the landing Worker, live value at the time:
  a Gmail address); Telegram removed from the footer, Kontak and the three legal pages (`legalUpdated` 19 November 2026). With no
  email configured, the links point to `/kontak`.

## Cloudflare Security Insights for nibie.app (2026-11-19, dashboard changes, no code)

Owner exported the Security Insights list (scan of 2026-11-13). Changed in the Cloudflare dashboard on the owner's word:
- Minimum TLS version for the zone raised from 1.0 to 1.2. Checked: `stars.nibie.app` refuses TLS 1.1 and answers on TLS 1.2.
- HSTS was already on (max-age 6 months, includeSubDomains, no preload, set 3 days before). `stars.nibie.app` now sends the header,
  so that finding was stale.
- AI Labyrinth turned on.
- security.txt turned on (Cloudflare Security Settings, no file in the repo): `Contact: mailto:security@nibie.app`, expires
  2027-11-19, languages `id, en`. Served at `https://nibie.app/.well-known/security.txt`. The address reaches the project inbox through
  the Email Routing catch-all. **Renew before 2027-11-19.**

Left as is, on purpose:
- DMARC stays `p=none` (owner's choice) until reports are clean for every sender (Kirim.Email, SumoPod SMTP, Supabase).
- Bot Fight Mode stays off: on the free plan it cannot be skipped per path, so it would challenge the payment webhooks
  (SumoPod, Duitku) and API clients of `stars.nibie.app`.
- Precursor not turned on (not evaluated).
- MFA on the Cloudflare account: owner turned on email and authenticator-app (TOTP) two-factor (both seen active on 2026-11-19).
  No hardware security key.
Seen on the way: Email Routing reports "Email DNS records misconfigured" while still forwarding mail; not investigated.

Supabase captcha is **on** (2026-11-19, rollout step 2 of the free sign-up section below):
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY` was added to the build variables of Worker `nibie-cloud-web` (widget "Nibie Cloud auth"),
  rebuilt as `2ad14c72`. The register page shows the Turnstile widget and gets a token (checked in Chrome).
- The owner rotated the widget secret and switched on "Enable Captcha protection" (Turnstile) in Supabase Attack Protection.
- Checked: `POST /auth/v1/otp` without a token answers `400 captcha_failed`. Code audit: every captcha-protected Supabase call
  (`signUp`, `signInWithPassword`, `resend`) passes `captchaToken` and the widget is replaced after each call; `/verify`, the OAuth
  callback and `updateUser` are not captcha-checked by Supabase. Google sign-in does not go through Turnstile.
- Not yet checked: a real email sign-in. The widget showed 10 solves and 0 siteverify requests, all page-load solves before any
  email sign-in; after one sign-in "Siteverify requests" should be at least 1.
- The owner once saw "The security check could not load" (the widget's error callback). Not reproduced: the live CSP allows
  `challenges.cloudflare.com` for script, frame and connect, and the widget worked in the owner's Chrome earlier. Suspects: a
  hostname other than `cloud.nibie.app`/`localhost` (error 110200) or a browser extension. The error code is not shown yet.
- If the waiting-list backend (`TURNSTILE_SECRET_KEY` on the VPS) uses the same widget, its secret is stale after the rotation;
  the list is closed (`FREE_BETA_SLOTS=0`), so nothing uses it now. Not checked which widget it uses.
- Cloudflare Turnstile warns that the NibieRouter widget (router.nibie.app, SumoRouter, not in this repo) never calls siteverify,
  although SumoRouter has `turnstile_enabled` and a secret set. Not investigated.
- The CSP blocks Cloudflare's auto-injected Web Analytics beacon (`static.cloudflareinsights.com`); harmless.

## Register page tweaks (2026-11-19, branch `claude/register-form-tweaks`, PR #76, not merged)

- The Name field is gone from "Create account"; sign-up sends no `name` metadata (nothing read it).
- The terms checkbox moved to the bottom of the form, above the submit button; the hint under the Google button now says
  "Tick the box below".
- Card subtitles: register "Your personal AI agent, hosted for you.", sign-in "Welcome back.". The line under the card and the
  site description are now "Your own AI agent in the cloud. No server to set up or maintain." (the "24/7" claim is gone).
- The footer keeps main's Telegram link and adds "or email <address>" from `NEXT_PUBLIC_CONTACT_EMAIL` (the variable the
  Support page already uses); empty shows Telegram only. Production needs that variable on Worker `nibie-cloud-web`.
- Checked: web `typecheck`, `lint`, `test` (173 pass), and a headless screenshot of `/dashboard/register` at 420 px.
## Dashboard: unpaid and expired orders on the Instances page (2026-11-19, branch `claude/dashboard-flow-fixes`, not committed)

Fixes F1 to F9 of the anti-slop audit 004 (kept outside git in `anti-slop/`). Orders whose payment link expired no longer
appear under "Awaiting payment": they move to an "Expired orders" list under the instances, with "Deploy again", which opens
Deploy with the order's name and plan filled in (`?name=&plan=`). Deploy warns that a new checkout cancels the payment link
of an unpaid order. After a paid return the alert links to the new instance and the `?payment=` query is dropped. Checks:
web typecheck, lint, 175 tests, build, and a headless click-through in mock mode. The paid and failed returns and the Deploy
warning were not run (they need a real gateway or priced plans). A customer cannot remove an expired order yet: the backend
ends it after 7 days; a remove endpoint would belong in the Go backend.

Same branch, second part (owner request 2026-11-19):
- Language switch ID/EN (`lib/i18n.ts`, `lib/i18n-id.ts`, default Bahasa Indonesia) and theme switch dark/light
  (`lib/prefs.ts`, light palette in DESIGN.md "Light theme", default dark), in the sidebar and on Account; saved per browser
  in localStorage and applied before paint by an inline script in the root layout. Translated so far: sidebar, Instances,
  Deploy, Account, Support, status badges, payment alerts. Still English: the instance detail tabs, the sign-in screens,
  backend error messages and backend status reasons. A test fails on any `t()` text without a translation.
- Support page (`/support`, sidebar "Bantuan"): Telegram from the landing page, email from the new build variable
  `NEXT_PUBLIC_CONTACT_EMAIL` (hidden when empty), links to `/docs` and `/kontak`. The footer links Telegram.
- Account page reworked: email, sign-in method, change/set password (`/set-password`), orders and payments, preferences,
  account deletion through support. Deploy: no "change plans later" claim, price first on plan cards, unset rows hidden.
- Instances: status filter and sort, "Active first" by default (`lib/instance-list.ts`).
Checks: web typecheck, lint, 186 tests, build, `@google/design.md@0.4.0` lint 0 errors 0 warnings, headless click-through
(both themes, both languages, filter, sort, phone width, no console errors).
- Review fixes: a paid or failed renewal return no longer says an instance "is being created" (`isRenewal`, `retryHref`);
  "Change password" uses `/set-password?from=account` and returns to Account; the query cache is cleared when the session
  ends (`AuthGate`), so another account on the same tab never sees cached data; ended orders get no Billing link; the
  language buttons' names contain their visible text; the browser bar colour follows the theme. 188 tests; mock e2e
  (dashboard-mock, dashboard-mock-mobile) 30 passed, 1 skipped as before. Not run: T1 e2e, a real gateway return.

## Customers no longer call the admin API (2026-11-19, branch `claude/no-admin-probe-for-customers`, PR #74, not merged)

- **Why:** the owner saw every customer's browser call `GET /api/v1/admin/me` (403 `forbidden`) from the sidebar's Admin link.
  No data leaked, but it told every customer the admin API exists.
- **Change:** customer `GET /api/v1/me` now also returns `admin` (true only when the caller's own email is on `ADMIN_EMAILS`).
  The dashboard's `AdminLink` calls `/admin/me` only when that flag is true. `AdminGate` on `/admin` pages still asks `/admin/me`
  directly. The admin API's own checks (allowlist, `aal2`) are unchanged; the flag is a hint, not protection.
- **Quiet console:** the dashboard's `[nibie-api] ... failed` line (`apps/web/src/lib/api/live.ts`) is logged in development
  builds only; production users see the error in the UI, not in the browser console.
- **Checks** (Windows): backend `tsc` clean; integration `customer-api` 22 of 22 (one new test); dashboard typecheck, lint, 167 of 167
  (plus one new console test, `customer-api.test.ts` 17 of 17).
- **Deploy order:** a dashboard deployed before the backend hides the Admin link until the backend is live (admins can still open
  `/dashboard/admin` directly).

## Plan stock managed from the admin panel (2026-11-19)

**Branch `claude/plan-stock`, PR #73, not merged:**
- **Why:** the owner asked for stock management per plan ("add management stock paket"). Decisions taken with the owner: a number per
  plan (empty = no limit); used = instances + paid subscriptions waiting for their instance + unexpired invoices (the
  `MAX_TOTAL_INSTANCES` count, per plan); the free plan stays on `FREE_BETA_SLOTS`; the number is changed from the panel.
- **Data:** `Plan.stockLimit Int?` (migration `20261119200000_add_plan_stock_limit`, check `>= 0`). Null: no limit.
- **Backend:** `totalLoad(db, now, planId?)`, `hasStock`, `stockLeft` in `src/modules/instances/capacity.ts`. Checkout refuses a new
  purchase with `409 plan_sold_out` (`PlanSoldOutError`) once the stock is used, under a per-plan advisory lock taken after the tenant
  lock, so two buyers cannot both take the last unit. Renewals and paying customers are never blocked. Customer `GET /plans` marks a
  sold-out priced plan `available: false` for everyone, invited accounts included (the dashboard already shows "Stock 0"). Admin
  `GET /plans` adds `stockUsed` and `stockLeft`; `POST /api/v1/admin/plans/:planId/stock` (`stockLimit` 0..100000 or null, reason)
  writes one audit row (`detail.from`/`to`) per real change, refuses the free plan (`409 free_plan_stock`). MCP tool `set_plan_stock`.
- **Dashboard:** admin Plan page gets a Stok column ("Sisa 3 dari 5", "Habis (3/2)", "Tanpa batas", "Slot beta") and an "Ubah stok"
  dialog with a reason (`src/lib/admin-plans.ts`).
- **Not covered:** an admin creating a paid instance directly through `POST /instances` (testing path) skips the stock. Lowering the
  stock below what is used only stops new purchases.
- **Checks** (Windows, local Docker Postgres `hermes_test`, a heavily loaded machine):
  - Backend `tsc` clean. Unit tests 544 passed, 2 failed (the known Windows-only `egress-canary` tests).
  - Integration: `admin-plan-stock` (new, 5), `billing-service` (2 new: sold out, race for the last unit), `customer-api`,
    `admin-api`, `admin-api-keys`: all pass. `billing-api`: 3 failures on the first run (one deadlock in `resetDb`), 1 different
    failure on a solo run (`replay is 200 and changes nothing`, a fixed 150 ms wait for the email on a machine where one test took
    15-65 s). Both runs failed different tests, and that file never sets a stock, so they look like timing flakes; not re-run on `main`
    to compare.
  - Dashboard: typecheck, lint, 170 of 170 tests (new `test/admin-plans.test.ts`). `next build` not run.

## Payment return page said "Payment not completed" after a successful payment (2026-11-19, branch `claude/payment-return-fix`)

Bug: on `/dashboard/instances?payment=...` the dashboard showed "Payment not completed" right after a PAID purchase (the owner's
instance was created and chat worked end to end), because `evaluateReturn` (`apps/web/src/lib/billing.ts`) returned `failed` when
*any* older abandoned purchase had an EXPIRED invoice. Now it judges only the most recently issued invoice (latest `expiresAt`; the
customer API does not expose the merchant order id in `?payment=`). Older expired purchases still appear under "Awaiting payment"
as expired. Dashboard only, no backend change. Checked: web `test/billing.test.ts` (14 pass, new regression case), `typecheck`,
`lint`. Not checked in a browser. Goes live through Cloudflare Workers Builds once merged to `main`.

## Automatic backend deploy from main (2026-11-19)

On the owner's word ("set auto deployment on main for all services"):
- `.github/workflows/deploy.yml` deploys the backend after `ci` passes on a push to `main`, through a key locked on the VPS to
  `/usr/local/sbin/hermes-auto-deploy` (copy of `ops/host/hermes-auto-deploy.sh`), which runs `deploy.sh origin/main` only when backend
  paths changed. Details and how to stop it: [../deploy/README.md](../deploy/README.md), "Automatic deploy from main".
- Done on the VPS: wrapper installed (root, 755); the key line added to `~ubuntu/.ssh/authorized_keys` (backup
  `authorized_keys.bak-autodeploy-*` next to it). Done on GitHub: secrets `DEPLOY_SSH_KEY`, `DEPLOY_HOST`, `DEPLOY_KNOWN_HOSTS`. The
  private key exists only in the GitHub secret.
- Dashboard, landing and docs already deployed from `main` through Cloudflare Workers Builds; unchanged.
- **First run worked:** merging PR #69 (`329b90f`) ran CI, then deploy run 44376649803: dump, build `329b90f`, migrations, recreate,
  "OK: backend 329b90f is ready (previous tag was b6d0d56)". Full log on the host in `/var/log/hermes-deploy/`. A dry run of the
  wrapper on the host was not done (blocked in that session); this real run was the test.
- **From now on, merging to main deploys the backend**, migrations included, whenever backend paths change.

## Admin Pengaturan page, admin keys and admin MCP (2026-11-19)

**PR #65, merged as `ef22712`, live since the first automatic deploy (`329b90f`, migration `20261119100000_add_admin_api_key` applied):**
- **Checked live:** `/dashboard/admin/pengaturan` in the owner's Chrome shows all four cards with real values and no secret, and the
  key list loads (no keys yet). From outside, `POST /api/v1/admin/mcp` answers 401 with no key and with a wrong key. No key was
  created and no Claude Code client has connected yet.
- **Why:** the owner asked for an admin settings page like NibieRouter's, plus admin keys and an admin MCP server so Claude Code
  can do the panel's work.
- **Pengaturan page** (`/dashboard/admin/pengaturan`): read only. Cards Penagihan, Email, Masuk & beta, AI / NibieRouter from the new
  `settings` object on `GET /api/v1/admin/system`. It shows modes, counts and names (gateway, sandbox/production, sender address,
  default model); never a key, token, password, URL or email list (test-enforced). Changes still go through the server env file.
- **Admin keys** (new table `AdminApiKey`, migration `20261119100000_add_admin_api_key`, RLS on): created on the Pengaturan page by an
  admin at `aal2`, with a name, a reason and an expiry of 30, 90 or 365 days or none. Shown once; only the SHA-256 hash is stored. A
  key stands for its creator at `aal2`, stops working when revoked, expired or when the creator leaves `ADMIN_EMAILS`, and cannot
  list, create or revoke keys (`403 session_required`). Every use is audited with `detail.via = 'key'` and the key prefix.
- **Admin MCP** (`POST /api/v1/admin/mcp`, dependency `@modelcontextprotocol/sdk` 1.32.2): 16 tools, the panel's reads plus
  `add_beta_invite` / `revoke_beta_invite` (reason required). Each tool calls the existing admin route through `inject`, so the same
  auth, validation, rate limit (120/min per admin; one tool call counts twice) and audit apply. Caddy already forwards
  `/api/v1/admin/*`, so no proxy change is needed.
- **Risk to know:** a key skips MFA. Anyone holding it reads every customer's data and can change beta invites. Keep expiries short.
- **Checks** (Windows, local Docker Postgres `hermes_test`):
  - Backend `tsc` clean. Unit tests 537 passed, 2 failed (the known Windows-only `egress-canary` tests).
  - Integration: `admin-api-keys` (new, 6), `admin-api`, `admin-beta-invites`, `admin-auth`, `beta-invites`: all pass.
  - Dashboard: typecheck, lint, 166 of 166 tests, `next build` (route `/admin/pengaturan`). The new test caught "Tanpa batas"
    being sent as 30 days; fixed before this entry.
  - Not done: the page was not opened in a browser, and no real Claude Code client has called the MCP endpoint yet (only the
    JSON-RPC calls in the integration test).

## Beta invite sends an email (2026-11-19, merged as PR #66 `536e9c4`, deployed to the VPS the same day)

Bug: "Tambah undangan" in the admin panel only wrote a `BetaInvite` row; nothing emailed the person, so invited users never
got a message. Now `POST /api/v1/admin/beta-invites` sends `renderBetaInvite` (register link, no admin-typed note or reason)
through the existing mailer after the row and its audit entry are committed, and answers `{ invite, emailSent }`.
A failed send or a missing mailer never undoes the invite (`emailSent: false`); the panel shows a warning toast then.
Needs the SMTP settings on the VPS (`SUMOPOD_SMTP_*`, `MAIL_FROM`); without them nothing is sent. Auth email already lands in
spam on Gmail (see the free beta section), so invitations may too.
Checked: `pnpm build`, `test/integration/admin-beta-invites.test.ts` (8 pass), web `typecheck` and `test/admin-beta.test.ts`.
Not checked: a real send over SumoPod SMTP. Web lint not run.
Follow-up (2026-11-19, not committed, not deployed): the beta invite routes mask PII in every response. `email` and `addedBy` come
back as `h********n@gmail.com`; `fromEnv` is masked too (`maskEmail` in `src/modules/beta/invites.ts`). The `note` is returned as typed. The
database rows, the invitation email and the `AuditLog` detail (`{ email }`) still hold the full address.
Deployed with `ops/host/deploy.sh` on the owner's word ("backend 536e9c4 is ready"; dump taken first, no migration; previous tag
`ec27f10` kept for rollback). After the deploy the public API answered 200 and the startup log showed `mail: true`. No invitation
has been sent to a real inbox yet.

## Email lands in spam (2026-11-19, display-name change not committed, not deployed)

Gmail "Show original" of the beta invite: SPF, DKIM and DMARC all PASS, so authentication is not the cause. Checked in DNS:
SPF `v=spf1 mx include:spf.kirim.email ~all`, DMARC `p=none` (report address is a personal Gmail), sending IP has reverse DNS
(`ip04.s01.kirimemail.com`). Remaining causes are reputation: `nibie.app` is a new sending domain on a shared SumoPod IP.
Changed: `From` now carries the display name "Nibie Cloud" (`MAIL_FROM_NAME` in `src/modules/billing/mailer.ts`). Checked: `pnpm build`, `test/unit/mailer.test.ts`.
Not a code fix, owner to do (SumoPod guide "Keeping Emails Out of Spam"): warm up the domain on `noreply@nibie.app` only, 50 mails on
day 1, 100 on day 2, 500 on day 3, rising for about 30 days; send by hand to colleagues first and have them press "Not spam" / move to Primary;
watch the SumoPod Activity Log. Optional later: DMARC `p=quarantine` once reports are clean, and a `rua` address on the domain.

## Personal data audit and log masking (2026-11-18)

**Branch `claude/pii-log-masking` (worktree `nibie-cloud-pii`, not committed, not deployed).** Read-only audit of every response, log line, outbound
payload and admin page; the result is in [architecture.md](architecture.md), "Personal data".
- **Found:** the request log wrote the full URL and the exact client address. `GET /api/v1/admin/customers?q=<email>` therefore put searched
  customer emails into the container logs. Invite and audit queries returned whole rows with no `select`.
- **Changed:** request log now writes the path without its query string and the address cut to its network (`maskIp` in `src/shared/ip.ts`,
  `serializeRequest` in `src/shared/logger.ts`); no port. `ipv6Groups` is shared with the rate-limit key, whose output is unchanged.
  `INVITE_SELECT` and a named column list in `AuditService.list` keep the same fields as before.
- **Owner decisions:** admin panel stays unmasked (allowlist, `aal2`, read audit); client addresses are truncated in logs.
- **Not changed:** a Telegram user id and any end-user text in tenant container logs; no retention rule for logs or the audit trail.
- **Checks** (Windows, local Docker Postgres `hermes_test`): `pnpm build` clean; `pnpm test:unit` 539 passed, 2 failed (the two known
  `egress-canary` failures on this machine); admin, audit and beta-invite integration files 44 passed. New tests in `test/unit/logger.test.ts`.
  Not run: the rest of the integration suite and a live `pnpm dev` request.

## Free beta is invite-only (2026-11-18)

**Live change, on the owner's word ("go"), 15:24 UTC:**
- `FREE_BETA_SLOTS=0` on the VPS (was 10). The env file was backed up next to itself in `/etc/hermes-cloud/` first, then the backend
  was recreated with `--force-recreate`; it came back healthy, and `GET /api/v1/public/beta-slots` answers `{"total":0,"remaining":0}`.
  `BETA_ALLOWED_EMAILS` is unchanged.
- From now on, only invited accounts can deploy: emails in `BETA_ALLOWED_EMAILS` or with an active invite on the admin page
  "Undangan beta". Anyone else gets `403 provisioning_not_enabled`. This refusal was not tried live.
- The owner turned Supabase "Allow new users to sign up" back on (checked: `/auth/v1/settings` reports `disable_signup: false`).
  Strangers can register, but they cannot deploy.
- The owner removed `NEXT_PUBLIC_FREE_BETA_OPEN` from the landing Worker and retried its build. This was not verified yet: right
  after, `https://cloud.nibie.app/` still showed "Daftar beta gratis".
- The existing free instance was kept on the owner's choice; 7 tenant containers kept running through the recreate.
- Waiting-list invitations stop while the slots are 0.

**Code fix, branch `claude/invited-free-plan-only` (not committed, not deployed):**
- **Problem:** an invited account could `POST /api/v1/instances` with a priced plan and get it without paying. The dashboard never
  does this, because it sends priced plans to checkout, but the API allowed it.
- **Fix:** `customer-routes.ts` now refuses a priced plan on that route (`403 provisioning_not_enabled`, "Paid plans are created through
  checkout") unless the email is in `ADMIN_EMAILS`. An admin still has to be invited to pass the invite gate. Checkout for invited
  accounts is unchanged; production uses SumoPod with `SUMOPOD_ENV=production`, so they pay real money.
- **Test:** new test in `beta-invites.test.ts`: env-invited and table-invited accounts get 403 on a priced plan, an invited admin gets 202.
  It failed before the fix.
- **Checks** (Windows, local Docker Postgres `hermes_test`):
  - `tsc` clean.
  - Unit tests: 535 passed, 2 failed; the 2 are the known Windows-only `egress-canary` shell tests.
  - Integration: `customer-api`, `waitlist`, `admin-api`, `admin-auth`, `instance-commands`, `integration-routes`, `beta-invites`
    and `admin-beta-invites`, 125 of 125.
  - `billing-api` 26 of 26, run alone twice. In a 4-file run, 3 of its callback tests failed on the fixed 150 ms `settle()` wait;
    this is the same flake as the PR #62 entry below.

**Every plan is shown to every user, same branch (owner request):**
- **Before:** `GET /api/v1/plans` hid the plans an account could not take. With 0 slots and `PAID_CHECKOUT_OPEN=false`, a
  non-invited user saw an empty list.
- **Now:** it lists every active plan with a new field `available` (free plan: invited, free slots left, or an open waiting-list
  invitation; priced plans: invited or `PAID_CHECKOUT_OPEN`). `POST /instances` and checkout enforce the same rules as before.
- **Dashboard deploy page:** plans with `available: false` show a "Stock 0" badge and a disabled radio, and the default selection
  skips them. When none is open, an alert asks the person to request beta access on cloud.nibie.app; this replaces the
  waiting-list text.
- A missing `available` (older backend) counts as `true`, so the dashboard and backend can be deployed in either order.
- API reference updated (`apps/docs/.../akun-dan-paket.mdx`).
- **Checks:**
  - Backend `tsc` clean; `customer-api`, `waitlist`, `beta-invites`, `admin-beta-invites` 82 of 82; `billing-api` 26 of 26.
  - `apps/web`: typecheck and lint clean.
  - The deploy page was rendered in mock mode with one plan temporarily out of stock, in headless Chromium at 1280 px and 400 px.
    It showed the badge, the radio was disabled, a click did not select it, and there were no console errors.

## Security hardening after an OWASP Top 10 review (2026-11-18, branch `claude/owasp-hardening`, draft PR)

The full review was given to the owner privately; it is not kept in this public repository. Changes:

- **Billing webhook:** the SumoPod `X-Webhook-Token` is now compared in constant time, and an empty token is refused
  (`billing-service.ts`).
- **Public rate limits:** IPv6 visitors are keyed by their /64 network instead of the full address (`rateLimitKey` in
  `public-routes.ts`).
- **Waiting-list confirmation email:** carries no text typed on the form until the address is confirmed. The invitation email
  still greets by name.
- **Admin audit:** a failed write of an admin read-audit entry is now logged (error class only) instead of silently dropped.
- **Browser headers:** the dashboard (`next.config.ts` `headers()`) and the landing page (`public/_headers`) now send
  `X-Frame-Options: DENY`, `Referrer-Policy`, `nosniff`, `Permissions-Policy` and a Content-Security-Policy (third round).
- **`.mcp.json` is gitignored** (local agent tooling config).
- **Second round, same branch:**
  - **Runtime:** `HERMES_RUNTIME=runsc` is now required when `NODE_ENV=production`; startup fails with `runc`.
    `deploy/backend.env.example` defaults to `runsc` with `HERMES_DNS_RESOLVERS`.
  - **Client address:** Fastify trusts only the loopback proxy (`trustProxy: ['127.0.0.1', '::1']`), so `req.ip` is the real client
    address (the request log has carried only its network since the personal data audit, see the first section). The operator API's proxy-header guard is unchanged.
  - **BYOK provider URL:** a provider `baseUrl` must use the standard https port; any explicit other port is refused.
  - **Waiting-list send caps:** at most 3 confirmation emails per address while its entry lives, and at most 100 per hour
    platform-wide. A failed send is given back. New column `WaitlistEntry.confirmSends`, migration
    `20261118090000_waitlist_confirm_sends`.
  - **Dev bridge:** the dashboard dev bridge never runs in a production build; `HERMES_ALLOW_DEV_BRIDGE` is gone.
- **Third round, same branch:**
  - **SumoPod webhook signatures:** with `SUMOPOD_WEBHOOK_SECRET` (the webhook's Svix "Signing Secret", `whsec_...`) every
    webhook must carry a valid `svix-signature` over its raw body, id and timestamp (5-minute window); the token alone is
    then refused (`src/modules/billing/svix.ts`, checked against Svix's published test vector). Required in production
    when SumoPod is configured. SumoPod documents no payment-status API, so there is no status check; the signature covers
    the status field.
  - **Waiting-list captcha:** with `TURNSTILE_SECRET_KEY` the join needs a Cloudflare Turnstile token, checked with
    siteverify before anything is stored (`400 captcha_failed`, `503 waitlist_unavailable` when Cloudflare cannot be
    reached). Required in production while the list is on. The landing form shows the widget with
    `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (the dashboard sign-up widget).
  - **Admin MFA:** every admin route, reads included, needs `aal2`; an allowlisted admin at `aal1` gets
    `403 mfa_required`. The dashboard's `AdminMfa` screen enrols a TOTP authenticator (QR code plus manual key) on the
    first visit and asks for the code after that (`supabase.auth.mfa`). Also fixed: the admin gate never recognised the
    admin client's 403 (its errors are not `ApiError` instances), so a non-admin got an error state instead of
    "Tidak berwenang".
  - **CSP:** Next.js's "without nonces" policy (pages are prerendered, so no nonce): scripts and frames only from the site
    and Turnstile; `connect-src` only the site, the API, Supabase and Turnstile; `object-src 'none'`, `base-uri`,
    `form-action`, `frame-ancestors 'none'`. Dashboard origins come from the build variables (`apps/web/src/lib/csp.ts`);
    the landing `_headers` names `https://api.cloud.nibie.app` (edit it if `NEXT_PUBLIC_API_URL` changes).
  - **Images:** `node`, `redis` and `caddy` pinned by multi-arch digest (tag kept for reading) in `deploy/Dockerfile` and
    `deploy/compose.prod.yaml`. The backend image still carries devDependencies: it runs `tsx` and the Prisma CLI.
  - **Dependency audit** (`pnpm audit --prod`, 2026-11-18): backend 1 high (`deepmerge-ts` inside the Prisma CLI config
    loader, no user input), web 1 high and 2 moderate (`picomatch`, `glob`, `minimatch` inside OpenNext build tooling), docs 1
    high (`picomatch` in the Fumadocs build); landing and e2e clean. All are build or CLI tooling; fixes need major bumps or
    do not exist yet, so nothing was forced.
- **Deploying this branch:**
  - Run `prisma migrate deploy` before starting the new image.
  - The VPS env must keep `HERMES_RUNTIME=runsc`, as HANDOFF.md records, and must gain `SUMOPOD_WEBHOOK_SECRET` and
    `TURNSTILE_SECRET_KEY`; otherwise the backend refuses to start and `ops/host/deploy.sh` rolls back.
  - Landing build variable `NEXT_PUBLIC_TURNSTILE_SITE_KEY`; the Turnstile widget must list `cloud.nibie.app`.
  - Admins enrol an authenticator on their next visit to the panel; Supabase MFA (TOTP) must be enabled.
- **Owner confirmations (2026-11-18, not checked from this repo):**
  - Production takes payments through SumoPod, so the Duitku callback path is not live.
  - RLS is enabled on the `hermes` tables in Supabase.
- **Not done** (no minimum length for `SUMOPOD_WEBHOOK_TOKEN`): the token is issued by SumoPod and its length is not
  documented here.
- **Still open:** a payment-status check for Duitku before it is ever enabled (SumoPod has no documented status API);
  a CSP without `'unsafe-inline'` (needs nonces and dynamic rendering, or the experimental SRI); the audit findings above.
  The local `.mcp.json` (not in the repo) was switched to a read-only Supabase connection with docs, database and debugging only.
- **Checks:**
  - Backend: `tsc` clean. Unit tests 535 passed, 2 failed; the 2 failures are shell-script tests in
    `egress-canary.test.ts` that do not run on the Windows host used, and are unrelated to this change. Integration tests:
    waitlist, customer-auth, provider-service, sumopod-webhook, customer-api, admin-api, admin-auth, integration-routes and
    billing-api, 179 of 179 passed against local Docker Postgres and Redis, with the new migration applied to `hermes_test`.
  - `apps/web`: typecheck, lint, 151 tests and build pass.
  - `apps/landing`: typecheck, lint, 67 tests and build pass, and `out/_headers` carries the CSP.
  - Browser: the dashboard builds (customer mode, and mock mode with `/instances`, `/deploy`, `/admin`, `/sign-in`) under
    `next start` render in headless Chromium with no console error and no CSP violation. e2e T0 (landing export plus
    the mock dashboard build, CSP headers on the dashboard): 53 passed, 1 skipped. Ports 3100 and 3300 must be free first;
    Playwright reuses a running `next dev` server, which gives misleading failures.
  - Not verified: the headers on the deployed Cloudflare Workers, a real SumoPod signed webhook, a real Turnstile token, and
    the MFA enrolment against the real Supabase project.

## Beta invite list in the database (2026-11-18, branch `claude/beta-invite-list`, on `origin/main` at `6da2ef5` after the OWASP merge, NOT committed, NOT deployed)

Until now the invite list was only the `BETA_ALLOWED_EMAILS` env value, so every invite meant editing the VPS env file and
recreating the backend. The owner can now add and revoke invites from the admin panel (page "Undangan beta"); an invite takes
effect on the next request.

- **What changed:**
  - New table `BetaInvite` (email unique, lowercase; `note`, `addedBy`, `createdAt`, `revokedAt`), migration
    `20261118100000_add_beta_invite` with row level security enabled.
  - New `src/modules/beta/invites.ts`: `isInvited`, `addInvite` (idempotent, clears a revocation), `revokeInvite`, `listInvites`.
  - `src/http/customer-routes.ts`: an account counts as invited if its email is in `BETA_ALLOWED_EMAILS` OR has an active
    `BetaInvite` row. This applies to `GET /plans`, `POST /instances` and the billing gate. The env list works as before, and a
    change takes effect on the next request, with no restart.
  - `src/http/billing-routes.ts`: the gate may be async.
  - `test/helpers/db.ts`: `resetDb` also truncates `BetaInvite`.
  - Admin API (`src/http/admin-routes.ts`), the first routes that change data: `GET /api/v1/admin/beta-invites` (database rows,
    revoked ones included, plus the `BETA_ALLOWED_EMAILS` list read only), `POST /api/v1/admin/beta-invites` (email, optional note,
    required reason of 3 to 500 characters) and `POST /api/v1/admin/beta-invites/:inviteId/revoke` (reason). Like every admin route
    they need `ADMIN_EMAILS` and `aal2`. Each change and its `AuditLog` row (target `beta_invite`, reason, `detail.email`) are written in
    one transaction (`AuditService.record` takes an optional transaction client); revoking an already revoked invite changes and
    records nothing.
  - Dashboard (`apps/web`): page `/admin/beta` ("Undangan beta", in the admin nav) with an add form, the server list, the table and a
    revoke dialog that asks for a reason; client calls in `lib/api/admin.ts`, form rules in `lib/admin-beta.ts`.
- **Not built yet:** removing an address that comes from `BETA_ALLOWED_EMAILS` (host env only), and audit entries for customer actions.
- **Checks run (Windows, local Docker Postgres `hermes_test`):**
  - Backend `tsc` clean; unit tests 535 passed, 2 failed (the two shell-script tests in `egress-canary.test.ts` that fail on this Windows
    host on `main` too).
  - Integration, 88 of 89 on the first run: `beta-invites` (9), `admin-beta-invites` (7), `admin-api`, `admin-auth`, `audit-service`,
    `customer-api`, `billing-api` (1 new). One `billing-api` test ("a suspended instance cannot be started or restarted") failed once while
    the seven files ran together and passed when run alone and in a full re-run of its file (26 of 26); not investigated further.
  - `apps/web`: typecheck and lint clean; `admin-beta` (new), `admin-api` and `admin-gate` tests 25 of 25. The full dashboard test suite and
    `next build` were not run.
  - `prisma migrate diff` from the migrations to `schema.prisma`: no difference. `relrowsecurity` is true on `BetaInvite`.
  - Not verified: the page in a browser, the add and revoke calls against a real Supabase login with MFA.
- **To deploy:** run `prisma migrate deploy` before starting the new image (`ops/host/deploy.sh` does this), then confirm RLS on Supabase
  (`select relrowsecurity from pg_class where relname = 'BetaInvite'`). Not verified: the migration on Supabase.

## Docs refresh for the next handoff (2026-11-18, from `main` at `84a6dbe`, docs only)

- **Agent instructions in one place.** `AGENTS.md` now lists all five packages with their commands, the document precedence,
  the Next.js 16 note, deployment and host-control pointers; `CLAUDE.md` only loads it. The stale "last verified 2026-11-13" test
  counts were removed from `AGENTS.md` (test results belong here). `apps/docs/AGENTS.md` and `apps/landing/AGENTS.md` are the block
  `next dev` writes, committed as generated.
- **Known gaps refreshed** (`architecture.md`): entries 1-5, 7-9, 9a, 9b and 12 now match what this file and HANDOFF.md section 7
  record as verified on the VPS (XFS quota, egress rules, `runsc` with DNS, TLS through Caddy, SumoPod sandbox payment, DB backup and
  restore drill, NibieRouter keys for free instances). Gaps still open for the security audit: no audit trail for customer
  actions, the backend trusts the Supabase `email` claim without enforcing confirmation, one shared operator token, no `runsc` escape
  testing, the egress rate cap is unmeasured.
- **Root `README.md` and `docs/README.md`** describe the five packages and the free-beta status.
- **Not verified:** whether the tenant volume backup timer (PR #39) runs on the VPS (`systemctl list-timers | grep hermes-tenant`).
- **Billing paragraph in `AGENTS.md`** now names SumoPod as the default gateway (`BILLING_GATEWAY`), Duitku optional.
- No code changed, so no tests were run.

## Anti-slop fixes for dashboard, landing and docs (2026-11-18, merged as PRs #57, #58 and #59)

Audit of the three apps in anti-slop mode AFTER; finding numbers are D (dashboard), L (landing), X (docs). One PR per branch.

- **`claude/dashboard-antislop-fixes`** (`apps/web`):
  - "Sign out" on the account page now ends the session (D1).
  - Removed the "Back up before runtime upgrades" checkbox that saved nothing (D2).
  - Region is hidden in customer mode, because it was never sent (D3).
  - A failed instance is told to delete and deploy again (D5).
  - The free plan reads "Free during the beta" (D9, D10).
  - Preview labels and the data-mode chip are hidden in customer mode (D8, D15, D16).
  - Indonesian labels and "-" for empty values in the admin panel (D7, D21).
  - Smaller wording, button-variant and empty-state fixes (D6, D11-D14, D17-D22, D24).
  - Brand logo in the app and sign-in headers, plus favicon and app icons. The asset is recorded in `DESIGN.md`.
  - Not done, waiting for the owner: D4 (backup wording, depends on the VPS backup timers) and D23 ("24/7").
- **`claude/landing-antislop-fixes`** (`apps/landing`):
  - Planned features say "Belum tersedia" (L4).
  - Readable error text (L5).
  - 44 px tap targets (L6).
  - Slot note placement (L11), "Telegram sekarang" (L13).
  - Focus ring on text links (L16) and a phone menu (L17).
  - Focus after submit (L18), no hard-coded slot count (L19).
  - Logo and icons.
  - The rest (L1-L3, L7-L10, L12, L14, L15) waits for owner decisions.
- **`claude/docs-antislop-fixes`** (`apps/docs`):
  - Quickstart, Telegram and AI provider pages rewritten for the free beta.
  - The API reference matches the live endpoints, with new pages for integrations and subscriptions.
  - Feature lists are split into available and planned, and status and error tables are corrected.
  - Onest 600 is loaded; logo and icons added.
  - Waiting for the owner: X3 (prices), X8 (AI usage billing), X17 (backup timers), X19 (free beta lifecycle).
- **Checks:**
  - Dashboard: typecheck, 137 tests.
  - Landing: typecheck, lint, 60 tests.
  - Docs: typecheck, lint, build.
  - Not checked in a browser: the admin panel, the customer dashboard behind sign-in, and the rendered docs.

**Since the previous entry:**
- PR #56 was merged (`9922356`) and deployed to the VPS on 2026-11-18.
- On Supabase production, `hosting` and `hosting-kredit` were raised to 5120 MB. The free plan `beta-starter` is still 1024 MB, pending an owner decision.

## Branch `claude/free-signup-flow`: free beta sign-up flow, tested end to end on localhost (2026-11-17, merged in PR #56 and deployed 2026-11-18)

From `main` at `f8f035f`. Committed as `83fb915`, PR #56; the anti-slop audit fixes follow on the same branch.

- **Dashboard sign-up.**
  - Email registration is confirmed with the code from the email. The field takes exactly the project's length: 6 by default, matching Supabase's "Email OTP length", which the owner changed from 8 to 6 on 2026-11-17. `NEXT_PUBLIC_EMAIL_CODE_LENGTH` overrides it. A wrong or expired code gives one clear message, and "Send a new code" has a 60 s wait.
  - "Continue with Google" uses Supabase OAuth with PKCE and returns through `/dashboard/auth/callback`.
  - A Cloudflare Turnstile widget is included; Supabase does not enforce it yet.
  - The terms box is now first on the register card.
  - The Google "G" is an approved exception in `DESIGN.md`.
- **After deploy.**
  - A deploy still opens the instance overview, so provisioning is visible. Its Health card makes "Connect Telegram" the primary button until a bot is set, and the provider row says "Not set up yet" instead of "Not tested". Telegram is now the first tab of Configuration.
  - The AI provider tab says NibieRouter is being set up and refreshes by itself.
  - The deploy page explains an empty plan list instead of "No payment for this plan".
- **Errors.** An unreachable API now says "Could not reach the API at <host>" instead of "Something went wrong" (`apps/web/src/lib/api/live.ts`).
- **Backend.**
  - `CORS_EXTRA_ORIGINS`: development only, refused in production.
  - New free instances get their NibieRouter key on every 15 s maintenance run (`RouterProvisioner.runNewFree`) instead of waiting up to 5 minutes; failures still retry on the billing tick.
- **Landing.** `NEXT_PUBLIC_DASHBOARD_URL` lets the local landing link to the dashboard on its own port. The price section now says 5 GB storage.
- **Storage 1 GB to 5 GB** (owner decision, 2026-11-17).
  - Why: Hermes sends "Low disk space" to the customer's chat whenever its disk has less than 2 GiB free, so every 1 GB instance got it. The smallest competing plans carry 8 to 10 GB (Agent37 Basic 8 GB, OpenClaw Launch Lite 10 GB; from web search results on 2026-11-17, not checked on their own pages).
  - `deploy/sql/2026-11-17-storage-5gb.sql` raises `hosting` and `hosting-kredit` to 5120 MB. It is **not run**; it runs on Supabase only with the owner's approval.
  - Existing volumes keep their size. The draft host steps to grow them are in `docs/disk-quota-host-notes.md`, not verified.
  - The seeded `config.yaml` now also sets `sessions.auto_prune: true` unless the file already has a value (`src/modules/runtime/hermes-config.ts`). Hermes then never asks the customer, and deletes ended sessions idle for more than 90 days.
- **Checks run.**
  - Dashboard: typecheck, lint, 132 tests.
  - Landing: typecheck, lint, 60 tests, build.
  - Backend:
    - `tsc` clean.
    - Unit tests: 508 passed, 2 failed. Both failures are in `test/unit/egress-canary.test.ts`, which fails the same way on `main` on this Windows workstation.
    - Router provisioner integration tests: 19 passed, on local `hermes_test`.
  - Not run: the other integration tests and the `@google/design.md` lint (no local copy of the CLI).
- **Local end-to-end run** (backend :3400, dashboard :3500, landing :3300; real Supabase Auth of the production project, local Postgres, stub image), steps done by the owner in their own browser:
  - landing counter, then register with an alias and the 8-digit code (before the switch to 6; the 6-digit flow and "Send a new code" were not re-tested);
  - wrong code message;
  - free deploy reaching `ACTIVE` with the counter going from 10 to 9;
  - Google sign-in;
  - NibieRouter attached 28 s after `ACTIVE` with the provider test OK;
  - Telegram test message received;
  - the "Could not reach the API" text with the backend stopped.
- **Outside the repository** (Supabase project `nibie-cloud-sgp`, changed through the owner's browser with their approval):
  - Redirect URL `http://localhost:3500/**` added;
  - "Confirm signup" template shows `{{ .Token }}` above the existing link;
  - Google provider enabled with an OAuth client made in Google Cloud;
  - a Turnstile widget made in Cloudflare for `cloud.nibie.app` and `localhost`.
  - Captcha is **off** in Supabase.
- **Production rollout, in order, each step on the owner's word:**
  1. Merge and deploy the dashboard, landing and backend.
  2. Switch on Supabase captcha with a freshly rotated Turnstile secret.
  3. Test sign-up on `cloud.nibie.app`.
  4. Remove the link from the email template.
  5. Delete the test accounts: the alias accounts in Supabase Auth, and their router users.
- **Local database note.** The local database had no free plan; `free-beta-local` was inserted by hand there only. Production plans are in `deploy/sql/2026-11-17-production-plans.sql`.

## Deployed: waiting list with email confirmation (2026-11-17, VPS image `db46806`)

- **Git.** PRs #53 (docs) and #51 (waiting list with double opt-in) were merged on 2026-11-17 with the owner's approval; `main` at `db46806`.
- **Deploy** (run by the owner on the VPS with `bash /opt/hermes-cloud/ops/host/deploy.sh`; the scripts in `ops/host/` are stored without the
  executable bit, so calling the path directly answers "Permission denied"). Output pasted by the owner: all migrations applied, backend and Caddy
  recreated, "backend db46806 is ready (previous tag was 1584e35, kept on disk for a manual rollback)".
- **Checked from the internet afterwards:** `beta-slots` 200 `{"total":10,"remaining":10}`; `POST /api/v1/public/waitlist/confirm` with a made-up
  token 400 `confirm_link_invalid` (new backend and new Caddy allowlist); `POST /api/v1/public/waitlist` with `{}` 400; operator route 404;
  `https://cloud.nibie.app/daftar-tunggu/konfirmasi` 200 (Cloudflare built the landing from `main`); the public rate limit now counts per visitor.
- **Live waiting-list test** with the owner's address: `POST /api/v1/public/waitlist` answered 200, which for a new address means the confirmation
  email was accepted by SumoPod SMTP. Delivery, the click on the link and the automatic invitation are **not confirmed yet** (owner to check the inbox).
  Once confirmed and invited, that address holds one free slot for 48 hours.
- **Free plan test (owner):** a free instance reached `ACTIVE` in 18 seconds (events pasted by the owner) but had no provider: until now NibieRouter was
  attached only after a payment. Branch `claude/nibierouter-default-free` makes it the default for free instances too (see `setup.md`, "NibieRouter key
  and credit"); not merged or deployed yet.
- **Not checked:** the RLS query on `WaitlistEntry` on Supabase and the backend startup lines for `waiting list` and `nibierouter` (owner steps).

## Latest status (2026-11-17, read from `origin/main` at `1584e35` and the GitHub PR list)

- **Git.** `main` contains PRs #22 to #50 (merged: #49 and #50 at 05:15 UTC). One PR is open: **#51, automatic waiting list**
  (`WaitlistEntry`, `POST /api/v1/public/waitlist`, inviter in the maintenance tick, read-only admin page). Re-checked later on 2026-11-17: its
  branch already holds a merge of `main` at `1584e35` (head `701fc66`); `main` has changed only in `docs/` since, GitHub reports it `MERGEABLE`
  / `CLEAN`, CI 5 passed and 2 skipped. Run locally on Windows against its head: backend `tsc` clean, unit tests 507 passed and 2 failed (both in
  `test/unit/egress-canary.test.ts`, which fails the same way on `main` on this workstation and is untouched by the PR), integration tests on a
  local Postgres `hermes_test` (waitlist 28, api and customer-api 31, admin and billing 101, all passed), landing typecheck, lint, 47 tests and
  build, dashboard typecheck, lint and 116 tests. It is not deployed and needs the owner's approval before merge. It also fixes two things
  seen on production: the public rate limit is keyed on `req.ip`, which is `127.0.0.1` for every visitor because Caddy and the backend both use
  host networking (one shared bucket of 60 a minute), and the landing fetches the counter three times per view.
  Status per PR: [HANDOFF.md](HANDOFF.md), section 6.
- **Free beta (PRs #46 to #50).** The unpriced plan is listed only to invited accounts (`BETA_ALLOWED_EMAILS`) unless `FREE_BETA_SLOTS` is above 0, in
  which case any signed-in user may create one free instance, first come first served; a full beta answers 409 `beta_full`. `GET
  /api/v1/public/beta-slots` returns `{ total, remaining }` for the landing counter. `PAID_CHECKOUT_OPEN=false` hides the priced plans and refuses
  checkout for everyone but invited accounts. `MAX_TOTAL_INSTANCES` (20 on the VPS) caps the whole server. The landing page has a "Daftar beta gratis"
  mode (`NEXT_PUBLIC_FREE_BETA_OPEN`, `NEXT_PUBLIC_API_URL`; rebuild needed).
  **Checked from the internet on 2026-11-17 (later the same day, from a workstation, real command output):** `GET
  https://api.cloud.nibie.app/api/v1/public/beta-slots` answers 200 `{"total":10,"remaining":10}` with `cache-control: public, max-age=15`
  and `access-control-allow-origin: https://cloud.nibie.app` for that origin, so the backend runs #49 with `FREE_BETA_SLOTS=10`.
  `POST /api/v1/public/waitlist` answers 404 (PR #51 is not deployed), operator routes 404, `/api/v1/plans` 401 without a token,
  `/healthz` 200. The landing page `https://cloud.nibie.app/` was rendered in headless Chromium at 1440 and 390 px: badge "Beta gratis ·
  sisa 10 slot", buttons "Daftar beta gratis" linking to `/dashboard/register` (200), line "Sisa 10 dari 10 slot gratis, siapa cepat dia
  dapat.", three 200 responses from `beta-slots`, no console errors, no horizontal overflow; the bundle holds `https://api.cloud.nibie.app`,
  so the Worker was built with `NEXT_PUBLIC_FREE_BETA_OPEN=true` and `NEXT_PUBLIC_API_URL`. **Not checked from outside:**
  `PAID_CHECKOUT_OPEN=false` (the plan list needs a signed-in user), the image tag on the VPS, an actual free sign-up taking a slot.
  Each landing view fetches `beta-slots` three times (one per component using the hook), harmless at 60 requests a minute per address.
  **Supabase Auth "Confirm email" is on** (reported by the owner on 2026-11-17 from the Supabase dashboard; not read by an agent). The free-slot
  path and the waiting list's reserved slot rely on it: both trust the email in the Supabase token.
  Known risks: fake accounts can take free slots; the slot check is not atomic (the total cap bounds it).
- **Billing.** SumoPod is the gateway; a sandbox payment reached `PAID` and an `ACTIVE` instance (above). Production keys were reported installed and
  the webhook reported verified; **the real Rp 25.000 payment test has not been done**, so paid checkout stays closed.
- **Also merged since the entries below were written:** operator alerts in the backend (#35, inactive until configured), deploy script with rollback (#38),
  tenant volume backup to R2 with weekly restore verification (#39), dashboard provider/Telegram/logs wiring (#40, #41, #43), operator script for
  provider and Telegram (#42), usage log and `docs/capacity.md` (#45), abandoned-invoice fix (#37).
- **Owner to-do and open engineering work:** [HANDOFF.md](HANDOFF.md), section 9.

## Automatic waiting list for the free beta (2026-11-17, branch `claude/project-thread-cs6oyk`, on top of PRs #49 and #50)

**Email confirmation added (2026-11-17, owner decision in the review of PR #51: add it before merging).** A new entry is `UNCONFIRMED` and counts for
nothing until the person opens the emailed link (`/daftar-tunggu/konfirmasi#t=<token>`, 24 hours, only the SHA-256 is stored) and clicks
"Konfirmasi", which posts to `POST /api/v1/public/waitlist/confirm`. This closes the review finding that unverified addresses could pin the public
counter at 0 and send invitations to strangers. Without SMTP the form answers `503 waitlist_unavailable`. New migrations
`20261117120000_waitlist_unconfirmed_status` and `20261117120100_waitlist_confirmation` (columns only, RLS unchanged); `prisma migrate diff`
from the migrations to `schema.prisma` reports no difference. Run on a Windows workstation (local Postgres `hermes_test`): backend `tsc`;
`test/integration/waitlist.test.ts` 39 passed (11 new); landing typecheck, lint, 52 tests, build, and the confirmation page and form driven in
headless Chromium at 1440 and 390 px against a fake API (confirm, expired link, link without a token, joining shows "cek emailmu", no horizontal
scroll); dashboard typecheck, lint, 116 tests. **Not verified:** a real confirmation email through SumoPod, Supabase's "Confirm email" setting
(the reserved slot trusts the email in the Supabase token, so that setting must be on).

When the free slots are used, the landing page shows a form (name, email, use case) instead of the access-request email. The backend keeps the
list (`WaitlistEntry`, migration `20261117050000_add_waitlist`, row level security enabled in the migration) and invites the oldest waiting
person by email whenever a slot opens, with a 48 hour window and no manual step. An open invitation reserves its slot, so a visitor cannot take
it. The admin panel has a read-only "Daftar tunggu" page. Details and limits: [setup.md](setup.md#waiting-list-automatic-beta-invitations).

Verified in a cloud sandbox: `tsc`; backend unit tests (509) and the new integration file `test/integration/waitlist.test.ts` (28 tests, local Postgres,
fake runtime and fake mailer) plus `customer-api`, `admin-api`, `billing-api`, `billing-tick` and `schema` integration tests; `apps/web` typecheck, lint and 116
tests; `apps/landing` typecheck, lint, 47 tests and a build checked in a browser against a fake API (form, validation message, success state, no horizontal
scroll at 390 px). **Not verified:** a real invitation email arriving (needs SumoPod SMTP on the VPS), the form against the production API and CORS, and
the migration on Supabase. Before it works in production: merge #49 and #50 and this change, apply the migration (then check RLS, see setup.md), set
`FREE_BETA_SLOTS=10` and the SMTP variables, recreate the backend, and rebuild the Worker with `NEXT_PUBLIC_FREE_BETA_OPEN=true` and `NEXT_PUBLIC_API_URL`.

## Dashboard: Hermes configuration wired to the backend (2026-11-17, branch `claude/project-thread-aeigzy`)

In `customer` mode `apps/web` now calls the real provider, Telegram and logs routes of `src/http/integration-routes.ts`
(`apps/web/src/lib/api/integrations.ts`) instead of the mock; the Configuration page has the Model field, the numeric
Telegram allowlist and a restart notice driven by `restartRequired`. Verified by unit tests with a fake `fetch`
(`test/integrations-api.test.ts`), `typecheck`, `lint`, `pnpm test` and `next build` in a cloud sandbox; **not yet verified
against the production backend or a real Telegram chat** (that is the next step on the instance "nibie testing"). Known limits:
the backend requires the key and the bot token on every save, and the customer API cannot switch back to NibieRouter.

## Go-live status (2026-11-17)

Everything here was checked with real command output or a real page on 2026-11-17; items marked "not done" are open.

- **Sign-up is closed.** The build variable `NEXT_PUBLIC_SIGNUP_OPEN=false` was added to the Worker `nibie-cloud-landing` and the build
  retried (green); the live page now shows "Minta akses beta" and the invite text instead of links to `/dashboard/register`. Reopen it
  only after a real payment has worked end to end (`docs/billing-go-live.md`).
- **Admin dashboard phase A is deployed.** Migration `20261115174608_add_audit_log` applied on Supabase after a fresh dump,
  `ADMIN_EMAILS` set in `/etc/hermes-cloud/backend.env`, backend and Caddy recreated (image tag `affd9d3`), startup log shows the admin API on
  with one admin email. From the internet: `/api/v1/admin/me` and `/overview` answer 401 without a token, operator routes and `/jobs/failed`
  answer 404, a CORS preflight from another origin gets no allow-origin header. **Not verified:** an admin call with a real admin token and
  the `/dashboard/admin` pages; MFA TOTP (only needed for phase B, which is not built).
- **Production plans match the landing.** `deploy/sql/2026-11-17-production-plans.sql` (run once on Supabase): `hosting` Rp 25.000 and
  `hosting-kredit` Rp 50.000 with a one-time US$2 NibieRouter credit (both 1 CPU, 1 GB RAM, 1 GB storage); `beta-starter` (2 GB RAM, 5 GB
  storage, 4 instances still on it) is no longer for sale. The landing and the database now agree.
- **Billing runs in SumoPod sandbox mode on the VPS (since 2026-11-17).** Gateway decision (owner): SumoPod first, Duitku optional. The sandbox
  variables from the owner's local `.env` were copied into `/etc/hermes-cloud/backend.env` (values never printed) with
  `SUMOPOD_ENV=sandbox`, `BILLING_GATEWAY=sumopod`, the callback URL set to the public API host, and the backend recreated: startup log shows
  billing on. From the internet, `POST /api/v1/billing/sumopod/webhook` with a `payment.test` body answers 200 with the right token and 400
  with a wrong or missing one. **Not verified:** a real invoice reaching `PAID` (the SumoPod sandbox cannot simulate payment), the receipt
  email, the NibieRouter credit after a payment. Neither gateway has KYC, so no real payment can happen and sign-up stays closed. The checkout
  fix (return the payment row that has `paymentUrl`) is in PR #34 and not on `main` until merged. Runbook: [billing-go-live.md](billing-go-live.md).
- **Sandbox payment verified end to end on the VPS (2026-11-17, owner's test account, plan `hosting`, Rp 25.000).** After the owner fixed the webhook URL in
  the SumoPod dashboard: the webhook arrived and was processed as `activated`, the payment became `PAID`, the subscription `ACTIVE` (30 days), and the
  instance was created and reached `ACTIVE`. The first attempt failed for two reasons worth keeping: the dashboard still pointed the webhook at an old URL, so no
  delivery reached the VPS and the payment stayed `PENDING`; and a pending invoice (valid 60 minutes) counts against `MAX_INSTANCES_PER_TENANT` (1), so a new
  checkout answers 409 `instance_limit_reached` until the invoice expires (the test invoice was marked `EXPIRED` by hand). **Not verified:** the receipt email
  (no send error in the log, inbox not checked), the `hosting-kredit` plan and its US$2 router credit, any real-money payment (needs KYC). To fix before opening
  sign-up: a customer who abandons checkout is locked out for an hour.
- **Backups.** Daily local `pg_dump` (19:00 UTC, newest 14 kept). New on 2026-11-17: `hermes-db-offsite` (19:30 UTC) copies the newest dump into the
  existing restic repository on Cloudflare R2 (tag `nibie-cloud-db`, same credentials as the older `hermes-r2-backup.sh`, which only covers
  `/opt/hermes`), and `hermes-restore-drill --from-r2` (Sundays 20:00 UTC) restores the newest snapshot into a throwaway Postgres with no network. Proven
  on the VPS on 2026-11-17: first upload OK, drill from R2 OK (3 plans, 2 tenants, 4 instances, 3 users, equal to the live database). **Not done:**
  tenant volume backups, a disaster-recovery rehearsal on a second server.
- **Host watchdog and `/readyz` are deployed (2026-11-17, image `2ab6462`), alerts are not live yet.** `GET /readyz` (loopback only; the public
  proxy answers 404) checks the database, Redis and Docker and answers only `ok` or the names that failed. `hermes-watchdog` (systemd timer, every
  minute) checks `/readyz`, the three core containers, disk, the freshness of the local dump, the public API and the TLS certificate age; it
  restarts only the backend container, after 3 failed checks in a row and at most 3 times an hour. Tested with a fake `docker` (alert at the third
  failure, one restart call, recovery message). It sends Telegram messages once `OPS_TELEGRAM_BOT_TOKEN` and `OPS_TELEGRAM_CHAT_ID` are set in
  `/etc/hermes-cloud/ops.env`; until then it only writes to the journal. **Not done from the autopilot plan:** the `OperatorAlert` table and emit
  points inside the backend (recovery exhausted, stalled provisioning, failed jobs), a daily summary with payment counts, customer emails on
  incidents. The branch `claude/project-thread-uym76i` named in earlier notes never reached GitHub, so this is a smaller rewrite, not that code.
  Incident during the test: a first test run used `sudo`, which ignored the fake `docker`, and restarted the real backend once (healthy again in
  seconds, no customer traffic then).
- **Owner to-do:** VPS auto-renew (the plan ends 2026-12-11), Telegram alert bot, SPF/DKIM/DMARC for the SumoPod sender, KYC at the chosen
  gateway, read the three legal drafts, test the admin pages.

- **Autopilot phase 1, backend alerts (2026-11-16, branch `claude/project-thread-uym76i`, NOT deployed).** The part PR #33 lists as "not done": the table
  `OperatorAlert` (migration `20261116230000_add_operator_alert`; enable row level security on it like the other `hermes` tables) and `src/modules/ops`:
  `Alerter` (dedupe per condition, repeat after 1 h critical / 6 h warning, immediate escalation, one recovery message, storm limit of 20 messages per
  10 minutes, token-like text removed), `createTelegramSink` through `safeFetch`, and `AlertScanner`, which runs inside the locked maintenance tick
  (at most once a minute) and raises alerts from state the platform already records: instance `DEGRADED` or `recovery_exhausted` after 10 minutes,
  `FAILED` (critical when the customer already pays), a verified payment without an instance after 15 minutes, router provisioning or credit grant
  stuck from 5 attempts, full tenant disk, exhausted queue jobs, plus a daily summary from 09:00 WIB. New optional env names
  `OPS_TELEGRAM_BOT_TOKEN` and `OPS_TELEGRAM_CHAT_ID` (together or neither; `deploy/backend.env.example`). The host watchdog and `/readyz` of PR #33 are
  untouched. Plan: [superpowers/plans/2026-11-15-operasi-autopilot-tanpa-admin.md](superpowers/plans/2026-11-15-operasi-autopilot-tanpa-admin.md).
  **Verified in a cloud sandbox:** `tsc`, unit tests (alerter, Telegram sink, config), the scanner against Postgres 16. **Not verified:** delivery to a real
  Telegram chat, a run on the VPS or against the production database volume. Not built: customer emails on incidents, plan phases 2-6.

## Where things stand

- **Git.** `main` was at `729f938` (merge of PR #32) when this was updated on 2026-11-17; PR #33 (`claude/prod-readiness`) carries the go-live
  changes below and is the checkout the VPS currently runs (`affd9d3` plus docs and ops scripts that are not deployed). `origin` is
  `https://github.com/habiibullahm/nibie-cloud` (public). Older notes saying `main` is at `6e5d644` are historical.
- **Milestone 1 (runtime foundation)** is complete: `src/` modules, Prisma migrations, `compose.yaml`,
  Vitest suite.
- **Milestone 2.2 (runtime security acceptance)** is partly done. The hardening baseline and the
  per-instance API key, runtime selection and strict readiness are wired into the provisioning and
  recovery path (`aa9e2c8`). Evidence lives in
  [milestone-2-runtime-security.md](milestone-2-runtime-security.md), a reconstruction that is
  **incomplete**: WS1-WS3 contents and the WS4b benchmark numbers are not recoverable, and gVisor
  was not re-run.
- **Design.** Root `DESIGN.md` (generated through https://design.dev/ai/design-md-generator, validated
  with `@google/design.md@0.4.0`) was revised in `7afcbce` together with `design-preview.html`.
- **Dashboard.** `apps/web` exists (`6e5d644`; plan:
  [superpowers/plans/2026-11-12-frontend-dashboard.md](superpowers/plans/2026-11-12-frontend-dashboard.md)).
  It is a preview: mock data by default, instance endpoints through a dev bridge in `live` mode,
  billing is a UI shell; sign-in, `/auth/confirm` (email links), `/set-password` and an auth gate are wired to Supabase Auth when `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are set (PR #17, merged; verified with a real invite link on 2026-11-14: link, set password, login). The dashboard uses `basePath` `/dashboard` and runs as the Cloudflare Worker `nibie-cloud-web` (OpenNext adapter, Workers Builds from `main`, route `cloud.nibie.app/dashboard*`, PR #18, live since 2026-11-14). `NEXT_PUBLIC_HERMES_API_MODE=customer` (branch `feat/web-customer-api`, PR open) makes the browser call the customer API with the user's Supabase token (instances, `/me`, `/plans` real; rest preview); it is not enabled on the Worker until the backend side (`SUPABASE_URL`, `DASHBOARD_ORIGIN`, `BETA_ALLOWED_EMAILS`, plan rows) is confirmed on the VPS. See [../apps/web/README.md](../apps/web/README.md).
  Branch `fix/web-antislop-review` (PR #2) applies an antislop review: audit and report in
  `apps/web/anti-slop/`, 45 dashboard tests. It also gives outline and secondary buttons
  `border-strong` edges (approved by Nash, recorded in `DESIGN.md`).

- **Billing screens and NibieRouter credit (merged in PRs #24 and #25, 2026-11-15; backend deployed to the VPS with
  billing and the router OFF).** Plan:
  [superpowers/plans/2026-11-15-dashboard-billing-checkout.md](superpowers/plans/2026-11-15-dashboard-billing-checkout.md).
  Part A (`apps/web`): in `customer` mode the dashboard uses the milestone D billing endpoints (checkout then Duitku payment
  page, "Awaiting payment" cards, return-from-payment banner, renew, cancel renewal, grace/suspended banner, Start hidden
  while suspended); mock mode keeps sample subscriptions. Plan cards show `includedCreditUsd`. Verified in mock mode and with
  fake `fetch` only (83 tests); the Worker is not switched to `customer` mode for billing yet.
  Part B (backend, milestone E): `src/modules/nibierouter` creates one NibieRouter user per tenant, one key per instance
  (attached as the `NIBIEROUTER` provider, instance restarted) and a one-time credit (`Plan.includedCreditNano`, exactly once
  through `CreditGrant`) after the first payment; retried by the billing tick; off unless `NIBIEROUTER_ADMIN_KEY` and
  `NIBIEROUTER_DEFAULT_MODEL` (`nibierouter-free`) are set. Migrations `20261114135034_add_billing` and
  `20261115010000_add_nibierouter_credit` are applied on the VPS (database dumped first).
  **Verified on the real router (from the VPS, 2026-11-15):** create user, create key for a user, list keys, credit grant and
  the balance-history entry (the note is in `reference`). **Not verified:** the whole path after a real Duitku payment, a
  sandbox payment at all, the emails, Caddy routes (the VPS Caddy still serves the old Caddyfile, so the public billing routes
  and the Duitku callback answer 404 until it is recreated). The admin key used on the VPS has no IP restriction because the
  router's proxy does not yet pass the real client address in `X-Real-IP`; tighten it once it does. The Hosting + Kredit AI
  plan stays off sale until a paid flow works. Setup and operator steps: `docs/setup.md`, "NibieRouter key and credit";
  gaps: `docs/architecture.md` 9b.

- **Admin dashboard, phase A (read-only), branch `claude/project-thread-tirdms`, PR [#31](https://github.com/habiibullahm/nibie-cloud/pull/31), CI green (backend, docs, landing, t0, web).** Plan:
  `hermes-cloud/plans/2026-11-15-admin-dashboard-nibie-cloud.md` (owner decisions of 2026-11-15: panel at
  `/dashboard/admin` inside `apps/web`, MFA TOTP for every data-changing action, Indonesian UI, start with
  phase A). Backend: `src/http/admin-routes.ts` + `src/modules/admin/audit-service.ts`, a third Fastify
  plugin under `/api/v1/admin`, registered only when `SUPABASE_URL` is set. It verifies the same Supabase
  tokens as the customer API, then requires the email to be in the new `ADMIN_EMAILS` config (empty =
  nobody, fail closed); reads answer at `aal1`, mutations (phase B) will require `aal2`. Every route sends
  `cache-control: no-store`, the surface is rate-limited, and each request is written to the new `AuditLog`
  table (migration `20261115174608_add_audit_log`). Read routes: `me`, `overview`, `customers?q=`,
  `customers/:tenantId`, `instances?status=`, `instances/:id` (+`events`), `subscriptions`, `payments`,
  `plans`, `nodes`, `jobs/failed` (503 `queue_unavailable` without Redis), `audit`, `system`. Cursor
  pagination; the admin module never imports `secrets/secret-store` and never selects ciphertext or
  wrapped-key columns (test-enforced). Frontend: `apps/web/src/app/(app)/admin/*` (Ringkasan, Pelanggan
  +detail, Instance +detail, Langganan & pembayaran, Plan, Node, Job gagal, Audit), Indonesian, behind an
  `AdminGate` that asks `/admin/me` and shows "Tidak berwenang" for anyone else. The panel has **no mock
  data**: in `mock`/`live` mode every page renders "Panel admin butuh backend". Verified 2026-11-16 in the
  cloud sandbox: backend 26 integration + 32 unit admin tests pass (real Postgres on 5433, Redis on 6380);
  `apps/web` typecheck and lint clean, 97 tests pass, `next build` green with 8 admin routes; Playwright T0
  53 passed / 1 skipped, including 10 new admin specs (every admin route refuses to draw sample data, the
  sidebar link is hidden for a non-admin, no serious a11y violations). **Not verified:** against a real
  Supabase project or its JWKS, the real `ADMIN_EMAILS` on the VPS, Caddy for `/api/v1/admin/*`, any MFA
  TOTP flow (phase B), any deployment. Waiting on the owner: **A6** (Caddy allowlist, `ADMIN_EMAILS` in
  `/etc/hermes-cloud/backend.env`, migration, deploy) and **A7** (enable MFA TOTP in Supabase and enrol an
  authenticator). The billing/duitku type errors and the 33 `BILLING_GATEWAY` config failures in the shared
  working tree come from the SumoPod thread's uncommitted changes, not from this work.

- **Landing page (`apps/landing`, merged in PR #21, live on `cloud.nibie.app` since 2026-11-14).** Public
  site for `cloud.nibie.app` (root), needed for the Duitku KYC review: home, `/harga`, `/kontak`, Syarat Layanan,
  Kebijakan Refund, Kebijakan Privasi and a 404, in Indonesian. Standalone package (own `package.json`, lockfile),
  Next.js 16 static export, shadcn/ui and the `DESIGN.md` tokens, hairline-grid hero, light CSS-only motion.
  Deployed as the Worker `nibie-cloud-landing` (static assets only, `wrangler.jsonc`) on route `cloud.nibie.app/*`;
  `/dashboard*` and `/docs*` stay on their own Workers because their routes are more specific. The product name
  stays "Hermes Cloud", published by Nibie (`nibie.app`). Owner decisions of 2026-11-14 shown on the page: one
  template (Hermes Agent, 1 CPU, 1 GB RAM, 1 GB storage, Jakarta), two plans: Hosting Rp 50.000 (beta Rp 25.000) and
  Hosting + Kredit AI Rp 75.000 (beta Rp 50.000, with a one-time NibieRouter credit of US$2), beta prices for the
  first 100 beta users only; refund: full within 7 days of the first payment if the instance is unused, no refund
  otherwise, none for NibieRouter usage. The public contact email is **not in the repository**: it is the build
  variable `NEXT_PUBLIC_CONTACT_EMAIL` (Telegram is the fallback). `DESIGN.md` gained the marketing type tokens
  `display`, `h2` and `lead` (landing only; `@google/design.md lint`: 0 errors, 0 warnings). Verified in a cloud
  sandbox: `pnpm typecheck`, `pnpm lint`, 13 tests, `pnpm build`, the exported site served by `wrangler dev`
  (all routes 200, unknown path 404), Playwright at 1440 and 390 px (no horizontal overflow, no console errors).
  **Deployed 2026-11-14 (20:5x UTC):** the Worker `nibie-cloud-landing` was created in the Cloudflare dashboard
  (Workers Builds from `habiibullahm/nibie-cloud`, branch `main`, root directory `apps/landing`, build
  `pnpm install --frozen-lockfile && pnpm build`, deploy `npx wrangler deploy`, preview builds off, build variable
  `NEXT_PUBLIC_CONTACT_EMAIL`), the route `cloud.nibie.app/*` (zone `nibie.app`) was added, and the build was green.
  Checked in a real browser against https://cloud.nibie.app: `/`, `/harga`, `/kontak`, `/syarat-layanan`,
  `/kebijakan-refund`, `/kebijakan-privasi`, `/robots.txt`, `/sitemap.xml` answer 200, an unknown path answers 404,
  `/dashboard/sign-in` still answers 200 from the dashboard Worker, and the contact page links the public email.
  The docs site is live since 2026-11-15 (Worker `nibie-cloud-docs`, route `cloud.nibie.app/docs*`, so the
  "Dokumentasi" links work; `/docs/`, `/docs/quickstart`, assets and `/docs/api/search` answer 200, an unknown docs path
  answers 404). **Still open:** no real phone was used. The legal pages are drafts for
  the owner to read before publishing. The docs page "Paket dan penagihan" still says prices are not set, and
  the backend has no price data for these plans (`Plan.monthlyPriceIdr` is null); the US$2 credit needs a
  NibieRouter and backend integration that does not exist yet. See [../apps/landing/README.md](../apps/landing/README.md).
- **Self-service sign-up open on the landing page (2026-11-15, owner decision "asumsikan bisa bayar, KYC diproses, langsung rilis").**
  The main buttons ("Daftar dan pilih paket", "Pilih ...") now link to `/dashboard/register` by default; the build variable
  `NEXT_PUBLIC_SIGNUP_OPEN=false` brings back the email/Telegram invite (`apps/landing/README.md`). The dashboard register page links
  the real Terms, Privacy and Refund pages; the docs intro no longer says "private beta" or "price not set". Verified in a cloud
  sandbox: landing typecheck, lint, 23 tests and build (4 register links on `/`, no mailto), dashboard typecheck, docs typecheck and
  lint. **Not verified, owner steps:** billing is still OFF on the VPS (Duitku env, plan prices by SQL, dashboard `customer` mode;
  runbook: project file `billing/panduan-pilih-hosting-production.md`), so a visitor can register but cannot pay until those are done.
- **Rename to Nibie Cloud (2026-11-15, owner decision; uncommitted).** The product name is now "Nibie Cloud" (it was "Hermes
  Cloud"; the owner reversed the 2026-11-14 decision). Changed: landing (`SITE.name`, copy, legal pages), dashboard strings and
  metadata, billing emails (`Nibie Cloud` instead of `NibieCloud`), the Telegram test message, `DESIGN.md` (lint: 0 errors, 0 warnings),
  READMEs, the deploy file headers. Not changed on purpose: package names (`@hermes-cloud/*`, `hermes-cloud`), the repository,
  Docker and compose names, historical docs (`prd.md`, `architecture.md`, handoffs), and "Hermes" as the name of the hosted agent.
  Verified in the sandbox: backend `tsc`, email and Duitku unit tests, landing typecheck, lint, 13 tests and build (no
  "Hermes Cloud" left in the export), dashboard typecheck, lint and 62 tests. The live site changes only after a merge to `main`.
- **Browser end-to-end tests (`e2e/`, 2026-11-15, Nash approved the plan and its recommendations; branch `claude/project-thread-r1cipl`).**
  Plan: [superpowers/plans/2026-11-15-browser-automation-testing.md](superpowers/plans/2026-11-15-browser-automation-testing.md).
  Standalone Playwright package with three tiers: T0 (landing export and dashboard on mock data, no secrets), T1 (customer-mode
  dashboard + real backend + stub containers + Supabase Auth; 2026-11-15 owner decision: use the existing project `nibie-cloud-sgp` with three
  hand-made confirmed accounts and no service-role key anywhere, instead of a new test project) and T2 (read-only production smoke test).
  Workflows: `.github/workflows/e2e.yml` (T0 on pull requests that touch `apps/web`, `apps/landing` or `e2e`; T1 on push to `main`,
  nightly and manual, skipped with a notice until the secrets `E2E_SUPABASE_URL`, `E2E_SUPABASE_PUBLISHABLE_KEY` and `E2E_USER_PASSWORD` exist; T2 nightly and manual) and `ci.yml`
  (type-check, lint and unit tests of all four packages; the repository had no CI before). **Verified in a cloud sandbox:** T0
  all green in Chromium, `e2e` type-check, the database and seed steps of `stack:prep` against a local Postgres 16, backend
  `tsc` and 462 unit tests, dashboard 83 tests, landing 13 tests. **Not verified:** all of T1 (needs the Supabase test project
  and a Docker daemon), T2, and the GitHub Actions runs themselves. Not built: Duitku callback/suspension tests (P1 #11, #12) and
  provider/Telegram tests (#13). T0 found three product issues, recorded as known findings in the specs: landing `<dl>` with a
  `role="img"` child, the sign-in "Create an account" link distinguished by color alone (2.31:1), and focus not returning to
  the trigger after a Stop/Restart dialog closes. Commands and setup: [../e2e/README.md](../e2e/README.md).
- **Planned next (not built):** dashboard billing and checkout plus NibieRouter credit and key provisioning, see
  [superpowers/plans/2026-11-15-dashboard-billing-checkout.md](superpowers/plans/2026-11-15-dashboard-billing-checkout.md).
- **Multi-platform note (2026-11-14, owner request).** Hermes runs one gateway for many messaging platforms; the
  official Nous docs (https://hermes-agent.nousresearch.com/docs/user-guide/messaging/) list Telegram, Discord, Slack,
  Google Chat, WhatsApp, Signal, SMS, Email, Mattermost, Matrix, Microsoft Teams, LINE, IRC and more ("20+"), each with
  its own credentials and a deny-by-default allowlist. Hermes is MIT-licensed (LICENSE read; no trademark or
  hosted-service terms were found, but the README and per-platform pages were not verified). `docs/prd.md` section 9 now
  separates upstream capability (9.1) from what Hermes Cloud builds (9.2: only Telegram is wired; other platforms need
  credential, egress, inbound-traffic and allowlist specs first) and adds open decision 13. The docs site intro and
  Telegram page and the landing page say "Telegram now, other platforms later" without naming dates.
- **Backend milestone A (customer API).** On branch `claude/project-thread-b5f2bk`, rebased onto the egress controls merge
  (`a8d86fd`): Supabase token verification (`src/modules/auth`), `User` and `TenantMember`
  models with a new migration, a customer API next to the operator API (`src/http/customer-*.ts`),
  CORS, rate limits, a beta provisioning gate and a per-tenant instance cap. Spec:
  [superpowers/specs/2026-11-12-backend-design.md](superpowers/specs/2026-11-12-backend-design.md);
  plan: [superpowers/plans/2026-11-12-backend-milestone-a-auth-customer-api.md](superpowers/plans/2026-11-12-backend-milestone-a-auth-customer-api.md).
  Milestone D (Duitku POP billing) was designed in the spec first and is described further below.
- **Backend milestone B (jobs), on branch `claude/milestone-b-jobs-plan`, not committed.** Redis + BullMQ:
  create/start/stop/restart/delete run as jobs when `REDIS_URL` is set (required in production), the API
  answers `202` with a `jobId`, transient errors retry 4 times with backoff, exhausted jobs are listed and
  retried by the operator (`/api/v1/jobs/failed`), and the reconciler plus a `PENDING` sweeper run as a
  scheduled job under a Redis lock. Without `REDIS_URL` everything runs inline as before. Plan:
  [superpowers/plans/2026-11-13-backend-milestone-b-jobs.md](superpowers/plans/2026-11-13-backend-milestone-b-jobs.md);
  how it works and its known gaps: [architecture.md](architecture.md), [setup.md](setup.md#job-queue-redis-and-bullmq).
  Redis for the beta is decided: same VPS, Docker Compose, loopback with a password.
- **Backend milestone C (secrets, providers, Telegram), on branch `claude/project-thread-b5f2bk`, not committed.**
  A customer attaches an AI provider (own key, or NibieRouter attached by the operator) and a Telegram bot to
  an instance. Credentials are envelope-encrypted (`SECRETS_KEK` from the environment, versioned, rotated by
  `POST /api/v1/secrets/rewrap`), never returned, logged or put in Redis payloads, and reach the container as
  env vars plus a seeded `model:` block in `config.yaml`; a change recreates the container at the next
  start/restart (volume kept). Control-plane calls to Telegram and to provider URLs go through an SSRF-safe
  fetch. Customers read redacted logs (`GET /instances/:id/logs`). Secrets are purged after the runtime is
  removed on delete. Plan: [superpowers/plans/2026-11-13-backend-milestone-c-secrets-providers-telegram.md](superpowers/plans/2026-11-13-backend-milestone-c-secrets-providers-telegram.md);
  decision and evidence: [adr/0003-hermes-config-delivery.md](adr/0003-hermes-config-delivery.md); how to run it
  and rotate the key: [setup.md](setup.md#secrets-provider-keys-and-telegram). Not built: AI usage metering,
  per-tenant NibieRouter key minting, a secrets manager (KEK stays an env var for the beta, backup in the
  password manager). Milestone D (Duitku POP billing) is below.
- **Backend milestone D (Duitku POP billing and billing emails), on branch `claude/project-thread-bprg8j`, not committed.**
  Customers buy a 30-day subscription per instance through Duitku POP (virtual account and QRIS are chosen on Duitku's
  hosted page): `POST /subscriptions/checkout` returns a payment URL, a signature-verified, idempotent callback
  (`POST /api/v1/billing/duitku/callback`) activates or renews, and the instance is created only after the first
  verified payment. A billing tick walks the PRD 10 lifecycle (reminders 7/3/1 days before the end, 3 days of grace,
  suspension with the instance stopped and its volume kept, 30 days of retention, deletion) and sends Indonesian emails
  over SumoPod SMTP. `Plan.monthlyPriceIdr` is nullable (`null`: not for sale); `scripts/seed-sandbox-plans.ts` sets a
  sandbox test price. The `BETA_ALLOWED_EMAILS` free path is unchanged. Plan:
  [superpowers/plans/2026-11-14-backend-milestone-d-duitku-billing.md](superpowers/plans/2026-11-14-backend-milestone-d-duitku-billing.md);
  how to run it: [setup.md](setup.md#billing-sumopod); design and gaps: [architecture.md](architecture.md) ("Billing", gap 9a).
  **Verified:** `tsc` clean; unit tests (Duitku signature vectors, lifecycle rules, templates, mailer, config) and
  integration tests against a real Postgres with a fake Duitku, fake mailer, fake runtime and an injected clock
  (service, HTTP callback, tick). **Not verified:** a real sandbox invoice and callback (Task 0 of the plan: needs the
  owner's sandbox credentials on a machine that can reach Duitku), real SumoPod delivery, the Docker-based integration
  tests (no daemon in the sandbox that built this), and deployment. Not built: callback IP allowlist, plan upgrade or
  proration, refunds, a billing screen in `apps/web`, production go-live (the Duitku merchant is still being verified).
- **SumoPod Managed Payment fixes, verified 2026-11-16 against the real sandbox.** Three defects found while testing an
  actual check-out, all fixed in `src/modules/billing`: (1) `sumopod-client.ts` never sent a return URL, so SumoPod fell
  back to the project's dashboard Redirect URLs and the payer landed on the production site after paying a sandbox
  invoice — it now sends `success_return_url`/`cancel_return_url` from `InvoiceRequest.returnUrl`; (2)
  `handleSumoPodWebhook` read `order_id`/`status` from the top level, but SumoPod sends a svix-style envelope
  `{ event_type, data: { … } }` — every real `payment.completed` answered 400. It now reads `data`, still accepts a flat
  body, and acknowledges `payment.test` with 200; (3) the handler passed SumoPod's word `status` straight through as
  Duitku's `resultCode`, and `applyInTransaction` treats only `'00'` as paid — a genuine SumoPod payment would have been
  written `FAILED`. Paid word statuses are now normalized to `'00'`. **Verified:** `tsc` clean; 479 unit tests pass,
  including new `test/unit/sumopod-webhook.test.ts` (5 tests); SumoPod's own "Save & Test" delivers to a real local
  backend and gets 200 (`outcome: ignored_failure`). **Not verified:** a real invoice reaching `PAID` through SumoPod —
  its sandbox has no simulate-payment control, so activation, `ensureInstance`, the receipt email and the redirect all
  remain untested end to end. The webhook URL is configured in the SumoPod dashboard only;
  `SUMOPOD_CALLBACK_URL` in `.env` is dead code that `sumopod-client.ts` never reads.
- **Owner decisions recorded on 2026-11-12:** Supabase Auth and Supabase managed Postgres (schema
  `hermes`), Duitku POP, Resend (sender on a verified domain), Cloudflare for DNS and the dashboard,
  R2 for backups, dashboard at `cloud.nibie.app/dashboard`, API at `api.cloud.nibie.app`, NibieRouter
  is a SumoRouter instance at `https://router.nibie.app/v1`. Open items are in section 9 of the spec.
- **Owner decision on 2026-11-14: email goes through SumoPod SMTP (`smtp.sumopod.com`), not Resend,** for both
  Supabase Auth email and the backend. The backend does not send any email yet (the first sender is milestone D,
  billing reminders); it only parses the optional `SUMOPOD_SMTP_HOST`, `SUMOPOD_SMTP_PORT`, `SUMOPOD_SMTP_USER`,
  `SUMOPOD_SMTP_PASS` and `MAIL_FROM` (all five or none, `config.mail`, uncommitted). No SMTP client library is
  installed and nothing has been sent through SumoPod from this repository.

## First VPS deployment (2026-11-13, files in `deploy/`)

Milestones A and B (`main` at `edb7d62`) run on the owner's single VPS (Ubuntu 24.04, kernel 6.8, Docker 29.9,
cgroup v2) with Docker Compose: Redis, the backend and Caddy in `NODE_ENV=production` with
`HERMES_DISK_QUOTA=enforce` (XFS with project quota on a loop image) and `HERMES_EGRESS_POLICY=enforce`.
Verified there, from real command output: image build, migrations on Supabase, TLS, the public boundary
(operator routes 404, 401 without token, CORS), a real login and an instance reaching `ACTIVE` with the
official Hermes image on `runc` in about 21 seconds, the XFS quota on the tenant volume, egress rules
rejecting private and metadata ranges from the tenant bridge, a clean delete (no container, volume, network or
bridge left), and a reboot with everything coming back by itself. This supersedes "no run on the VPS" and
"nothing has seen tenant traffic yet" in [egress-host-notes.md](egress-host-notes.md) for those checks only.
Milestone C (PR #8) was merged afterwards and is **not deployed**: the VPS still runs the A and B build; updating
needs `SECRETS_KEK` (required in production), the new migration and a rebuild.
Order of work, the full verified list and pitfalls: [../deploy/README.md](../deploy/README.md).

**Update, later on 2026-11-13 (from real command output on the VPS):**

- **Milestone C is deployed.** The checkout is `main` at `95228b9`, image tag `95228b9` (`edb7d62` kept for
  rollback), `SECRETS_KEK` is set, migration `20261113162824_add_secrets_and_integrations` is applied (6 of 6),
  startup logged the egress canary passing and `secretStore:true`, and the public boundary checks still hold
  (`/healthz` 200, operator routes 404, `/api/v1/plans` 401). No credential route was exercised with a real
  provider key or Telegram token on the VPS.
- **Database backup exists.** `/usr/local/sbin/hermes-db-backup` runs `pg_dump` 17 (schemas `hermes` and `auth`,
  custom format) into `/var/backups/hermes-cloud`, daily at 19:00 UTC by a systemd timer, newest 14 kept. The
  first dump was read back with `pg_restore --list` (35 tables). A restore was not rehearsed, the dumps live
  only on the VPS (no copy to R2 yet), and tenant volumes are still not backed up.
- **gVisor: the pids fix works, but a new blocker was found (2026-11-13, deployed `d2778aa`).** With the egress
  canary's `PidsLimit` raised to 256 under `runsc` (PR #10), the backend starts cleanly under `HERMES_RUNTIME=runsc`
  (canary passed in ~9 s) and a full lifecycle on a real tenant container succeeded: `ACTIVE` in ~19 s (vs ~21 s
  under `runc`), correct `Runtime`/`PidsLimit`/memory/CPU limits, the XFS quota held, the `HERMES-EGRESS` rules
  rejected the metadata address and a private range while the public internet stayed reachable, and restart,
  stop/start and delete all worked cleanly (container, volume, network and bridge all gone after delete).
  **Blocker found: DNS did not resolve inside a `runsc` tenant container.** `curl` to a public IP worked, `curl`
  to a hostname failed (`could not resolve host`). Docker gives tenant containers its embedded resolver at a
  loopback address in `/etc/resolv.conf`; that resolver is not reachable from inside the gVisor sandbox. An
  agent would not have been able to reach a model provider or Telegram by name under `runsc`.
  **Fix built and deployed (2026-11-14, `main` at `515d061`, VPS image tag `515d061`), retested, still not
  enough.** `HERMES_DNS_RESOLVERS` gives tenant containers explicit DNS resolvers via Docker `HostConfig.Dns`;
  `docker inspect` confirmed `Dns=["1.1.1.1","9.9.9.9"]` on the `runsc` tenant container. **Hostnames still did
  not resolve inside it**: `getent hosts`, Python `getaddrinfo` and `curl` by hostname all failed, while a raw
  DNS query sent straight to `1.1.1.1:53` from inside the same container got a real answer, and
  `curl --resolve` (IP pinned by hand) reached `https://example.com` with a 200. The container's own
  `/etc/resolv.conf` still read `nameserver 127.0.0.11` — `HostConfig.Dns` only changes where Docker's
  *embedded* resolver forwards to, it does not change what the container itself queries, and the embedded
  resolver at `127.0.0.11` is the part unreachable from inside the gVisor sandbox. So the real fix still
  needed is to put the public resolvers directly into the tenant container's own `resolv.conf` (e.g. a
  generated file bind-mounted in, bypassing Docker's embedded resolver entirely), not just set `HostConfig.Dns`.
  Everything else from the first `runsc` retest still passed on `515d061`: pids/memory/CPU limits, the XFS
  quota, `HERMES-EGRESS` rejecting the metadata address and a private range while the public internet stayed
  reachable, restart, stop/start and a clean delete (container, volume, network and bridge all gone).
  Required when `HERMES_RUNTIME=runsc` (startup now fails loudly without it, like `HERMES_CANARY_IMAGE` under
  egress enforcement); optional and a no-op under `runc`, which keeps today's behaviour. A resolver on a
  private address still needs a matching `RESOLVERS` entry in `ops/egress/egress.conf`. See
  [setup.md](setup.md#configuration).
  **Second fix built, deployed and retested (2026-11-14, `main` at `9d33abc`, VPS image tag
  `9d33abc`): fixed.** Instead of relying on `HostConfig.Dns`, the resolvers now seed a dedicated
  Docker volume (`hermes-dns-resolv-conf`, `dns-resolv-conf.ts`) with a plain `resolv.conf`, written
  by a short-lived container using `HERMES_CANARY_IMAGE` (now required under `runsc` too, not only
  under egress enforcement). Every `runsc` tenant container bind-mounts that one file over its own
  `/etc/resolv.conf` (`hardening.ts`'s `HostConfig.Mounts`, `Subpath: 'resolv.conf'`), bypassing
  Docker's embedded resolver entirely instead of trying to make it reachable. `HostConfig.Dns` is
  still set alongside it (harmless). On the VPS, inside a real `runsc` tenant container:
  `/etc/resolv.conf` read `nameserver 1.1.1.1` / `nameserver 9.9.9.9` (no `127.0.0.11`), `getent
  hosts example.com` and Python `getaddrinfo` both resolved, and `curl https://example.com` and
  `https://api.telegram.org` both got a response (200 and 302). Resolution kept working after a
  restart and after stop/start. Everything from the earlier `runsc` checks still passed on
  `9d33abc` too: limits, the XFS quota, `HERMES-EGRESS` rejecting the metadata address (timed out
  this run instead of refusing at once, but the reject counter still rose) and a private range while
  the public internet stayed reachable, restart, stop/start and a clean delete; the shared
  `hermes-dns-resolv-conf` volume correctly survived the test instance's delete. **gVisor is now
  verified working end-to-end, including DNS.** Nash approved the switch the same day: the VPS env
  now has `HERMES_RUNTIME=runsc` (set 2026-11-14 13:03 UTC), backend recreated and confirmed healthy
  (canary passed, then `"resolvers":2,"msg":"tenant dns resolv.conf ready"`), loopback and public
  `/healthz` both 200. No instances were live at the switch; new instances are created under
  `runsc`, existing ones would keep their runtime until recreated. One stale `ConflictError` row was left in
  `GET /api/v1/jobs/failed` from a test script mistake during an earlier retest (harmless, kept 7
  days). `xfs_quota` leftover project ids keep accumulating, one per deleted instance (3 now;
  harmless so far, see below).
- **Supabase Auth email does not go through a custom SMTP server yet.** The auth log of 2026-11-13 shows the
  confirmation email sent by Supabase's built-in sender, and requests came from `http://localhost:3000`. Custom
  SMTP (SumoPod, see the 2026-11-14 decision above), Site URL and Redirect URLs are set in the Supabase dashboard
  by the owner.

**Not verified, still open:** backups of tenant volumes (none exist); whether stale XFS project ids
pile up after deletes keeps being confirmed (now 3 emptied entries, harmless so far but unbounded);
Redis AOF recovery after a crash,
several replicas, customers reaching their agent from the internet, and the database password rotation
(the first password was exposed in a chat and must be rotated). The deploy files are a snapshot of what ran;
they have no automated test.

## Verified tests

Milestone C run, 2026-11-13, cloud sandbox (Node 22, Postgres 16, Redis 7 with `noeviction`, Docker 29.9.2, stub image):
`pnpm build` clean; `pnpm test` 676 passed, 2 skipped (56 files), after the review fixes. Real Docker was used for the config seeding, recreate and
log tests; the config delivery was also checked once against the official image (ADR 0003). **Not verified:** a real model
reply through a real provider, a real Telegram bot, the egress rules letting Telegram traffic through on a real host,
several API replicas, real Supabase, any VPS run.

Milestone B run, 2026-11-13, cloud sandbox (Node 22, local Redis 7.0 without AOF, Postgres 16, Docker
29.9.2, stub image): `pnpm build` clean; `pnpm test` 467 passed, 2 skipped (43 files). A manual run of the
real `src/main.ts` with Redis, Postgres and Docker (stub image) provisioned an instance through the job
queue, accepted a create while Redis was down (`PENDING`, `jobId: null`) and recovered it after Redis was
restarted and flushed (that manual run predates the review fixes: the full suite was re-run after them). **Not verified:** Redis with AOF across restarts, several API replicas on one Redis,
the real Hermes image under the worker, any VPS run.

Milestone A run, 2026-11-12, cloud sandbox (Node 22, pnpm 10.28.0, local Postgres 16, Docker 29.9.2,
stub image), after rebasing onto `a8d86fd`: `pnpm build` clean; `pnpm test` 409 passed, 2 skipped
(34 files, unit and integration). Tokens in these tests are signed with locally generated keys. **Not verified:**
a real Supabase project or its JWKS, Supabase Postgres (no migration run there), CORS from a real
browser, any deployment on the VPS, the dashboard against the customer API.

Earlier baseline:

Re-run on 2026-11-12 in a cloud sandbox at `6e5d644` (Node 22, pnpm 10.28.0):

- Backend: `pnpm build` (`tsc --noEmit`) clean; `pnpm test:unit` 89/89 passed.
- Dashboard (`apps/web`): `pnpm typecheck` clean, `pnpm lint` clean, `pnpm test` 44/44 passed.
  `pnpm build` was not run.

Reported earlier the same day on another sandbox (Docker 29.9, cgroup v1, Postgres 16, runc only) and
**not re-run since**: 101/101 integration tests against the stub image; live harness on the official
image, 21 checks before the runsc step passed; one-off end-to-end run on the official image reached
ACTIVE with strict readiness. Details and caveats: [milestone-2-runtime-security.md](milestone-2-runtime-security.md).

Not verified anywhere: gVisor (`runsc`) runs, cgroup v2 or a production host, behaviour under a real
model backend, any run on the owner's Windows workstation (reported to have no `node_modules` or pnpm).
Earlier claims of "25/25 live checks on runc and runsc" and the `@google/design.md` lint/export results
have not been reproduced.

## Disk quota (merged to `main` in PR #3)

Re-run in a cloud sandbox (Docker 29.9, ext4, Postgres 16): `pnpm build` clean; `pnpm test:unit`
135/135; integration files that need only Postgres (`disk-wiring`, `disk-monitor`, `key-wiring`,
`schema`) pass. Docker-backed integration tests could not run there because the stub image build was
blocked by Docker Hub rate limiting (HTTP 429), so the new `runtime-manager` integration test for the
unquotaed-volume refusal has not run; the same behaviour was checked once with a throwaway script
against the real daemon. Not verified: kernel enforcement on XFS, `runsc`, a live DiskMonitor run.

Starting an existing container is guarded too: with `HERMES_DISK_QUOTA=enforce`, a user start or
restart and the reconciler's restart check the volume first (`RuntimeManager.assertVolumeQuota`) and
refuse an absent or unquotaed volume (`volume_quota_missing`; user start/restart answer 409 and the
instance keeps its previous status). Known and deferred: a refused reconciler restart is recorded as
`recovery_failed`, not `volume_quota_missing`, and `disk.quota_mismatch` is written on every
`ensure()` while the mismatch lasts, not once.

## Egress controls branch (`feat/egress-controls`)

Plan: [superpowers/plans/2026-11-12-egress-controls.md](superpowers/plans/2026-11-12-egress-controls.md);
spec: [superpowers/specs/2026-11-12-egress-controls-design.md](superpowers/specs/2026-11-12-egress-controls-design.md).
Tasks 1, 3, 4, 5, 6 and 7 are done; **Tasks 2 (host spike, from step 3 on) and 8 (live verification) are
open** and need a Docker host that can run containers.

Run in a cloud sandbox (Docker 29.9.2, nf_tables `iptables` 1.8.10, Postgres 16): `pnpm build` clean;
`pnpm test:unit` 209/209; the Postgres-only integration files (`network-policy`, `disk-wiring`,
`key-wiring`, `disk-monitor`, `schema`, plus the real-daemon canary test) 44 passed, 2 skipped (the two skipped need
a canary image and the rules); `shellcheck` clean on `ops/egress/hermes-egress.sh`. Also run once by
hand: the ruleset applied for real (idempotent, `remove` and `status` behave), `DockerRuntimeManager`
network creation against the real daemon (bridge name honored, stale network and collision refused), and
the control plane exiting with the fixed canary message when the canary image is missing.

**Not verified, so do not claim it:** that tenant traffic is blocked on a real host (no container could
be started in the sandbox: Docker Hub rate limiting blocked every image pull), the canary with a real
image (neither the "rules absent" nor the "rules applied" case), runc and runsc behaviour, rule
persistence across a Docker restart and a reboot, DNS on the real host, the live harness egress checks
(`test/validation/egress-checks.ts`, never run), and the new-connection cap, which is an unmeasured
placeholder (`NEW_CONN_RATE=200/sec`). Details: [egress-host-notes.md](egress-host-notes.md).

Known and deferred (final review, Minor): the reuse check does not look at `EnableIPv6` on an existing
network; a container that was already running on a pre-policy network keeps running unfiltered and is
not reported at startup (there are no production tenants yet); DNS to the configured resolvers and
`ip:port` exceptions are not covered by the new-connection cap.

New files: `ops/egress/` (script, example config, systemd unit), `src/modules/runtime/egress-canary.ts`,
[runbook-egress.md](runbook-egress.md), [egress-host-notes.md](egress-host-notes.md). New configuration:
`HERMES_EGRESS_POLICY`, `HERMES_CANARY_IMAGE`, `HERMES_CANARY_PRIVATE_IP` ([setup.md](setup.md)). New
failure reason: `network_policy_missing`.

## Known issues

- `docs/milestone-2-runtime-security.md` is a partial reconstruction (see above). Two of the 25
  live-harness checks cannot fail, so the real count is lower.
- The stub returns 401 for everything when no `API_SERVER_KEY` is set; the official image's behaviour
  without a key is unchecked.
- Rotating `HERMES_MASTER_KEY` invalidates running instances' keys until their containers are recreated
  ([setup.md](setup.md#recreating-an-existing-instances-container)).
- `npx @google/design.md ...` hangs on the update check; invoke the local binary directly
  (`node <pkg>/dist/index.js ...`) or pin and install it first.
- Docker-published ports bypass UFW on the reference host; egress policy lives in `DOCKER-USER`/`INPUT`.
- gVisor is compatible but non-default; `runc` stays the default.
- Observed and unresolved: HTTP 400 rejection of a `c:`-prefixed URL on the provider/tool path of the
  local Hermes tooling. Not diagnosed, not reproduced, not fixed. Do not claim otherwise
  ([HANDOFF_TO_CLAUDE.md](HANDOFF_TO_CLAUDE.md), section E).
- Production blockers are listed in [architecture.md](architecture.md#known-gaps-and-deferred-security-work).

## Open decisions and next steps (owner)

- Whether `design-preview.html` is visually approved. The previous docs said "awaiting approval";
  `apps/web` was built afterwards and no document records the approval.
- `DESIGN.md` prose for the terracotta and focus-ring rules is awaiting the owner's alignment with the
  decisions already applied in code (terracotta only on the primary button fill, checked checkbox and switch-on track; neutral
  focus ring). `apps/web/README.md` already follows them.
- Re-run the live harness on a host with gVisor (ideally cgroup v2) and fill the "Verification run"
  section of [milestone-2-runtime-security.md](milestone-2-runtime-security.md).
- Disk quota is merged (PR #3). Not verified on an XFS host: the plan's Task 1 (host spike) and
  Task 8 (live verification) are still open, see [disk-quota-host-notes.md](disk-quota-host-notes.md).
- Egress controls are implemented on branch `feat/egress-controls` and await review. They are not
  verified on a Docker host (plan Tasks 2 and 8), see [egress-host-notes.md](egress-host-notes.md). The
  location of NibieRouter (public URL or private address needing an exception) and the abuse policy
  (PRD 21 item 11) are still undecided.

## Customer docs site (`apps/docs`), 2026-11-12

- New standalone package `apps/docs` (Fumadocs, Next.js 16, static export, `basePath` `/docs`) for
  `cloud.nibie.app/docs`. Content in Indonesian, written from `docs/prd.md` and the backend spec only;
  unfinished features and the whole API reference carry `Draft` callouts. No prices are stated.
- Verified in a cloud sandbox: `pnpm typecheck`, `pnpm lint`, `pnpm build` (20 pages + static search
  index), Playwright at 1440 and 390 px (no console errors, no horizontal overflow, search works).
- Deployed 2026-11-15 as Cloudflare Worker `nibie-cloud-docs` (Workers Builds from `main`, root `apps/docs`, route
  `cloud.nibie.app/docs*`); see `apps/docs/README.md`.
- Not done:
  `@google/design.md` lint not run; fumadocs callout icon colours (blue, amber, red) are library
  defaults, not `DESIGN.md` tokens, and need an owner decision.
