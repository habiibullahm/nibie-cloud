import type { Prisma } from '@prisma/client';
import { CapacityFullError } from '../../shared/errors.js';
import type { NodeCapacity, PlacementNode } from '../runtime/fleet.js';
import { heldCapacity } from './free-trial.js';

const dimensions = ['cpuMillis', 'memoryMb', 'storageMb'] as const;
const zero = (): NodeCapacity => ({ cpuMillis: 0, memoryMb: 0, storageMb: 0 });
type Reservation = {
  subscriptionId?: string;
  waitlistEmail?: string;
  fixedNodeId?: string;
  preferredNodeId?: string | null;
  currentPlan?: NodeCapacity;
  regions?: readonly string[];
};

type Snapshot = {
  live: PlacementNode[];
  ordered: string[];
  used: Map<string, NodeCapacity>;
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
      add(allocation, demand, claim.currentPlan);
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
    if (!ids.length) return { live, ordered: [], used: new Map(), freePlan: null };
    const [instances, retired, purchases, invitations, freePlan] = await Promise.all([
      tx.instance.findMany({
        where: { OR: [{ nodeId: { in: ids } }, { recoveryNodeId: { in: ids } }], status: { not: 'DELETED' } },
        select: { nodeId: true, recoveryNodeId: true, trialEndsAt: true, plan: { select: { cpuMillis: true, memoryMb: true, storageMb: true, monthlyPriceIdr: true } } },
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
          instance: { select: { status: true, trialEndsAt: true, plan: { select: { cpuMillis: true, memoryMb: true, storageMb: true, monthlyPriceIdr: true } } } },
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
    for (const row of instances) {
      const source = used.get(row.nodeId);
      const recovery = row.recoveryNodeId && used.get(row.recoveryNodeId);
      const held = heldCapacity(row.plan, row, now);
      if (source) add(source, held);
      if (recovery) add(recovery, held);
    }
    for (const copy of retired) used.get(copy.nodeId)!.storageMb += copy.storageMb;
    for (const row of purchases) {
      if (row.reservedNodeId && row.instance?.status !== 'DELETED') {
        add(used.get(row.reservedNodeId)!, row.plan, row.instance ? heldCapacity(row.instance.plan, row.instance, now) : undefined);
      }
    }
    if (freePlan) for (const row of invitations) {
      if (row.reservedNodeId) add(used.get(row.reservedNodeId)!, freePlan);
    }
    const ordered = claim.preferredNodeId && ids.includes(claim.preferredNodeId)
      ? [claim.preferredNodeId, ...ids.filter((id) => id !== claim.preferredNodeId)] : ids;
    return { live, ordered, used, freePlan };
  }
}
