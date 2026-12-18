import type { Prisma } from '@prisma/client';
import { CapacityFullError } from '../../shared/errors.js';
import type { NodeCapacity, PlacementNode } from '../runtime/fleet.js';
import { retentionStorageReserves, type RetentionMeasurement } from './capacity.js';
import { heldCapacity, isEndedTrial } from './free-trial.js';

const dimensions = ['cpuMillis', 'memoryMb', 'storageMb'] as const;
const zero = (): NodeCapacity => ({ cpuMillis: 0, memoryMb: 0, storageMb: 0 });
type Reservation = {
  subscriptionId?: string;
  waitlistEmail?: string;
  fixedNodeId?: string;
  preferredNodeId?: string | null;
  currentPlan?: NodeCapacity;
  /** The instance being upgraded/rechecked; its scheduler-held capacity is used as the previous amount. */
  currentInstanceId?: string;
  regions?: readonly string[];
};

type RetentionState = {
  rows: Array<{ id: string; storageMb: number }>;
  caps: number[];
  poolTotal: number;
  measurement: RetentionMeasurement;
};

type Snapshot = {
  live: PlacementNode[];
  ordered: string[];
  used: Map<string, NodeCapacity>;
  heldById: Map<string, NodeCapacity>;
  retentionByNode: Map<string, RetentionState>;
  freePlan: NodeCapacity | null;
};

function add(used: NodeCapacity, requested: NodeCapacity, previous?: NodeCapacity) {
  for (const key of dimensions) used[key] += Math.max(0, requested[key] - (previous?.[key] ?? 0));
}

export class NodeScheduler {
  constructor(private readonly reachable: () => PlacementNode[]) {}

  /** Every capacity increase and its durable intent must run in the same transaction. */
  async lock(tx: Prisma.TransactionClient) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('runtime-capacity'))`;
  }

  async freeDemand(tx: Prisma.TransactionClient): Promise<NodeCapacity | null> {
    const { _max } = await tx.plan.aggregate({
      where: { active: true, monthlyPriceIdr: null },
      _max: { cpuMillis: true, memoryMb: true, storageMb: true },
    });
    if (_max.cpuMillis === null || _max.memoryMb === null || _max.storageMb === null) return null;
    return { cpuMillis: _max.cpuMillis, memoryMb: _max.memoryMb, storageMb: _max.storageMb };
  }

  async select(tx: Prisma.TransactionClient, demand: NodeCapacity, now: Date, claim: Reservation = {}): Promise<string> {
    await this.lock(tx);
    const node = (await this.preview(tx, now, claim))(demand);
    if (!node) throw new CapacityFullError();
    return node;
  }

  /** Read-only snapshot. Never reserves space. select rechecks under the transaction lock. */
  async preview(tx: Prisma.TransactionClient, now: Date, claim: Reservation = {}) {
    const snapshot = await this.snapshot(tx, now, claim);
    return (demand: NodeCapacity) => snapshot.ordered.find((id) => {
      const remaining = snapshot.live.find((node) => node.id === id)!;
      const allocation = { ...snapshot.used.get(id)! };
      const currentId = claim.currentInstanceId;
      const retention = snapshot.retentionByNode.get(id);
      const retentionIndex = currentId && retention ? retention.rows.findIndex((row) => row.id === currentId) : -1;
      if (retention && retentionIndex >= 0) {
        // Upgrading a retention row removes it from the aggregate retention pool. Recompute the pool for the
        // remaining rows and add the full target plan, so the in-transaction projection matches the post-commit ledger.
        const remainingCaps = retention.caps.filter((_, index) => index !== retentionIndex);
        const afterPool = retentionStorageReserves(remainingCaps, retention.measurement).reduce((sum, n) => sum + n, 0);
        allocation.storageMb = allocation.storageMb - retention.poolTotal + afterPool + demand.storageMb;
        allocation.cpuMillis += demand.cpuMillis;
        allocation.memoryMb += demand.memoryMb;
      } else {
        const previous = (currentId && snapshot.heldById.get(currentId)) || claim.currentPlan;
        add(allocation, demand, previous);
      }
      return dimensions.every((key) => allocation[key] <= remaining[key]);
    });
  }

  /** How many more active free-plan instances fit on currently schedulable nodes, without reserving any. */
  async freeHeadroom(tx: Prisma.TransactionClient, now: Date, limit = Number.MAX_SAFE_INTEGER): Promise<number> {
    if (limit <= 0) return 0;
    const snapshot = await this.snapshot(tx, now);
    if (!snapshot.freePlan) return 0;
    const demand = snapshot.freePlan;
    let total = 0;
    for (const id of snapshot.ordered) {
      const node = snapshot.live.find((candidate) => candidate.id === id)!;
      const used = snapshot.used.get(id)!;
      let fits = Number.POSITIVE_INFINITY;
      for (const key of dimensions) {
        if (demand[key] > 0) fits = Math.min(fits, Math.floor((node[key] - used[key]) / demand[key]));
      }
      if (Number.isFinite(fits) && fits > 0) total += fits;
      if (total >= limit) return limit;
    }
    return Math.min(total, limit);
  }

  private async snapshot(tx: Prisma.TransactionClient, now: Date, claim: Reservation = {}): Promise<Snapshot> {
    const live = this.reachable().filter(({ id }) => !claim.fixedNodeId || id === claim.fixedNodeId);
    const needsCordonCheck = claim.fixedNodeId === undefined;
    const regionFilter = claim.regions?.length ? { region: { in: [...claim.regions] } } : {};
    const candidates = await tx.runtimeNode.findMany({
      where: { id: { in: live.map((node) => node.id) }, ...(needsCordonCheck ? { schedulable: true } : {}), ...regionFilter },
      select: { id: true }, orderBy: { name: 'asc' },
    });
    const ids = candidates.map(({ id }) => id);
    if (!ids.length) return { live, ordered: [], used: new Map(), heldById: new Map(), retentionByNode: new Map(), freePlan: null };
    const [instances, retired, purchases, invitations, freePlan] = await Promise.all([
      tx.instance.findMany({
        where: { OR: [{ nodeId: { in: ids } }, { recoveryNodeId: { in: ids } }], status: { not: 'DELETED' } },
        select: {
          id: true, status: true, nodeId: true, recoveryNodeId: true, trialEndsAt: true, updatedAt: true,
          subscription: {
            select: {
              status: true, plan: { select: { cpuMillis: true, memoryMb: true, storageMb: true } },
              payments: { where: { status: 'PENDING', expiresAt: { gt: now } }, take: 1, select: { id: true } },
            },
          },
          plan: { select: { cpuMillis: true, memoryMb: true, storageMb: true, monthlyPriceIdr: true } },
        },
      }),
      tx.retiredRuntime.findMany({ where: { nodeId: { in: ids } }, select: { nodeId: true, storageMb: true } }),
      tx.subscription.findMany({
        where: {
          reservedNodeId: { in: ids }, ...(claim.subscriptionId ? { id: { not: claim.subscriptionId } } : {}),
          OR: [
            { status: 'PENDING_PAYMENT', payments: { some: { status: 'PENDING', expiresAt: { gt: now } } } },
            { status: { in: ['ACTIVE', 'GRACE', 'SUSPENDED'] } },
          ],
        },
        select: {
          reservedNodeId: true, plan: { select: { cpuMillis: true, memoryMb: true, storageMb: true } },
          instance: {
            select: {
              id: true, status: true, trialEndsAt: true,
              plan: { select: { cpuMillis: true, memoryMb: true, storageMb: true, monthlyPriceIdr: true } },
            },
          },
        },
      }),
      tx.waitlistEntry.findMany({
        where: {
          reservedNodeId: { in: ids }, status: 'INVITED', inviteExpiresAt: { gt: now },
          ...(claim.waitlistEmail ? { email: { not: claim.waitlistEmail } } : {}),
        },
        select: { reservedNodeId: true },
      }),
      this.freeDemand(tx),
    ]);
    const used = new Map(ids.map((id) => [id, zero()]));
    const heldById = new Map<string, NodeCapacity>();
    // Stopped expired trials cannot grow until a paid upgrade rechecks capacity; reserve a measured/peak-bound share.
    const retentionByNode = new Map<string, typeof instances>();
    const retentionNodeById = new Map<string, string>();
    for (const row of instances) {
      if (!used.has(row.nodeId) || row.plan.monthlyPriceIdr !== null || !isEndedTrial(row, now) || row.status !== 'STOPPED') continue;
      // The last sample may predate writes made before stop or recovery. Keep full disk until a new sample.
      const observedAt = live.find((node) => node.id === row.nodeId)?.hostUsageAt;
      if (row.recoveryNodeId || (observedAt && row.updatedAt > new Date(observedAt))) continue;
      const list = retentionByNode.get(row.nodeId) ?? [];
      list.push(row);
      retentionByNode.set(row.nodeId, list);
      if (row.id) retentionNodeById.set(row.id, row.nodeId);
    }
    // An open upgrade reservation for a retention row replaces that row's share with the full target plan.
    const upgradingRetention = new Set<string>();
    for (const row of purchases) {
      if (row.reservedNodeId && row.instance && row.instance.status !== 'DELETED'
        && retentionNodeById.get(row.instance.id) === row.reservedNodeId) {
        upgradingRetention.add(row.instance.id);
      }
    }
    const retentionStates = new Map<string, RetentionState>();
    const retentionHeld = new Map<string, NodeCapacity>();
    for (const [nodeId, rows] of retentionByNode) {
      const node = live.find((candidate) => candidate.id === nodeId)!;
      const contributing = rows.filter((row) => !upgradingRetention.has(row.id));
      const measurement: RetentionMeasurement = {
        usedMb: node.volumesUsedMb,
        peakMb: node.volumesPeakMb,
        totalMb: node.volumesTotalMb,
        observedAt: node.hostUsageAt,
        now,
      };
      const caps = contributing.map((row) => row.plan.storageMb);
      const reserves = retentionStorageReserves(caps, measurement);
      retentionStates.set(nodeId, {
        rows: contributing.map((row) => ({ id: row.id, storageMb: row.plan.storageMb })),
        caps,
        poolTotal: reserves.reduce((sum, n) => sum + n, 0),
        measurement,
      });
      contributing.forEach((row, index) => retentionHeld.set(row.id, { cpuMillis: 0, memoryMb: 0, storageMb: reserves[index]! }));
    }
    for (const row of instances) {
      const source = used.get(row.nodeId);
      const recovery = row.recoveryNodeId && used.get(row.recoveryNodeId);
      const upgrading = upgradingRetention.has(row.id);
      const held = upgrading ? zero() : (retentionHeld.get(row.id) ?? heldCapacity(row.plan, row, now));
      if (row.id && !upgrading) heldById.set(row.id, held);
      if (source && !upgrading) add(source, held);
      // A staged recovery copy can become the live volume, so reserve its full quota until it is retired or promoted.
      if (recovery) {
        add(recovery, row.plan);
        // prepare() checks the larger plan. Preserve that guarantee until finish() moves the reservation.
        const sub = row.subscription;
        if (sub && (['ACTIVE', 'GRACE', 'SUSPENDED'].includes(sub.status)
          || (sub.status === 'PENDING_PAYMENT' && sub.payments.length > 0))) add(recovery, sub.plan, row.plan);
      }
    }
    for (const copy of retired) used.get(copy.nodeId)!.storageMb += copy.storageMb;
    for (const row of purchases) {
      if (row.reservedNodeId && row.instance?.status !== 'DELETED') {
        if (row.instance && upgradingRetention.has(row.instance.id)) {
          add(used.get(row.reservedNodeId)!, row.plan);
        } else {
          const previous = row.instance ? (heldById.get(row.instance.id) ?? heldCapacity(row.instance.plan, row.instance, now)) : undefined;
          add(used.get(row.reservedNodeId)!, row.plan, previous);
        }
      }
    }
    if (freePlan) for (const row of invitations) {
      if (row.reservedNodeId) add(used.get(row.reservedNodeId)!, freePlan);
    }
    const ordered = claim.preferredNodeId && ids.includes(claim.preferredNodeId)
      ? [claim.preferredNodeId, ...ids.filter((id) => id !== claim.preferredNodeId)] : ids;
    return { live, ordered, used, heldById, retentionByNode: retentionStates, freePlan };
  }
}
