# Managed Hermes image upgrade runbook

Status: **Gate 1 is live** (PR #173 merged as `3602390` on 2026-12-20; production runs `fabbf8c` with upgrades inactive). **Gate 2 has started:** the founder canary exists (step 2, 2026-12-22), but no candidate image is pulled or configured and every tenant container is still on v0.23.1. Each remaining gate needs explicit founder approval, and customer instances must not be upgraded until the Gate 3 canary checks pass.

## Architecture and safety controls

Existing Nibie Cloud instances persist the image digest they were created with (`Instance.image`). Changing `HERMES_IMAGE` alone never touched running containers. This feature adds an operator-controlled lifecycle with strict separation between **stable provisioning** and **candidate canary upgrades**:

- **`HERMES_STABLE_IMAGE` / `HERMES_STABLE_IMAGE_LABEL`** (default: `HERMES_IMAGE`): operator-approved digest used for **new customer provisioning** and general upgrades. Must be digest-pinned in production.
- **`HERMES_CANDIDATE_IMAGE` / `HERMES_CANDIDATE_IMAGE_LABEL`** (optional, digest-pinned in production): candidate digest authorized **only** for `IMAGE_UPGRADE_CANARY_INSTANCE_ID`. It is **never** passed to `InstanceService` and never changes what image new customer instances use.
- **`IMAGE_UPGRADE_CANARY_INSTANCE_ID`** (optional UUID; required when `HERMES_CANDIDATE_IMAGE` is set): restricts all managed upgrade requests to one explicitly designated instance. In production, `ADMIN_EMAILS` is required and the service verifies the instance's tenant owner belongs to `ADMIN_EMAILS` (failing closed with `409 canary_owner_required` otherwise). All other instances fail closed with `409 canary_restricted`, and concurrency is forced to `1`.
- **`IMAGE_UPGRADE_MAX_ACTIVE`** (default `1`, range `1–50`): global cap on active `ImageUpgrade` rows (`PENDING`, `BACKING_UP`, `UPGRADING`, `VERIFYING`, `ROLLING_BACK`), serialized under PostgreSQL advisory lock `image-upgrade-concurrency`. Excess requests fail with `409 image_upgrade_concurrency_limit` before creating rows or jobs. Config refuses values `> 1` while `IMAGE_UPGRADE_CANARY_INSTANCE_ID` is set.
- **`IMAGE_UPGRADE_BACKUP_RETENTION_DAYS`** (default `7`, range `1–3650`): days the temporary per-instance backup volume `hermes-upgrade-backup-<instance uuid>` is kept for manual rollback after a terminal upgrade. `pruneExpiredBackups()` runs on the maintenance tick, removes expired (and deleted-instance) backup volumes, and sets `backupPrunedAt`. Rollback after expiry returns `backup_missing`.
- **Authorization:** operator-only (admin panel session at `aal2`, admin API key on `/api/v1/admin/*`, admin MCP, or loopback operator API with `ADMIN_TOKEN`). Customers see read-only version/status/compatibility info and never need SSH, Docker, or manual updates.
- **No destructive operations:** never calls container removal with tenant volume deletion. Only the container (`recreate`) and temporary backup volumes are replaced/removed.
- **Conflict blocking:** while an upgrade row is active, start/stop/restart/delete, provider/Telegram saves, Mobile Access edits, plan changes/upgrades, and checkout plan changes answer `409 image_upgrade_in_progress`.

### Upgrade execution flow

1. **Preflight** (at `request` and again before mutation):
   - Canary restriction (`canary_restricted`, `canary_owner_required`) enforced before target matching.
   - Target image matches the authorized digest (`HERMES_STABLE_IMAGE`/`HERMES_IMAGE`, or `HERMES_CANDIDATE_IMAGE` on the founder-owned canary). Digest pin enforced in production.
   - Runtime node is online and agent version matches `AGENT_VERSION=2` (`node_offline` / `runtime_agent_outdated` -> `runtime_unavailable`).
   - Target image is already pulled on the node (`imageAvailable` -> `image_unavailable`).
   - For instances with a `MobileAccess` row, target image is in `MOBILE_ACCESS_IMAGES` (`image_incompatible`).
   - Fleet-mode capacity admission serialized under PostgreSQL advisory lock `image-upgrade-capacity`, reserving worst-case `Plan.storageMb` per active upgrade and unexpired retained backup **on the same node** (`capacity_full` if insufficient).
   - Global concurrency cap enforced under `image-upgrade-concurrency` (`image_upgrade_concurrency_limit`).
2. **Backup:** stop the container for SQLite crash consistency, archive `/opt/data` (excluding `.env` and `.env.*` by policy) into `hermes-upgrade-backup-<instance uuid>` (quota-bounded by `Plan.storageMb`; an undersized existing backup volume is recreated before archiving when disk quotas are enforced). Integrity is verified by **extracting the entire archive** into `/backup/verify`, comparing regular-file/symlink counts against `tar -tf`, and removing `/backup/verify` before writing `verified=ok`. Backup failure immediately removes the partial backup volume, restarts and re-verifies the old container if it was running (`DEGRADED` / `backup_recovery_failed` if recovery fails), keeps `STOPPED` instances stopped, and never recreates with the target image.
3. **Recreate:** build the normal runtime spec from the existing config revision (secrets, model block, webapp block, DNS, `runsc`, quotas, egress bridge, labels) with `image = toImage`; recreate and start. The tenant data volume and network stay intact.
4. **Verify:** authenticated `/api/sessions` 200 readiness check, running state, volume present, inspected container image equal to `toImage`, and optional functional verifier. Upgrade-specific target readiness timeout is **600 s** (real v1.0.7 first starts took ~1.5–5.8 min locally); rollback/recovery stays bounded at **360 s**; `InstanceService` and `Reconciler` retain their **360 s** global defaults; upgrade lease backstop is 25 minutes. `Instance.image` is committed only after verification passes (`ACTIVE`, or stopped back to `STOPPED` for originally stopped instances).
5. **Automatic rollback on post-recreate failure:** restores `data.tar` from the verified backup into the tenant volume while preserving live `.env`/`.env.*` files, recreates the container with `fromImage` (re-injecting secrets from `SecretStore`), verifies readiness within 360 s, commits `fromImage`, preserves original `STOPPED` vs `ACTIVE` lifecycle, and marks `ROLLED_BACK`. If rollback itself fails, the instance is left `DEGRADED` (`image_rollback_failed`), the reconciler skips automatic start, the backup volume is kept, and retrying rollback via the same endpoint preserves the original `STOPPED`/`ACTIVE` target status.
6. **Crash reconciliation:** the stale reaper takes over expired `UPGRADING` leases and calls `recoverStale()`, inspecting the actual container image to commit a healthy target, keep a healthy old image (`FAILED` / `upgrade_interrupted`), finish an active rollback, or restore from backup. The maintenance tick re-enqueues pending durable rows after any Redis outage.

### Status fields and error codes

- `ImageInfo` (customer & admin): `currentImage`, `currentLabel`, `stableImage`, `stableLabel`, `status` (`up_to_date | update_available | updating | update_failed`), `upgradeId`, `upgradeStatus`, `errorCode`, `webMobileSupported`, `stableWebMobileSupported`, `upgradeEligible`, `upgradeBlockedReason`.
- Canary-only fields (omitted on all non-canary instances so customer views never leak candidate metadata): `canary: true`, `candidateImage`, `candidateLabel`, `candidateWebMobileSupported`.
- `GET /api/v1/admin/system` `settings.images`: `approved`, `approvedLabel`, `webMobileSupported`, `candidate`, `candidateLabel`, `candidateWebMobileSupported`, `canaryInstanceId`, `maxActiveUpgrades`.
- Sanitized blocked/failure codes: `canary_restricted`, `canary_owner_required`, `image_upgrade_concurrency_limit`, `image_up_to_date`, `upgrade_in_progress`, `node_offline`, `runtime_agent_outdated`, `runtime_unavailable`, `image_unavailable`, `image_incompatible`, `capacity_full`, `backup_failed`, `restore_failed`, `health_check_timeout`, `health_check_rejected`, `volume_quota_missing`, `network_policy_missing`, `config_unreadable`, `upgrade_interrupted`, `recreate_failed`, `verify_failed`, `rollback_failed`, `rollback_runtime_unavailable`, `manual_rollback_failed`, `backup_missing`, `instance_busy`, `instance_missing`.

## Verified production baseline and capacity (read-only snapshot 2026-12-20T08:01:01Z)

Read-only inspection of `jkt-1` (no production files, env vars, DB rows, or containers modified):

- **Runtime/deploy:** `hermes-cloud-backend:da2b3e2` running/healthy; `caddy:2.10` healthy; `redis:7.4` healthy.
- **Database & migrations:** **40 migrations** applied; no `ImageUpgrade` table yet.
- **Current env (non-secret keys only):**
  - `HERMES_IMAGE=nousresearch/hermes-agent@sha256:276d44685c65c0cb2a25f190b63c65c8906f9dc76486fb1c05ae71b5826bda08` (v0.23.1)
  - `MOBILE_ACCESS_ENABLED=true`, `MOBILE_ACCESS_DOMAIN=nibie.app`
  - `MOBILE_ACCESS_IMAGES=<v0.23.1 digest only>`
  - `HERMES_STABLE_IMAGE`, `HERMES_STABLE_IMAGE_LABEL`, `HERMES_CANDIDATE_IMAGE`, `HERMES_CANDIDATE_IMAGE_LABEL`, `IMAGE_UPGRADE_CANARY_INSTANCE_ID` are all **unset**.
- **Instances & containers:**
  - **41 live instances** (`30 ACTIVE`, `11 STOPPED`) + `18 DELETED` (2 Nov 23 internal `DELETED` `jkt-2` test rows were removed during full `jkt-2` cleanup on 2026-12-20; was `20 DELETED` at `08:01:01Z`).
  - Docker: 41 tenant containers (`30 running`, `11 exited`), all on image ID `276d44685c65`.
  - Plans: **40 `beta-starter`** (`3,072 MiB` quota, `1,024 MiB` RAM, `1,000` cpuMillis) + **1 `hosting`** (`10,240 MiB` quota, `1,024 MiB` RAM, `1,000` cpuMillis).
  - `configRevision > appliedRevision`: `4 ACTIVE`, `0 STOPPED`.
  - `MobileAccess`: `3 READY`, `5 AUTH_REQUIRED`.
  - Admin/founder-owned live instances: **0** (`ADMIN_EMAILS` count = 1). A dedicated founder canary instance must be created before Gate 2/3.
- **Nodes:** `jkt-1` (`id-jakarta`, local, `schedulable: true`, fleet limits `33,000` cpuMillis / `33,792` MiB RAM / `131,072` MiB storage). Former remote node `jkt-2` (`sg-singapore`) was fully removed on 2026-12-20 (DB row, 2 Nov 23 deleted internal test rows and 27 events, `jkt-1` tunnel/SSH keys/pre-retirement manifest backups, and leftover fleet artifacts on the former host).
- **Host telemetry (`/var/lib/hermes-usage/node.json`, `2026-12-20T08:01:01Z`):**
  - CPU: `4` vCPU, `load1 = 0.41` (uptime load avg `1.19, 0.69, 0.67`).
  - RAM: `15,485` MiB total, `9,857` MiB used, **`5,627` MiB available** (30 running tenants = `8,589` MiB). Swap: `1,987` MiB total, `28` MiB used.
  - Root filesystem (`/dev/vda2`): `221,621` MiB total, `55,596` MiB used, **`156,896` MiB (~153 GiB) available** (`27%` used). Pulling v1.0.7 adds ~3.2–4.6 GiB while keeping v0.23.1 cached.
  - Tenant XFS volume (`/dev/loop0` backed by `/srv/hermes-volumes.img`): `163,776` MiB total, `4,736` MiB used, `4,753` MiB peak -> **`159,023` MiB free after peak** (`df -BM`: `159,041` MiB available).
- **Backup reservation headroom (per-node `storageMb` ceiling):**
  - 1 `beta-starter` canary backup: `3,072` MiB (**1.9%** of free XFS).
  - 1 `hosting` canary backup: `10,240` MiB (**6.4%** of free XFS).
  - Worst-case all 41 live instances retaining backups simultaneously: `40 × 3,072 + 1 × 10,240 = 133,120` MiB -> **`25,903` MiB margin (~16.3% of free XFS / 15.8% of total XFS)**. Actual archives are much smaller than the ceiling, and 7-day retention pruning releases reservations.

### Explicit halt thresholds (apply at every gate)

Stop immediately and do not start further upgrades if any of the following occurs:

- Host `memAvailableMb < 2,000` MiB.
- Tenant XFS free space after subtracting active/retained backup reservations `< 20,000` MiB.
- Root disk available space `< 20` GiB (`20,480` MiB).
- Sustained `load1 > 3.5` (on 4 vCPU) outside an active first-start window.
- Any `ImageUpgrade` row in `ROLLBACK_FAILED` or `Instance` in `DEGRADED` with `image_rollback_failed`.
- `GET /api/v1/admin/jobs/failed` count `> 0`.
- Any gateway `/api/sessions` auth rejection, Telegram disconnect, Nous auth/ownership regression, blocked production egress plugin setup, or secret leakage.

## Exact Gate 1–5 release and rollback sequence

Verified official digests (checked 2026-12-19):
- **Current stable (v0.23.1):** `nousresearch/hermes-agent@sha256:276d44685c65c0cb2a25f190b63c65c8906f9dc76486fb1c05ae71b5826bda08`
- **Candidate target (v1.0.7):** `nousresearch/hermes-agent@sha256:23c880e74ba785f7a6a39455a712bf2a1d4c798d63aa29034919a1464383c68f`

Re-checked 2026-12-22: v1.0.8 (`nousresearch/hermes-agent@sha256:9e2becbb852d515be0261ae813bffbfc5bd0389446e90e7518f93b4d58be90a0`) is now the `stable` and `latest` tag. The commands below still name v1.0.7, the only target that passed local staging. To use v1.0.8, run `test/validation/image-upgrade-staging.ts` against it first, then replace the digest and label in Gates 2–5.

Do not run any gate below without explicit founder approval. Never print values from `/etc/hermes-cloud/backend.env`.

---

### Gate 1 — Backend-only deployment (inactive; zero customer impact)

**Goal:** merge PR #173, apply additive migration 41 (`20261219110000_image_upgrades`), deploy backend with upgrade controls inert. Existing v0.23.1 containers and new provisioning stay unchanged.

**Env config (`/etc/hermes-cloud/backend.env`, back up mode 600 first):**
- Keep `HERMES_IMAGE=<v0.23.1 digest>` unchanged.
- Keep `MOBILE_ACCESS_IMAGES=<v0.23.1 digest>` unchanged.
- Leave `HERMES_STABLE_IMAGE`, `HERMES_STABLE_IMAGE_LABEL`, `HERMES_CANDIDATE_IMAGE`, `HERMES_CANDIDATE_IMAGE_LABEL`, `IMAGE_UPGRADE_CANARY_INSTANCE_ID` **unset**.
- Set `IMAGE_UPGRADE_MAX_ACTIVE=1` (also the default when unset) and `IMAGE_UPGRADE_BACKUP_RETENTION_DAYS=7`.

**Deploy commands (on `jkt-1` after founder approves merge):**
```bash
sudo cp -p /etc/hermes-cloud/backend.env /etc/hermes-cloud/backend.env.bak-pre-pr173-$(date -u +%Y%m%dT%H%M%SZ)
# Add IMAGE_UPGRADE_MAX_ACTIVE=1 only (do NOT set STABLE/CANDIDATE/CANARY vars yet)
/opt/hermes-cloud/ops/host/deploy.sh <merged-main-sha>
```

**Verification criteria:**
1. `/healthz` and `/readyz` return `200`; backend container tag matches `<merged-main-sha>`.
2. DB migration count is `41`; `ImageUpgrade` table has RLS enabled and `0` rows; `0` instances in `UPGRADING`.
3. `GET /api/v1/admin/system` -> `settings.images` shows `approved = <v0.23.1>`, `candidate = null`, `canaryInstanceId = null`, `maxActiveUpgrades = 1`.
4. `GET /api/v1/admin/instances` and Docker show all `41` live tenant containers still on v0.23.1 (`30 running`, `11 exited`), none recreated or stopped.
5. Only `jkt-1` appears in `RuntimeNode` (`jkt-2` was fully removed on 2026-12-20; `upgradeEligible = false` still applies to any future remote/outdated agent).

**Gate 1 rollback:**
Confirm zero active `ImageUpgrade` rows and zero `Instance.status = 'UPGRADING'`, then deploy previous backend tag (`da2b3e2`, kept on disk) with the backed-up env file. **Do not drop** the additive enum value or `ImageUpgrade` table.

---

### Gate 2 — Host image pull, founder canary creation, and candidate activation

**Goal:** make v1.0.7 available **only** to one dedicated founder-owned canary instance while keeping new customer provisioning pinned to v0.23.1 and all customer instances blocked from upgrades.

**Steps (on `jkt-1`):**
1. Pre-pull the v1.0.7 digest and confirm root disk headroom (`>= 20 GiB` free):
   ```bash
   sudo docker pull nousresearch/hermes-agent@sha256:23c880e74ba785f7a6a39455a712bf2a1d4c798d63aa29034919a1464383c68f
   df -BM /
   ```
2. Provision **one** dedicated founder-owned canary instance on v0.23.1 (done 2026-12-22; if it must be recreated, use the loopback operator API against the founder's tenant ID with a `beta-starter` plan ID, never touching customer tenants):
   ```bash
   # Use ADMIN_TOKEN from backend.env in a root/ubuntu subshell without printing it
   curl -fsS -X POST "http://127.0.0.1:3000/api/v1/tenants/<founder-tenant-id>/instances" \
     -H "authorization: Bearer $ADMIN_TOKEN" \
     -H "idempotency-key: canary-v107-$(date -u +%Y%m%d)" \
     -H "content-type: application/json" \
     -d '{"name":"founder-canary-v107","planId":"<beta-starter-plan-id>"}'
   ```
   Wait until `ACTIVE` on v0.23.1. Record `<canary-instance-id>`.

   **Capacity:** the operator API skips `MAX_TOTAL_INSTANCES` but not `NodeScheduler`, which needs `1,000` cpuMillis and `1,024` MiB free. `MAX_TOTAL_INSTANCES` does not count stopped, ended free trials, so comparing it with the number of live instances does not tell you whether signup is closed. When a trial ends and is stopped, both limits free one slot and the next public signup can take it. To hold that slot, keep `MAX_TOTAL_INSTANCES` one below the number of instances the `NodeScheduler` budgets can hold until the canary exists. The canary counts toward `MAX_TOTAL_INSTANCES` once created, so raise the cap by one afterwards. Once `MAX_TOTAL_INSTANCES` is reached, new signups and new paid checkouts answer `capacity_full`; upgrades of existing instances are not affected by this cap.
3. Back up `/etc/hermes-cloud/backend.env` and set **candidate** vars (leaving `HERMES_STABLE_IMAGE` unset and `HERMES_IMAGE=<v0.23.1>`!):
   ```ini
   HERMES_IMAGE=nousresearch/hermes-agent@sha256:276d44685c65c0cb2a25f190b63c65c8906f9dc76486fb1c05ae71b5826bda08
   HERMES_CANDIDATE_IMAGE=nousresearch/hermes-agent@sha256:23c880e74ba785f7a6a39455a712bf2a1d4c798d63aa29034919a1464383c68f
   HERMES_CANDIDATE_IMAGE_LABEL=v1.0.7
   IMAGE_UPGRADE_CANARY_INSTANCE_ID=<canary-instance-id>
   IMAGE_UPGRADE_MAX_ACTIVE=1
   MOBILE_ACCESS_IMAGES=nousresearch/hermes-agent@sha256:276d44685c65c0cb2a25f190b63c65c8906f9dc76486fb1c05ae71b5826bda08,nousresearch/hermes-agent@sha256:23c880e74ba785f7a6a39455a712bf2a1d4c798d63aa29034919a1464383c68f
   ```
4. Recreate backend only (`docker compose --env-file /etc/hermes-cloud/backend.env -f /opt/hermes-cloud/deploy/compose.prod.yaml -f /opt/hermes-cloud/deploy/compose.fleet.yaml up -d --force-recreate backend`) and wait for `/readyz` 200.

**Verification criteria:**
1. `GET /api/v1/admin/system` -> `approved` = v0.23.1, `candidate` = v1.0.7, `candidateWebMobileSupported = true`, `canaryInstanceId = <canary-instance-id>`, `maxActiveUpgrades = 1`.
2. Founder canary shows `canary: true`, `candidateLabel: "v1.0.7"`, `upgradeEligible: true`.
3. Every customer instance shows `status: "up_to_date"` (no `candidateImage` field leaked), and calling `POST /api/v1/admin/instances/<customer-id>/image-upgrade` returns `409 canary_restricted` with zero rows created.
4. Any new instance provisioned through `InstanceService` still receives v0.23.1 (never v1.0.7).

**Gate 2 rollback:**
Remove `HERMES_CANDIDATE_IMAGE`, `HERMES_CANDIDATE_IMAGE_LABEL`, `IMAGE_UPGRADE_CANARY_INSTANCE_ID`, reset `MOBILE_ACCESS_IMAGES` to v0.23.1 only, recreate backend, and confirm `/readyz` 200. No customer container was touched.

---

### Gate 3 — Browser-assisted founder canary verification and manual rollback

**Goal:** prove v1.0.7 works end-to-end on real production infrastructure (`runsc`, egress policy, real integrations, Webapp/Nous, backup, and rollback) using **only** the dedicated founder-owned canary and dedicated test credentials. Never reuse customer secrets or paste tokens/cookies into evidence.

#### Split of responsibilities

| Step | Owner | Action |
| --- | --- | --- |
| Pre-upgrade seed & snapshot | Operator / agent | Seed non-sensitive markers (chat message, memory, skill, SOUL, `config.yaml`, live `.env`, uploaded file), record SQLite `state.db` `integrity_check` + table count + `/health` (`0.23.1`) + XFS/RAM baseline. |
| Enable Mobile Access & attach dedicated test provider/Telegram | Operator + founder | Attach dedicated canary BYOK key or NibieRouter test key and dedicated `@BotFather` test bot token through normal encrypted dashboard/API flow (never print secrets). |
| Trigger single canary upgrade | Operator (approved) | `POST /api/v1/admin/instances/<canary-id>/image-upgrade` with reason `"gate3 canary v1.0.7"`. Allow up to 10 min (600 s target timeout). |
| Automated health, egress, persistence, backup checks | Operator / agent | Verify items 1, 3, 6, 7, 8 below via API/Docker read-only commands. |
| **Browser-assisted Nous & Webapp sign-in** | **Founder in browser** | Sign in to canary Webapp via registered Nous Portal personal client; verify ownership (`MobileAccess.status = READY`); test sending a message and refreshing/restarting; confirm a non-owner Nous account is rejected. |
| **Telegram bot round-trip** | **Founder / operator** | Send a message to the dedicated test bot on Telegram and confirm a real agent reply. |
| **Manual rollback drill** | Operator (approved) | `POST /api/v1/admin/instances/<canary-id>/image-upgrade/rollback` with reason `"gate3 rollback drill"`. Verify item 9 below. |
| **Gate 4 decision** | **Founder** | Review PASS/FAIL table and explicitly approve or reject promoting v1.0.7 to stable. |

#### Canary acceptance checklist (record PASS/FAIL, secrets redacted)

1. **Gateway:** `Instance.image` = v1.0.7 digest; `imageInfo.status = up_to_date`; `upgradeStatus = COMPLETED`; `/health` reports `1.0.7`; authenticated `/api/sessions` = 200; anonymous = 401; no crash loop/restarts; no auth errors or secrets in logs.
2. **Webapp (browser-assisted):** container exposes `9120/tcp` on loopback; loopback `/api/status` returns 200 with `auth_required: true`, `auth_providers: ["nous"]`; ingress `/auth/login` redirects to registered Nous client with S256; founder login succeeds, reply works, history survives refresh + container restart; non-owner denied.
3. **Real BYOK / NibieRouter inference:** completion returns real model output; provider key never appears in logs, API responses, or backup archive listing.
4. **Telegram:** dedicated test bot reconnects cleanly, answers a round-trip message, and survives a container restart.
5. **Nous authentication & ownership:** `MobileAccess.status = READY`, verified subject/revision match config; `webMobileSupported = true` on v1.0.7.
6. **Egress policy (`runsc` + `enforce`):** bridge name matches `hn<12hex>`; `169.254.169.254` and private ranges blocked; provider/Telegram/Nous HTTPS reachable; v1.0.7 first-start plugin setup (`01-hermes-setup`) completed cleanly under production egress without `network_policy_missing`.
7. **Persistence:** post-upgrade SQLite `state.db` passes `integrity_check`, pre-upgrade conversation marker survives, memories/skills/SOUL/`config.yaml` model+webapp blocks/uploaded files/live `.env*` preserved across an extra restart.
8. **Backup verification:** `hermes-upgrade-backup-<canary-id>` exists, `verified = ok`, `count` matches archive listing, `.env*` excluded, within XFS quota, `backupVerifiedAt` set, `backupPrunedAt` null.
9. **Manual rollback:** endpoint settles `ROLLED_BACK` (`errorCode = manual_rollback`); container runs v0.23.1 digest, `ACTIVE`/healthy, `/health` = `0.23.1`, authenticated `/api/sessions` = 200, SQLite + pre-upgrade files + live `.env*` restored, post-upgrade marker removed, BYOK/Telegram recover, `0` failed jobs.
10. **Host health:** RAM/XFS/root/load stay well within halt thresholds; zero customer containers affected.

**Gate 3 rollback (if canary fails):**
- If automatic rollback succeeded (`ROLLED_BACK`): inspect sanitized `errorCode`/`errorMessage` and logs; remove candidate/canary env vars (Gate 2 rollback).
- If stuck `ROLLBACK_FAILED` / `DEGRADED` (`image_rollback_failed`): reconciler skips auto-start and backup volume is preserved. Fix the underlying cause and retry `POST /api/v1/admin/instances/<canary-id>/image-upgrade/rollback` with `{ upgradeId, reason }`, or restore manually from `hermes-upgrade-backup-<canary-id>` (command under "Manual backup restore" below).

---

### Gate 4 — Promote candidate to stable (explicit founder approval)

**Goal:** make v1.0.7 the approved stable image for **new provisioning** and unlock controlled customer upgrades (still concurrency `1`).

**Env update (`/etc/hermes-cloud/backend.env`, back up first):**
```ini
HERMES_IMAGE=nousresearch/hermes-agent@sha256:23c880e74ba785f7a6a39455a712bf2a1d4c798d63aa29034919a1464383c68f
HERMES_STABLE_IMAGE=nousresearch/hermes-agent@sha256:23c880e74ba785f7a6a39455a712bf2a1d4c798d63aa29034919a1464383c68f
HERMES_STABLE_IMAGE_LABEL=v1.0.7
# Unset HERMES_CANDIDATE_IMAGE, HERMES_CANDIDATE_IMAGE_LABEL, IMAGE_UPGRADE_CANARY_INSTANCE_ID
IMAGE_UPGRADE_MAX_ACTIVE=1
# Keep BOTH digests in MOBILE_ACCESS_IMAGES throughout Gate 5 and the 7-day rollback window
MOBILE_ACCESS_IMAGES=nousresearch/hermes-agent@sha256:276d44685c65c0cb2a25f190b63c65c8906f9dc76486fb1c05ae71b5826bda08,nousresearch/hermes-agent@sha256:23c880e74ba785f7a6a39455a712bf2a1d4c798d63aa29034919a1464383c68f
```
Recreate backend and confirm `/readyz` 200.

**Verification criteria:**
1. `GET /api/v1/admin/system` -> `approved = v1.0.7`, `approvedLabel = "v1.0.7"`, `webMobileSupported = true`, `candidate = null`, `canaryInstanceId = null`, `maxActiveUpgrades = 1`.
2. Existing 41 customer instances remain on v0.23.1 showing `status = update_available` and `upgradeEligible = true` (none auto-upgraded!).
3. Re-upgrade the founder canary first under the promoted stable config if desired (or verify a fresh test instance provisions on v1.0.7).

**Gate 4 rollback (demote stable):**
Set `HERMES_IMAGE` and `HERMES_STABLE_IMAGE` back to v0.23.1 digest (or unset `HERMES_STABLE_IMAGE`), keep both digests in `MOBILE_ACCESS_IMAGES` until any v1.0.7 instances are rolled back, and recreate backend. Existing upgraded instances keep running until rolled back explicitly.

---

### Gate 5 — Controlled batch customer rollout and cleanup

**Goal:** upgrade the 41 existing customer instances in small, observed waves without overloading `jkt-1`.

- **Wave 1 (concurrency `1`):** upgrade 1–2 low-risk instances (include 1 `STOPPED` and 1 `ACTIVE` non-MobileAccess, or verify the 4 `configRevision`-gap instances carefully). Wait for terminal state, inspect events/logs/metrics/halt thresholds.
- **Wave 2 (concurrency `1`):** upgrade 1 `MobileAccess` instance (`READY` or `AUTH_REQUIRED`); confirm Web & Mobile stays compatible and `MOBILE_ACCESS_IMAGES` holds both digests.
- **Wave 3+ (optional `IMAGE_UPGRADE_MAX_ACTIVE=2`):** only after Waves 1–2 succeed with zero rollbacks/failures and healthy RAM/XFS margins, optionally raise `IMAGE_UPGRADE_MAX_ACTIVE=2` and recreate backend. Submit explicit batches of 2–4 instances (`POST /api/v1/admin/image-upgrades/batch`), waiting for terminal rows and checking halt thresholds between every wave. Never submit all 41 instances at once.
- **Remote nodes:** no remote nodes remain (`jkt-2` was fully removed on 2026-12-20); before enabling upgrades on any future remote node, deploy the updated backend/agent image (`AGENT_VERSION=2`) and pre-pull v1.0.7 there.
- **Post-rollout cleanup (after 7-day rollback window):**
  1. Confirm all live instances are on v1.0.7 (`GET /api/v1/admin/instances`), zero `ROLLBACK_FAILED` rows, and zero failed jobs.
  2. Remove the old v0.23.1 digest from `MOBILE_ACCESS_IMAGES` and recreate backend.
  3. Confirm `pruneExpiredBackups()` cleared expired `hermes-upgrade-backup-*` volumes (`backupPrunedAt` set).
  4. Optionally retire the temporary Gate 2 founder canary instance if no longer needed (do not touch customer instances).

## Manual backup restore (emergency recovery for `ROLLBACK_FAILED`)

Only when `POST .../image-upgrade/rollback` retry also fails and the operator confirms container `hermes-<id>` is stopped (never delete `hermes-data-<id>`):

```bash
docker stop hermes-<id>
docker run --rm --network none --read-only --tmpfs /tmp -u 0:0 \
  --cap-drop ALL --cap-add CHOWN --cap-add DAC_OVERRIDE --cap-add FOWNER \
  -v hermes-data-<id>:/src -v hermes-upgrade-backup-<id>:/backup:ro \
  --entrypoint /bin/sh <previous-image-digest> -c \
  'set -eu; test "$(cat /backup/verified)" = ok; tar -tf /backup/data.tar >/dev/null; : > /tmp/env.list; (cd /src && find . -type f \( -name ".env" -o -name ".env.*" \) | sed "s|^\./||" > /tmp/env.list); if [ -s /tmp/env.list ]; then tar -C /src -cf /tmp/env.tar -T /tmp/env.list; fi; find /src -mindepth 1 -maxdepth 1 -exec rm -rf {} +; tar -C /src -xpf /backup/data.tar; if [ -s /tmp/env.list ]; then tar -C /src -xpf /tmp/env.tar; fi'
```

Then recreate the container with the previous digest through the normal restart/rollback path and verify authenticated `/api/sessions` 200. Restic host backups (`hermes-tenant-backup.sh`) remain an independent disaster-recovery layer.

## Backend rollback prerequisite (all gates)

The previous backend image (`da2b3e2`) ignores the `ImageUpgrade` table but does not understand `InstanceStatus.UPGRADING`. Before rolling the backend back at any gate, verify both queries return `0`:

```sql
SELECT count(*) FROM "ImageUpgrade" WHERE status IN ('PENDING','BACKING_UP','UPGRADING','VERIFYING','ROLLING_BACK');
SELECT count(*) FROM "Instance" WHERE status = 'UPGRADING';
```

Keep the additive migration (`20261219110000_image_upgrades`) in place during rollback.

## Migration risks and limits

- **v0.23.1 -> v1.0.7 jump:** large release gap (148 PRs in v1.0.7 alone; Webapp/OAuth added between v0.23.1 and v1.0.6). Rollback restores the pre-upgrade archive and discards writes made after the upgrade.
- **`.env*` policy:** `.env` and `.env.*` are excluded from `data.tar` (matching Restic policy); live `.env*` files stay intact across upgrade and rollback restore, and runtime secrets are re-injected from encrypted `SecretStore`.
- **Slow first start:** official v1.0.7 took ~1.5–5.8 min locally (bundled plugin discovery/updates in `01-hermes-setup`); target timeout is 600 s, rollback timeout is 360 s, lease backstop is 25 min.
- **Not yet verified on real production:** Telegram round-trip, Nous Portal sign-in/ownership verifier, real BYOK/NibieRouter inference after v1.0.7 upgrade, and production egress policy interaction with v1.0.7 first-start plugin setup. All of these are covered in Gate 3.
