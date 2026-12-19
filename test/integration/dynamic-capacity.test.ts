import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPrisma } from '../../src/db/client.js';
import { NodeScheduler } from '../../src/modules/instances/node-scheduler.js';
import { RuntimeFleet, type PlacementNode } from '../../src/modules/runtime/fleet.js';
import { totalLoad } from '../../src/modules/instances/capacity.js';
import { FakeRuntime } from '../helpers/fake-runtime.js';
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
      data: { tenantId, planId, nodeId, name: 'agent', idempotencyKey: randomUUID(), image: 'x', status, trialEndsAt, updatedAt: NOW },
    });

  it('excludes a node with missing, invalid, stale or future measurements without blocking its runtime', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fleet-admission-'));
    const file = join(dir, 'fleet.json');
    const usage = join(dir, 'node.json');
    const local = new FakeRuntime();
    const snap = {
      ts: new Date().toISOString(), cpus: 4, load1: 0, memTotalMb: 16000, memUsedMb: 3000,
      memAvailableMb: 13000, diskTotalMb: 200000, diskUsedMb: 20000, volumesTotalMb: 102336,
      volumesUsedMb: 3363, volumesPeakMb: 3500, tenants: 16, tenantMemMb: 2000,
    };
    vi.stubEnv('HERMES_HOST_USAGE_FILE', usage);
    try {
      await writeFile(file, JSON.stringify({
        local: { name: 'local', region: 'local', cpuMillis: 29000, memoryMb: 29696, storageMb: 98304 }, remote: [],
      }));
      const read = async () => {
        const fleet = await RuntimeFleet.open({ prisma, file, local, ping: async () => undefined });
        try {
          expect(fleet.runtimeForNode(fleet.localNodeId())).toBe(local);
          return fleet.placementNodes();
        } finally { fleet.close(); }
      };
      expect(await read()).toEqual([]);
      for (const invalid of [
        { volumesTotalMb: 0 }, { volumesPeakMb: 102337 }, { volumesPeakMb: 3362 },
        { ts: new Date(Date.now() - 901000).toISOString() }, { ts: new Date(Date.now() + 55000).toISOString() },
      ]) {
        await writeFile(usage, JSON.stringify({ ...snap, ...invalid }));
        expect(await read()).toEqual([]);
      }
      await writeFile(usage, JSON.stringify(snap));
      expect(await read()).toMatchObject([{ storageMb: 92102, volumesPeakMb: 3500 }]);
    } finally {
      vi.unstubAllEnvs();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('waits for a post-stop disk sample and releases the final disk reservation only after deletion', async () => {
    const { node: host, plan, tenant } = await seed(NOW, null, 3072);
    const trial = await addInstance(tenant.id, plan.id, host.id, 'ACTIVE', new Date(NOW.getTime() - 1000));
    const sample = node(host.id, 6144, 100);
    const scheduler = new NodeScheduler(() => [sample]);
    expect(await totalLoad(prisma, NOW)).toBe(1);
    await prisma.instance.update({ where: { id: trial.id }, data: { status: 'STOPPED', updatedAt: NOW } });
    expect(await totalLoad(prisma, NOW)).toBe(0);
    sample.hostUsageAt = new Date(NOW.getTime() - 1000).toISOString();
    sample.storageMb = 3328;
    expect(await scheduler.freeHeadroom(prisma, NOW)).toBe(0);
    sample.hostUsageAt = NOW.toISOString();
    expect(await scheduler.freeHeadroom(prisma, NOW)).toBe(1);
    sample.storageMb = 6144;
    expect(await scheduler.freeHeadroom(prisma, NOW)).toBe(1);
    await prisma.instance.update({ where: { id: trial.id }, data: { status: 'DELETED', deletedAt: NOW } });
    expect(await scheduler.freeHeadroom(prisma, NOW)).toBe(2);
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
