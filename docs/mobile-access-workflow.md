# Hermes Mobile access workflow

**17 December 2026 | Founder registration saved. Founder MFA and tenant OWNER verified. Dedicated assignment missing. Agent access disabled.**

The [founder runbook](mobile-owner-canary.md) covers the upstream source and deployment boundaries. The original six-hour test window ends at 14:04:49 UTC on 17 December. Never assume the endpoint still exists after that time. No client IDs, founder identifiers or real hostnames belong in this public document.

## Founder checklist

1. **Done.** Confirm the pinned image, available capacity, empty volume, dedicated connector, certificate coverage and expiry timer. Use exactly one proxied first-level DNS record. Check the target by connector UUID. Use only the dedicated configuration, including when creating DNS.
2. **Done.** In the authenticated founder's [Nous Portal Local Dashboards](https://portal.nousresearch.com/local-dashboards), check for an existing matching registration before creating one. Choose **Register Dashboard**, enter **Nibie Cloud Internal Canary**, then **Register**. Open Settings on that row. Confirm **Who can access** is personal and limited to the registering account. Stop on a team account, ambiguous ownership or duplicate names.
3. **Done.** Enter only the HTTPS origin in **Base URL** and save. Portal appends `/auth/callback` itself. Reopen and verify the origin and client ID on the same row. Localhost redirects remain allowed upstream. This is not an exclusive redirect allowlist. Never forward a localhost callback to the canary. No password or OAuth token is required to copy the public ID.
4. **Done, offline only.** Keep the ID in a private, mode-0600 host file. Pass it to the validation runner via CANARY_CLIENT_ID. Use the v1.0.6 digest from the runbook and the exact candidate hostname. Verify the outgoing authorize URL locally without following redirects. Remove the temporary container and anonymous volume.
5. **Done for tenant membership.** The T3 admin overview opened after MFA. A read-only aggregate matched the recent admin sign-in audit to one unexpired aal2 identity and one OWNER membership. Matching email alone was ambiguous. This is evidence of tenant membership only. Never replay session data or use audit records as authorization for a new request.
6. **Blocked at dedicated assignment.** No dedicated canary record was found for that tenant and the deployed database has no MobileAccess table. The private verifier has no control socket enabled. No existing instance can stand in for the canary. In a separate internal control plane, deploy the additive migrations, provision the dedicated empty runtime without customer data, bind its assignment to the verified founder and pin its exact IDs, host, client, revision and expiry. Keep production flags off. Restrict egress to Portal, prohibit inference and messaging and keep the Webapp loopback-only. Use createCanaryHandoff from an authenticated first-party server request. The resolver rejects missing OWNER membership, a different tenant, stale revision, expired window, recovery, disabled access or a different client. This server integration has not been deployed. Do not copy a dashboard bearer into an operator tool.
7. Begin from a verified server-side owner request with a fresh assignment read. The private client in `src/modules/mobile-access/owner-handoff.ts` sends the short-lived bearer only through the trusted local socket. The verifier checks it against the configured Supabase issuer and Nibie /me. Compare the full binding on both begin and confirm. Do not log the authorization header, private ticket, callback query or cookies. On separate hosts require an authenticated private transport for that socket before use. Never expose begin or confirm via Caddy.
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

Proposed test-key policy, **not issued**: one isolated test principal, no paid balance or automatic top-up, one explicitly verified free model, one concurrent request, two requests per minute, IP restriction to the approved canary egress, secret redaction, and expiration at the earlier of 30 minutes or the canary deadline. Require provider-side enforcement and read-back before delivery. The existing createKey implementation sends only name and RPM. Do not issue a partially restricted key. Require founder approval, revoke immediately after testing and confirm denial. No agent endpoint was published. Use the Mobile sequence above only after an authenticated first reply, browser restart continuity, second-account denial and active connection revocation have all passed.
