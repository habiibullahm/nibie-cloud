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
  `imageUpgrades` history and instance events (`image.upgrade.*`). A typical upgrade includes a short
  downtime (stop + archive + recreate + readiness; official Hermes readiness is ~45–77 s on a 1 CPU
  1 GiB canary, allow a few minutes).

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

1. Ship backend + migration with `HERMES_STABLE_IMAGE` set **only when approved**; deploy the image
   digest on `jkt-1`. Do not batch production yet.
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

## Migration and risk notes

- **v0.23.1 → v1.0.7** is a large jump (148 merged PRs in v1.0.7; Webapp/OAuth features arrived between
  v0.23.1 and v1.0.6). Datasets in `/opt/data` include SQLite databases; backup is taken after stopping
  the container so the archive is crash-consistent. Restore is verified by command exit + `tar -tf`; it
  does not run application-level schema migrations. If a new Hermes version irreversibly migrates data,
  rollback restores the pre-upgrade archive, discarding writes made after the upgrade.
- **Backup excludes `.env*`** (same policy as the existing tenant Restic backup). If a customer/agent
  wrote `.env` inside the volume, it stays in the live volume on upgrade, but a rollback restore will not
  recreate it; document/support recovery. Provider/Telegram secrets live in env, not the volume.
- **Downtime**: the container is stopped for backup and replacement and recreated before readiness; a
  1 CPU / 1 GiB instance can take 45–77 s just to become ready, plus archive/recreate time. NibieRouter
  `inst-` key remains in env/config; no router provisioning changes.
- **Capacity**: the backup volume reserves one plan-sized quota while present; preflight requires fresh
  node host telemetry in fleet mode and fails closed (`capacity_full`) rather than overfilling the node.
  The backup volume is not counted in tenant usage or scheduler plan reservations.
- **Web & Mobile**: the image allowlist is exact `Instance.image`. Keep old + new digests in
  `MOBILE_ACCESS_IMAGES` during rollout; otherwise upgrade or rollback for instances with MobileAccess
  rows is refused (`image_incompatible`). After acceptance, remove the old digest.
- **Multi-node**: remote runtime agents run the backend image; the new runtime operations require the
  agent to run this version. `jkt-2` is currently offline/cordoned. Pre-pull `HERMES_STABLE_IMAGE` on
  every schedulable node. `imageAvailable`, `backupVolume`, `restoreVolume`, `removeBackupVolume` were
  added to the mTLS protocol (not a new agent version, but old agents will answer `invalid_request`).
- **Not verified in this change**: real v1.0.7 upgrade on production or a real Hermes container in local
  tests (the Docker backup/restore verification used the Hermes stub); real Telegram/Nous Portal/
  Web & Mobile flows after v1.0.7 upgrade; production host env changes; batch rollout on production.

## Local verification evidence

See `docs/CURRENT_STATE.md` top entry for the exact test commands/results and the draft PR.
