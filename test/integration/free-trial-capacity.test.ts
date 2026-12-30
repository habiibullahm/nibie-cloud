import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrisma } from '../../src/db/client.js';
import { freeTrialRoom, totalLoad } from '../../src/modules/instances/capacity.js';
import { NodeScheduler } from '../../src/modules/instances/node-scheduler.js';
import { CapacityFullError } from '../../src/shared/errors.js';
import { resetDb } from '../helpers/db.js';

const prisma = createPrisma(process.env.DATABASE_URL!);
const DAY = 86_400_000;
const NOW = new Date('2026-12-20T00:00:00.000Z');

describe('NodeScheduler: ended free trials hold only their disk', () => {
  let nodeId: string;
  let tenantId: string;
  let free: { id: string; cpuMillis: number; memoryMb: number; storageMb: number; monthlyPriceIdr: number | null };
  let paid: typeof free;

  beforeEach(async () => {
    await resetDb(prisma);
    nodeId = (await prisma.runtimeNode.create({ data: { name: 'jkt-1', region: 'jkt', schedulable: true } })).id;
    tenantId = (await prisma.tenant.create({ data: { name: 't1' } })).id;
    free = await prisma.plan.create({ data: { slug: `free-${randomUUID()}`, name: 'Free', cpuMillis: 1000, memoryMb: 512, pids: 128, storageMb: 1024, monthlyPriceIdr: null } });
    paid = await prisma.plan.create({ data: { slug: `paid-${randomUUID()}`, name: 'Paid', cpuMillis: 2000, memoryMb: 1024, pids: 256, storageMb: 2048, monthlyPriceIdr: 50_000 } });
  });
  afterAll(() => prisma.$disconnect());

  const addInstance = (planId: string, trialEndsAt: Date | null, status: 'ACTIVE' | 'STOPPED' = 'ACTIVE') =>
    prisma.instance.create({
      data: { tenantId, planId, nodeId, name: 'a', idempotencyKey: randomUUID(), image: 'x', status, trialEndsAt },
    });

  const select = (cap: { cpuMillis: number; memoryMb: number; storageMb: number }, demand: typeof free, claim = {}) =>
    prisma.$transaction((tx) => new NodeScheduler(() => [{ id: nodeId, ...cap }]).select(tx, demand, NOW, claim));

  it('caps active trials, including stopped trials, without counting expired, paid or deleted rows', async () => {
    const later = new Date(NOW.getTime() + DAY);
    await addInstance(free.id, later, 'STOPPED');
    await addInstance(free.id, NOW, 'STOPPED');
    await addInstance(paid.id, later);
    const deleted = await addInstance(free.id, later);
    await prisma.instance.update({ where: { id: deleted.id }, data: { status: 'DELETED' } });
    expect(await freeTrialRoom(prisma, NOW, { maxActiveFreeTrials: 20 })).toBe(19);
    expect(await freeTrialRoom(prisma, NOW, { maxActiveFreeTrials: 1 })).toBe(0);
    expect(await freeTrialRoom(prisma, NOW, {})).toBe(Infinity);
  });

  it('allows the last free slot, then leaves seven whole-server slots for purchases', async () => {
    const limits = { maxActiveFreeTrials: 20, reservedPaidSlots: 7, maxTotalInstances: 9 };
    await addInstance(paid.id, null);
    expect(await freeTrialRoom(prisma, NOW, limits)).toBe(1);
    await addInstance(free.id, new Date(NOW.getTime() + DAY));
    expect(await freeTrialRoom(prisma, NOW, limits)).toBe(0);
    expect(await totalLoad(prisma, NOW)).toBe(2);
  });

  it('counts a live free instance in full', async () => {
    await addInstance(free.id, new Date(NOW.getTime() + DAY));
    await expect(select({ cpuMillis: 1000, memoryMb: 512, storageMb: 8192 }, free)).rejects.toBeInstanceOf(CapacityFullError);
  });

  it('counts an ended trial by its disk only: CPU and RAM are free again', async () => {
    await addInstance(free.id, new Date(NOW.getTime() - DAY), 'STOPPED');
    // One free instance of CPU and RAM, but disk for two: the new trial fits.
    await expect(select({ cpuMillis: 1000, memoryMb: 512, storageMb: 2048 }, free)).resolves.toBe(nodeId);
    // Disk for one only: the ended trial's volume still takes its place.
    await expect(select({ cpuMillis: 1000, memoryMb: 512, storageMb: 1500 }, free)).rejects.toBeInstanceOf(CapacityFullError);
  });

  it('counts an instance without a trial end, and a paid plan, in full', async () => {
    await addInstance(free.id, null);
    await expect(select({ cpuMillis: 1000, memoryMb: 512, storageMb: 8192 }, free)).rejects.toBeInstanceOf(CapacityFullError);
    await prisma.instance.deleteMany();
    await addInstance(paid.id, new Date(NOW.getTime() - DAY));
    await expect(select({ cpuMillis: 2000, memoryMb: 1024, storageMb: 8192 }, free)).rejects.toBeInstanceOf(CapacityFullError);
  });

  it('reserves the full paid plan for the upgrade of an ended trial, not only the difference', async () => {
    await addInstance(free.id, new Date(NOW.getTime() - DAY), 'STOPPED');
    const current = { cpuMillis: 0, memoryMb: 0, storageMb: 1024 };
    // The paid plan needs 2000m CPU. A node with 1500m cannot hold it, even though the ended trial's free plan has 1000m on paper.
    await expect(select({ cpuMillis: 1500, memoryMb: 2048, storageMb: 8192 }, paid, { fixedNodeId: nodeId, currentPlan: current })).rejects.toBeInstanceOf(CapacityFullError);
    await expect(select({ cpuMillis: 2000, memoryMb: 1024, storageMb: 8192 }, paid, { fixedNodeId: nodeId, currentPlan: current })).resolves.toBe(nodeId);
  });

  // MAX_TOTAL_INSTANCES must agree with FREE_BETA_SLOTS: an ended trial gave its slot back, so it is not a running instance.
  it('totalLoad leaves out ended free trials but counts live trials, free instances without a trial and paid ones', async () => {
    await addInstance(free.id, new Date(NOW.getTime() - DAY), 'STOPPED');
    expect(await totalLoad(prisma, NOW)).toBe(0);
    await addInstance(free.id, new Date(NOW.getTime() + DAY));
    await addInstance(free.id, null);
    await addInstance(paid.id, new Date(NOW.getTime() - DAY));
    expect(await totalLoad(prisma, NOW)).toBe(3);
  });
});
