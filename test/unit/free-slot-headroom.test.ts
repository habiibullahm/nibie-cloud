import type { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { NodeScheduler } from '../../src/modules/instances/node-scheduler.js';
import type { PlacementNode } from '../../src/modules/runtime/fleet.js';

function makeFakeTx(instances: Array<{ nodeId: string; plan: { cpuMillis: number; memoryMb: number; storageMb: number }; trialEndsAt: Date | null }> = []) {
  return {
    runtimeNode: {
      findMany: async () => [{ id: 'node' }],
    },
    instance: {
      findMany: async () => instances.map((row) => ({ ...row, recoveryNodeId: null, plan: { ...row.plan, monthlyPriceIdr: null } })),
    },
    retiredRuntime: { findMany: async () => [] },
    subscription: { findMany: async () => [] },
    waitlistEntry: { findMany: async () => [] },
    plan: { aggregate: async () => ({ _max: { cpuMillis: 1000, memoryMb: 1024, storageMb: 3072 } }) },
  } as unknown as Prisma.TransactionClient;
}

const now = new Date('2026-12-18T21:15:00Z');
const demand = { cpuMillis: 1000, memoryMb: 1024, storageMb: 3072 };
const node = (cpuMillis: number, memoryMb: number, storageMb: number): PlacementNode => ({ id: 'node', cpuMillis, memoryMb, storageMb });

describe('free plan headroom', () => {
  it('returns zero when retained trial storage exceeds the admission budget', async () => {
    const scheduler = new NodeScheduler(() => [node(1000, 1024, 4096)]);
    const tx = makeFakeTx([{ nodeId: 'node', plan: demand, trialEndsAt: new Date('2026-12-01T00:00:00Z') }]);
    await expect(scheduler.freeHeadroom(tx, now)).resolves.toBe(0);
  });

  it('counts whole free instances across all three dimensions and caps at the caller limit', async () => {
    const scheduler = new NodeScheduler(() => [node(3000, 3072, 9216)]);
    const tx = makeFakeTx([{ nodeId: 'node', plan: demand, trialEndsAt: new Date('2026-12-01T00:00:00Z') }]);
    await expect(scheduler.freeHeadroom(tx, now)).resolves.toBe(2);
    await expect(scheduler.freeHeadroom(tx, now, 1)).resolves.toBe(1);
    await expect(scheduler.freeHeadroom(tx, now, 0)).resolves.toBe(0);
  });
});
