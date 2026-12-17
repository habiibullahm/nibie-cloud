# Hermes Web & Mobile Access — production beta runbook

**Release candidate for a limited allowlisted beta. Not deployed, merged, or enabled in production without founder approval.**
Customer onboarding is self-service from the dashboard (no localhost verifier, no manual `/etc/hosts` edits, no database
manipulation, no operator step). Feature flags default off and fail closed.

## Production configuration

| Variable | Production beta value | Notes |
| --- | --- | --- |
| `MOBILE_ACCESS_ENABLED` | `true` only during approved beta | Default `false`; routes 404 when off |
| `MOBILE_ACCESS_DOMAIN` | `nibie.app` | Hostnames are `agent-<12 base32>.nibie.app` |
| `MOBILE_ACCESS_IMAGES` | exact pinned image digest(s), comma-separated | Must be `name@sha256:<64 hex>` in production |
| `MOBILE_ACCESS_ALLOWED_EMAILS` | optional comma-separated rollout allowlist; empty allows every eligible owner | When empty, any OWNER of an eligible instance may enable the feature |
| `MOBILE_ACCESS_INGRESS_KEY` | `openssl rand -hex 24` | Shared only between Caddy lookup and backend; never logged |
| `DASHBOARD_ORIGIN` | `https://cloud.nibie.app` | Required for the verification callback redirect |
| `HERMES_RUNTIME` | `runsc` | Already required in production |
| `HERMES_DNS_RESOLVERS` | e.g. `1.1.1.1,9.9.9.9` | Already required with `runsc`; mounted into the container, no `/etc/hosts` pin |
| `HERMES_EGRESS_POLICY` | `enforce` | Already required in production; blocks private/metadata/SMTP, allows public HTTPS for Nous Portal and the AI provider |
| `NEXT_PUBLIC_MOBILE_ACCESS_ENABLED` | `true` for the dashboard build | Card stays hidden otherwise |

### DNS, TLS and shared ingress

1. Point wildcard `*.nibie.app` (or one exact proxied CNAME per enabled hostname) at the existing shared Cloudflare Tunnel;
   the existing wildcard certificate covers first-level `agent-<label>.nibie.app` hosts.
2. Route tunnel traffic for agent hosts to the loopback-only Caddy snippet `deploy/Caddyfile.mobile-access` on `127.0.0.1:8088`.
   Keep administrative Cloudflare Access policies unchanged; do **not** put an Access login in front of agent hosts.
3. The snippet calls `GET /internal/mobile-access/route` on the backend (`127.0.0.1:3000`) with the shared ingress key,
   `X-Nibie-Host`, `X-Nibie-Path`, `X-Nibie-Query`, and the request's Cookie/Authorization on loopback. The lookup verifies
   the Nous access-token JWT against Portal JWKS and compares its subject hash with `verifiedSubjectHash`; credentials are
   never logged, stored or forwarded by the lookup.
4. The lookup returns `127.0.0.1:<hostPort>` only when the row is `READY`, bound to the current `configRevision`, the
   verified owner is still an OWNER, the instance is `ACTIVE` on a local node and the image is allowlisted. A valid token
   for another Nous subject gets `403`; an unavailable JWKS fails closed with `503`. While `AUTH_REQUIRED`, only
   `/auth/login` and `/auth/callback` are forwarded to the backend verification routes. Everything else (unknown,
   disabled, error, deleted, stale revision, remote node) is 404.
5. For `READY` instances, `/auth/callback`, `/auth/native/token` and `/auth/native/refresh` are routed through the backend
   before reaching Hermes: the browser callback's newly issued session is checked via `/api/auth/me`, and native
   token/refresh responses are checked by `user_id`; a different Nous subject receives `403` and no credentials. The Webapp
   session on every other request is checked against the same verified subject hash; expired/invalid tokens and refresh-only
   requests still reach Hermes so it can refresh or redirect to login, while Hermes itself enforces the session gate.
6. `Referrer-Policy` is `same-origin` (not `no-referrer`): browsers send the real `Origin` on the same-origin verification
   form POST. The backend rejects missing, `null` or foreign origins.
7. Customer containers resolve DNS through `HERMES_DNS_RESOLVERS` (bind-mounted `resolv.conf` under `runsc`) and reach
   Portal/AI provider over normal public HTTPS through `HERMES-EGRESS`; no hostname pin or host file edit is needed.

## Self-service onboarding flow

1. Owner opens the instance page → **Web & Mobile Access** → **Aktifkan Web & Mobile Access**. Backend reserves an opaque
   hostname and loopback port (`MobileAccess`, status `AUTH_REQUIRED`).
2. Owner registers a personal Dashboard in Nous Portal with the exact callback URL and saves the `agent:…` Client ID in
   the dashboard. Saving bumps `configRevision`, recreates the container with `webapp.enabled: true`, `public_url`, and
   `HERMES_DASHBOARD_OAUTH_CLIENT_ID`; the probe requires `auth_required: true` and only the `nous` provider.
3. Owner clicks **1. Verifikasi kepemilikan Nous**. `POST /api/v1/instances/:id/mobile-access/verify` creates a five-minute
   single-use transaction pinned to `(userId, sessionId, tenantId, instanceId, revision, hostname, clientId)` and returns a
   one-use ticket. The browser opens `https://<host>/auth/login#ticket=…` (fragment is never sent to the server or logs);
   the page POSTs the ticket same-origin to `/auth/login`.
4. The backend redeems the ticket once, asks the instance Webapp for its native Nous PKCE redirect, validates Portal origin,
   client ID, exact callback URL, state and S256, stores the Hermes PKCE cookies server-side, and sets a host-only
   `__Host-nibie-ma` Secure/HttpOnly/SameSite=Lax correlation cookie.
5. Nous Portal redirects to `https://<host>/auth/callback`. The backend consumes state+cookie before exchange, exchanges the
   code server-side, calls `/api/auth/me` internally, requires a non-local Nous subject with a future expiry, records only
   `sha256('nous:' + subject)`, discards Hermes cookies, clears the correlation cookie, and redirects to the dashboard
   instance page with `?mobile=verify`.
6. Owner clicks **2. Konfirmasi & aktifkan** in the original dashboard session. The confirm route requires the same
   `sessionId`, current OWNER membership and matching live row/revision/client, persists `verifiedSubjectHash`,
   `verifiedByUserId`, `verifiedAt` and `verifiedRevision`, sets `READY`, and only then publishes the HTTPS URL.
7. Customer opens Hermes Webapp or official Hermes Mobile (Direct, HTTPS origin without port/fragment, Method Browser) and
   signs in with the registered Nous account. Other Nous accounts are rejected by the personal Portal registration.
8. **Nonaktifkan akses** clears `oauthClientId`, binding fields and revision, sets `DISABLED`, bumps `configRevision` and
   recreates the container without the Webapp listener. Ingress lookup denies new requests immediately; removing the
   container terminates active HTTP and WebSocket connections. Instance deletion also clears the MobileAccess client/binding.

## Security properties and tests

- Origin/CSRF: `/auth/login` requires exact `https://<host>` origin and a valid one-use ticket; missing/`null`/foreign
  origin returns 403. `Referrer-Policy: same-origin` prevents the previously confirmed `Origin: null` regression.
- Transaction expiry (5 minutes), one-use ticket, one-use state/cookie, callback replay rejection, session-bound confirm,
  OAuth client/redirect/S256 substitution rejection, invalid/local/expired subject rejection, cross-tenant 404/409,
  revision/owner-removal fail-closed routing, subsequent-session subject mismatch denial, JWKS-unavailable fail-closed and
  credential-issuing auth response filtering are covered by `test/unit/mobile-access-verifier.test.ts`,
  `test/unit/portal-token.test.ts`, `test/unit/auth-proxy.test.ts`, `test/unit/mobile-owner-session.test.ts`,
  `test/integration/mobile-access.test.ts`, `test/integration/canary-transaction.test.ts` and
  `test/integration/owner-handoff.test.ts`.
- `scripts/mobile-verifier.ts` is the historical isolated canary adapter only; production uses the backend routes in
  `src/http/mobile-access-public-routes.ts` and `src/modules/mobile-access/verifier.ts`.

## Migration plan

1. Merge PR after approval; deploy backend with `MOBILE_ACCESS_ENABLED=false` (default) and run
   `prisma migrate deploy` (additive `MobileAccess` table + binding columns `verifiedSubjectHash`, `verifiedByUserId`,
   `verifiedAt`, `verifiedRevision`). No existing table or Telegram/provider data changes.
2. Configure `MOBILE_ACCESS_INGRESS_KEY` and the Caddy snippet on loopback `:8088`; add wildcard tunnel ingress + DNS.
   Verify `GET /api/v1/instances` is unchanged and `GET /internal/mobile-access/route` returns 404 from outside.
3. Enable for an internal allowlist first, then limited beta emails; keep `MOBILE_ACCESS_ENABLED` off for everyone else.
4. Rollback: set `MOBILE_ACCESS_ENABLED=false` (routes 404), remove the Caddy snippet/tunnel rule, disable active rows
   (`DELETE /api/v1/instances/:id/mobile-access` per owner) or restore backend flag; existing containers keep their volume,
   Telegram, provider and NibieRouter configuration. Migrations are additive and never rolled back.

## Monitoring and rollback

- Watch `mobile access` logs (status transitions only; no tokens/hosts), 403 rate on `/auth/login` and `/auth/callback`,
  404 rate on `/internal/mobile-access/route`, restart job failures (`mobile access restart not started`), and Webapp
  probe failures (`webapp_unreachable`, `webapp_error`, `sign_in_not_enforced`, `nous_sign_in_missing`).
- Alert on instances stuck in `PROVISIONING` beyond five minutes, `ERROR` rows, repeated callback 403, or failed restarts.
- Rollback an individual customer immediately with **Nonaktifkan akses** (DB `DISABLED`, route 404, container recreated
  without Webapp). Roll back the rollout by turning off the backend flag and dashboard build flag.

## Capacity and known limitations

- Canary measurements on v1.0.6: 1 CPU / 1 GiB, peak cgroup memory about 447–488 MiB on start/restart, first status 45–77 s;
  post-restart sample ~433 MiB and ~1.94% CPU. Safe density must be measured per host before raising beta slots; this does
  not establish sustained concurrent-chat density.
- Portal registration is manual per customer (Nous has no documented delegated registration/introspection API). One owner
  per instance; remote fleet nodes are not supported in this beta.
- Removing the Nous Portal registration blocks new logins; existing Hermes sessions are not revoked remotely by Portal.
  Use **Nonaktifkan akses** to terminate access and active connections.
- Verification transactions are in-memory per backend process (single backend in production compose); a backend restart
  discards pending verification (fail closed, retry is safe).
- BYOK and NibieRouter inference behavior is unchanged; Web & Mobile activation creates no API keys and does not change
  Rp25.000/month pricing or inference billing.
- Legacy canary evidence and temporary cleanup: the isolated canary expired 2026-12-17 14:04:49 UTC; Docker containers,
  volumes, networks, user/systemd units, timers and iptables rules were verified removed, and the residual temporary
  canary directory (including `founder-client.id`, verifier scripts and isolated source) was removed. Cloudflare
  DNS/tunnel deletion must be confirmed with a DNS-write-capable account (the canary timer does not delete DNS).

## Historical baseline and evidence

Base 07891bd. Customer authentication and membership come from `src/http/customer-auth.ts` and
`src/modules/auth/identity-service.ts`. `src/modules/instances/runtime-apply.ts` carries the configuration revision through
restart/recreate. `src/modules/runtime/hardening.ts` provides per-instance bridges, volume, limits and loopback bindings.
`src/modules/runtime/docker-runtime-manager.ts` seeds config in the stopped container. Remote fleet nodes are excluded.
[v1.0.6](https://github.com/NousResearch/hermes-agent/releases/tag/v1.0.6) is the version validated on the canary; the
image allowlist must be set explicitly. MIT license notices are retained. Portal service terms, branding and any separate
connector terms still need review.

- Two disposable v1.0.5/v1.0.6 containers: 1 CPU, 1 GiB, anonymous volume; `/api/status` 57.3/104.8 s first response;
  anonymous `/api/sessions` 401, `/api/auth/me` 401, anonymous WebSocket upgrade 403, missing PKCE callback 400.
- Caddy transport fixture (`test/validation/mobile-access-ingress.mjs`): known host 200, unknown/spoofed/deeper/wrong
  domain/raw IP 404, WebSocket echo, cookie/bearer reach upstream, lookup sees no credentials, CDN no-store headers.
- Founder canary on 2026-12-17: first-party binding, BYOK free model, real AI reply, refresh and restart persistence,
  official Hermes Mobile owner access, non-owner denial and revocation all passed. See
  [mobile-access-workflow.md](mobile-access-workflow.md) and [customer-web-mobile.md](customer-web-mobile.md).
