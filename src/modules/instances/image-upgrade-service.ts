import type { ImageUpgrade, Instance, Plan, Prisma, PrismaClient } from '@prisma/client';
import { AppError, ConflictError, ImageBackupError, ImageRestoreError, NetworkPolicyMissingError, NotFoundError, RuntimeUnavailableError, ValidationError, VolumeQuotaMissingError } from '../../shared/errors.js';
import type { Logger } from '../../shared/logger.js';
import { isUuid } from '../../shared/uuid.js';
import type { RuntimeConfigLoader } from '../integrations/runtime-env.js';
import { deriveApiKey } from '../runtime/api-key.js';
import { AUTH_REJECTED_DETAIL, type DiskQuotaMode, type EgressPolicyMode, type RuntimeManager, type SupportedRuntime } from '../runtime/types.js';
import { ConfigUnreadableError } from '../runtime/hermes-config.js';
import { assertPinnedImage } from '../runtime/image-policy.js';
import { ACTIVE_IMAGE_UPGRADE_STATUSES, isCanaryOwner, loadImageInfos, type ImageInfo, type ImageInfoConfig } from './image-info.js';
import { recordEvent, transition } from './instance-repo.js';
import { newLease, startHeartbeat, type Lease } from './lease.js';
import { markApplied, runtimeSpec } from './runtime-apply.js';

const LABEL_MAX = 40;
const DEFAULT_UPGRADE_HEALTH_TIMEOUT_MS = 600_000;
const DEFAULT_ROLLBACK_HEALTH_TIMEOUT_MS = 360_000;
const DEFAULT_MAX_OPERATION_MS = 25 * 60_000;
const DEFAULT_MAX_ACTIVE_UPGRADES = 1;

export interface ImageUpgradeAudit {
  record(input: {
    actorEmail: string;
    action: string;
    targetType: string | null;
    targetId: string | null;
    reason: string | null;
    detail: Prisma.InputJsonValue | null;
  }, db?: Prisma.TransactionClient): Promise<void>;
}

export interface ImageUpgradeServiceDeps {
  prisma: PrismaClient;
  runtime: RuntimeManager;
  logger: Logger;
  approvedImage: string;
  approvedImageLabel: string;
  /** Optional candidate image authorized strictly for canaryInstanceId. Never used for new provisioning. */
  candidateImage?: string | null;
  candidateImageLabel?: string | null;
  /** Optional UUID of the single founder-owned canary instance allowed to receive upgrades. */
  canaryInstanceId?: string | null;
  /** Lowercased admin/founder owner emails allowed to own the canary instance (required in production when canaryInstanceId is set). */
  canaryOwnerEmails?: readonly string[];
  production: boolean;
  masterKey: string;
  containerRuntime?: SupportedRuntime;
  dnsResolvers?: string[];
  leanStartImages?: string[];
  diskQuota: DiskQuotaMode;
  egressPolicy: EgressPolicyMode;
  runtimeConfig: RuntimeConfigLoader;
  mobileAccessImages?: readonly string[];
  /** Node/agent eligibility; offline nodes and outdated runtime agents are excluded from upgrades. */
  nodeEligibility?: (nodeId: string) => { eligible: boolean; reason: string | null };
  /** Maximum active upgrade/rollback rows across the deployment (default 1; forced to 1 when canaryInstanceId is set). */
  maxActiveUpgrades?: number;
  /**
   * Fail closed when the node cannot hold the temporary pre-upgrade archive. `reservedMb` is the
   * storage already reserved by other active/retained upgrade backups (worst case plan storage each).
   */
  capacityCheck?: (instance: Instance, plan: { storageMb: number; cpuMillis: number; memoryMb: number }, reservedMb: number) => Promise<{ ok: true } | { ok: false; reason?: string }>;
  /** Optional extra functional check after the new image is healthy (e.g. Web & Mobile probe). */
  verifyFunctional?: (instance: Instance) => Promise<void>;
  now?: () => Date;
  pollIntervalMs?: number;
  /** Timeout for the new image to become ready (default 600 s; upgrade-specific). */
  healthTimeoutMs?: number;
  /** Bounded timeout for restoring/starting the previous image during rollback (default 360 s). */
  rollbackHealthTimeoutMs?: number;
  leaseTtlMs?: number;
  maxOperationMs?: number;
  /** Days a pre-upgrade backup volume is kept after a terminal upgrade; pruned by maintenance. Default 7. */
  backupRetentionDays?: number;
  audit?: ImageUpgradeAudit;
}

class HealthTimeout extends Error {}
class HealthRejected extends Error {}

function nowDate(d: ImageUpgradeServiceDeps): Date {
  return d.now ? d.now() : new Date();
}

type UpgradableStatus = 'ACTIVE' | 'DEGRADED' | 'STOPPED';

function fromStatusOf(upgrade: Pick<ImageUpgrade, 'fromStatus'>): UpgradableStatus {
  return upgrade.fromStatus === 'DEGRADED' || upgrade.fromStatus === 'STOPPED' ? upgrade.fromStatus : 'ACTIVE';
}

function digestLabel(
  image: string,
  stableImage: string,
  stableLabel: string,
  candidateImage?: string | null,
  candidateLabel?: string | null,
): string {
  if (image === stableImage) return stableLabel;
  if (candidateImage && image === candidateImage) return candidateLabel ?? digestLabel(image, stableImage, stableLabel);
  const at = image.indexOf('@sha256:');
  if (at >= 0) return `sha256:${image.slice(at + 8, at + 20)}`;
  return image.length > LABEL_MAX ? image.slice(0, LABEL_MAX) : image;
}

function failureCode(e: unknown, phase: 'preflight' | 'backup' | 'recreate' | 'verify' | 'rollback'): string {
  if (e instanceof HealthTimeout) return 'health_check_timeout';
  if (e instanceof HealthRejected) return 'health_check_rejected';
  if (e instanceof VolumeQuotaMissingError) return 'volume_quota_missing';
  if (e instanceof NetworkPolicyMissingError) return 'network_policy_missing';
  if (e instanceof ConfigUnreadableError) return 'config_unreadable';
  if (e instanceof RuntimeUnavailableError) return phase === 'rollback' ? 'rollback_runtime_unavailable' : 'runtime_unavailable';
  if (e instanceof ImageBackupError) return 'backup_failed';
  if (e instanceof ImageRestoreError) return 'restore_failed';
  if (e instanceof AppError) return e.code;
  if (phase === 'backup') return 'backup_failed';
  if (phase === 'rollback') return 'rollback_failed';
  if (phase === 'verify') return 'verify_failed';
  if (phase === 'preflight') return 'preflight_failed';
  return 'recreate_failed';
}

/**
 * Managed Hermes image upgrades. An operator requests the operator-approved digest for one instance;
 * the job stops the container, archives and verifies the tenant volume, recreates the container with
 * the approved image, runs readiness/functional checks, and only then commits Instance.image. Any
 * failure after the recreate restores the verified backup and returns to the previous image. The
 * tenant container, network and data volume are never deleted by this service.
 */
export class ImageUpgradeService {
  private readonly pollIntervalMs: number;
  private readonly healthTimeoutMs: number;
  private readonly rollbackHealthTimeoutMs: number;
  private readonly leaseTtlMs: number;
  private readonly maxOperationMs: number;
  private readonly maxActiveUpgrades: number;
  private readonly backupRetentionDays: number;
  private readonly now: () => Date;

  constructor(private readonly d: ImageUpgradeServiceDeps) {
    assertPinnedImage(d.approvedImage, { production: d.production });
    if (!d.approvedImageLabel || d.approvedImageLabel.length > LABEL_MAX) throw new ValidationError('Invalid approved image label');
    if (d.candidateImage) {
      assertPinnedImage(d.candidateImage, { production: d.production });
      if (!d.canaryInstanceId) throw new ValidationError('canaryInstanceId is required when candidateImage is set');
      if (!d.candidateImageLabel || d.candidateImageLabel.length > LABEL_MAX) throw new ValidationError('Invalid candidate image label');
    }
    if (d.canaryInstanceId) {
      if (!isUuid(d.canaryInstanceId)) throw new ValidationError('Invalid canaryInstanceId');
      if (d.production && (!d.canaryOwnerEmails || d.canaryOwnerEmails.length === 0)) {
        throw new ValidationError('canaryOwnerEmails is required in production when canaryInstanceId is set');
      }
    }
    this.pollIntervalMs = d.pollIntervalMs ?? 500;
    // First start of v1.0.7 on a volume was observed up to ~5m50s under local staging load (bundled
    // plugin discovery/updates). The upgrade-specific target timeout is 600 s; provisioning/reconcile
    // keep the shorter 360 s budget, and rollback stays bounded at 360 s.
    this.healthTimeoutMs = d.healthTimeoutMs ?? DEFAULT_UPGRADE_HEALTH_TIMEOUT_MS;
    this.rollbackHealthTimeoutMs = d.rollbackHealthTimeoutMs ?? DEFAULT_ROLLBACK_HEALTH_TIMEOUT_MS;
    if (!Number.isInteger(this.healthTimeoutMs) || this.healthTimeoutMs < 1 || !Number.isInteger(this.rollbackHealthTimeoutMs) || this.rollbackHealthTimeoutMs < 1) {
      throw new ValidationError('Invalid image upgrade health timeout');
    }
    this.leaseTtlMs = d.leaseTtlMs ?? 60_000;
    this.maxOperationMs = d.maxOperationMs ?? DEFAULT_MAX_OPERATION_MS;
    const configuredMax = d.maxActiveUpgrades ?? DEFAULT_MAX_ACTIVE_UPGRADES;
    if (!Number.isInteger(configuredMax) || configuredMax < 1) throw new ValidationError('Invalid max active image upgrades');
    this.maxActiveUpgrades = d.canaryInstanceId ? 1 : configuredMax;
    this.backupRetentionDays = d.backupRetentionDays ?? 7;
    if (!Number.isInteger(this.backupRetentionDays) || this.backupRetentionDays < 1) throw new ValidationError('Invalid backup retention days');
    this.now = d.now ?? (() => new Date());
  }

  private retentionCutoff(): Date {
    return new Date(this.now().getTime() - this.backupRetentionDays * 86_400_000);
  }

  private imageConfig(): ImageInfoConfig {
    return {
      stableImage: this.d.approvedImage,
      stableLabel: this.d.approvedImageLabel,
      mobileAccessImages: this.d.mobileAccessImages ?? [],
      candidateImage: this.d.candidateImage ?? null,
      candidateLabel: this.d.candidateImageLabel ?? null,
      canaryInstanceId: this.d.canaryInstanceId ?? null,
      ...(this.d.canaryOwnerEmails ? { canaryOwnerEmails: this.d.canaryOwnerEmails } : {}),
      production: this.d.production,
      ...(this.d.nodeEligibility ? { nodeEligibility: this.d.nodeEligibility } : {}),
    };
  }

  async infos(instances: Array<Pick<Instance, 'id' | 'image' | 'nodeId'> & { ownerEmails?: readonly string[] }>): Promise<Map<string, ImageInfo>> {
    return loadImageInfos(this.d.prisma, instances, this.imageConfig());
  }

  async info(instance: Pick<Instance, 'id' | 'image' | 'nodeId'> & { ownerEmails?: readonly string[] }): Promise<ImageInfo> {
    return (await this.infos([instance])).get(instance.id)!;
  }

  /**
   * Creates one idempotent upgrade request for the approved digest (or candidate digest on the designated
   * founder canary). The row is the durable intent; duplicate requests while an upgrade is active return
   * the same row without creating a second job.
   */
  async request(input: {
    instanceId: string;
    tenantId?: string;
    actorEmail: string;
    reason: string;
    targetImage?: string;
  }): Promise<{ upgrade: ImageUpgrade; created: boolean }> {
    if (!isUuid(input.instanceId)) throw new NotFoundError('Instance not found');
    if (!input.actorEmail || !input.actorEmail.trim()) throw new ValidationError('Actor is required');
    if (!input.reason || input.reason.trim().length < 3) throw new ValidationError('Reason is required');

    const inst = await this.d.prisma.instance.findFirst({
      where: {
        id: input.instanceId,
        ...(input.tenantId ? { tenantId: input.tenantId } : {}),
        status: { not: 'DELETED' },
      },
      include: {
        plan: true,
        tenant: { select: { members: { select: { user: { select: { email: true } } } } } },
      },
    });
    if (!inst) throw new NotFoundError('Instance not found');

    // Enforce canary restriction before target image matching so non-canary instances always fail closed.
    if (this.d.canaryInstanceId) {
      if (inst.id !== this.d.canaryInstanceId) {
        throw new ConflictError('Managed image upgrades are restricted to the designated founder canary instance', 'canary_restricted');
      }
      if (this.d.production || (this.d.canaryOwnerEmails && this.d.canaryOwnerEmails.length > 0)) {
        const memberEmails = inst.tenant.members.map((m) => m.user.email);
        if (!isCanaryOwner(memberEmails, this.d.canaryOwnerEmails, this.d.production)) {
          throw new ConflictError('The designated canary instance must be owned by an admin account', 'canary_owner_required');
        }
      }
    }

    const candidateAllowed = Boolean(this.d.candidateImage && this.d.canaryInstanceId && inst.id === this.d.canaryInstanceId);
    const defaultTarget = candidateAllowed ? this.d.candidateImage! : this.d.approvedImage;
    const target = input.targetImage ?? defaultTarget;
    const allowedTargets = candidateAllowed ? [this.d.candidateImage!, this.d.approvedImage] : [this.d.approvedImage];
    if (!allowedTargets.includes(target)) throw new ValidationError('Target image is not an operator-approved image');
    assertPinnedImage(target, { production: this.d.production });

    const existing = await this.d.prisma.imageUpgrade.findFirst({
      where: { instanceId: inst.id, status: { in: [...ACTIVE_IMAGE_UPGRADE_STATUSES] } },
    });
    if (existing) {
      if (existing.toImage === target && existing.fromImage === inst.image) return { upgrade: existing, created: false };
      throw new ConflictError('Another Hermes image upgrade is already in progress', 'image_upgrade_in_progress');
    }
    if (inst.image === target) throw new ConflictError('Instance already uses the approved stable image', 'image_up_to_date');
    if (inst.recoveryNodeId) throw new ConflictError('Instance is being restored by an operator', 'image_upgrade_busy');
    if (!['ACTIVE', 'DEGRADED', 'STOPPED'].includes(inst.status)) {
      throw new ConflictError(`Cannot upgrade an instance in state ${inst.status}`, 'image_upgrade_in_progress');
    }
    await this.preflight(inst, inst.plan, target, { skipCapacity: true });

    return this.d.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`image-upgrade:${inst.id}`}))`;
      const active = await tx.imageUpgrade.findFirst({ where: { instanceId: inst.id, status: { in: [...ACTIVE_IMAGE_UPGRADE_STATUSES] } } });
      if (active) {
        if (active.toImage === target && active.fromImage === inst.image) return { upgrade: active, created: false };
        throw new ConflictError('Another Hermes image upgrade is already in progress', 'image_upgrade_in_progress');
      }
      const fresh = await tx.instance.findUniqueOrThrow({ where: { id: inst.id }, select: { image: true, status: true, deletedAt: true, recoveryNodeId: true } });
      if (fresh.deletedAt || fresh.recoveryNodeId) throw new ConflictError('Instance cannot be upgraded right now', 'image_upgrade_busy');
      if (fresh.image === target) throw new ConflictError('Instance already uses the approved stable image', 'image_up_to_date');
      if (!['ACTIVE', 'DEGRADED', 'STOPPED'].includes(fresh.status)) {
        throw new ConflictError(`Cannot upgrade an instance in state ${fresh.status}`, 'image_upgrade_in_progress');
      }
      // Serialize backup storage admission across concurrent requests/batches, reserving the worst-case plan
      // storage for every active or retained upgrade backup on the node.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('image-upgrade-capacity'))`;
      await this.assertCapacity(tx, inst, inst.plan);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('image-upgrade-concurrency'))`;
      await this.assertConcurrencyLimit(tx);
      const upgrade = await tx.imageUpgrade.create({
        data: {
          instanceId: inst.id, tenantId: inst.tenantId, fromImage: fresh.image, toImage: target,
          fromStatus: fresh.status, requestedByEmail: input.actorEmail, reason: input.reason.trim(),
        },
      });
      await tx.instanceEvent.create({ data: { instanceId: inst.id, type: 'image.upgrade.requested', message: `Hermes image upgrade requested to ${this.label(target)}` } });
      return { upgrade, created: true };
    });
  }

  /** Requests rollback of a completed upgrade using its verified pre-upgrade backup. */
  async requestRollback(input: {
    instanceId: string;
    upgradeId?: string;
    tenantId?: string;
    actorEmail: string;
    reason: string;
  }): Promise<{ upgrade: ImageUpgrade; created: boolean }> {
    if (!isUuid(input.instanceId)) throw new NotFoundError('Instance not found');
    if (!input.actorEmail || !input.actorEmail.trim()) throw new ValidationError('Actor is required');
    if (!input.reason || input.reason.trim().length < 3) throw new ValidationError('Reason is required');
    const inst = await this.d.prisma.instance.findFirst({
      where: { id: input.instanceId, ...(input.tenantId ? { tenantId: input.tenantId } : {}), status: { not: 'DELETED' } },
      include: { plan: true },
    });
    if (!inst) throw new NotFoundError('Instance not found');
    if (inst.recoveryNodeId) throw new ConflictError('Instance is being restored by an operator', 'image_upgrade_busy');
    if (!['ACTIVE', 'DEGRADED', 'STOPPED'].includes(inst.status)) {
      throw new ConflictError(`Cannot rollback an instance in state ${inst.status}`, 'image_upgrade_in_progress');
    }
    const upgrade = input.upgradeId
      ? await this.d.prisma.imageUpgrade.findFirst({ where: { id: input.upgradeId, instanceId: inst.id, tenantId: inst.tenantId } })
      : await this.d.prisma.imageUpgrade.findFirst({ where: { instanceId: inst.id, status: 'COMPLETED' }, orderBy: [{ completedAt: 'desc' }, { createdAt: 'desc' }] });
    if (!upgrade) throw new NotFoundError('Completed image upgrade not found');
    if (upgrade.status === 'ROLLING_BACK' || upgrade.status === 'ROLLED_BACK') return { upgrade, created: false };
    const retrying = upgrade.status === 'ROLLBACK_FAILED';
    if (!retrying && upgrade.status !== 'COMPLETED') throw new ConflictError('Only a completed upgrade can be rolled back', 'rollback_not_allowed');
    if (!retrying && inst.image !== upgrade.toImage) throw new ConflictError('Instance is no longer on the upgraded image', 'rollback_not_allowed');
    if (!upgrade.backupRef || !upgrade.backupVerifiedAt || upgrade.backupPrunedAt) {
      throw new ConflictError('No verified pre-upgrade backup is available', 'backup_missing');
    }
    const backupAt = upgrade.rolledBackAt ?? upgrade.completedAt ?? upgrade.backupVerifiedAt;
    if (backupAt.getTime() < this.retentionCutoff().getTime()) {
      throw new ConflictError('The pre-upgrade backup retention window has expired', 'backup_missing');
    }
    await this.preflight(inst, inst.plan, upgrade.fromImage, { skipCapacity: true });

    return this.d.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`image-upgrade:${inst.id}`}))`;
      const active = await tx.imageUpgrade.findFirst({ where: { instanceId: inst.id, status: { in: [...ACTIVE_IMAGE_UPGRADE_STATUSES] } } });
      if (active) {
        if (active.id === upgrade.id && active.status === 'ROLLING_BACK') return { upgrade: active, created: false };
        throw new ConflictError('Another Hermes image upgrade is already in progress', 'image_upgrade_in_progress');
      }
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('image-upgrade-concurrency'))`;
      await this.assertConcurrencyLimit(tx);
      const row = await tx.imageUpgrade.update({ where: { id: upgrade.id }, data: { status: 'ROLLING_BACK', errorCode: null, errorMessage: null } });
      await tx.instanceEvent.create({ data: { instanceId: inst.id, type: 'image.upgrade.rollback_requested', message: `Hermes image rollback requested to ${this.label(upgrade.fromImage)}` } });
      return { upgrade: row, created: true };
    });
  }

  async getUpgrade(id: string): Promise<ImageUpgrade | null> {
    return this.d.prisma.imageUpgrade.findUnique({ where: { id } });
  }

  /** Removes the temporary backup volume of an instance being deleted (called by update/delete paths). */
  async dropBackupForDeletedInstance(instanceId: string): Promise<void> {
    await this.d.runtime.removeBackupVolume(instanceId).catch(() => undefined);
    await this.d.prisma.imageUpgrade.updateMany({
      where: { instanceId, backupRef: { not: null }, backupPrunedAt: null },
      data: { backupPrunedAt: this.now() },
    }).catch(() => undefined);
  }

  async listForInstance(instanceId: string, take = 20): Promise<ImageUpgrade[]> {
    return this.d.prisma.imageUpgrade.findMany({ where: { instanceId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take });
  }

  /** Durable rows that still need a job: queued upgrades and manual rollbacks not yet claimed by a worker. */
  async pendingForEnqueue(): Promise<Array<Pick<ImageUpgrade, 'id' | 'tenantId' | 'instanceId' | 'status'>>> {
    return this.d.prisma.imageUpgrade.findMany({
      where: {
        OR: [
          { status: 'PENDING' },
          { status: 'ROLLING_BACK', instance: { status: { not: 'UPGRADING' } } },
        ],
      },
      select: { id: true, tenantId: true, instanceId: true, status: true },
      orderBy: [{ createdAt: 'asc' }],
      take: 100,
    });
  }

  /**
   * Bounded backup retention cleanup (called by the maintenance tick): removes the deterministic
   * per-instance backup volume after the retention window, and removes any leftover backup volume for a
   * DELETED instance. Active upgrades are never pruned. Rows are marked `backupPrunedAt` so the cleanup is
   * idempotent and a later rollback answers `backup_missing`.
   */
  async pruneExpiredBackups(): Promise<number> {
    const cutoff = this.retentionCutoff();
    const now = this.now();
    const rows = await this.d.prisma.imageUpgrade.findMany({
      where: { backupRef: { not: null }, backupPrunedAt: null },
      orderBy: [{ createdAt: 'desc' }],
      select: {
        id: true, instanceId: true, status: true, completedAt: true, rolledBackAt: true, backupVerifiedAt: true, createdAt: true,
        instance: { select: { status: true } },
      },
    });
    const byInstance = new Map<string, typeof rows>();
    for (const row of rows) {
      const list = byInstance.get(row.instanceId) ?? [];
      list.push(row);
      byInstance.set(row.instanceId, list);
    }
    let pruned = 0;
    for (const [instanceId, list] of byInstance) {
      const deleted = list[0]!.instance.status === 'DELETED';
      if (!deleted && list.some((r) => ACTIVE_IMAGE_UPGRADE_STATUSES.includes(r.status))) continue;
      if (!deleted) {
        const newest = list.reduce((max, r) => {
          const at = (r.rolledBackAt ?? r.completedAt ?? r.backupVerifiedAt ?? r.createdAt).getTime();
          return Math.max(max, at);
        }, 0);
        if (newest >= cutoff.getTime()) continue;
      }
      try {
        await this.d.runtime.removeBackupVolume(instanceId);
      } catch (e) {
        this.d.logger.warn({ instanceId, errName: (e as Error).name }, 'backup volume cleanup failed; retried by the tick');
        continue;
      }
      // Only mark pruned after removeBackupVolume resolved; a runtime outage keeps rows eligible for retry.
      const marked = await this.d.prisma.imageUpgrade.updateMany({
        where: { instanceId, backupRef: { not: null }, backupPrunedAt: null },
        data: { backupPrunedAt: now },
      });
      if (marked.count > 0) pruned++;
    }
    return pruned;
  }

  /** Worker entry point: runs one requested upgrade. All failures are settled into FAILED/ROLLED_BACK; no throw on normal failure. */
  async runUpgradeById(tenantId: string, instanceId: string, upgradeId?: string): Promise<ImageUpgrade | null> {
    if (!upgradeId || !isUuid(upgradeId)) throw new ValidationError('upgradeId is required');
    const upgrade = await this.d.prisma.imageUpgrade.findFirst({ where: { id: upgradeId, tenantId, instanceId } });
    if (!upgrade) throw new NotFoundError('Image upgrade not found');
    if (['COMPLETED', 'FAILED', 'ROLLED_BACK', 'ROLLBACK_FAILED'].includes(upgrade.status)) return upgrade;
    const inst = await this.d.prisma.instance.findFirst({ where: { id: instanceId, tenantId, deletedAt: null } });
    if (!inst) {
      await this.d.prisma.imageUpgrade.update({ where: { id: upgrade.id }, data: { status: 'FAILED', errorCode: 'instance_missing', errorMessage: 'Instance no longer exists', completedAt: this.now() } });
      return this.getUpgrade(upgrade.id);
    }
    // Another worker or operator operation is already driving this upgrade; duplicate jobs are harmless.
    if (inst.status === 'UPGRADING' || upgrade.status !== 'PENDING') return this.getUpgrade(upgrade.id);
    const plan = await this.d.prisma.plan.findUniqueOrThrow({ where: { id: inst.planId } });
    const lease = this.newLease();
    try {
      await transition(this.d.prisma, {
        id: inst.id, from: inst.status, to: 'UPGRADING', lease, eventType: 'image.upgrade.started',
        message: `Hermes image upgrade started: ${this.label(upgrade.fromImage)} -> ${this.label(upgrade.toImage)}`,
      });
    } catch (e) {
      if (e instanceof ConflictError) {
        await this.markFailedUnclaimed(upgrade, 'instance_busy', 'Instance state changed before the upgrade started');
        return this.getUpgrade(upgrade.id);
      }
      throw e;
    }
    await this.d.prisma.imageUpgrade.update({
      where: { id: upgrade.id },
      data: { status: 'BACKING_UP', startedAt: this.now(), fromStatus: inst.status },
    });
    const fresh = await this.d.prisma.instance.findUniqueOrThrow({ where: { id: inst.id } });
    return this.leased(inst.id, lease, async (owner) => {
      try {
        await this.upgradeSteps(fresh, upgrade, plan, owner);
      } catch (e) {
        // Last-resort safety net: the instance is in UPGRADING with our lease. Never leave it wedged.
        this.d.logger.error({ instanceId: inst.id, upgradeId: upgrade.id, errName: e instanceof Error ? e.name : 'unknown' }, 'image upgrade step failed unexpectedly');
        await this.rollbackHeld(fresh, upgrade, plan, owner, fromStatusOf(upgrade), 'upgrade_failed', 'Image upgrade failed unexpectedly').catch(() => undefined);
      }
      return this.getUpgrade(upgrade.id);
    });
  }

  /** Worker entry point for an explicit rollback request of a completed upgrade. */
  async runRollbackById(tenantId: string, instanceId: string, upgradeId?: string): Promise<ImageUpgrade | null> {
    if (!upgradeId || !isUuid(upgradeId)) throw new ValidationError('upgradeId is required');
    const upgrade = await this.d.prisma.imageUpgrade.findFirst({ where: { id: upgradeId, tenantId, instanceId } });
    if (!upgrade) throw new NotFoundError('Image upgrade not found');
    if (!['ROLLING_BACK'].includes(upgrade.status)) return upgrade;
    const inst = await this.d.prisma.instance.findFirst({ where: { id: instanceId, tenantId, deletedAt: null } });
    if (!inst || inst.status === 'UPGRADING') return upgrade;
    if (!['ACTIVE', 'DEGRADED', 'STOPPED'].includes(inst.status)) return upgrade;
    const plan = await this.d.prisma.plan.findUniqueOrThrow({ where: { id: inst.planId } });
    const lease = this.newLease();
    try {
      await transition(this.d.prisma, {
        id: inst.id, from: inst.status, to: 'UPGRADING', lease, eventType: 'image.upgrade.rollback_started',
        message: `Hermes image rollback started to ${this.label(upgrade.fromImage)}`,
      });
    } catch (e) {
      if (e instanceof ConflictError) return this.getUpgrade(upgrade.id);
      throw e;
    }
    const targetStatus: UpgradableStatus = inst.status === 'DEGRADED'
      ? (fromStatusOf(upgrade) === 'STOPPED' ? 'STOPPED' : 'ACTIVE')
      : (inst.status as UpgradableStatus);
    const fresh = await this.d.prisma.instance.findUniqueOrThrow({ where: { id: inst.id } });
    return this.leased(inst.id, lease, async (owner) => {
      await this.rollbackHeld(fresh, upgrade, plan, owner, targetStatus, 'manual_rollback', 'Manual rollback to the previous image');
      return this.getUpgrade(upgrade.id);
    });
  }

  /**
   * Called by the Reconciler's stale reaper after it took over the lease of an abandoned UPGRADING row.
   * Commits a running target image, accepts a healthy old image, or restores the verified backup and old image.
   */
  async recoverStale(inst: Instance, owner: string): Promise<void> {
    const upgrade = await this.d.prisma.imageUpgrade.findFirst({
      where: { instanceId: inst.id, status: { in: [...ACTIVE_IMAGE_UPGRADE_STATUSES] } },
      orderBy: [{ createdAt: 'desc' }],
    });
    if (!upgrade) {
      await transition(this.d.prisma, {
        id: inst.id, from: 'UPGRADING', to: 'DEGRADED', owner, reason: 'upgrade_stalled', eventType: 'image.upgrade.interrupted',
        message: 'Image upgrade state was lost; operator attention required',
      }).catch(() => undefined);
      return;
    }
    const plan = await this.d.prisma.plan.findUniqueOrThrow({ where: { id: inst.planId } });
    const fromStatus = fromStatusOf(upgrade);
    const target: 'ACTIVE' | 'STOPPED' = fromStatus === 'STOPPED' ? 'STOPPED' : 'ACTIVE';

    if (upgrade.status === 'PENDING' || upgrade.status === 'BACKING_UP') {
      let finalStatus: UpgradableStatus = fromStatus;
      let reason: string | null = null;
      try {
        if (fromStatus !== 'STOPPED') {
          await this.d.runtime.start(inst.id);
          await this.waitHealthy(inst.id, this.rollbackHealthTimeoutMs);
        }
      } catch {
        finalStatus = 'DEGRADED';
        reason = 'upgrade_interrupted';
      }
      await transition(this.d.prisma, {
        id: inst.id, from: 'UPGRADING', to: finalStatus, owner, reason, eventType: 'image.upgrade.interrupted',
        message: 'Image upgrade was interrupted before the container was recreated; the previous image was kept',
        after: async (tx) => {
          await tx.imageUpgrade.update({ where: { id: upgrade.id }, data: { status: 'FAILED', errorCode: 'upgrade_interrupted', errorMessage: 'Upgrade interrupted before recreate', completedAt: this.now() } });
        },
      }).catch(() => undefined);
      await this.d.runtime.removeBackupVolume(inst.id).catch(() => undefined);
      await this.audit('image.upgrade.interrupted', inst.id, upgrade.requestedByEmail, upgrade.reason, { upgradeId: upgrade.id, fromImage: upgrade.fromImage, toImage: upgrade.toImage, errorCode: 'upgrade_interrupted' });
      return;
    }

    const insp = await this.d.runtime.inspect(inst.id).catch(() => null);
    const health = insp && insp.state === 'running' ? await this.d.runtime.checkHealth(inst.id, this.apiKey(inst.id)) : { ok: false, latencyMs: 0, detail: 'runtime not running' };
    // A rollback already started (automatic or manual) must finish even if the new container still answers.
    if (upgrade.status !== 'ROLLING_BACK' && insp && insp.image === upgrade.toImage && health.ok) {
      await this.commitSuccess(inst, upgrade, owner, target, true);
      return;
    }
    if (insp && insp.image === upgrade.fromImage && (fromStatus === 'STOPPED' || health.ok)) {
      try {
        if (fromStatus !== 'STOPPED' && insp.state !== 'running') {
          await this.d.runtime.start(inst.id);
          await this.waitHealthy(inst.id, this.rollbackHealthTimeoutMs);
        }
        if (fromStatus === 'STOPPED') await this.d.runtime.stop(inst.id).catch(() => undefined);
        await transition(this.d.prisma, {
          id: inst.id, from: 'UPGRADING', to: fromStatus, owner, eventType: 'image.upgrade.interrupted',
          message: 'Image upgrade was interrupted; the previous image is still active',
          data: { image: upgrade.fromImage },
          after: async (tx) => {
            await tx.imageUpgrade.update({ where: { id: upgrade.id }, data: { status: 'FAILED', errorCode: 'upgrade_interrupted', errorMessage: 'Upgrade interrupted; previous image kept', completedAt: this.now() } });
          },
        }).catch(() => undefined);
      } catch {
        await this.rollbackHeld(inst, upgrade, plan, owner, fromStatus, 'upgrade_interrupted', 'Upgrade interrupted; restored previous image');
      }
      await this.audit('image.upgrade.interrupted', inst.id, upgrade.requestedByEmail, upgrade.reason, { upgradeId: upgrade.id, fromImage: upgrade.fromImage, toImage: upgrade.toImage, errorCode: 'upgrade_interrupted' });
      return;
    }
    await this.rollbackHeld(inst, upgrade, plan, owner, fromStatus, 'upgrade_interrupted', 'Upgrade interrupted; restored previous image');
  }

  private async upgradeSteps(inst: Instance, upgrade: ImageUpgrade, plan: Plan, owner: string): Promise<void> {
    try {
      await this.preflight(inst, plan, upgrade.toImage, { excludeUpgradeId: upgrade.id });
    } catch (e) {
      const code = failureCode(e, 'preflight');
      const msg = this.safeMessage(e, code);
      await this.failBeforeRecreate(inst, upgrade, owner, code, msg);
      return;
    }

    // Stop before archiving so SQLite and files in the volume are crash-consistent.
    let backup: Awaited<ReturnType<RuntimeManager['backupVolume']>>;
    try {
      if (inst.status !== 'STOPPED') await this.d.runtime.stop(inst.id);
      backup = await this.d.runtime.backupVolume({
        instanceId: inst.id, tenantId: inst.tenantId, backupId: upgrade.id, image: inst.image,
        storageMb: plan.storageMb, diskQuota: this.d.diskQuota, ...(this.d.containerRuntime ? { runtime: this.d.containerRuntime } : {}),
      });
    } catch (e) {
      const code = failureCode(e, 'backup');
      const msg = this.safeMessage(e, code);
      await this.failBeforeRecreate(inst, upgrade, owner, code, msg);
      return;
    }
    await this.d.prisma.imageUpgrade.update({
      where: { id: upgrade.id },
      data: { status: 'UPGRADING', backupRef: backup.ref, backupVerifiedAt: backup.verifiedAt },
    });
    await recordEvent(this.d.prisma, inst.id, 'image.upgrade.backup_verified', `Pre-upgrade backup verified (${backup.fileCount} files)`);

    try {
      const cfg = await this.d.runtimeConfig(inst.tenantId, inst.id);
      const spec = runtimeSpec(this.specDeps(), { ...inst, image: upgrade.toImage }, plan, cfg);
      await this.d.runtime.recreate(spec);
      await markApplied(this.d.prisma, inst.id, cfg.revision);
      await this.d.runtime.assertVolumeQuota(inst.id, this.d.diskQuota);
      await this.d.runtime.assertNetworkPolicy(inst.id, this.d.egressPolicy);
      await this.d.prisma.imageUpgrade.update({ where: { id: upgrade.id }, data: { status: 'VERIFYING' } });
      await this.d.runtime.start(inst.id);
      await this.waitHealthy(inst.id);
      const insp = await this.d.runtime.inspect(inst.id);
      if (insp.state !== 'running' || !insp.volumePresent || (insp.image !== null && insp.image !== upgrade.toImage)) {
        throw new Error('Image verification failed');
      }
      if (this.d.verifyFunctional) await this.d.verifyFunctional({ ...inst, image: upgrade.toImage });
    } catch (e) {
      const code = failureCode(e, 'recreate');
      const msg = this.safeMessage(e, code);
      this.d.logger.warn({ instanceId: inst.id, upgradeId: upgrade.id, errorCode: code }, 'image upgrade verification failed; rolling back');
      await this.rollbackHeld(inst, upgrade, plan, owner, fromStatusOf(upgrade), code, msg);
      return;
    }

    const finalStatus: 'ACTIVE' | 'STOPPED' = upgrade.fromStatus === 'STOPPED' ? 'STOPPED' : 'ACTIVE';
    await this.commitSuccess(inst, upgrade, owner, finalStatus, true);
  }

  private async commitSuccess(inst: Instance, upgrade: ImageUpgrade, owner: string, finalStatus: 'ACTIVE' | 'STOPPED', stopWhenDone: boolean): Promise<void> {
    if (stopWhenDone && finalStatus === 'STOPPED') await this.d.runtime.stop(inst.id);
    const port = finalStatus === 'STOPPED' ? null : (await this.d.runtime.inspect(inst.id)).hostPort;
    const at = this.now();
    await transition(this.d.prisma, {
      id: inst.id, from: 'UPGRADING', to: finalStatus, owner, eventType: 'image.upgrade.completed',
      message: `Hermes image upgraded to ${this.label(upgrade.toImage)}`,
      data: { image: upgrade.toImage, hostPort: port, lastHealthAt: at, consecutiveFailures: 0, recoveryAttempts: 0, nextRecoveryAt: null },
      after: async (tx) => {
        await tx.imageUpgrade.update({
          where: { id: upgrade.id },
          data: { status: 'COMPLETED', completedAt: at, errorCode: null, errorMessage: null },
        });
        await this.d.audit?.record({
          actorEmail: upgrade.requestedByEmail, action: 'image.upgrade.completed', targetType: 'instance', targetId: inst.id,
          reason: upgrade.reason, detail: { upgradeId: upgrade.id, fromImage: upgrade.fromImage, toImage: upgrade.toImage },
        }, tx);
      },
    });
  }

  private async failBeforeRecreate(inst: Instance, upgrade: ImageUpgrade, owner: string, code: string, message: string): Promise<void> {
    const fromStatus = fromStatusOf(upgrade);
    let finalStatus: 'ACTIVE' | 'DEGRADED' | 'STOPPED' = fromStatus;
    let reason: string | null = null;
    if (fromStatus !== 'STOPPED') {
      try {
        // Backup failed after the container was stopped: bring the original container back and prove it is healthy
        // before returning the instance to its previous running state.
        await this.d.runtime.start(inst.id);
        await this.waitHealthy(inst.id, this.rollbackHealthTimeoutMs);
        const insp = await this.d.runtime.inspect(inst.id);
        if (insp.state !== 'running' || (insp.image !== null && insp.image !== upgrade.fromImage)) throw new Error('Recovery verification failed');
      } catch {
        finalStatus = 'DEGRADED';
        reason = code === 'runtime_unavailable' ? 'runtime_unavailable' : 'backup_recovery_failed';
      }
    }
    const at = this.now();
    await transition(this.d.prisma, {
      id: inst.id, from: 'UPGRADING', to: finalStatus, owner, reason, eventType: 'image.upgrade.failed',
      message: `Image upgrade failed before recreate: ${code}`,
      after: async (tx) => {
        await tx.imageUpgrade.update({
          where: { id: upgrade.id },
          data: { status: 'FAILED', completedAt: at, errorCode: code, errorMessage: message },
        });
        await this.d.audit?.record({
          actorEmail: upgrade.requestedByEmail, action: 'image.upgrade.failed', targetType: 'instance', targetId: inst.id,
          reason: upgrade.reason, detail: { upgradeId: upgrade.id, fromImage: upgrade.fromImage, toImage: upgrade.toImage, errorCode: code },
        }, tx);
      },
    }).catch(() => undefined);
    await this.d.runtime.removeBackupVolume(inst.id).catch(() => undefined);
  }

  /**
   * Restores the verified pre-upgrade backup into the tenant volume and recreates the previous image.
   * The caller already owns the UPGRADING lease. Success returns to targetStatus/target image; failure
   * leaves the instance DEGRADED with ROLLBACK_FAILED and keeps the backup volume for operator recovery.
   */
  private async rollbackHeld(
    inst: Instance, upgrade: ImageUpgrade, plan: Plan,
    owner: string, targetStatus: 'ACTIVE' | 'DEGRADED' | 'STOPPED', errorCode: string, errorMessage: string,
  ): Promise<void> {
    const freshUpgrade = await this.d.prisma.imageUpgrade.findUnique({ where: { id: upgrade.id } }) ?? upgrade;
    await this.d.prisma.imageUpgrade.update({
      where: { id: upgrade.id },
      data: { status: 'ROLLING_BACK', errorCode, errorMessage },
    });
    await recordEvent(this.d.prisma, inst.id, 'image.upgrade.rollback_started', `Image upgrade rollback started: ${errorCode}`);
    try {
      if (!freshUpgrade.backupRef || !freshUpgrade.backupVerifiedAt) throw new ImageRestoreError('Missing verified pre-upgrade backup');
      await this.d.runtime.stop(inst.id).catch(() => undefined);
      await this.d.runtime.restoreVolume({
        instanceId: inst.id, tenantId: inst.tenantId, backupRef: freshUpgrade.backupRef, image: upgrade.fromImage,
        ...(this.d.containerRuntime ? { runtime: this.d.containerRuntime } : {}),
      });
      const cfg = await this.d.runtimeConfig(inst.tenantId, inst.id);
      const spec = runtimeSpec(this.specDeps(), { ...inst, image: upgrade.fromImage }, plan, cfg);
      await this.d.runtime.recreate(spec);
      await markApplied(this.d.prisma, inst.id, cfg.revision);
      await this.d.runtime.assertVolumeQuota(inst.id, this.d.diskQuota);
      await this.d.runtime.assertNetworkPolicy(inst.id, this.d.egressPolicy);
      await this.d.runtime.start(inst.id);
      await this.waitHealthy(inst.id, this.rollbackHealthTimeoutMs);
      const insp = await this.d.runtime.inspect(inst.id);
      if ((insp.image !== null && insp.image !== upgrade.fromImage) || insp.state !== 'running') throw new Error('Rollback image verification failed');
      if (targetStatus === 'STOPPED') await this.d.runtime.stop(inst.id);
      const port = targetStatus === 'STOPPED' ? null : (await this.d.runtime.inspect(inst.id)).hostPort;
      const at = this.now();
      await transition(this.d.prisma, {
        id: inst.id, from: 'UPGRADING', to: targetStatus, owner, eventType: 'image.upgrade.rolled_back',
        message: `Image upgrade rolled back to ${this.label(upgrade.fromImage)}: ${errorCode}`,
        data: { image: upgrade.fromImage, hostPort: port, lastHealthAt: at, consecutiveFailures: 0, recoveryAttempts: 0, nextRecoveryAt: null },
        after: async (tx) => {
          await tx.imageUpgrade.update({
            where: { id: upgrade.id },
            data: { status: 'ROLLED_BACK', rolledBackAt: at, completedAt: at, errorCode, errorMessage },
          });
          await this.d.audit?.record({
            actorEmail: upgrade.requestedByEmail, action: 'image.upgrade.rolled_back', targetType: 'instance', targetId: inst.id,
            reason: upgrade.reason, detail: { upgradeId: upgrade.id, fromImage: upgrade.fromImage, toImage: upgrade.toImage, errorCode },
          }, tx);
        },
      });
    } catch (e) {
      const code = errorCode === 'manual_rollback' ? 'manual_rollback_failed' : 'rollback_failed';
      const safe = this.safeMessage(e, code);
      this.d.logger.error({ instanceId: inst.id, upgradeId: upgrade.id, errorCode: code, cause: failureCode(e, 'rollback') }, 'image upgrade rollback failed');
      const at = this.now();
      await transition(this.d.prisma, {
        id: inst.id, from: 'UPGRADING', to: 'DEGRADED', owner, reason: 'image_rollback_failed', eventType: 'image.upgrade.rollback_failed',
        message: `Image upgrade rollback failed: ${code}; verified backup kept for operator recovery`,
        after: async (tx) => {
          await tx.imageUpgrade.update({
            where: { id: upgrade.id },
            data: { status: 'ROLLBACK_FAILED', completedAt: at, errorCode: code, errorMessage: safe },
          });
          await this.d.audit?.record({
            actorEmail: upgrade.requestedByEmail, action: 'image.upgrade.rollback_failed', targetType: 'instance', targetId: inst.id,
            reason: upgrade.reason, detail: { upgradeId: upgrade.id, fromImage: upgrade.fromImage, toImage: upgrade.toImage, errorCode: code },
          }, tx);
        },
      }).catch(() => undefined);
      await recordEvent(this.d.prisma, inst.id, 'image.upgrade.rollback_failed', `Rollback failed (${code}); verified backup kept for operator recovery`);
    }
  }

  private async markFailedUnclaimed(upgrade: ImageUpgrade, code: string, message: string): Promise<void> {
    await this.d.prisma.imageUpgrade.update({
      where: { id: upgrade.id },
      data: { status: 'FAILED', completedAt: this.now(), errorCode: code, errorMessage: message },
    });
    await recordEvent(this.d.prisma, upgrade.instanceId, 'image.upgrade.failed', `Image upgrade failed: ${code}`);
    await this.audit('image.upgrade.failed', upgrade.instanceId, upgrade.requestedByEmail, upgrade.reason, { upgradeId: upgrade.id, fromImage: upgrade.fromImage, toImage: upgrade.toImage, errorCode: code });
  }

  private async preflight(
    inst: Instance,
    plan: { storageMb: number; cpuMillis: number; memoryMb: number },
    targetImage: string,
    opts: { skipCapacity?: boolean; excludeUpgradeId?: string } = {},
  ): Promise<void> {
    assertPinnedImage(targetImage, { production: this.d.production });
    const node = this.d.nodeEligibility?.(inst.nodeId);
    if (node && !node.eligible) {
      throw new ConflictError(
        node.reason === 'runtime_agent_outdated'
          ? 'Runtime agent on the instance node is outdated'
          : 'Runtime node for this instance is offline',
        'runtime_unavailable',
      );
    }
    const available = await this.d.runtime.imageAvailable(inst.id, targetImage);
    if (!available) throw new AppError('The approved Hermes image is not available on the instance node', 409, 'image_unavailable');
    const mobile = await this.d.prisma.mobileAccess.findUnique({ where: { instanceId: inst.id }, select: { status: true } });
    if (mobile) {
      const images = this.d.mobileAccessImages ?? [];
      if (!images.includes(targetImage)) {
        throw new AppError('The target image is not approved for Web & Mobile Access on this instance', 409, 'image_incompatible');
      }
    }
    if (!opts.skipCapacity && this.d.capacityCheck) {
      await this.d.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('image-upgrade-capacity'))`;
        await this.assertCapacity(tx, inst, plan, opts.excludeUpgradeId);
      });
    }
  }

  /** Worst-case plan storage reserved by other active/retained upgrade backups on the same node (one deterministic volume per instance). */
  private async reservedBackupStorageMb(db: Prisma.TransactionClient | PrismaClient, nodeId: string, excludeUpgradeId?: string): Promise<number> {
    const cutoff = this.retentionCutoff();
    const rows = await db.imageUpgrade.findMany({
      where: {
        ...(excludeUpgradeId ? { id: { not: excludeUpgradeId } } : {}),
        backupPrunedAt: null,
        instance: { nodeId, status: { not: 'DELETED' } },
        OR: [
          { status: { in: [...ACTIVE_IMAGE_UPGRADE_STATUSES] } },
          {
            status: { in: ['COMPLETED', 'ROLLED_BACK', 'ROLLBACK_FAILED'] },
            backupRef: { not: null },
            OR: [
              { rolledBackAt: { gte: cutoff } },
              { rolledBackAt: null, completedAt: { gte: cutoff } },
              { rolledBackAt: null, completedAt: null, backupVerifiedAt: { gte: cutoff } },
            ],
          },
        ],
      },
      select: { instanceId: true, instance: { select: { plan: { select: { storageMb: true } } } } },
    });
    const byInstance = new Map<string, number>();
    for (const row of rows) {
      byInstance.set(row.instanceId, Math.max(byInstance.get(row.instanceId) ?? 0, row.instance.plan.storageMb));
    }
    return [...byInstance.values()].reduce((sum, n) => sum + n, 0);
  }

  private async assertCapacity(
    db: Prisma.TransactionClient | PrismaClient,
    inst: Instance,
    plan: { storageMb: number; cpuMillis: number; memoryMb: number },
    excludeUpgradeId?: string,
  ): Promise<void> {
    if (!this.d.capacityCheck) return;
    const reservedMb = await this.reservedBackupStorageMb(db, inst.nodeId, excludeUpgradeId);
    const result = await this.d.capacityCheck(inst, plan, reservedMb);
    if (!result.ok) throw new AppError('The node cannot hold the temporary pre-upgrade backup', 409, 'capacity_full');
  }

  private async assertConcurrencyLimit(tx: Prisma.TransactionClient): Promise<void> {
    const active = await tx.imageUpgrade.count({ where: { status: { in: [...ACTIVE_IMAGE_UPGRADE_STATUSES] } } });
    if (active >= this.maxActiveUpgrades) {
      throw new ConflictError(
        `At most ${this.maxActiveUpgrades} Hermes image upgrades can be active at once`,
        'image_upgrade_concurrency_limit',
      );
    }
  }

  private specDeps() {
    return {
      masterKey: this.d.masterKey, diskQuota: this.d.diskQuota, egressPolicy: this.d.egressPolicy,
      containerRuntime: this.d.containerRuntime, dnsResolvers: this.d.dnsResolvers,
      leanStartImages: this.d.leanStartImages,
    };
  }

  private apiKey(instanceId: string): string {
    return deriveApiKey(this.d.masterKey, instanceId);
  }

  private label(image: string): string {
    return digestLabel(image, this.d.approvedImage, this.d.approvedImageLabel, this.d.candidateImage, this.d.candidateImageLabel);
  }

  private newLease(): Lease {
    return newLease(this.leaseTtlMs, this.now);
  }

  private async leased<T>(instanceId: string, lease: Lease, fn: (owner: string) => Promise<T>): Promise<T> {
    const stop = startHeartbeat({
      prisma: this.d.prisma, instanceId, owner: lease.owner, ttlMs: this.leaseTtlMs,
      maxOperationMs: this.maxOperationMs, logger: this.d.logger, now: this.now,
    });
    try {
      return await fn(lease.owner);
    } finally {
      stop();
    }
  }

  private async waitHealthy(instanceId: string, timeoutMs = this.healthTimeoutMs): Promise<void> {
    const end = Date.now() + timeoutMs;
    for (;;) {
      const health = await this.d.runtime.checkHealth(instanceId, this.apiKey(instanceId));
      if (health.ok) return;
      if (health.detail === AUTH_REJECTED_DETAIL) throw new HealthRejected();
      if (Date.now() >= end) throw new HealthTimeout();
      const { state } = await this.d.runtime.inspect(instanceId);
      if (state === 'exited' || state === 'dead' || state === 'absent') throw new HealthTimeout();
      await new Promise((r) => setTimeout(r, this.pollIntervalMs));
    }
  }

  private safeMessage(e: unknown, code: string): string {
    // Fixed sanitized messages only: never Docker or stack text that could include secrets.
    const known: Record<string, string> = {
      health_check_timeout: 'New image did not become ready before the health timeout',
      health_check_rejected: 'New image rejected the instance API key',
      volume_quota_missing: 'Tenant volume has no disk quota',
      network_policy_missing: 'Tenant network does not match the egress policy',
      config_unreadable: 'Instance configuration file could not be read',
      runtime_unavailable: 'Runtime node was unavailable during the upgrade',
      backup_failed: 'Pre-upgrade backup could not be created or verified',
      restore_failed: 'Pre-upgrade backup could not be restored',
      image_unavailable: 'Approved image is not available on the node',
      image_incompatible: 'Image is not compatible with Web & Mobile Access',
      capacity_full: 'Node capacity is insufficient for the pre-upgrade backup',
      manual_rollback_failed: 'Rollback restore or previous image health check failed',
      rollback_failed: 'Rollback restore or previous image health check failed',
      rollback_runtime_unavailable: 'Runtime node was unavailable during rollback',
      upgrade_interrupted: 'Upgrade was interrupted and recovered safely',
      recreate_failed: 'Container could not be recreated with the new image',
      verify_failed: 'New image did not pass functional verification',
    };
    return known[code] ?? (e instanceof AppError ? `${code}` : 'Image upgrade failed');
  }

  private async audit(action: string, instanceId: string, actorEmail: string, reason: string, detail: Prisma.InputJsonValue): Promise<void> {
    await this.d.audit?.record({
      actorEmail, action, targetType: 'instance', targetId: instanceId, reason, detail,
    }).catch(() => undefined);
  }
}
