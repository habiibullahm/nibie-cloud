import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrisma } from '../../src/db/client.js';
import { NodeScheduler } from '../../src/modules/instances/node-scheduler.js';
import type { PlacementNode } from '../../src/modules/runtime/fleet.js';
import { CapacityFullError } from '../../src/shared/errors.js';
import { resetDb } from '../helpers/db.js';

// Real PostgreSQL + NodeScheduler advisory lock. No Docker/runtime needed.
const prisma = createPrisma(process.env.DATABASE_URL!);
const NOW = new Date('2026-12-18T21:32:02Z');
const TOTAL_MB = 20000;
const freePlan = { cpuMillis: 1000, memoryMb: 1024, storageMb: 3072, monthlyPriceIdr: null };
const paidPlan = { cpuMillis: 1000, memoryMb: 1024, storageMb: 10240, monthlyPriceIdr: 25000 };
const select = (
  scheduler: NodeScheduler,
  demand: { cpuMillis: number; memoryMb: number; storageMb: number },
  claim: Parameters<NodeScheduler['select']>[3] = {},
) => prisma.$transaction((tx) => scheduler.select(tx, demand, NOW, claim));

describe('dynamic capacity with real PostgreSQL locks', () => {
  beforeEach(async () => { await resetDb(prisma); });
  afterAll(async () => { await prisma.$disconnect(); });

  async function seed(createdAt: Date, price: number | null, storageMb: number) {
    const node = await prisma.runtimeNode.create({ data: { name: `n-${randomUUID()}`, region: 'test', schedulable: true } });
    const plan = await prisma.plan.create({
      data: { slug: `p-${randomUUID()}`, name: 'Plan', cpuMillis: 1000, memoryMb: 1024, pids: 256, storageMb, monthlyPriceIdr: price },
    });
    const tenant = await prisma.tenant.create({ data: { name: 't' } });
    return { node, plan, tenant };
  }

  const node = (id: string, storageMb: number, usedMb: number): PlacementNode => ({
    id, cpuMillis: 29000, memoryMb: 29696, storageMb,
    volumesTotalMb: TOTAL_MB, volumesUsedMb: usedMb, hostUsageAt: NOW.toISOString(),
  });

  const addInstance = (tenantId: string, planId: string, nodeId: string, status: 'ACTIVE' | 'STOPPED', trialEndsAt: Date | null) =>
    prisma.instance.create({
      data: { tenantId, planId, nodeId, name: 'agent', idempotencyKey: randomUUID(), image: 'x', status, trialEndsAt },
    });

  it('serializes concurrent provisioning under the advisory lock and never exceeds two free slots', async () => {
    const { node: runtimeNode, plan, tenant } = await seed(NOW, null, 3072);
    const scheduler = new NodeScheduler(() => [{ id: runtimeNode.id, cpuMillis: 29000, memoryMb: 29696, storageMb: 6144 }]);
    const results = await Promise.allSettled(Array.from({ length: 5 }, () =>
      prisma.$transaction(async (tx) => {
        const nodeId = await scheduler.select(tx, freePlan, NOW);
        return tx.instance.create({
          data: { tenantId: tenant.id, planId: plan.id, nodeId, name: 'agent', idempotencyKey: randomUUID(), image: 'x', status: 'ACTIVE', trialEndsAt: new Date(NOW.getTime() + 14 * 86_400_000) },
        });
      }),
    ));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2);
    expect(results.filter((r) => r.status === 'rejected').every((r) => r.status === 'rejected' && r.reason instanceof CapacityFullError)).toBe(true);
    expect(await prisma.instance.count({ where: { status: 'ACTIVE' } })).toBe(2);
  });

  it('recalculates the retention pool on upgrade, reserves an open purchase, and keeps post-transaction use within budget', async () => {
    const { node: runtimeNode, plan: free, tenant } = await seed(NOW, null, 3072);
    const paid = await prisma.plan.create({
      data: { slug: `paid-${randomUUID()}`, name: 'Paid', cpuMillis: 1000, memoryMb: 1024, pids: 256, storageMb: 10240, monthlyPriceIdr: 25000 },
    });
    const retentionRows = await Promise.all([0, 1, 2].map(() =>
      addInstance(tenant.id, free.id, runtimeNode.id, 'STOPPED', new Date('2026-12-01T00:00:00Z'))));
    const target = retentionRows[2]!;
    const claim = {
      fixedNodeId: runtimeNode.id, currentInstanceId: target.id,
      currentPlan: { cpuMillis: 0, memoryMb: 0, storageMb: 3072 },
    };

    // 3 retention rows: pool = max(3*256, 1000*2) = 2000; upgrading one leaves 2 rows -> pool still 2000,
    // plus 10,240 paid target = 12,240 exactly. 12,239 must reject.
    await expect(select(new NodeScheduler(() => [node(runtimeNode.id, 12239, 1000)]), paidPlan, claim))
      .rejects.toBeInstanceOf(CapacityFullError);
    const exact = new NodeScheduler(() => [node(runtimeNode.id, 12240, 1000)]);
    await expect(select(exact, paidPlan, claim)).resolves.toBe(runtimeNode.id);

    // Open upgrade reservation (pending subscription + pending payment): same 12,240 post-upgrade total.
    const subscription = await prisma.subscription.create({
      data: {
        tenantId: tenant.id, planId: paid.id, instanceId: target.id, intendedName: 'agent',
        status: 'PENDING_PAYMENT', idempotencyKey: randomUUID(), reservedNodeId: runtimeNode.id,
      },
    });
    await prisma.payment.create({
      data: {
        subscriptionId: subscription.id, merchantOrderId: `nc-${randomUUID()}`, amountIdr: 25000,
        purpose: 'NEW', status: 'PENDING', expiresAt: new Date(NOW.getTime() + 3_600_000),
      },
    });
    await expect(exact.freeHeadroom(prisma, NOW)).resolves.toBe(0);

    // Commit the upgrade: the instance leaves retention, the reservation row is cleared, total remains 12,240.
    await prisma.$transaction([
      prisma.instance.update({ where: { id: target.id }, data: { planId: paid.id } }),
      prisma.subscription.update({ where: { id: subscription.id }, data: { status: 'ACTIVE', reservedNodeId: null } }),
    ]);
    await expect(exact.freeHeadroom(prisma, NOW)).resolves.toBe(0);
    await expect(select(exact, freePlan, { fixedNodeId: runtimeNode.id })).rejects.toBeInstanceOf(CapacityFullError);
    expect(paidPlan.monthlyPriceIdr).toBe(25000);
  });

  it('reserves the full quota for a staged recovery copy of a retention row on the target node', async () => {
    const source = await seed(NOW, null, 3072);
    const target = await seed(NOW, null, 3072);
    const row = await addInstance(source.tenant.id, source.plan.id, source.node.id, 'STOPPED', new Date('2026-12-01T00:00:00Z'));
    await prisma.instance.update({ where: { id: row.id }, data: { recoveryNodeId: target.node.id } });
    // Target node has room for exactly one free plan if only retention share were counted, but the staged copy
    // itself must hold the full 3,072 quota on the target node, leaving zero room.
    const exact = new NodeScheduler(() => [node(target.node.id, 3072, 1000)]);
    await expect(select(exact, freePlan, { fixedNodeId: target.node.id })).rejects.toBeInstanceOf(CapacityFullError);
    const room = new NodeScheduler(() => [node(target.node.id, 6144, 1000)]);
    await expect(select(room, freePlan, { fixedNodeId: target.node.id })).resolves.toBe(target.node.id);
  });
});
