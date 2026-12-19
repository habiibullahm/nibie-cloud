# Managed Hermes image upgrade runbook

Status: implementation, local/staging verification and release preparation only. **Not merged or deployed.**
Production backend, migration, env and customer containers remain unchanged. Production customer instances
must not be upgraded until the founder approves the rollout below and the dedicated production canary passes.

## What it does

Existing Nibie Cloud instances keep the digest they were created with (`Instance.image`). Changing
`HERMES_IMAGE` alone never touched running containers. This feature adds an operator-controlled image
lifecycle:

- `HERMES_STABLE_IMAGE` is the operator-approved digest for **new provisioning and upgrades**
  (`HERMES_STABLE_IMAGE_LABEL`, e.g. `v1.0.7`, is the public/admin label). It defaults to `HERMES_IMAGE`.
- Each request records an `ImageUpgrade` row: current image (`fromImage`), target image (`toImage`),
  status, verified backup reference, sanitized failure code, requester and reason.
- Only an authenticated operator can request an upgrade or rollback (admin panel at `aal2`, admin API key
  through `/api/v1/admin/*`, admin MCP, or the loopback operator API with `ADMIN_TOKEN`). Customers only
  see status on their instance overview and never need SSH, Docker or manual package updates.
- The `image_upgrade` BullMQ job uses the existing instance lease, status machine and worker. Duplicate
  requests return the active row without a second job; duplicate jobs are no-ops.
- While an upgrade row is active (`PENDING`, `BACKING_UP`, `UPGRADING`, `VERIFYING`, `ROLLING_BACK`),
  start/stop/restart/delete, provider/Telegram saves, Mobile Access changes, plan changes/upgrades and
  checkout plan changes answer `409 image_upgrade_in_progress`. The status `UPGRADING` is transitional
  and is resolved by the stale reaper if the control plane crashes.
- Never calls tenant container removal with volume deletion. It removes only the container (`recreate`)
  and a temporary backup volume.

### Upgrade flow

1. **Preflight** (`request` and again before mutation): target equals the approved digest; the instance
   node is upgrade-eligible (offline nodes and outdated runtime agents are excluded and answer
   `runtime_unavailable`); image is already present on the instance node (`imageAvailable`); if the
   instance has a `MobileAccess` row, the target is in `MOBILE_ACCESS_IMAGES`; in fleet mode the node is
   online with fresh host telemetry and enough free XFS space for one plan-sized backup volume
   (`capacityCheck`, fail closed). Admission also enforces a global concurrency cap serialized under
   PostgreSQL advisory lock `image-upgrade-concurrency`: at most `IMAGE_UPGRADE_MAX_ACTIVE` active
   upgrade/rollback rows (default **2**; initial rollout cap) across the deployment; excess requests are
   rejected with `409 image_upgrade_concurrency_limit` before a row or job is created. The initial
   rollout phase is stricter operationally: one dedicated founder-owned canary only, no customer
   instances and no batch until canary acceptance and manual rollback pass.
2. **Backup**: stop the container (keeps data consistent, including SQLite), archive the tenant volume
   with `tar` into the deterministic volume `hermes-upgrade-backup-<instance uuid>` (bounded by the same
   XFS size quota when enforced), verify the archive listing, write `verified` and `count`. `.env*` is
   excluded, matching the Restic tenant backup policy; `config.yaml`, databases and all other files are
   included. A backup failure marks the upgrade `FAILED` (`backup_failed`), restarts the old container if
   it was running (waiting for authenticated readiness and checking the old image; otherwise `DEGRADED`
   with `backup_recovery_failed`), and never recreates it. A previously `STOPPED` instance stays stopped.
   Backup integrity is checked by an **actual restore**: the helper extracts the entire archive into
   `/backup/verify` inside the backup volume, compares the restored regular-file/symlink count with the
   archive entry count, then removes the verification copy before writing `verified`. Both `data.tar`
   and the temporary verification copy live inside the plan-sized backup quota, so a volume whose data
   cannot fit twice inside the plan quota fails the backup safely instead of creating an unverified one.
3. **Recreate**: build the normal runtime spec from the existing config revision (env secrets, model
   block, webapp block, DNS, runtime, quotas, labels, network) with `image = toImage`; recreate the
   container and start it. The tenant data volume and network are kept; the old image stays cached on
   the node.
4. **Verify**: authenticated readiness (`/api/sessions` 200), running state, volume present and
   inspected container image equal to the target; optional functional verifier hook. The upgrade-specific
   target readiness timeout defaults to **600 s** (`ImageUpgradeService`); rollback/recovery verification
   stays bounded at **360 s**. `InstanceService` provisioning/start/restart and the `Reconciler` keep
   their existing **360 s** global defaults; the upgrade operation lease backstop is 25 minutes to cover
   the target timeout plus bounded rollback. Only after this passes is `Instance.image` committed to the
   target and the status set to `ACTIVE` (or back to `STOPPED` for a stopped instance).
5. **Rollback on failure** (any failure after recreate): restore `data.tar` from the verified backup into
   the tenant volume, recreate the container with `fromImage`, start and verify readiness, then commit
   the old image and mark the upgrade `ROLLED_BACK`. Restore keeps the live volume's `.env`/`.env.*`
   files (excluding them from the pre-restore clear) because they are deliberately not in the backup
   archive; runtime secrets (provider key, Telegram token, model/webapp config) are re-injected from the
   encrypted `SecretStore`/runtime config loader on every recreate, so no secret is stored in `data.tar`.
   If restore or the old image also fails, the instance is left `DEGRADED` with reason
   `image_rollback_failed`, the upgrade is `ROLLBACK_FAILED`, the normal reconciler skips automatic
   recovery, and the backup volume is **kept** for operator recovery/retry.
6. **Crash reconciliation**: the existing stale reaper takes over an expired `UPGRADING` lease and calls
   `ImageUpgradeService.recoverStale`. It inspects the actual container image: a healthy target is
   committed, a healthy old image is kept (`FAILED upgrade_interrupted`), a rollback in progress is
   finished, and anything else restores the verified backup and old image. Pending rows whose job was
   lost during a Redis outage are re-enqueued by the maintenance tick.

The backup volume is kept after success as the latest verified pre-upgrade snapshot (overwritten by the
next upgrade) so a completed upgrade can be rolled back later. **Bounded retention and cleanup:**
- One deterministic backup volume per instance, quota-bounded by the plan's `storageMb` (when disk quota
  enforcement is on), excluded from tenant volume usage metrics and from `hermes-data-*` host backups.
- Retention defaults to **7 days** (`IMAGE_UPGRADE_BACKUP_RETENTION_DAYS`, 1–3650). The maintenance tick
  calls `pruneExpiredBackups()`: after a terminal upgrade row's retention window expires (or for a
  `DELETED` instance), it removes the backup volume and sets `ImageUpgrade.backupPrunedAt`. The cleanup is
  idempotent and retries after a runtime outage; rollback after expiry/pruning returns `backup_missing`.
- Instance deletion removes the backup volume in both the normal delete path and the stale-reaper
  `DELETING` recovery path. A failed backup immediately removes the partial backup volume.
- **Capacity admission** for backups is serialized under a global PostgreSQL advisory lock
  (`image-upgrade-capacity`). The preflight reserves worst-case plan storage (`storageMb`) for every
  other active upgrade AND every unexpired retained backup on the node, then subtracts that reservation
  from the fresh node's free XFS space. Concurrent batch/individual requests therefore cannot overcommit
  backup storage; once a backup is pruned/deleted its reservation is released. Retained backups and
  active upgrades count until then.

### Status fields

- Customer (`InstanceView.imageInfo`): `currentImage/currentLabel`, `stableImage/stableLabel`,
  `status` (`up_to_date | update_available | updating | update_failed`), `upgradeId`, `upgradeStatus`,
  `errorCode`, `webMobileSupported`, `stableWebMobileSupported`, `upgradeEligible`,
  `upgradeBlockedReason`.
- Admin (`GET /api/v1/admin/instances`, `GET /api/v1/admin/instances/:id`): the same `imageInfo`, raw
  `image`, and the recent `imageUpgrades` history with sanitized `errorCode`/`errorMessage`. Instances on
  offline nodes or with outdated runtime agents have `upgradeEligible: false` and
  `upgradeBlockedReason: node_offline | runtime_agent_outdated`; they are excluded from admin selection
  ("Pilih semua yang belum terbaru") and individual/batch requests fail closed with `runtime_unavailable`.
- Allowed error codes: `backup_failed`, `restore_failed`, `health_check_timeout`,
  `health_check_rejected`, `image_unavailable`, `image_incompatible`, `capacity_full`,
  `volume_quota_missing`, `network_policy_missing`, `config_unreadable`, `runtime_unavailable`,
  `upgrade_interrupted`, `recreate_failed`, `verify_failed`, `rollback_failed`,
  `rollback_runtime_unavailable`, `manual_rollback_failed`, `instance_busy`, `instance_missing`.
  Request-level errors before a row is created include `image_upgrade_concurrency_limit`.

## Operator procedures

### Migration, deployment and backend rollback order

- The migration `20261219110000_image_upgrades` is additive: it adds enum value `UPGRADING`, table
  `ImageUpgrade` (RLS on, partial unique index) and columns; existing `Instance` rows/data are untouched.
- **Deploy backend separately from image activation.** Deploying the backend with `HERMES_STABLE_IMAGE`
  and `HERMES_STABLE_IMAGE_LABEL` unset keeps `stableImage = HERMES_IMAGE`; existing instances,
  new-provisioning defaults and Mobile Access stay exactly as before. Do not change
  `HERMES_IMAGE`/`HERMES_STABLE_IMAGE` for new provisioning until the official image canary (v1.0.7)
  passes acceptance. Image upgrades are operator-triggered only, and the backend also enforces
  `IMAGE_UPGRADE_MAX_ACTIVE=2` for active upgrade/rollback rows.
- **Backend rollback:** the old backend ignores the new table but does not know the `InstanceStatus.UPGRADING`
  value. Before rolling the backend back, ensure there are no active `ImageUpgrade` rows and no instances
  with `status = 'UPGRADING'` (wait for jobs/reconciler to settle, or finish rollback). Do **not** drop the
  enum value or table during rollback; keep the additive schema so the next deployment is compatible.
  Check: `SELECT count(*) FROM "ImageUpgrade" WHERE status IN ('PENDING','BACKING_UP','UPGRADING','VERIFYING','ROLLING_BACK');`
  and `SELECT count(*) FROM "Instance" WHERE status = 'UPGRADING';` must both be `0`.
- **Remote runtime agents:** the protocol version is now `AGENT_VERSION=2` and includes upgrade operations.
  An older agent answers `version=1` and is rejected during the ready handshake, so its node is treated
  offline (fail closed, upgrade requests answer `runtime_unavailable` rather than falling back). Update the
  agent/backend image on every runtime node before expecting upgrades there; currently only `jkt-1` is
  online (`jkt-2` is cordoned/offline).

### Backend deployment vs. image activation (two separate gates)

Deploying the backend and activating the new image are deliberately separate operations. **Neither is
performed before founder approval.** The backend-only deployment is prepared as Gate 1 (post-approval);
the canary target activation is a separate founder decision (Gate 2) because `HERMES_STABLE_IMAGE` is
also the target authorized for upgrades.

1. **Gate 1 — backend-only deployment (inactive; `HERMES_STABLE_IMAGE` unset).** After explicit founder
   approval to merge/deploy the backend, put the commit through the normal main/deploy flow (or approved
   `deploy.sh <commit>`) with host `/etc/hermes-cloud/backend.env` unchanged for image vars:
   - `HERMES_IMAGE` stays the current v0.23.1 digest (`276d4468…bda08`);
   - `HERMES_STABLE_IMAGE` and `HERMES_STABLE_IMAGE_LABEL` stay **unset** (remove/comment them; do not
     copy the example value from `deploy/backend.env.example`);
   - `MOBILE_ACCESS_IMAGES` stays the current old digest only;
   - add `IMAGE_UPGRADE_MAX_ACTIVE=2` (default when absent is also 2), keep
     `IMAGE_UPGRADE_BACKUP_RETENTION_DAYS=7` (or default), `HERMES_RUNTIME=runsc`, disk/egress enforce.

   Back up `/etc/hermes-cloud/backend.env` first (mode 600, never print it). Deploying applies only the
   additive migration `20261219110000_image_upgrades` (41st migration; production currently has 40 and
   no `ImageUpgrade` table). Verify, with no secrets printed:
   - backend container tag is the new commit, `/readyz` and `/healthz` are 200, backend healthy;
   - `GET /api/v1/admin/system` -> `settings.images.approved` equals the **old** v0.23.1 digest and
     `approvedLabel` is not `v1.0.7`;
   - `GET /api/v1/admin/instances` lists the same 42 live instances on the old digest with
     `imageInfo.status=up_to_date` and `upgradeEligible=false` (no approved newer image yet);
   - `GET /api/v1/tenants/...` operator API and Docker show 42 tenant containers still on the old image
     digest, same 30 running / 12 stopped, no customer container recreated or stopped;
   - DB migration count is 41, no active `ImageUpgrade` rows, no `Instance.status='UPGRADING'`; jkt-2
     remains offline/unschedulable and any offline/outdated runtime agent is not upgrade-eligible;
   - existing customer/billing/waitlist counts unchanged across the deploy. Keep the previous backend
     image tag on disk for rollback.

   **Backend rollback from Gate 1:** with no active upgrade rows, deploy the previous backend commit with
   the previous env; do not drop the additive enum/table while data exists. The old backend ignores the
   new table. No image activation happened at Gate 1.
2. **Host preparation (still inactive; after Gate 1, before Gate 2).** Pull the v1.0.7 digest on `jkt-1`
   (while stable vars remain unset), verify disk headroom and record the current snapshot:
   `IMAGE_UPGRADE_MAX_ACTIVE=2`, retention 7 days, free XFS, available RAM, running instance count,
   docker image digest. Confirm `MOBILE_ACCESS_IMAGES` will contain **both** old and new digests before
   activation. Do not start operator upgrades yet.
3. **Gate 2 — canary target activation (requires explicit founder approval).** Set
   `HERMES_STABLE_IMAGE=v1.0.7 digest`, `HERMES_STABLE_IMAGE_LABEL=v1.0.7`,
   `MOBILE_ACCESS_IMAGES=<old>,<new>` and restart the backend; verify `settings.images.approved` is
   v1.0.7 and `webMobileSupported=true`. Note that this also makes **new provisioning** use v1.0.7
   immediately; existing containers remain on their stored `Instance.image` until an operator requests
   an upgrade. Because the task sequence prohibits activating the new stable image before canary
   acceptance, this gate must be explicitly approved by the founder (or a separate provisioning-image
   override must be approved/implemented first; that override is not part of this PR). Do not request
   any customer upgrade; only the dedicated founder-owned canary instance may be requested at this gate.
4. **Backend rollback during/after rollout:** stop issuing new upgrade requests, wait until no
   `PENDING/BACKING_UP/UPGRADING/VERIFYING/ROLLING_BACK` rows and no `Instance.status='UPGRADING'`,
   then deploy the previous backend commit with the previous env. Existing containers (old or v1.0.7)
   keep running on their stored `Instance.image`; do not drop the additive migration/table/enum while
   an upgraded instance or `ImageUpgrade` history exists. Roll back individual v1.0.7 instances first
   if needed via the existing rollback endpoint while the new backend is still running.

### Configure the approved release

1. Read the official release notes and confirm the latest stable tag and digest (Docker Hub
   `nousresearch/hermes-agent`). As of 2026-12-19 the latest stable release is **v1.0.7**, digest
   `nousresearch/hermes-agent@sha256:23c880e74ba785f7a6a39455a712bf2a1d4c798d63aa29034919a1464383c68f`.
   The release notes say Docker/Hermes Cloud updates by pulling `nousresearch/hermes-agent:stable` and
   recreating the container; v1.0.7 is a patch rollup (148 PRs since v1.0.6), with no separate migration
   step documented. Verify data/config compatibility on the canary before a batch.
2. Pull the digest on the node(s) that host instances (`jkt-1`; any online remote runtime agent needs
   the same digest pre-pulled and the updated backend/agent image because the runtime agent gained new
   operations `imageAvailable`, `backupVolume`, `restoreVolume`, `removeBackupVolume`).
3. Confirm the node has free XFS space for one backup per instance being upgraded (`plan.storageMb`
   maximum; actual archive is usually small).
4. Update host `/etc/hermes-cloud/backend.env` (operator, never commit) with:
   - `HERMES_IMAGE` = the approved digest
   - `HERMES_STABLE_IMAGE` = the approved digest
   - `HERMES_STABLE_IMAGE_LABEL` = e.g. `v1.0.7`
   - `MOBILE_ACCESS_IMAGES` = include the new digest **and keep the previous digest during the rollout
     and rollback window** so rollback preflight remains valid for Web & Mobile instances; remove the
     old digest after the rollout is accepted.
5. Deploy backend (auto-deploy from main or approved `deploy.sh`), apply migration
   `20261219110000_image_upgrades`, check `/readyz` and `GET /api/v1/admin/system` (`settings.images`).
   `HERMES_STABLE_IMAGE` is read at process start: existing containers are unaffected until an upgrade
   is requested; new provisioning uses the new digest immediately.
6. Verify `GET /api/v1/admin/instances` lists every live instance with expected `imageInfo`; all current
   production instances were on `v0.23.1` digest `276d4468…bda08` at inspection.

### Individual upgrade

- Admin UI: `/admin/instance/<id>` → **Versi Hermes** → **Upgrade ke versi stabil**, enter a reason.
- Admin API: `POST /api/v1/admin/instances/:instanceId/image-upgrade` body `{ reason }` (admin session
  with `aal2` or admin API key; audited).
- Operator API (loopback): `POST /api/v1/tenants/:tenantId/instances/:instanceId/image-upgrade` body
  `{ reason }` with `ADMIN_TOKEN`; wrong tenant returns 404.
- MCP: `upgrade_instance_image`.
- Poll the instance detail/overview until `imageInfo.status` is `up_to_date` or `update_failed`; read
  `imageUpgrades` history and instance events (`image.upgrade.*`). A typical upgrade includes downtime
  (stop + archive + recreate + readiness). The old v0.23.1 image was ready in ~45–77 s, but on the
  official **v1.0.7** image the first start on a volume took **~1.5–5.8 minutes** on local staging
  (bundled plugin discovery/updates during `01-hermes-setup`, plus the 1 CPU / 1 GiB limit; one
  STOPPED-instance Webapp run became ready at ~5m50s). The upgrade-specific target readiness timeout is
  therefore **600 s** (`ImageUpgradeService`), while rollback/recovery stays bounded at **360 s** and
  `InstanceService` provisioning/start/restart plus `Reconciler` keep their **360 s** defaults. The
  upgrade operation lease backstop is 25 minutes. Allow up to ~10 minutes per upgraded instance and do
  not confuse a slow first start with a failed upgrade; requests when the concurrency cap is full answer
  `409 image_upgrade_concurrency_limit`.

### Controlled batch rollout

- Admin UI: select outdated instances on `/admin/instance` (or **Pilih semua yang belum terbaru**) and
  **Upgrade N terpilih** with a reason. Offline nodes and outdated runtime agents show ineligible and are
  excluded from selection.
- API: `POST /api/v1/admin/image-upgrades/batch` body `{ instanceIds: [uuid...], reason }` (max 50);
  each row has its own durable upgrade/job, failures are reported per instance and audited.
- **Enforced concurrency cap:** at most `IMAGE_UPGRADE_MAX_ACTIVE` (default **2**) active
  upgrade/rollback rows across the deployment, serialized under advisory lock `image-upgrade-concurrency`.
  A batch larger than the remaining capacity starts only the allowed rows and reports
  `image_upgrade_concurrency_limit` for the rest; no extra row or job is created.
- **Initial phase:** only **one dedicated founder-owned canary** instance may be requested; do not use a
  customer instance and do not submit a batch until that canary's upgrade and manual rollback pass.
  After canary acceptance, batches are still limited to at most 2 active rows (1 canary first, then
  pairs), with monitoring gates and canary rollback evidence before expanding.

### Rollback

- Admin UI on a completed upgrade: **Rollback ke versi sebelumnya** with a reason.
- API: `POST /api/v1/admin/instances/:instanceId/image-upgrade/rollback` body
  `{ reason, upgradeId? }`; operator API counterpart
  `POST /api/v1/tenants/:tenantId/instances/:instanceId/image-upgrade/rollback`.
- Rollback restores the latest verified backup volume into the tenant volume, recreates the container
  with the previous digest, verifies readiness, and marks the upgrade `ROLLED_BACK` with
  `errorCode=manual_rollback` (customer state returns to `update_available`).
- If rollback ends `ROLLBACK_FAILED` / instance `DEGRADED` (`image_rollback_failed`), the reconciler skips
  automatic recovery so the half-recovered container is not started. Once the runtime issue is fixed, retry
  the rollback with the same endpoint and `upgradeId` (accepted for `ROLLBACK_FAILED` rows), or stop the
  instance container and restore manually from the kept backup volume. The backup volume is
  `hermes-upgrade-backup-<instanceId>` and contains `data.tar`, `verified`, `count`. Example manual
  recovery on the node (use the previous image digest, never delete `hermes-data-<id>`):
  ```bash
  docker stop hermes-<id>
  docker run --rm --network none --read-only --tmpfs /tmp -u 0:0 \
    --cap-drop ALL --cap-add CHOWN --cap-add DAC_OVERRIDE --cap-add FOWNER \
    -v hermes-data-<id>:/src -v hermes-upgrade-backup-<id>:/backup:ro \
    --entrypoint /bin/sh <previous-image-digest> -c \
    'test "$(cat /backup/verified)" = ok && tar -tf /backup/data.tar >/dev/null && find /src -mindepth 1 -maxdepth 1 -exec rm -rf {} + && tar -C /src -xpf /backup/data.tar'
  ```
  Then recreate the tenant container with the previous image via the normal restart/upgrade path and
  inspect logs/readiness. The Restic host backup (`hermes-tenant-backup.sh`) remains an independent
  disaster-recovery layer; its restore (`hermes-tenant-restore.sh`) is not part of this fast local
  rollback.

### Recovery / monitoring

- Maintenance tick enqueues pending rows; stale `UPGRADING` rows are reaped after lease expiry
  (`leaseExpiresAt`). Sanitized codes are in `ImageUpgrade.errorCode`/`errorMessage`, `InstanceEvent`
  (`image.upgrade.*`) and `AuditLog` (`image.upgrade.completed|failed|rolled_back|rollback_failed`,
  rollback requests). No secret, Docker error text or image credential is logged.
- Watch failed jobs (`GET /api/v1/admin/jobs/failed`), instances `DEGRADED` with
  `image_rollback_failed`, and `ImageUpgrade` rows `ROLLBACK_FAILED`; those keep the backup volume and
  need operator choice restore vs retry. A retry from a `FAILED`/`ROLLED_BACK` row is a new request;
  active duplicates are idempotent.
- Before disabling `HERMES_STABLE_IMAGE` or rolling back the backend image: pending `ImageUpgrade` rows
  are durable; do not downgrade the runtime agent while rows are active.

## Production canary validation (prepared; DO NOT RUN before founder approval)

This checklist is prepared for the dedicated founder-owned production canary. **Nothing in this
section has been executed on production.** Local/staging acceptance cannot substitute for the real
Telegram, Nous Portal/Web-Mobile, real BYOK/NibieRouter, or production egress-policy checks. Use only a
dedicated founder-owned canary instance (never a paying customer), dedicated canary test credentials,
and never paste secrets, tokens, cookies, or customer data into evidence.

### Approval gates

1. **Gate 1 — backend-only deployment (after founder approval).** Deploy the merged backend commit
   separately with `HERMES_STABLE_IMAGE` and `HERMES_STABLE_IMAGE_LABEL` unset, `HERMES_IMAGE` unchanged
   (old v0.23.1 digest), `MOBILE_ACCESS_IMAGES` unchanged (old digest only), and
   `IMAGE_UPGRADE_MAX_ACTIVE=2`. Apply only the additive migration via the normal deploy; verify
   `settings.images.approved` is the old digest, all 42 customer containers are unchanged on v0.23.1,
   and no `ImageUpgrade` rows exist. Record backend tag, migration count 41, `/readyz`, container counts
   and resource usage.
2. **Gate 2 — canary target activation (separate explicit founder approval).** Set
   `HERMES_STABLE_IMAGE=<v1.0.7 digest>`, `HERMES_STABLE_IMAGE_LABEL=v1.0.7`,
   `MOBILE_ACCESS_IMAGES=<old>,<new>` and restart the backend. Because this also changes new
   provisioning to v1.0.7, do not set it without the founder explicitly approving the canary
   activation window (or a separate provisioning-image override approved/implemented first). Confirm
   `settings.images.approved` is v1.0.7, `webMobileSupported=true`, and only the founder-owned canary
   is selected/eligible. Do not request any customer upgrade or batch.

### Canary selection and pre-upgrade snapshot

- Record canary instance UUID, tenant UUID, owner email (founder-owned), plan, node (`jkt-1`), current
  `status` (ACTIVE preferably; include Webapp/MobileAccess if testing Webapp), `Instance.image` (old
  digest) and `configRevision`/`appliedRevision`.
- Confirm `imageInfo.upgradeEligible=true`, `upgradeBlockedReason=null`, node `jkt-1` online, target
  image present on the node, backup storage headroom and no active `ImageUpgrade` rows.
- Seed/record canary-only markers before upgrade: a conversation marker via the gateway/Telegram/Webapp,
  memory/skill/SOUL/config markers, existing uploaded file(s), `.env` marker and gateway state file.
  Record SQLite `state.db` integrity_check, table count and marker rows without printing secrets.
- Capture pre-upgrade evidence: gateway `/health` version `0.23.1`, authenticated `/api/sessions` 200,
  anonymous `/api/sessions` 401, `ImageUpgrade`/event/audit counts, disk/XFS/RAM, container image digest.

### Upgrade and acceptance checks

Run exactly one individual upgrade for the canary with a clear reason. Poll until terminal state; record
request/start/completion timestamps, duration, `ImageUpgrade` row, events (`image.upgrade.*`), audit row
and failed-job status. Then verify every item below and record PASS/FAIL with artifact/command output
(secrets redacted):

1. **Gateway**
   - `Instance.image` equals approved v1.0.7 digest; `imageInfo.status=up_to_date`;
     `upgradeStatus=COMPLETED`; container inspect digest equals v1.0.7; status ACTIVE.
   - `GET /health` reports version `1.0.7`; authenticated `GET /api/sessions` 200; anonymous request 401;
     `gateway_state.json` has `code_version` 1.0.7 and `api_server` connected; no crash loop/restarts;
     logs show no auth rejection or secret output.
2. **Webapp**
   - On a Webapp/MobileAccess canary: inspect container exposes `9120/tcp` bound to host loopback; on
     loopback, `GET /api/status` returns 200 with `auth_required: true` and `auth_providers: ["nous"]`;
     via the production ingress, `/auth/login` redirects to the registered Nous Portal client with exact
     callback/state/S256; founder signs into the Webapp with Nous account, loads the app, sends a message
     and receives a reply; history survives refresh and a full container restart; a non-owner account is
     denied; official Hermes Mobile owner session works if canary is configured for it. Do not record
     tokens, cookies or client secrets.
3. **Real BYOK inference**
   - Configure a dedicated canary provider key through the normal encrypted `SecretStore` flow (never a
     customer key; never print the key). Run a real completion through the gateway/Webapp and confirm a
     real model reply; verify the provider/key is absent from logs, backup archive listing/content and
     API responses. If the canary uses NibieRouter instead, verify a real router reply and router key
     attachment too.
4. **Telegram**
   - With a dedicated canary test bot token (not a customer bot), confirm gateway Telegram platform
     state connected; send a Telegram message to the bot and receive an agent reply; verify token is
     only in encrypted secret store/runtime env and survives container restart; no token in logs/backup.
5. **Nous authentication**
   - Founder Portal login with the registered personal client succeeds; `/api/auth/me` returns the
     verified non-local Nous subject; resume/ownership verification flow completes
     (`MobileAccess` status `READY`, verified subject/revision match current config); a different Nous
     account is rejected. Confirm old + new digests are in `MOBILE_ACCESS_IMAGES` and canary reports
     Web & Mobile supported on v1.0.7.
6. **Egress policy**
   - Confirm `HERMES_EGRESS_POLICY=enforce` and the canary network bridge matches `hn<12hex>`; from the
     canary container verify metadata `169.254.169.254` and private ranges are blocked while required
     public HTTPS endpoints (model provider, Telegram, Nous Portal and v1.0.7 plugin/discovery network
     needs during `01-hermes-setup`) are reachable; check egress rules counters and no
     `network_policy_missing`/policy errors. Confirm v1.0.7 first-start plugin setup actually completed
     under `runsc` + egress enforce (the local acceptance ran without production egress).
7. **Persistence**
   - Post-upgrade SQLite `state.db` passes `integrity_check`, table count/rows are compatible and the
     pre-upgrade conversation marker survives; gateway session list preserved; memories, skills, SOUL,
     `config.yaml` model and webapp blocks, uploaded files, live `.env`/`.env.*` preserved; a second
     restart keeps data and sessions; customer data was not altered.
8. **Backup verification**
   - Backup volume `hermes-upgrade-backup-<canary uuid>` exists, `verified` is `ok`, `count` matches the
     archive entry count, `tar -tf /backup/data.tar` succeeds and contains expected tenant files while
     excluding `.env*`; backup size is within plan storage/XFS quota; `backupVerifiedAt` set and
     `backupPrunedAt` null; no secrets in archive listing/logs; retention window 7 days recorded.
9. **Manual rollback**
   - Exercise the rollback endpoint/admin action on the completed canary with a reason; poll until
     `ROLLED_BACK` with `errorCode=manual_rollback`; container recreated on previous v0.23.1 digest,
     ACTIVE and healthy; `/health` version 0.23.1; authenticated `/api/sessions` 200; SQLite integrity
     and pre-upgrade conversation/memory/skill/SOUL/config/live `.env`/uploaded file restored;
     post-upgrade marker removed; Webapp listener/port matches old image capability (fail-closed/absent
     if unsupported on v0.23.1); real BYOK/Telegram/Nous flows recover as applicable; audit/events
     recorded; no failed jobs; rollback duration recorded.
10. **Post-canary monitoring and cleanup**
    - Check disk/XFS/RAM/container count return to baseline (+ retained backup reservation), no
      `DEGRADED`/`ROLLBACK_FAILED` rows, no failed jobs, audit/event history complete, and only canary
      resources were touched. Clean up only canary/test artifacts if the founder approves; never touch
      customer containers, volumes, data or the retained backup until retention/acceptance allows.

**Stop immediately** on any `ROLLBACK_FAILED`, repeated readiness timeout, gateway/auth/Webapp
regression, blocked plugin setup/egress under production policy, secret leakage, node capacity
pressure, or unexpected customer-impacting change. Only after canary acceptance **and** manual rollback
verification pass should the founder consider a small controlled batch (still capped at 2 active rows,
pairs only), then expansion.

## Production capacity and concurrency plan (snapshot 2026-12-20, read-only)

Inventory from the read-only production inspection of `jkt-1` (`VM-36-52-ubuntu`, backend
`hermes-cloud-backend:da2b3e2`, 2026-12-20 01:23 WIB / 2026-12-19T18:23Z):

- **Instances:** 42 live instances (30 `ACTIVE`, 12 `STOPPED`) plus 19 `DELETED`; all 42 tenant
  containers are on the old v0.23.1 image digest `276d44685c65…bda08`. Plans: 41 `beta-starter` with
  `storageMb = 3072` and 1 `hosting` with `storageMb = 10240`. Production has **40 migrations** and no
  `ImageUpgrade` table yet; `HERMES_STABLE_IMAGE` is unset, `MOBILE_ACCESS_IMAGES` contains only the old
  digest. Nodes: `jkt-1` local/schedulable, `jkt-2` `agentManaged`/unschedulable (offline/cordoned); no
  instances on `jkt-2`.
- **Node:** 4 vCPU, 15,485 MB RAM total / 9,877 MB used / **5,608 MB available** at snapshot, 30 running
  tenant containers ≈ 8,573 MB tenant memory; load average 0.36–0.58; root filesystem 217G total / 55G
  used / 154G available; XFS tenant volumes 163,776 MiB total with 4,721 MiB used and 4,724 MiB peak.
  Backend `da2b3e2` running/healthy; `hermes-egress.service` and `hermes-pull-deploy.timer` active.
- **Backup reservation math:** admission reserves worst-case `Plan.storageMb` for every active upgrade
  and every unexpired retained backup on the node. If all 42 instances had an active/retained upgrade
  reservation at once: `41 × 3072 + 1 × 10240 = 136,192 MiB`. Free XFS after peak =
  `163,776 − 4,724 = 159,052 MiB`; remaining advertised margin = **22,860 MiB (≈14.4%)**. The
  reservation is a conservative ceiling (an actual archive is much smaller), and pruning/retention
  (default 7 days, `IMAGE_UPGRADE_BACKUP_RETENTION_DAYS`) releases it. Do not rely on all 42
  reservations being available at once; a 42-instance batch is unnecessary stress.
- **Images/disk:** pulling v1.0.7 adds ≈3.2 GB to the root disk and keeps the old digest for rollback;
  root has 154G available, so image storage is not a constraint. Per-instance downtime is dominated by
  container stop/archive/recreate + Hermes readiness: first v1.0.7 start measured ~1.5–5.8 minutes on
  1 CPU / 1 GiB local staging (slowest observed ~5m50s); the upgrade-specific timeout is 600 s and
  rollback/recovery stays bounded at 360 s. Plan batches assuming 2–10 minutes per instance and watch
  the canary readiness time.
- **Worker concurrency:** the instance worker defaults to concurrency `4`, but managed upgrade/rollback
  rows are now capped in code at `IMAGE_UPGRADE_MAX_ACTIVE=2` active rows across the deployment
  (`image-upgrade-concurrency` advisory lock). The initial phase allows only **one dedicated
  founder-owned canary** and no customer instance. After canary acceptance and rollback verification,
  keep at most 2 active upgrades (pairs), submit small explicit batches, wait for terminal rows, check
  node disk/RAM/readiness/events, then submit the next group. Do not submit all 42 at once.
- **Monitoring gates between batches:** `GET /api/v1/admin/system`, `GET /api/v1/admin/instances`
  (`imageInfo`), instance events (`image.upgrade.*`), failed jobs
  (`GET /api/v1/admin/jobs/failed`), node XFS free/total (reservations + actual usage),
  `ROLLBACK_FAILED` rows/instances `DEGRADED` with `image_rollback_failed`. Stop rollout on any
  `ROLLBACK_FAILED`, repeated health failure, node disk pressure below one plan-sized reserve, or
  gateway/auth regression.
- **Rollback evidence required before expanding:** after the first canary upgrade and a second
  instance, exercise the rollback endpoint on at least the canary (restore verified backup, previous
  digest healthy, data/conversations/memories/skills/config intact). Backup rollback window is the
  retention period (default 7 days); after pruning, rollback answers `backup_missing`.

## Migration and risk notes

- **v0.23.1 → v1.0.7** is a large jump (148 merged PRs in v1.0.7; Webapp/OAuth features arrived between
  v0.23.1 and v1.0.6). Datasets in `/opt/data` include SQLite databases; backup is taken after stopping
  the container so the archive is crash-consistent. Backup verification extracts the full archive into a
  temporary directory inside the backup volume and compares restored file/symlink counts with the
  archive listing, then removes the copy; it does not run application-level schema migrations. If a new
  Hermes version irreversibly migrates data, rollback restores the pre-upgrade archive, discarding writes
  made after the upgrade.
- **Backup excludes `.env*`** (same policy as the existing tenant Restic backup). `.env`/`.env.*` files
  stay in the live volume on upgrade, and rollback restore preserves the live `.env`/`.env.*` files while
  restoring other backed-up files; the archive itself never contains them. Provider/Telegram secrets
  also live in env and are re-injected from the encrypted `SecretStore`/runtime config loader on every
  recreate.
- **Downtime / first start of v1.0.7**: the container is stopped for backup and replacement and
  recreated before readiness. The old v0.23.1 image was ready in ~45–77 s; official v1.0.7 took
  ~1.5–5.8 minutes on its first start on a volume on local staging (bundled plugin discovery/updates in
  `01-hermes-setup`; one STOPPED Webapp run took ~5m50s). The **upgrade-specific target readiness
  timeout defaults to 600 s** (`ImageUpgradeService`), while rollback/recovery verification stays bounded
  at **360 s**; `InstanceService` provisioning/start/restart and `Reconciler` keep their **360 s**
  defaults. The upgrade lease backstop is 25 minutes. Rollback restores the previous image in ~1–2
  minutes. Only `/opt/data` is archived (SQLite `state.db` plus helper DBs); plugin updates live under
  `/opt/data`. NibieRouter `inst-` key remains in env/config; no router provisioning changes.
- **Capacity**: the backup volume reserves one plan-sized quota while present; preflight requires fresh
  node host telemetry in fleet mode and fails closed (`capacity_full`) rather than overfilling the node.
  The backup volume is not counted in tenant usage or scheduler plan reservations.
- **Web & Mobile**: the image allowlist is exact `Instance.image`. Keep old + new digests in
  `MOBILE_ACCESS_IMAGES` during rollout; otherwise upgrade or rollback for instances with MobileAccess
  rows is refused (`image_incompatible`). After acceptance, remove the old digest.
- **Multi-node / eligibility**: remote runtime agents run the backend image; the new runtime operations
  require the agent to run this version. `jkt-2` is currently `agentManaged`, unschedulable/offline and
  holds no instances. Pre-pull `HERMES_STABLE_IMAGE` on every schedulable node. `imageAvailable`,
  `backupVolume`, `restoreVolume`, `removeBackupVolume` were added to the mTLS protocol with
  `AGENT_VERSION=2`; older agents (`version=1`) are rejected during the ready handshake and classified
  as `agent_outdated`. `RuntimeFleet` exposes `reason: node_offline | agent_outdated`; `ImageInfo`
  marks those instances `upgradeEligible=false` with `upgradeBlockedReason`, the admin UI excludes them
  from selection, and preflight/rollback requests fail closed with `runtime_unavailable` until the node
  and agent are current.
- **Verified locally on isolated Docker staging with the real official digests** (see `docs/CURRENT_STATE.md` top entry): v0.23.1 -> v1.0.7 ACTIVE upgrade (health/version, data/config/memories/skills/SQLite `state.db` integrity and conversations, synthetic BYOK inference), manual rollback with backup restore and live `.env` preservation, STOPPED instance upgrade/rollback preserving lifecycle and data, backup-failure and readiness-failure recovery, and interrupted-upgrade reconciliation (41/41 checks in the full run). The final `--final-only` checks passed **11/11** (0 failed): STOPPED-instance Webapp upgrade to v1.0.7 (~196 s) exposed port 9120 bound to host loopback 25123, answered `/api/status` with `auth_required: true` + `nous` during health verification, kept the container stopped on the new digest and persisted the webapp config; fresh v1.0.7 provisioning reached `ACTIVE` in ~71 s with the unchanged 360 s `InstanceService` default and synthetic BYOK chat succeeded. **Not verified in this change**: real Telegram bot reconnection, Nous Portal/Web-Mobile sign-in and owner/verifier flows, real NibieRouter/BYOK provider inference after v1.0.7 upgrade, and production egress policy with v1.0.7 first-start plugin setup (no dedicated staging credentials/public production ingress were available locally; inference used a synthetic OpenAI-compatible mock, and production egress was not reproduced). Production host env changes, production image pull/activation and canary/batch rollout on production are prepared only and require founder approval.

## Local verification evidence

See `docs/CURRENT_STATE.md` top entry for the exact PR head, timings, capacity snapshot and full command results. Summary:
- Backend `pnpm build` passed (pre-merge, merged with `origin/main` `9a04bd6` in merge commit `8262c3e`, and after release-control edits).
- Linux/WSL full backend unit suite: 62 files / 678 tests pre-merge, 63 / 685 merged, and **64 files / 688 tests passed** after release controls (including Linux-only egress suites and new eligibility/config tests; no skips).
- Integration: current-tree targeted regression **5 files / 49 tests passed**: image-upgrade **19/19** (17 prior + rollout concurrency cap and offline/outdated agent eligibility), free-first 3/3, admin-api-keys 7/7, admin-api and multi-node-fleet; Docker backup/restore test 1/1 and earlier full 73-file regression passed on the merged tree before release-control edits (17 files / 408 tests; 45 non-Docker files / 347 tests; 11 Docker files / 92 passed and 2 skipped `egress-canary` real-daemon cases, not counted as passed).
- Dashboard: `pnpm typecheck`, `pnpm lint`, 324/324 tests; landing typecheck/lint/tests 91/91 (unchanged); e2e typecheck passed.
- Migration compatibility re-checked on a fresh PostgreSQL 16 database: first 40 migrations + existing ACTIVE `Instance` row + migration `20261219110000_image_upgrades`: existing row intact (ACTIVE/old image), `UPGRADING` enum present, RLS enabled, historic `COMPLETED` row allowed, one active `PENDING` row allowed, duplicate active `PENDING` rejected by `ImageUpgrade_one_active_per_instance`.
- Real official-image staging acceptance (`test/validation/image-upgrade-staging.ts`, isolated PostgreSQL + Docker Desktop, official v0.23.1 digest `276d4468…bda08` → v1.0.7 digest `23c880e…3c68f`, synthetic BYOK mock, no customer data/credentials): earlier full run passed 41/41 persisted checks through interrupted-upgrade reconciliation before a host/Docker Desktop restart; the final `--final-only` run passed **11/11** checks including STOPPED-instance v1.0.7 Webapp listener (`/api/status` `auth_required+nous`, port 9120 -> `127.0.0.1:25123`, stopped on new digest, config persisted) and fresh v1.0.7 provisioning (`ACTIVE` in 70,959 ms with default 360 s timeout, version 1.0.7, BYOK chat works). Upgrade-specific readiness timeout is 600 s with rollback/recovery bounded at 360 s; `IMAGE_UPGRADE_MAX_ACTIVE` defaults to 2 and `ImageInfo` excludes offline nodes/outdated agents.
- UI preview screenshots (desktop 1440px + mobile 390px, customer and operator, mock fixture preview) are kept locally under `C:\Users\muhammad.habiibullah\AppData\Local\Temp\opencode\screenshots\`.
