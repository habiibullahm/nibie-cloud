# Hermes Mobile access workflow

**17 December 2026 | Founder registration saved. Founder MFA and tenant OWNER verified. Isolated runtime ACTIVE. Persistent owner binding, Webapp, BYOK first reply, restart persistence and revocation verified on the temporary canary. Canary resources cleaned up. Production beta hardening is prepared in code but not deployed, merged, or enabled.**

The [founder runbook](mobile-owner-canary.md) covers the upstream source and deployment boundaries. The original six-hour test window ends at 14:04:49 UTC on 17 December. Never assume the endpoint still exists after that time. No client IDs, founder identifiers or real hostnames belong in this public document.

## Founder checklist

1. **Done.** Confirm the pinned image, available capacity, empty volume, dedicated connector, certificate coverage and expiry timer. Use exactly one proxied first-level DNS record. Check the target by connector UUID. Use only the dedicated configuration, including when creating DNS.
2. **Done.** In the authenticated founder's [Nous Portal Local Dashboards](https://portal.nousresearch.com/local-dashboards), check for an existing matching registration before creating one. Choose **Register Dashboard**, enter **Nibie Cloud Internal Canary**, then **Register**. Open Settings on that row. Confirm **Who can access** is personal and limited to the registering account. Stop on a team account, ambiguous ownership or duplicate names.
3. **Done.** Enter only the HTTPS origin in **Base URL** and save. Portal appends `/auth/callback` itself. Reopen and verify the origin and client ID on the same row. Localhost redirects remain allowed upstream. This is not an exclusive redirect allowlist. Never forward a localhost callback to the canary. No password or OAuth token is required to copy the public ID.
4. **Done, offline only.** Keep the ID in a private, mode-0600 host file. Pass it to the validation runner via CANARY_CLIENT_ID. Use the v1.0.6 digest from the runbook and the exact candidate hostname. Verify the outgoing authorize URL locally without following redirects. Remove the temporary container and anonymous volume.
5. **Done for tenant membership.** The T3 admin overview opened after MFA. A read-only aggregate matched the recent admin sign-in audit to one unexpired aal2 identity and one OWNER membership. Matching email alone was ambiguous. This is evidence of tenant membership only. Never replay session data or use audit records as authorization for a new request.
6. **Done in the isolated database only.** A read-only identity check linked the unique recent verified MFA login to one OWNER membership. Only the founder user and tenant references were used with a synthetic local profile. No customer records, session identifiers, tokens or conversation data were copied. The isolated service created one new instance with a new UUID and matched its hostname, registered public client, configuration revision and owner. The resolver accepted the pinned owner and rejected a random different ID and a changed client ID. This checks assignment, not an independent Nous account.
7. **Begin verified through the temporary loopback client.** The deployed dashboard has no first-party action for this isolated socket. An audit match cannot replace a signed request. Do not extract or replay a browser token. A supported, consented first-party session integration is required. Begin from a verified server-side owner request with a fresh assignment read. The private client in `src/modules/mobile-access/owner-handoff.ts` sends the short-lived bearer only through the trusted local socket. The verifier checks it against the configured Supabase issuer and Nibie /me. Compare the full binding on both begin and confirm. Do not log the authorization header, private ticket, callback query or cookies. On separate hosts require an authenticated private transport for that socket before use. Never expose begin or confirm via Caddy.
8. Enter the one-use ticket at the verification page within five minutes. Continue through native Nous browser login and explicit consent if shown. Only the exact callback may return. Verify the native session internally, then confirm from the original Nibie session. A successful confirm means identity continuity only. No durable identity binding or READY transition exists in this draft.
9. Independently verify personal registration control, subject and exact callback. Test a second unauthorized account, cross-instance substitution and revocation using isolated test contexts. Do not publish if any test is missing. Record only sanitized outcomes. Require further approval for agent access outside this restricted verifier.

## Evidence from the actual browser

The Portal screenshot hides navigation, account details, client IDs and addresses. Its personal-account text is registration evidence, not a signed identity assertion.

![Redacted Nous registration settings showing personal access and automatic callback suffix](verification/mobile/portal-personal.png)

The public status page after registration still denies agent access.

![Nibie verification page waiting for the owner session](verification/mobile/owner-checkpoint.png)

## Target customer onboarding

| Customer sees | Platform automates | Human participation |
| --- | --- | --- |
| Aktifkan akses HP | Recheck OWNER, reserve stable host and capacity, stage empty verification context | Choose the correct agent |
| Hubungkan akun Nous | Show origin and exact callback separately, validate personal client and initiate PKCE | Register in Portal, sign in, approve if requested |
| Salin URL | Require owner binding, real readiness, denial and revocation gates before releasing URL | Confirm in original Nibie session |
| Buka Hermes Mobile | Provide official app links and HTTPS origin without port | Choose Connect to a Self-Hosted Server, Direct, Browser, Connect |
| Mulai percakapan | Check continuity after restart without reading message contents | Send a harmless test message and confirm reply |

The customer sequence is a target. Today registration is manual. The [official Webapp guide](https://hermesagent.com/docs/user-guide/features/webapp-auth) supports hosted client configuration. The [managed install guard](https://github.com/NousResearch/hermes-agent/blob/v1.0.6/hermes_cli/webapp_access.py#L794-L809) prevents relying on CLI self-registration. Reduce friction by linking directly to Local Dashboards, copying the origin with one button and automatically resuming the pending transaction. Never automate customer passwords, scrape private Portal state, fabricate a registration API, or reuse the founder client. Ask Nous for delegated registration and lifecycle verification before eliminating the manual step.

## OAuth sequence

```mermaid
sequenceDiagram
    actor F as Founder
    participant N as Nibie owner service
    participant V as Private verifier
    participant H as Empty Hermes Webapp
    participant P as Nous Portal
    F->>P: Register personal client and save base URL
    F->>N: Sign in and complete MFA
    N->>N: Verify session and current OWNER assignment
    N->>V: Begin with bound context over private socket
    V-->>F: Single-use ticket via owner service
    F->>V: Same-origin POST with ticket and CSRF
    V->>H: Start Nous login
    H-->>V: S256 redirect and server-side PKCE cookie
    V-->>F: Validated redirect and host-only correlation cookie
    F->>P: Native login and consent
    P-->>V: Browser returns code and state
    V->>V: Consume once before exchange
    V->>H: Exact callback with private PKCE cookie
    H->>P: Exchange code and validate signed claims
    V->>H: Read verified session internally
    F->>N: Confirm in original session
    N->>V: Recheck assignment and binding
    V-->>N: Identity only, no agent access
```

## Operational checks and rollback

- Provision in order: snapshot the exact DNS record and routing baseline, schedule teardown, create the dedicated connector and loopback listeners, validate DNS target and TLS, deny agent routes, test disabled state, then start owner verification. Future shared connectors must use exact host mappings and individual DNS records.
- Missing session, expired ticket, wrong state, duplicate parameters, changed assignment, restart or failed exchange require a fresh transaction. Wait for expiry if the attempt is still active. Never replay a callback. Recheck owner and revision. On an ambiguous registration reopen the existing row instead of creating duplicates.
- Do not send an app to this verification-only endpoint. Once authorized separately, test physical iOS and Android using the [official Mobile instructions](https://hermesagent.com/docs/user-guide/mobile). Verify first reply, saved history after restart, reconnection, other-account denial, active stream termination, disable and token revocation. Portal deletion blocks new authorization but does not prove existing access tokens stop working. All device and live exchange tests remain blocked.
- Stop the dedicated listener, verifier and connector. Remove only the exact DNS record after checking its target against the recorded UUID. Delete only the dedicated tunnel and credentials. Verify the timer actually ran, including after a host reboot. The timer does not delete DNS or Portal registrations. With a DNS-write-capable account remove the stale CNAME separately. Delete the dedicated test registration through its own Settings when decommissioning, remove the private ID file and verify the prior inventory. Never edit shared administrative policies.

## Measurements and costs

Registered-client offline preflight on one CPU and 1 GiB, network disabled. First status took 45.0 s on start and 44.6 s after restart. Cgroup memory peaks were 505,589,760 and 458,055,680 bytes. Peak sampled CPU was 101.9% and 101.2% of one core over roughly one-second intervals. Short samples may cross quota periods. Neither run reported OOM or automatic restart. Sessions and identity returned 401, anonymous WebSocket 403, missing PKCE 400. The redirect matched S256, state, registered client and expected callback. No live token exchange, inference, sustained workload or density claim follows.

Additional recurring subscriptions purchased: Rp0. Existing compute, storage and bandwidth were used and marginal cost was not metered. No inference credentials. Hosting stays Rp25,000/month with Mobile included when released.

## Post-MFA validation and inference approval

On a disposable PostgreSQL database, two synthetic identities with the same email owned different tenants. A second instance attempting to reuse the active OAuth client received 409. The losing transaction did not change its configuration revision or request a restart. The owner resolver rejected the other identity and rejected confirm after disable. The unique index enforces one current attachment per non-null public client ID. It cannot establish Portal ownership, and disable clears that association. Before any live reuse, require new ownership evidence and revocation of stale sessions. No independent second Nous account has been tested.

Approved test-key policy, **not issued**: one isolated test principal, existing founder-selected account, no automatic top-up or paid inference, one explicitly verified free model, one concurrent request, two requests per minute, IP restriction to the approved canary egress, secret redaction, and expiration at the earlier of 30 minutes or the canary deadline. Require provider-side enforcement and read-back before delivery. The existing createKey implementation sends only name and RPM. Verify zero spending capability before creation. Keep the new key private while applying limits, then independently read back every restriction before attaching it. Revoke immediately on any verification failure or after acceptance and confirm denial. No agent endpoint was published. Use the Mobile sequence above only after an authenticated first reply, browser restart continuity, second-account denial and active connection revocation have all passed.


## Isolated control plane run, 17 December 2026

**Actual result:** one isolated instance reached ACTIVE. Mobile remained AUTH_REQUIRED / owner_unverified with a null connection URL. No authenticated chat or inference was attempted. This is an operator record of a time-limited run, not evidence of a permanent deployment.

1. Checked available memory, disk and existing services. Reused the existing host and backend dependency image. Built the branch at e1997d7 with its own source and generated Prisma client. Created a new loopback-only PostgreSQL 16.6 database on temporary storage and a separate Redis 7.4 process with no persistence. Both required independent temporary credentials. Applied 37 migrations exclusively to the empty database. No production workers or schedulers were started or changed.
2. Seeded one isolated owner membership, local node and test plan. InstanceService.createProvisioning recorded the intent. One short-lived BullMQ worker called runProvisionById. The agent ran the pinned v1.0.6 image with runsc, 1 CPU, 1 GiB RAM, 256 PIDs, read-only root, no privileged mode and only its own data volume mounted. Only the trusted provisioning controller accessed the host Docker API. The canary database held one instance, one membership, one MobileAccess row and zero integration secrets.
3. The first network was Docker internal. It suppressed both host bindings and the authenticated readiness check timed out. Retried the same UUID with a dedicated named bridge, inter-container communication off, a bridge-specific block on new outbound forwarded connections, and both ports bound to host loopback. The 1 GiB temporary data volume is held mounted by a networkless, unprivileged read-only helper during the window. It is not durable across teardown or host reboot. Never enable general Internet egress to make OAuth work. A reviewed, narrowly scoped Portal transport is required for the live exchange.
4. The second attempt reached ACTIVE in 48.5 s from provisioning start. Anonymous identity and sessions returned 401, callback without PKCE 400, anonymous WebSocket upgrade 403. The service confirmed Nous-only Webapp health and refused publication. A separate queued restart returned to ACTIVE in 50.0 s. Webapp status 200 and the pinned owner check completed within 79 s. Post-restart sample was 432.6 MiB and 1.94% CPU. No OOM kill or autonomous restart was observed. Configuration survived the restart. Conversation and signed-in session persistence remain untested.
5. No trusted request crossed from the dashboard. The public listener remains verification-only. There is no Mobile connection URL. No additional paid subscription, test key, inference traffic or billing change. The approved workflow still requires proof of zero spending capability on a dedicated principal. Do not repurpose an existing key.
6. Check the original 14:04:49 UTC deadline before any action. Host timers target only the canary UUID and resources. The agent stops at 14:01:49 UTC, followed by the temporary mount, volume, bridge, isolated database, queue, scoped filter and private files. Verify cleanup by actual state after expiry. The separate ingress timer stops the verifier, Caddy and connector. Verify DNS and Portal registration separately. If expired, do not resurrect a stale assignment. Re-authorize a new window and revalidate ownership before reuse.

### Founder Webapp retry, 17 December, 10:25 UTC

Native Mobile testing is paused. Reused the running instance. The resolver accepted its pinned owner and rejected a different user and a changed client. On loopback, GET /api/status returned 200, anonymous /api/auth/me and /api/sessions returned 401 and a callback without PKCE returned 400. The Hermes login returned 302 to the expected Nous authorization endpoint with the registered client, exact HTTPS callback, S256, state and a cookie. The check stopped before following the redirect.

The public browser showed the owner-session waiting page and rejected a callback without a transaction. After checking the pinned assignment and issuer JWKS, the operator armed the existing verifier for this process only with the private owner, tenant, instance, revision and client settings. The local socket had mode 0600. Unauthenticated POST requests to both /begin and /confirm returned 403. The process stops by the original agent deadline. Restart falls back to unarmed verification. No new signed founder session reached the private handoff. Confirmation in this verifier discards the attempt and returns identity only. It cannot publish the Webapp. No authenticated chat, history recovery, second Nous account denial, disable or live disconnect was demonstrated.

The founder approved the existing funded account. The admin API reported deepseek-v4.1-flash-1214-free as free and servable with one usable upstream and no positive price or minimum charge. Local router tests passed (16). The edge classifies the primary by slug after removing inactive candidates. An inactive primary plus an explicit paid alternate can therefore select the alternate before filtering. No live key enforcement was demonstrated. The bridge blocks new outbound connections and uses host masquerading, so the host address cannot identify the canary alone. No credential issued or inference attempted. The account balance was unchanged during these checks.

### Founder Webapp login, 10:52 UTC

A temporary loopback client used the existing Supabase SDK with PKCE, in-memory session storage and the development dashboard callback on localhost port 3500. Google returned to the client. The founder completed MFA. The private begin request verified the signed session and current OWNER assignment, then issued a five-minute ticket. This does not prove Nous identity or durable binding. No production browser session was copied. Verify the signed founder identity and current assignment again at begin and confirm. The private helper passes the fresh bearer over SSH stdin to the isolated resolver and local socket. The login client expires by the original agent deadline.

The existing canary has a temporary hostname pin for Nous Portal. Its bridge permits new TCP 443 connections to one resolved public Portal IP after the host egress checks. The IP may be shared. The exception closes by 14:00 UTC. Native HTTPS retrieval of Portal JWKS returned 200 from the container. This does not establish token exchange or identity binding.

Inference is independent. Shared host IP is acceptable for this test. The founder authorized up to USD 0.05 only with an enforceable cap. No credential was created. Native Mobile remains paused.

**Before beta:** remove the temporary mount helper in favor of persistent quota-backed storage. Use a first-party authenticated action instead of any operator transfer of session credentials. Retain one shared ingress with explicit host mappings and a unique active client per instance. Remove the manual ticket only when equivalent session and callback binding is proven.

### Founder Webapp, Mobile and revocation acceptance, 17 December 2026

- **Verifier root cause and fix.** The embedded preview browser sends `Origin: null` on form POST when the page carries `Referrer-Policy: no-referrer`. The verifier's top-level origin guard rejected the ticket POST before the route handler, returning HTTP 403 and discarding the attempt. The fix allows the `null` origin only on the loopback-bound canary handler and validates the single-use ticket directly; a separate diagnostic logs rejection flags without codes or cookies. Production should keep a stricter same-origin/cookie check for standard browsers.
- **Persistent binding.** `MobileAccess` now stores `verifiedSubjectHash`, `verifiedByUserId` and `verifiedAt` (migration `20261217130000_mobile_binding`). The private confirm response carries the hashed verified Nous subject; `MobileAccessService.bindVerifiedOwner` requires live OWNER membership, matching revision, client, hostname and active instance, then sets READY. Disable and client changes clear the binding.
- **BYOK inference.** Stored through `ProviderService.put` with envelope encryption in the isolated database only; an isolated temporary `SECRETS_KEK` was added to the canary control-plane env. Model `deepseek-v4.1-flash-1214-free` on `https://router.nibie.app/v1` was applied by the runtime config loader after recreating the container at revision 2. No API key was created by the platform and no secret was logged or written to the repository.
- **Functional evidence.** Authenticated Hermes Webapp loaded; a harmless test message received a real AI reply; history survived browser refresh and a full instance restart (after restoring the temporary host DNS pin lost on restart). Founder connected official Hermes Mobile as owner and confirmed a non-owner account was blocked.
- **Revocation.** `MobileAccessService.disable` cleared the client and binding, set DISABLED and bumped the instance to revision 3; the public Caddy route was switched to deny (HTTP 403) and the worker recreated the container without the Webapp port/listener. A live instance restart needs persistent DNS/egress support rather than the temporary `/etc/hosts` pin; that remains a production gap.
- **Boundaries.** No production dashboard change, no merge, no native Mobile rollout, no customer access. The isolated canary and its temporary data expire at 14:04:49 UTC; cleanup verification remains after expiry.
