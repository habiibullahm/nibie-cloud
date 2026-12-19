# Managed Hermes image upgrade runbook

Status: implementation and local verification only. **Not deployed to production.** Production customer
instances must not be upgraded until the founder approves the rollout below.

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

1. **Preflight** (`request` and again before mutation): target equals the approved digest; image is
   already present on the instance node (`imageAvailable`); if the instance has a `MobileAccess` row, the
   target is in `MOBILE_ACCESS_IMAGES`; in fleet mode the node is online with fresh host telemetry and
   enough free XFS space for one plan-sized backup volume (`capacityCheck`, fail closed).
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
   inspected container image equal to the target; optional functional verifier hook. Only after this
   passes is `Instance.image` committed to the target and the status set to `ACTIVE` (or back to
   `STOPPED` for a stopped instance).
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
  `errorCode`, `webMobileSupported`, `stableWebMobileSupported`.
- Admin (`GET /api/v1/admin/instances`, `GET /api/v1/admin/instances/:id`): the same `imageInfo`, raw
  `image`, and the recent `imageUpgrades` history with sanitized `errorCode`/`errorMessage`.
- Allowed error codes: `backup_failed`, `restore_failed`, `health_check_timeout`,
  `health_check_rejected`, `image_unavailable`, `image_incompatible`, `capacity_full`,
  `volume_quota_missing`, `network_policy_missing`, `config_unreadable`, `runtime_unavailable`,
  `upgrade_interrupted`, `recreate_failed`, `verify_failed`, `rollback_failed`,
  `rollback_runtime_unavailable`, `manual_rollback_failed`, `instance_busy`, `instance_missing`.

## Operator procedures

### Migration, deployment and backend rollback order

- The migration `20261219110000_image_upgrades` is additive: it adds enum value `UPGRADING`, table
  `ImageUpgrade` (RLS on, partial unique index) and columns; existing `Instance` rows/data are untouched.
- **Deploy backend separately from image activation.** Deploying the backend with `HERMES_STABLE_IMAGE`
  unset keeps `stableImage = HERMES_IMAGE`; existing instances and new-provisioning defaults stay exactly
  as before. Do not change `HERMES_IMAGE`/`HERMES_STABLE_IMAGE` for new provisioning until the official
  image canary (v1.0.7) passes acceptance. Image upgrades are operator-triggered only.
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

### Backend deployment vs. image activation (two separate steps)

Deploying the backend and activating the new image are deliberately separate operations:

1. **Backend deployment (inactive).** Deploy this branch/commit and apply migration
   `20261219110000_image_upgrades` with `HERMES_STABLE_IMAGE` and `HERMES_STABLE_IMAGE_LABEL` **unset**
   (and existing `HERMES_IMAGE` / `MOBILE_ACCESS_IMAGES` unchanged). The approved image then defaults to
   the current old digest: existing containers, new provisioning defaults and Mobile Access stay
   untouched; upgrade requests targeting the old image are not an activation. Verify `/readyz`, the
   admin system settings, and that existing instances still report the old digest. Keep the new v1.0.7
   image unpulled/not active if desired; the backend is safe to roll back while no upgrade rows exist.
2. **Host preparation (still inactive).** Pull the v1.0.7 digest on every schedulable runtime node,
   verify disk headroom and record the current snapshot: `IMAGE_UPGRADE_BACKUP_RETENTION_DAYS=7`
   (default), free XFS, available RAM, running instance count. Confirm `MOBILE_ACCESS_IMAGES` contains
   both old and new digests before activation.
3. **Image activation.** Set `HERMES_STABLE_IMAGE=<new digest>`, `HERMES_STABLE_IMAGE_LABEL=v1.0.7`
   (and `HERMES_IMAGE=<new digest>`), restart the backend, and verify `settings.images.approved`.
   Activation makes **new provisioning** use v1.0.7 as well; existing containers remain on their
   stored `Instance.image` until an operator requests an individual/batch upgrade. Do not activate
   until the isolated real-image acceptance (see `docs/CURRENT_STATE.md`) and founder approval are
   complete.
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
  official **v1.0.7** image the first start on a volume took **~1.5–4 minutes** on local staging
  (bundled plugin discovery/updates during `01-hermes-setup`, plus the 1 CPU / 1 GiB limit). Health
  timeouts for upgrades, provisioning/start/restart and reconciliation are therefore **360 s** by
  default (`ImageUpgradeService`, `InstanceService`, `Reconciler`); allow up to ~5–6 minutes per
  instance and do not confuse a slow first start with a failed upgrade.

### Controlled batch rollout

- Admin UI: select outdated instances on `/admin/instance` (or **Pilih semua yang belum terbaru**) and
  **Upgrade N terpilih** with a reason.
- API: `POST /api/v1/admin/image-upgrades/batch` body `{ instanceIds: [uuid...], reason }` (max 50);
  each row has its own durable upgrade/job, failures are reported per instance and audited. Start with
  a small explicit set (e.g. 1 canary, then 3–5, then the rest) rather than all at once.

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

## Canary rollout (requires founder approval)

1. Follow the two-step deployment above: first deploy backend + migration with `HERMES_STABLE_IMAGE`
   unset (old digest remains approved; no behavior change), pre-pull the v1.0.7 digest on `jkt-1`, then
   activate `HERMES_STABLE_IMAGE`/`HERMES_IMAGE`/`HERMES_STABLE_IMAGE_LABEL` and
   `MOBILE_ACCESS_IMAGES` (old + new) only after the isolated acceptance and **founder approval**. Do not
   batch production yet.
2. Choose one designated internal/test instance (e.g. a throwaway internal Starter Free instance; never
   start with a paying customer). Record its id, current image, status, and that `MOBILE_ACCESS_IMAGES`
   includes both old and new digests.
3. Run individual upgrade with a reason. Verify:
   - `imageInfo.status=up_to_date`, `Instance.image` equals the approved digest, container inspect image
     equals it, status `ACTIVE`, authenticated `/api/sessions` 200;
   - persistent data survives: existing conversations/sessions (`state.db`), memories, skills,
     `config.yaml`, uploaded files; provider/Telegram env and `config.yaml` model block survived;
   - Telegram bot reconnects (send a message), NibieRouter/BYOK completion works (real first reply);
   - for a Mobile Access instance: Webapp loads, Nous login/ownership verification still works, Mobile
     owner session works, non-owner remains blocked; `MOBILE_ACCESS_IMAGES` compatibility is shown as
     supported;
   - audit rows + instance events exist; no failed jobs; node disk return to normal after backup.
4. Exercise rollback on the canary: verify data restored and previous image recreated/healthy.
5. Upgrade a small internal batch (3–5), monitor RAM/disk/readiness/logs and restart counts; only then
   expand in controlled batches. Stop on unexpected `ROLLBACK_FAILED`, repeated health failures, node
   capacity pressure, or gateway/auth regressions.

## Production capacity and concurrency plan (snapshot 2026-12-19, read-only)

Inventory from the read-only production inspection of `jkt-1` (`VM-36-52-ubuntu`):

- **Instances:** 42 live instances (30 `ACTIVE`, 12 `STOPPED`), all stored on the old v0.23.1 digest
  `276d4468…bda08`; 41 on `beta-starter` with `storageMb = 3072` and 1 on `hosting` with
  `storageMb = 10240`. 4 instances had `configRevision > appliedRevision` (safe: upgrade recreates from
  the current revision, which may bring their pending config along).
- **Node:** 1 online node (`jkt-1`), 4 vCPU, 15,485 MB RAM (9,890 MB used, **5,595 MB available** at
  snapshot, 30 running tenant containers ≈ 8,571 MB), root disk 221,621 MiB / 55,584 MiB used (≈166 GB
  free), XFS tenant volumes 163,776 MiB total with 4,715 MiB used and 4,716 MiB peak.
- **Backup reservation math:** admission reserves worst-case `Plan.storageMb` for every active upgrade
  and every unexpired retained backup on the node. If all 42 instances had an active/retained upgrade
  reservation at once: `41 × 3072 + 1 × 10240 = 136,192 MiB`. Free XFS after peak =
  `163,776 − 4,716 = 159,060 MiB`; remaining advertised margin = **22,868 MiB (≈14.4%)**. The
  reservation is a conservative ceiling (an actual archive is much smaller), and pruning/retention
  (default 7 days, `IMAGE_UPGRADE_BACKUP_RETENTION_DAYS`) releases it. Do not rely on all 42
  reservations being available at once; a 42-instance batch is unnecessary stress.
- **Images/disk:** pulling v1.0.7 adds ≈3.2 GB to the root disk and keeps the old digest for rollback;
  root has ≈166 GB free, so image storage is not a constraint. Per-instance downtime is dominated by
  container stop/archive/recreate + Hermes readiness: first v1.0.7 start measured ~1.5-5.8 minutes on
  1 CPU / 1 GiB local staging (slowest observed ~5m50s, leaving little margin under the 360 s health
  timeout); plan batches assuming 2-6 minutes per instance and watch the canary readiness time.
- **Worker concurrency:** the instance worker defaults to concurrency `4`, so one large batch can run
  up to four upgrades at the same time on `jkt-1`. For the initial production rollout keep the
  operator concurrency cap at **2 active `ImageUpgrade` rows** (start with 1 canary, then 2 in
  parallel only after the canary passes). Submit small explicit batches, wait for active rows to
  reach a terminal state, check node disk/RAM/readiness and events, then submit the next group. Once
  evidence is stable, batches up to the worker's 4-way concurrency can be considered; do not submit
  all 42 at once.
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
  `01-hermes-setup`; one STOPPED Webapp run took ~5m50s). The upgrade/provisioning/reconcile health timeout defaults were raised from
  120 s to **360 s** so a healthy first v1.0.7 start is not rolled back; rollback still restores the
  previous image in ~1–2 minutes. Only `/opt/data` is archived (SQLite `state.db` plus helper DBs);
  plugin updates live under `/opt/data`. NibieRouter `inst-` key remains in env/config; no router
  provisioning changes.
- **Capacity**: the backup volume reserves one plan-sized quota while present; preflight requires fresh
  node host telemetry in fleet mode and fails closed (`capacity_full`) rather than overfilling the node.
  The backup volume is not counted in tenant usage or scheduler plan reservations.
- **Web & Mobile**: the image allowlist is exact `Instance.image`. Keep old + new digests in
  `MOBILE_ACCESS_IMAGES` during rollout; otherwise upgrade or rollback for instances with MobileAccess
  rows is refused (`image_incompatible`). After acceptance, remove the old digest.
- **Multi-node**: remote runtime agents run the backend image; the new runtime operations require the
  agent to run this version. `jkt-2` is currently offline/cordoned. Pre-pull `HERMES_STABLE_IMAGE` on
  every schedulable node. `imageAvailable`, `backupVolume`, `restoreVolume`, `removeBackupVolume` were
  added to the mTLS protocol with `AGENT_VERSION=2`; older agents (`version=1`) are rejected during the
  ready handshake, so their node is treated offline until updated.
- **Verified locally on isolated Docker staging with the real official digests** (see `docs/CURRENT_STATE.md` top entry): v0.23.1 -> v1.0.7 ACTIVE upgrade (health/version, data/config/memories/skills/SQLite `state.db` integrity and conversations, synthetic BYOK inference), manual rollback with backup restore and live `.env` preservation, STOPPED instance upgrade/rollback preserving lifecycle and data, backup-failure and readiness-failure recovery, and interrupted-upgrade reconciliation (the optional real-image Webapp listener-port and fresh-v1.0.7-provisioning checks did not finish before a host/Docker Desktop restart and remain follow-ups). **Not verified in this change**: real Telegram bot reconnection, Nous Portal/Web-Mobile sign-in and owner/verifier flows, or real NibieRouter inference after v1.0.7 upgrade (no dedicated staging credentials were available; inference used a synthetic OpenAI-compatible mock); production host env changes, production image pull/activation and batch rollout on production (require founder approval).

## Local verification evidence

See `docs/CURRENT_STATE.md` top entry for the exact PR head, timings, capacity snapshot and full command results. Summary:
- Backend `pnpm build` passed (pre-merge and merged with `origin/main` `9a04bd6` in merge commit `8262c3e`).
- Linux/WSL full backend unit suite: 62 files / 678 tests passed pre-merge and 63 files / 685 tests passed on the merged tree (including Linux-only egress suites; no skips).
- Integration: new image-upgrade tests 17/17 + Docker backup/restore test 1/1; full 73-file regression split across batches (17 files / 408 tests; 45 non-Docker files / 347 tests with the `admin-api-keys` `settings.images` expectation fixed; 11 Docker files / 92 passed and 2 skipped `egress-canary` real-daemon cases, not counted as passed). On the merged tree targeted integration passed: image-upgrade 17/17, free-first 3/3, admin-api-keys 7/7 (expectation aligned with PR #174's `hideProPlans` setting).
- Merged tree also passed web typecheck/lint/tests 324/324, landing typecheck/lint/tests 91/91 and e2e typecheck.
- Migration compatibility checked on a fresh PostgreSQL database with the pre-PR schema and an existing `Instance` row.
- Real official-image staging acceptance (`test/validation/image-upgrade-staging.ts`, isolated PostgreSQL + Docker Desktop, official v0.23.1 digest `276d4468…bda08` → v1.0.7 digest `23c880e…3c68f`, synthetic BYOK mock, no customer data/credentials): 41/41 persisted checks passed (0 failed) through interrupted-upgrade reconciliation; the run was cut off by a host/Docker Desktop restart before the final summary and before the optional v1.0.7 Webapp listener-port and fresh-v1.0.7-provisioning checks finished, so those two remain real-image follow-ups (covered by fake-runtime integration tests).
- UI preview screenshots (desktop 1440px + mobile 390px, customer and operator, mock fixture preview) are kept locally under `C:\Users\muhammad.habiibullah\AppData\Local\Temp\opencode\screenshots\`.
