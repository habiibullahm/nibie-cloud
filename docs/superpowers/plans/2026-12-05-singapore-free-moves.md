# Move Free Instances off the Singapore Node (operator checklist)

**Goal:** No free instance sits on a node outside `PAID_NODE_REGIONS` when its owner tries to upgrade, so the upgrade never answers `409 region_not_for_paid`.

**Why:** paid plans are placed only in `PAID_NODE_REGIONS` (`id-jakarta`), and `BillingService.upgrade` refuses a free instance on another region before any payment (`CURRENT_STATE.md`, "Paid plans pinned to `PAID_NODE_REGIONS`"). The dashboard shows a "contact support" message, which loses the sale at the moment of intent.

**Spec:** Roadmap item 6 in [2026-12-05-free-to-paid-roadmap.md](2026-12-05-free-to-paid-roadmap.md). Procedure: [runbook-multi-node.md](../../runbook-multi-node.md), "Backup and restore", steps 1 to 5. No code change.

Instance, tenant and node details stay out of this file (public repository); read them from the admin panel.

## Before

- [ ] **Confirm the setting.** On the control plane: `grep '^PAID_NODE_REGIONS=' /etc/hermes-cloud/backend.env`. If it is unset, upgrades on the Singapore node do not fail yet; set it to `id-jakarta` only after the moves (owner step in `CURRENT_STATE.md`).
- [ ] **List the instances.** Admin panel, Instance page (or the admin MCP `list_instances`): free plan, node `jkt-2`, not `DELETED`.
- [ ] **Capacity.** Admin panel, Node page: the destination `jkt-1` has free RAM and volume space for each instance's plan (`Plan.memoryMb`, `Plan.storageMb`). `NodeScheduler` checks it again at `recovery/prepare`.
- [ ] **Do one dry run on a test instance first** and time it: the runbook asks to measure RTO at each drill and no figure is recorded yet. Use that time, plus margin, as the window.
- [ ] **Tell each customer** the window (estimate about 15 minutes until the dry run gives a real number) and that the Telegram bot will not answer during it. Template: private outreach note, "Pindah server".
- [ ] **Latest snapshot.** Confirm each instance has a recent usable Restic snapshot (`hermes-tenant-backup` timer on `jkt-2`); run one by hand right before stopping if the last is older than 1 hour.

## Per instance (one at a time)

- [ ] 1. Stop the source through the operator API (instance `STOPPED`). The Telegram bot must not poll from two places.
- [ ] 2. `POST /api/v1/tenants/<tenant>/instances/<instance>/recovery/prepare` with `{"node":"jkt-1","sourceFenced":false}`.
- [ ] 3. On `jkt-1` as root: `hermes-tenant-restore --offline <snapshot> <instance> <tenant> <instance>`.
- [ ] 4. `POST .../recovery/finish` with `{"restoreVerified":true,"sourceFenced":false}`, then start the instance through the normal API.
- [ ] 5. Verify: status `ACTIVE`, authenticated health, a Telegram test message answered, provider and model unchanged on the Configuration page.
- [ ] 6. After the customer confirms, `POST .../recovery/retire` with `{"node":"jkt-2","discardSource":true}`.
- [ ] 7. Write the downtime and snapshot age in the private note.

If step 3 or 4 fails: `POST .../recovery/cancel` with `{"discardTarget":true}`, start the source again on `jkt-2`, tell the customer, investigate before the next one.

## After

- [ ] Set `PAID_NODE_REGIONS=id-jakarta` on the control plane if it was unset, and restart the backend.
- [ ] **Decide (owner):** should new free instances still land on `jkt-2`? If not, `POST /api/v1/runtime-nodes/jkt-2/schedulable` with `false` until a paid region exists there; the waiting-list inviter and recovery stay unrestricted by design.
- [ ] Add a dated line to `docs/CURRENT_STATE.md`: instances moved (count only), downtime range, setting state.
