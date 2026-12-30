import type { Instance, InstanceStatus, Plan, Prisma, PrismaClient } from '@prisma/client';
import { CapacityFullError, ConflictError, FreeTrialClosedError, FreeTrialUsedError, InstanceLimitError, NetworkPolicyMissingError, NotFoundError, RuntimeUnavailableError, ValidationError, VolumeQuotaMissingError } from '../../shared/errors.js';
import type { Logger } from '../../shared/logger.js';
import { isUuid } from '../../shared/uuid.js';
import { noRuntimeConfig, type RuntimeConfigLoader } from '../integrations/runtime-env.js';
import { deriveApiKey } from '../runtime/api-key.js';
import { ConfigUnreadableError } from '../runtime/hermes-config.js';
import { assertPinnedImage } from '../runtime/image-policy.js';
import type { DiskQuotaMode, EgressPolicyMode, RuntimeManager, SupportedRuntime } from '../runtime/types.js';
import { findOwned, noteQuotaMismatch, revert, transition } from './instance-repo.js';
import { newLease, startHeartbeat, type Lease } from './lease.js';
import { markApplied, runtimeSpec, startOrRecreate } from './runtime-apply.js';
import type { NodeScheduler } from './node-scheduler.js';
import { freeTrialRoom, totalLoad, type TrialLimits } from './capacity.js';
import { waitingQueueCount } from './free-beta.js';
import { trialDataUntil } from './free-trial.js';
import { assertNoActiveImageUpgrade, type ImageInfo } from './image-info.js';

export interface InstanceView {
  id: string;
  tenantId: string;
  name: string;
  planId: string;
  status: InstanceStatus;
  statusReason: string | null;
  accessUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
  /** Free trial: when the instance is stopped, and when its kept data is deleted. Null: no trial. */
  trialEndsAt: Date | null;
  trialDataUntil: Date | null;
  /** Managed Hermes image status for the customer overview (absent on older/unit-test wiring). */
  imageInfo?: ImageInfo;
}

export interface ProvisionInput {
  tenantId: string;
  name: string;
  planId: string;
  idempotencyKey: string;
  model?: string;
  maxInstances?: number;
  activePlanOnly?: boolean;
  billingSubscriptionId?: string;
  waitlistEmail?: string;
  /** When true, a free-plan creation without an active invitation is refused while confirmed entries wait for manual review. */
  waitlistQueueFirst?: boolean;
  maxTotalInstances?: number;
  trialLimits?: TrialLimits;
  /**
   * Free trial (customer API, `FREE_TRIAL_DAYS` > 0): a new instance on the unpriced plan ends this many days from now, and
   * the account's one trial is used up in the same transaction (`free_trial_used` when it already was). Priced plans ignore it.
   */
  trialDays?: number;
  /** No new trial from this moment on (`free_trial_closed`). A replay of an earlier request still returns its instance. */
  trialClosesAt?: Date;
}

export interface InstanceServiceDeps {
  prisma: PrismaClient;
  runtime: RuntimeManager;
  image: string;
  production: boolean;
  logger: Logger;
  /** Source of every instance's derived API server key. Never logged or stored. */
  masterKey: string;
  /** OCI runtime for new containers (`runc` or `runsc`); the daemon default when omitted. */
  containerRuntime?: SupportedRuntime;
  /** See `RuntimeSpec.dns`. Empty or unset: the container keeps Docker's embedded resolver. */
  dnsResolvers?: string[];
  leanStartImages?: string[];
  /** `enforce` creates tenant volumes with the plan's size quota and refuses to run without one. */
  diskQuota: DiskQuotaMode;
  /** `enforce` refuses to reuse a tenant network that lacks the bridge name the host ruleset matches. */
  egressPolicy: EgressPolicyMode;
  pollIntervalMs?: number;
  healthTimeoutMs?: number;
  /** Operation lease TTL; a heartbeat renews it every TTL/3 while the operation runs. */
  leaseTtlMs?: number;
  /** A single operation stops renewing its lease after this long (hung-operation backstop). */
  maxOperationMs?: number;
  /** Customer configuration (Telegram, provider) containers are created with. Default: none. */
  runtimeConfig?: RuntimeConfigLoader;
  /** Removes the instance's provider and Telegram configuration and secrets once its runtime is gone. */
  purgeIntegrations?: (tenantId: string, instanceId: string) => Promise<void>;
  /** Best-effort cleanup of retired source volumes left on other nodes after recovery. */
  retireCopies?: (instanceId: string) => Promise<void>;
  now?: () => Date;
  placement?: NodeScheduler;
  localNodeId?: string;
  /** Regions where priced plans may be placed (`PAID_NODE_REGIONS`). Empty or absent: any region. */
  paidNodeRegions?: readonly string[];
  /** `FREE_RETENTION_DAYS`: shown to the customer as the date a stopped trial's data is deleted. Default 14. */
  freeRetentionDays?: number;
  /**
   * Outbox enqueue for the first successful provisioning (inside the ACTIVE transaction). Returns the queued
   * notification id, or null when none was queued (e.g. a paid instance covered by its payment receipt).
   */
  onInstanceActive?: (
    tx: Prisma.TransactionClient,
    info: { id: string; tenantId: string; name: string; trialEndsAt: Date | null; trialDataUntil: Date | null; plan: Plan },
  ) => Promise<string | null>;
  /** Best-effort immediate delivery after the ACTIVE transaction commits; pending rows are retried by the billing tick. */
  deliverInstanceNotification?: (notificationId: string) => Promise<unknown>;
  /** Batch image status loader for customer views (wired to ImageUpgradeService in production). */
  imageStatus?: (instances: Instance[]) => Promise<Map<string, ImageInfo>>;
}

class HealthTimeout extends Error {}

const RESET_RECOVERY = { consecutiveFailures: 0, recoveryAttempts: 0, nextRecoveryAt: null };

/** Whether an operation on an instance in `status` still has work to do. Throws 409 when it cannot run. */
export function decideOp(op: 'start' | 'restart' | 'stop' | 'delete', status: InstanceStatus): 'noop' | 'run' {
  const running = status === 'ACTIVE' || status === 'DEGRADED';
  switch (op) {
    case 'start':
      if (running) return 'noop';
      if (status === 'STOPPED') return 'run';
      break;
    case 'restart':
      if (running || status === 'STOPPED') return 'run';
      break;
    case 'stop':
      if (status === 'STOPPED') return 'noop';
      if (running) return 'run';
      break;
    case 'delete':
      if (status === 'DELETED') return 'noop';
      if (running || status === 'STOPPED' || status === 'FAILED') return 'run';
      break;
  }
  throw new ConflictError(`Cannot ${op} an instance in state ${status}`);
}

/** `FREE_RETENTION_DAYS` default: the retention after a free trial ends. */
export const DEFAULT_FREE_RETENTION_DAYS = 14;

export function toView(i: Instance, retentionDays = DEFAULT_FREE_RETENTION_DAYS): InstanceView {
  const reachable = i.hostPort !== null && (i.status === 'ACTIVE' || i.status === 'DEGRADED');
  return {
    id: i.id,
    tenantId: i.tenantId,
    name: i.name,
    planId: i.planId,
    status: i.status,
    statusReason: i.statusReason,
    accessUrl: reachable ? `http://127.0.0.1:${i.hostPort}` : null,
    createdAt: i.createdAt,
    updatedAt: i.updatedAt,
    trialEndsAt: i.trialEndsAt,
    trialDataUntil: i.trialEndsAt ? trialDataUntil(i.trialEndsAt, retentionDays) : null,
  };
}

/** Trial length for a creation: only the unpriced plan has a trial, and only when the caller asked for one. */
function trialDaysFor(input: ProvisionInput, plan: Pick<Plan, 'monthlyPriceIdr'>): number {
  return plan.monthlyPriceIdr === null && input.trialDays !== undefined && input.trialDays > 0 ? input.trialDays : 0;
}

export function validateName(name: string): void {
  if (typeof name !== 'string' || name.length < 1 || name.length > 63 || /\p{Cc}/u.test(name)) {
    throw new ValidationError('name must be 1-63 characters without control characters');
  }
}

export class InstanceService {
  private readonly prisma: PrismaClient;
  private readonly runtime: RuntimeManager;
  private readonly image: string;
  private readonly masterKey: string;
  private readonly containerRuntime: SupportedRuntime | undefined;
  private readonly dnsResolvers: string[] | undefined;
  private readonly leanStartImages: string[] | undefined;
  private readonly diskQuota: DiskQuotaMode;
  private readonly egressPolicy: EgressPolicyMode;
  private readonly logger: Logger;
  private readonly pollIntervalMs: number;
  private readonly healthTimeoutMs: number;
  private readonly leaseTtlMs: number;
  private readonly maxOperationMs: number;
  private readonly now: () => Date;
  private readonly runtimeConfig: RuntimeConfigLoader;
  private readonly purgeIntegrations: (tenantId: string, instanceId: string) => Promise<void>;
  private readonly retireCopies: (instanceId: string) => Promise<void>;
  private readonly placement?: NodeScheduler;
  private readonly localNodeId?: string;
  private readonly paidNodeRegions?: readonly string[];
  private readonly freeRetentionDays: number;
  private readonly onInstanceActive?: InstanceServiceDeps['onInstanceActive'];
  private readonly deliverInstanceNotification?: InstanceServiceDeps['deliverInstanceNotification'];
  private readonly imageStatus?: InstanceServiceDeps['imageStatus'];

  constructor(deps: InstanceServiceDeps) {
    assertPinnedImage(deps.image, { production: deps.production });
    this.prisma = deps.prisma;
    this.runtime = deps.runtime;
    this.image = deps.image;
    this.masterKey = deps.masterKey;
    this.containerRuntime = deps.containerRuntime;
    this.dnsResolvers = deps.dnsResolvers;
    this.leanStartImages = deps.leanStartImages;
    this.diskQuota = deps.diskQuota;
    this.egressPolicy = deps.egressPolicy;
    this.logger = deps.logger;
    this.pollIntervalMs = deps.pollIntervalMs ?? 500;
    // The official Hermes image takes 45-77s to answer its authenticated readiness probe on a
    // 1 CPU / 1 GiB tenant (canary 2026-12-17; 70.5s measured locally on 2026-12-18). A 30s
    // First start of a newer Hermes image can take 2-3 minutes (observed 1.5-4 min on v1.0.7), so
    // keep a 6-minute budget for provisioning/start/restart health checks.
    this.healthTimeoutMs = deps.healthTimeoutMs ?? 360_000;
    this.leaseTtlMs = deps.leaseTtlMs ?? 60_000;
    this.maxOperationMs = deps.maxOperationMs ?? 10 * 60_000;
    this.now = deps.now ?? (() => new Date());
    this.runtimeConfig = deps.runtimeConfig ?? noRuntimeConfig;
    this.purgeIntegrations = deps.purgeIntegrations ?? (async () => undefined);
    this.retireCopies = deps.retireCopies ?? (async () => undefined);
    this.placement = deps.placement;
    this.localNodeId = deps.localNodeId;
    this.paidNodeRegions = deps.paidNodeRegions;
    this.freeRetentionDays = deps.freeRetentionDays ?? DEFAULT_FREE_RETENTION_DAYS;
    this.onInstanceActive = deps.onInstanceActive;
    this.deliverInstanceNotification = deps.deliverInstanceNotification;
    this.imageStatus = deps.imageStatus;
  }

  /** The customer-facing shape of an instance, with the trial dates this deployment's retention gives. */
  view(i: Instance): InstanceView {
    return toView(i, this.freeRetentionDays);
  }

  private async enrich(i: Instance): Promise<InstanceView> {
    const v = this.view(i);
    if (!this.imageStatus) return v;
    const infos = await this.imageStatus([i]);
    const imageInfo = infos.get(i.id);
    return imageInfo ? { ...v, imageInfo } : v;
  }

  private async enrichMany(rows: Instance[]): Promise<InstanceView[]> {
    if (!this.imageStatus) return rows.map((r) => this.view(r));
    const infos = await this.imageStatus(rows);
    return rows.map((r) => {
      const v = this.view(r);
      const imageInfo = infos.get(r.id);
      return imageInfo ? { ...v, imageInfo } : v;
    });
  }

  /**
   * `maxInstances` caps the tenant's non-deleted instances (customer API). Replaying an existing
   * idempotency key is never blocked by the cap. The operator API passes no cap. `activePlanOnly`
   * hides retired plans (customer API); the operator may still use them.
   */
  async provision(input: ProvisionInput): Promise<InstanceView> {
    const { instance, plan, needsRun } = await this.createProvisioning(input);
    return needsRun ? this.runProvision(instance, plan) : this.enrich(instance);
  }

  /**
   * Validates and records the request (idempotent per tenant and key) without running it.
   * `needsRun` is true for a new row and for a FAILED one being retried with the same key.
   */
  async createProvisioning(input: ProvisionInput): Promise<{ instance: Instance; plan: Plan; needsRun: boolean }> {
    validateName(input.name);
    if (!input.idempotencyKey || input.idempotencyKey.length > 128) throw new ValidationError('invalid idempotency key');
    // Malformed ids are "not found"; real database failures are left to surface (HTTP 503).
    if (!isUuid(input.tenantId)) throw new NotFoundError('Tenant not found');
    if (!isUuid(input.planId)) throw new NotFoundError('Plan not found');
    const tenant = await this.prisma.tenant.findUnique({ where: { id: input.tenantId } });
    if (!tenant) throw new NotFoundError('Tenant not found');
    const plan = await this.prisma.plan.findUnique({ where: { id: input.planId } });
    if (!plan || (input.activePlanOnly && !plan.active)) throw new NotFoundError('Plan not found');
    if (this.placement) return this.createPlaced(input, plan, this.placement);
    const node = await this.prisma.runtimeNode.findFirst({ where: { schedulable: true }, orderBy: { name: 'asc' } });
    if (!node) throw new RuntimeUnavailableError('No schedulable runtime node');

    let row: Instance;
    try {
      const data = {
        tenantId: tenant.id, planId: plan.id, nodeId: node.id, name: input.name,
        idempotencyKey: input.idempotencyKey, image: this.image, requestedModel: input.model ?? null,
      };
      const trialDays = trialDaysFor(input, plan);
      row = input.maxInstances === undefined && trialDays === 0
        ? await this.prisma.instance.create({ data })
        : await this.createWithinLimit(data, input.maxInstances, trialDays, input.trialClosesAt, input.trialLimits);
    } catch (e) {
      if ((e as { code?: string }).code !== 'P2002') throw e;
      const existing = await this.prisma.instance.findFirstOrThrow({
        where: { tenantId: tenant.id, idempotencyKey: input.idempotencyKey },
      });
      // The key is bound to its original request: reuse with another payload is a client error.
      if (existing.name !== input.name || existing.planId !== plan.id) {
        throw new ConflictError('Idempotency-Key was already used with a different request');
      }
      return { instance: existing, plan, needsRun: existing.status === 'FAILED' };
    }
    return { instance: row, plan, needsRun: true };
  }

  private async createPlaced(input: ProvisionInput, plan: Plan, placement: NodeScheduler) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${input.tenantId}))`;
      const existing = await tx.instance.findUnique({
        where: { tenantId_idempotencyKey: { tenantId: input.tenantId, idempotencyKey: input.idempotencyKey } },
      });
      if (existing) {
        if (existing.name !== input.name || existing.planId !== plan.id) {
          throw new ConflictError('Idempotency-Key was already used with a different request');
        }
        return { instance: existing, plan, needsRun: existing.status === 'FAILED' };
      }
      if (input.maxInstances !== undefined) {
        const count = await tx.instance.count({ where: { tenantId: input.tenantId, status: { not: 'DELETED' } } });
        if (count >= input.maxInstances) throw new InstanceLimitError();
      }
      const purchase = input.billingSubscriptionId ? await tx.subscription.findFirst({
        where: { id: input.billingSubscriptionId, tenantId: input.tenantId, planId: plan.id, instanceId: null, status: { in: ['ACTIVE', 'GRACE', 'SUSPENDED'] } },
        select: { id: true, reservedNodeId: true },
      }) : null;
      if (input.billingSubscriptionId && !purchase) throw new ConflictError('Purchase cannot create an instance');
      const now = this.now();
      // The account's one trial is checked before capacity, so a second try says why instead of "full".
      const trialDays = trialDaysFor(input, plan);
      const trialEndsAt = trialDays > 0 ? await this.claimTrial(tx, input.tenantId, trialDays, now, input.trialClosesAt) : null;
      const invite = input.waitlistEmail && plan.monthlyPriceIdr === null ? await tx.waitlistEntry.findFirst({
        where: { email: input.waitlistEmail.toLowerCase().trim(), status: 'INVITED', inviteExpiresAt: { gt: now } },
        select: { id: true, email: true, reservedNodeId: true },
      }) : null;
      const nodeId = await placement.select(tx, plan, now, {
        subscriptionId: purchase?.id, waitlistEmail: invite?.email,
        preferredNodeId: purchase?.reservedNodeId ?? invite?.reservedNodeId,
        // The reservation is only a preference: without this, a full Jakarta node would let a paid plan land elsewhere.
        ...(plan.monthlyPriceIdr !== null && this.paidNodeRegions?.length ? { regions: this.paidNodeRegions } : {}),
      });
      if (plan.monthlyPriceIdr === null && !invite && input.waitlistQueueFirst && (await waitingQueueCount(tx)) > 0) {
        throw new CapacityFullError();
      }
      if (input.trialLimits && plan.monthlyPriceIdr === null
        ? await freeTrialRoom(tx, now, input.trialLimits, { invited: !!invite }) <= 0
        : input.maxTotalInstances !== undefined && (await totalLoad(tx, now)) >= input.maxTotalInstances) {
        throw new CapacityFullError();
      }
      const instance = await tx.instance.create({
        data: { tenantId: input.tenantId, planId: plan.id, nodeId, name: input.name, idempotencyKey: input.idempotencyKey, image: this.image, requestedModel: input.model ?? null, trialEndsAt },
      });
      if (purchase) await tx.subscription.update({ where: { id: purchase.id }, data: { instanceId: instance.id, reservedNodeId: null } });
      if (invite) await tx.waitlistEntry.update({ where: { id: invite.id }, data: { reservedNodeId: null, status: 'REGISTERED', registeredAt: now } });
      await tx.instanceEvent.create({
        data: { instanceId: instance.id, type: 'runtime.placed', message: 'Capacity reserved on runtime node' },
      });
      return { instance, plan, needsRun: true };
    }, { timeout: 15_000 });
  }

  /** Count and insert under a per-tenant advisory lock, so concurrent requests cannot exceed the cap. */
  private async createWithinLimit(data: Prisma.InstanceUncheckedCreateInput, max: number | undefined, trialDays = 0, trialClosesAt?: Date, limits?: TrialLimits): Promise<Instance> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${data.tenantId}))`;
      const replay = await tx.instance.findFirst({
        where: { tenantId: data.tenantId, idempotencyKey: data.idempotencyKey }, select: { id: true },
      });
      let trialEndsAt: Date | null = null;
      if (!replay) {
        if (max !== undefined) {
          const count = await tx.instance.count({ where: { tenantId: data.tenantId, status: { not: 'DELETED' } } });
          if (count >= max) throw new InstanceLimitError();
        }
        if (limits && (limits.maxActiveFreeTrials != null || limits.reservedPaidSlots)) {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('runtime-capacity'))`;
          if (await freeTrialRoom(tx, this.now(), limits) <= 0) throw new CapacityFullError();
        }
        if (trialDays > 0) trialEndsAt = await this.claimTrial(tx, data.tenantId, trialDays, this.now(), trialClosesAt);
      }
      return tx.instance.create({ data: { ...data, trialEndsAt } });
    });
  }

  /**
   * Uses up the account's one free trial and returns the end date. Runs in the instance's transaction under the tenant
   * lock, so two requests cannot both get a trial, and a refused creation does not use it up.
   */
  private async claimTrial(tx: Prisma.TransactionClient, tenantId: string, days: number, now: Date, closesAt?: Date): Promise<Date> {
    if (closesAt && now.getTime() >= closesAt.getTime()) throw new FreeTrialClosedError();
    const used = await tx.tenant.updateMany({ where: { id: tenantId, freeTrialUsedAt: null }, data: { freeTrialUsedAt: now } });
    if (used.count === 0) throw new FreeTrialUsedError();
    return new Date(now.getTime() + days * 86_400_000);
  }

  async get(tenantId: string, instanceId: string): Promise<InstanceView> {
    return this.enrich(await findOwned(this.prisma, tenantId, instanceId));
  }

  async getForCommand(tenantId: string, instanceId: string): Promise<InstanceView> {
    const instance = await findOwned(this.prisma, tenantId, instanceId);
    if (instance.recoveryNodeId) throw new ConflictError('Instance is being restored by an operator');
    await assertNoActiveImageUpgrade(this.prisma, instance.id);
    return this.enrich(instance);
  }

  /**
   * The disk each live instance's plan allows. Read by the host job `hermes-volume-quota` (ops/host), which raises a
   * volume's XFS quota when it is smaller, e.g. after a free instance was upgraded to a paid plan.
   */
  async volumeQuotas(): Promise<Array<{ instanceId: string; storageMb: number }>> {
    const rows = await this.prisma.instance.findMany({
      where: { nodeId: this.localNodeId, status: { notIn: ['DELETING', 'DELETED'] } },
      select: { id: true, plan: { select: { storageMb: true } } },
    });
    return rows.map((r) => ({ instanceId: r.id, storageMb: r.plan.storageMb }));
  }

  async list(tenantId: string): Promise<InstanceView[]> {
    if (!isUuid(tenantId)) throw new NotFoundError('Tenant not found');
    const rows = await this.prisma.instance.findMany({ where: { tenantId, deletedAt: null }, orderBy: { createdAt: 'asc' } });
    return this.enrichMany(rows);
  }

  async events(tenantId: string, instanceId: string) {
    await findOwned(this.prisma, tenantId, instanceId);
    const rows = await this.prisma.instanceEvent.findMany({ where: { instanceId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    return rows.map((e) => ({ type: e.type, message: e.message, createdAt: e.createdAt }));
  }

  async start(tenantId: string, instanceId: string): Promise<InstanceView> {
    const i = await findOwned(this.prisma, tenantId, instanceId);
    await assertNoActiveImageUpgrade(this.prisma, i.id);
    if (decideOp('start', i.status) === 'noop') return this.enrich(i);
    return this.startFlow(i, 'start');
  }

  async restart(tenantId: string, instanceId: string): Promise<InstanceView> {
    const i = await findOwned(this.prisma, tenantId, instanceId);
    await assertNoActiveImageUpgrade(this.prisma, i.id);
    decideOp('restart', i.status);
    return this.startFlow(i, i.status === 'STOPPED' ? 'start' : 'restart');
  }

  async stop(tenantId: string, instanceId: string): Promise<InstanceView> {
    const i = await findOwned(this.prisma, tenantId, instanceId);
    await assertNoActiveImageUpgrade(this.prisma, i.id);
    if (decideOp('stop', i.status) === 'noop') return this.enrich(i);
    const from = i.status;
    const lease = this.newLease();
    await transition(this.prisma, { id: i.id, from, to: 'STOPPING', eventType: 'instance.stopping', message: 'Instance stopping', lease });
    await this.leased(i.id, lease, async (owner) => {
      try {
        await this.runtime.stop(i.id);
      } catch (e) {
        await revert(this.prisma, {
          id: i.id, from: 'STOPPING', to: from, owner, eventType: 'runtime.unavailable', message: 'Stop could not be completed',
        });
        throw e;
      }
      await transition(this.prisma, { id: i.id, from: 'STOPPING', to: 'STOPPED', owner, eventType: 'instance.stopped', message: 'Instance stopped' });
    });
    return this.get(tenantId, instanceId);
  }

  async delete(tenantId: string, instanceId: string): Promise<InstanceView> {
    const i = await findOwned(this.prisma, tenantId, instanceId);
    await assertNoActiveImageUpgrade(this.prisma, i.id);
    if (decideOp('delete', i.status) === 'noop') return this.enrich(i);
    const from = i.status;
    const lease = this.newLease();
    await transition(this.prisma, { id: i.id, from, to: 'DELETING', eventType: 'deletion.started', message: 'Deletion started', lease });
    await this.leased(i.id, lease, async (owner) => {
      try {
        await this.runtime.remove(i.id, { deleteVolume: true });
      } catch (e) {
        await revert(this.prisma, {
          id: i.id, from: 'DELETING', to: from, owner, eventType: 'deletion.failed', message: 'Deletion could not be completed',
        });
        throw e;
      }
      // Only after the runtime is really gone. If this fails the lease expires and the reaper finishes the job.
      await this.purgeIntegrations(i.tenantId, i.id);
      await transition(this.prisma, {
        id: i.id, from: 'DELETING', to: 'DELETED', owner, eventType: 'instance.deleted', message: 'Instance and data deleted',
        data: { deletedAt: new Date(), hostPort: null },
      });
      await this.retireCopies(i.id);
      await this.runtime.removeBackupVolume(i.id).catch(() => undefined);
    });
    return this.get(tenantId, instanceId);
  }

  private newLease(): Lease {
    return newLease(this.leaseTtlMs, this.now);
  }

  /** Runs `fn` while a heartbeat keeps the operation lease alive. `fn` writes only as `owner`. */
  private async leased<T>(instanceId: string, lease: Lease, fn: (owner: string) => Promise<T>): Promise<T> {
    const stop = startHeartbeat({
      prisma: this.prisma, instanceId, owner: lease.owner, ttlMs: this.leaseTtlMs,
      maxOperationMs: this.maxOperationMs, logger: this.logger, now: this.now,
    });
    try {
      return await fn(lease.owner);
    } finally {
      stop();
    }
  }

  /**
   * Job entry point: runs provisioning for a row created earlier. A row that is no longer PENDING or
   * FAILED (done, or another operation owns it) is returned as is, so redelivered jobs are harmless.
   */
  async runProvisionById(tenantId: string, instanceId: string): Promise<InstanceView> {
    const inst = await findOwned(this.prisma, tenantId, instanceId);
    if (inst.status !== 'PENDING' && inst.status !== 'FAILED') return this.enrich(inst);
    const plan = await this.prisma.plan.findUniqueOrThrow({ where: { id: inst.planId } });
    return this.runProvision(inst, plan);
  }

  private async runProvision(inst: Instance, plan: Plan): Promise<InstanceView> {
    const lease = this.newLease();
    try {
      await transition(this.prisma, {
        id: inst.id, from: inst.status, to: 'PROVISIONING', eventType: 'provisioning.started', message: 'Provisioning started', lease,
      });
    } catch (e) {
      if (e instanceof ConflictError) return this.get(inst.tenantId, inst.id); // another caller is driving it
      throw e;
    }
    return this.leased(inst.id, lease, (owner) => this.provisionSteps(inst, plan, owner));
  }

  private async provisionSteps(inst: Instance, plan: Plan, owner: string): Promise<InstanceView> {
    const tenantId = inst.tenantId;
    let current: InstanceStatus = 'PROVISIONING';
    try {
      const cfg = await this.runtimeConfig(tenantId, inst.id);
      const spec = runtimeSpec(this.specDeps(), inst, plan, cfg);
      // A retry after a failed attempt can find a container created before the latest configuration; `ensure`
      // leaves an existing container alone, so recreate it (volume kept) rather than claim it is up to date.
      const ensured = inst.appliedRevision < cfg.revision ? await this.runtime.recreate(spec) : await this.runtime.ensure(spec);
      await markApplied(this.prisma, inst.id, cfg.revision);
      await noteQuotaMismatch(this.prisma, inst.id, ensured.volumeQuotaMb, plan.storageMb);
      await transition(this.prisma, { id: inst.id, from: 'PROVISIONING', to: 'CONFIGURING', owner, eventType: 'runtime.created', message: 'Runtime created' });
      current = 'CONFIGURING';
      await transition(this.prisma, { id: inst.id, from: 'CONFIGURING', to: 'STARTING', owner, eventType: 'runtime.starting', message: 'Runtime starting' });
      current = 'STARTING';
      await this.runtime.start(inst.id);
      await this.waitHealthy(inst.id);
      const port = (await this.runtime.inspect(inst.id)).hostPort;
      const activationNotification: { id: string | null } = { id: null };
      await transition(this.prisma, {
        id: inst.id, from: 'STARTING', to: 'ACTIVE', owner, eventType: 'instance.active', message: 'Instance is active',
        data: { hostPort: port, lastHealthAt: new Date(), ...RESET_RECOVERY },
        ...(this.onInstanceActive ? {
          after: async (tx) => {
            activationNotification.id = await this.onInstanceActive!(tx, {
              id: inst.id, tenantId: inst.tenantId, name: inst.name, trialEndsAt: inst.trialEndsAt,
              trialDataUntil: inst.trialEndsAt ? trialDataUntil(inst.trialEndsAt, this.freeRetentionDays) : null, plan,
            });
          },
        } : {}),
      });
      if (activationNotification.id && this.deliverInstanceNotification) {
        await this.deliverInstanceNotification(activationNotification.id).catch((e) => {
          this.logger.warn({ instanceId: inst.id, errName: (e as Error).name }, 'activation notification delivery failed; retried by the tick');
        });
      }
    } catch (e) {
      const reason =
        e instanceof RuntimeUnavailableError ? 'runtime_unavailable'
          : e instanceof VolumeQuotaMissingError ? 'volume_quota_missing'
          : e instanceof NetworkPolicyMissingError ? 'network_policy_missing'
          : e instanceof HealthTimeout ? 'health_check_timeout'
            : 'runtime_create_failed';
      this.logger.error({ instanceId: inst.id, reason }, 'provisioning failed');
      let stillOurs = true;
      try {
        await transition(this.prisma, {
          id: inst.id, from: current, to: 'FAILED', reason, owner, eventType: 'provisioning.failed', message: `Provisioning failed: ${reason}`,
        });
      } catch {
        stillOurs = false; // lost the lease (reaped/taken over): do not overwrite the outcome
      }
      // A failed instance must not keep consuming node capacity (best effort; the daemon may be down).
      // If we lost ownership, only touch Docker when no other operation has taken the instance since.
      const settled = stillOurs || (await this.prisma.instance.findUnique({ where: { id: inst.id } }).catch(() => null))?.status === 'FAILED';
      if (settled) await this.runtime.stop(inst.id).catch(() => undefined);
      if (e instanceof RuntimeUnavailableError) throw e;
    }
    return this.get(tenantId, inst.id);
  }

  private async startFlow(i: Instance, op: 'start' | 'restart'): Promise<InstanceView> {
    const from = i.status;
    const lease = this.newLease();
    await transition(this.prisma, {
      id: i.id, from, to: 'STARTING', lease, eventType: `runtime.${op}`, message: op === 'start' ? 'Runtime starting' : 'Runtime restarting',
    });
    return this.leased(i.id, lease, (owner) => this.startSteps(i, op, from, owner));
  }

  private async startSteps(i: Instance, op: 'start' | 'restart', from: InstanceStatus, owner: string): Promise<InstanceView> {
    try {
      await this.runtime.assertVolumeQuota(i.id, this.diskQuota);
      await this.runtime.assertNetworkPolicy(i.id, this.egressPolicy);
      await startOrRecreate({ ...this.specDeps(), prisma: this.prisma, runtime: this.runtime, loader: this.runtimeConfig }, i, op);
    } catch (e) {
      if (e instanceof VolumeQuotaMissingError || e instanceof NetworkPolicyMissingError || e instanceof ConfigUnreadableError) {
        const why = e instanceof VolumeQuotaMissingError ? 'volume has no disk quota'
          : e instanceof ConfigUnreadableError ? 'configuration file could not be read' : 'network does not match the egress policy';
        await revert(this.prisma, { id: i.id, from: 'STARTING', to: from, owner, eventType: 'runtime.start_refused', message: `Start refused: ${why}` });
        throw e;
      }
      if (e instanceof RuntimeUnavailableError) {
        await revert(this.prisma, { id: i.id, from: 'STARTING', to: from, owner, eventType: 'runtime.unavailable', message: 'Operation could not be completed' });
        throw e;
      }
      this.logger.error({ instanceId: i.id, errName: (e as Error).name }, 'start failed');
      await this.degradeAfterStart(i.id, owner, 'runtime_start_failed');
      return this.get(i.tenantId, i.id);
    }
    // From here the container may be running, so never revert to STOPPED: hand over to the Reconciler.
    try {
      await this.waitHealthy(i.id);
      const port = (await this.runtime.inspect(i.id)).hostPort;
      await transition(this.prisma, {
        id: i.id, from: 'STARTING', to: 'ACTIVE', owner, eventType: 'instance.active', message: 'Instance is active',
        data: { hostPort: port, lastHealthAt: new Date(), ...RESET_RECOVERY },
      });
    } catch (e) {
      const reason = e instanceof HealthTimeout ? 'health_check_timeout'
        : e instanceof RuntimeUnavailableError ? 'runtime_unavailable' : 'runtime_start_failed';
      this.logger.error({ instanceId: i.id, reason }, 'start did not complete');
      await this.degradeAfterStart(i.id, owner, reason);
    }
    return this.get(i.tenantId, i.id);
  }

  private async degradeAfterStart(instanceId: string, owner: string, reason: string): Promise<void> {
    await transition(this.prisma, {
      id: instanceId, from: 'STARTING', to: 'DEGRADED', reason, owner, eventType: 'instance.degraded', message: `Instance degraded: ${reason}`,
    }).catch(() => undefined);
  }

  private specDeps() {
    return { masterKey: this.masterKey, diskQuota: this.diskQuota, egressPolicy: this.egressPolicy, containerRuntime: this.containerRuntime, dnsResolvers: this.dnsResolvers, leanStartImages: this.leanStartImages };
  }

  private apiKey(instanceId: string): string {
    return deriveApiKey(this.masterKey, instanceId);
  }

  private async waitHealthy(instanceId: string): Promise<void> {
    const end = Date.now() + this.healthTimeoutMs;
    for (;;) {
      if ((await this.runtime.checkHealth(instanceId, this.apiKey(instanceId))).ok) return;
      if (Date.now() >= end) throw new HealthTimeout();
      // A container that already exited or vanished cannot become ready; fail early instead of waiting the full timeout.
      const { state } = await this.runtime.inspect(instanceId);
      if (state === 'exited' || state === 'dead' || state === 'absent') throw new HealthTimeout();
      await new Promise((r) => setTimeout(r, this.pollIntervalMs));
    }
  }
}
