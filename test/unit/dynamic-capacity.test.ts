import type { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { retentionStorageReserves } from '../../src/modules/instances/capacity.js';
import { availability } from '../../src/modules/instances/availability.js';
import { heldCapacity } from '../../src/modules/instances/free-trial.js';
import { NodeScheduler } from '../../src/modules/instances/node-scheduler.js';
import type { PlacementNode } from '../../src/modules/runtime/fleet.js';
import { CapacityFullError } from '../../src/shared/errors.js';

type Row = {
  id: string;
  status: string;
  nodeId: string;
  recoveryNodeId: null;
  trialEndsAt: Date | null;
  plan: { cpuMillis: number; memoryMb: number; storageMb: number; monthlyPriceIdr: number | null };
};

function makeFakeTx(instances: Row[], purchases: unknown[] = []) {
  return {
    $executeRaw: async () => 0,
    runtimeNode: { findMany: async () => [{ id: 'node' }] },
    instance: { findMany: async () => instances },
    retiredRuntime: { findMany: async () => [] },
    subscription: { findMany: async () => purchases },
    waitlistEntry: { findMany: async () => [] },
    plan: { aggregate: async () => ({ _max: { cpuMillis: 1000, memoryMb: 1024, storageMb: 3072 } }) },
  } as unknown as Prisma.TransactionClient;
}

const NOW = new Date('2026-12-18T21:32:02Z');
const TOTAL_MB = 102336;
const measured = (usedMb: number, extra: Record<string, unknown> = {}) => ({
  usedMb, totalMb: TOTAL_MB, observedAt: NOW.toISOString(), now: NOW, ...extra,
});
const free = { cpuMillis: 1000, memoryMb: 1024, storageMb: 3072, monthlyPriceIdr: null };
const paid = { cpuMillis: 1000, memoryMb: 1024, storageMb: 10240, monthlyPriceIdr: 25000 };

function productionLikeRows() {
  const rows: Row[] = [];
  let n = 0;
  const add = (plan: Row['plan'], status: string, trialEndsAt: Date | null) => {
    n += 1;
    rows.push({ id: `i${n}`, status, nodeId: 'node', recoveryNodeId: null, trialEndsAt, plan });
  };
  add(paid, 'ACTIVE', null);
  for (let i = 0; i < 15; i += 1) add(free, 'ACTIVE', new Date('2026-12-26T00:00:00Z'));
  for (let i = 0; i < 3; i += 1) add(free, 'STOPPED', new Date('2026-12-26T00:00:00Z'));
  // Put the upgrade candidate last so its retained-share is deterministic (746 MiB).
  for (let i = 0; i < 8; i += 1) add(free, 'STOPPED', new Date('2026-12-01T00:00:00Z'));
  n += 1;
  rows.push({ id: 'retention-last', status: 'STOPPED', nodeId: 'node', recoveryNodeId: null, trialEndsAt: new Date('2026-12-01T00:00:00Z'), plan: free });
  return rows;
}

const node = (storageMb: number, volumesUsedMb = 3360): PlacementNode => ({
  id: 'node', cpuMillis: 29000, memoryMb: 29696, storageMb,
  volumesUsedMb, volumesTotalMb: TOTAL_MB, hostUsageAt: NOW.toISOString(),
});

describe('retention storage reserves', () => {
  it('falls back to full plan quotas when telemetry is missing, invalid, zero-total, stale, or future-dated', () => {
    const caps = [3072, 3072];
    expect(retentionStorageReserves(caps)).toEqual(caps);
    expect(retentionStorageReserves(caps, measured(100, { totalMb: 0 }))).toEqual(caps);
    expect(retentionStorageReserves(caps, measured(100, { totalMb: -1 }))).toEqual(caps);
    expect(retentionStorageReserves(caps, measured(100, { usedMb: -1 }))).toEqual(caps);
    expect(retentionStorageReserves(caps, measured(100, { usedMb: 5000, totalMb: 1000 }))).toEqual(caps);
    expect(retentionStorageReserves(caps, measured(100, { observedAt: new Date(NOW.getTime() - 16 * 60_000).toISOString() }))).toEqual(caps);
    expect(retentionStorageReserves(caps, measured(100, { observedAt: new Date(NOW.getTime() + 2 * 60_000).toISOString() }))).toEqual(caps);
    expect(retentionStorageReserves(caps, measured(100, { observedAt: 'not-a-date' }))).toEqual(caps);
  });

  it('reserves the greater of the per-row floor and twice measured/peak usage, capped by quotas', () => {
    expect(retentionStorageReserves([3072, 3072], measured(10))).toEqual([256, 256]);
    expect(retentionStorageReserves([3072, 3072], measured(100, { peakMb: 1000 }))).toEqual([1000, 1000]);
    expect(retentionStorageReserves([512, 3072], measured(4000))).toEqual([512, 3072]);
  });

  it('allocates the production retention pool (9 rows x 3072 quota, 3360 measured) to 6720 MiB without losing or exceeding quota', () => {
    const reserves = retentionStorageReserves(Array(9).fill(3072), measured(3360));
    expect(reserves.reduce((sum, n) => sum + n, 0)).toBe(6720);
    expect(Math.max(...reserves) - Math.min(...reserves)).toBeLessThanOrEqual(1);
    expect(reserves.every((n) => n <= 3072 && n >= 746)).toBe(true);
  });
});

describe('dynamic free headroom', () => {
  it('allows 6 additional Starter Free agents on the measured production shape and rejects an over-budget node', async () => {
    const tx = makeFakeTx(productionLikeRows());
    await expect(new NodeScheduler(() => [node(92102)]).freeHeadroom(tx, NOW)).resolves.toBe(6);
    await expect(new NodeScheduler(() => [node(72256)]).select(tx, free, NOW)).rejects.toBeInstanceOf(CapacityFullError);
  });

  it('recomputes the aggregate retention pool on upgrade and reserves the full target plan', async () => {
    const tx = makeFakeTx(productionLikeRows());
    const claim = {
      fixedNodeId: 'node', currentInstanceId: 'retention-last',
      currentPlan: { cpuMillis: 0, memoryMb: 0, storageMb: 3072 },
    };
    // 65,536 other caps + 6,720 recomputed remaining pool + 10,240 paid target = 82,496 MiB.
    await expect(new NodeScheduler(() => [node(82496)]).select(tx, paid, NOW, claim)).resolves.toBe('node');
    await expect(new NodeScheduler(() => [node(82495)]).select(tx, paid, NOW, claim)).rejects.toBeInstanceOf(CapacityFullError);

    // Once the upgrade commits, the next snapshot must show the same total and only 3 free slots left.
    const upgraded = productionLikeRows().map((row) =>
      row.id === 'retention-last' ? { ...row, plan: paid } : row,
    );
    const after = new NodeScheduler(() => [node(92102)]).freeHeadroom(makeFakeTx(upgraded), NOW);
    await expect(after).resolves.toBe(3);
    await expect(new NodeScheduler(() => [node(92102)]).select(makeFakeTx(upgraded), free, NOW)).resolves.toBe('node');

    // An open upgrade purchase on a retention row reserves the same post-upgrade total (82,496), not the old share.
    const base = productionLikeRows();
    const target = base.find((row) => row.id === 'retention-last')!;
    const pending = [{ reservedNodeId: 'node', plan: paid, instance: { id: target.id, status: 'STOPPED', trialEndsAt: target.trialEndsAt, plan: free } }];
    await expect(new NodeScheduler(() => [node(92102)]).freeHeadroom(makeFakeTx(base, pending), NOW)).resolves.toBe(3);
  });

  it('reports capacity exhaustion without a fixed Starter Free slot error', () => {
    expect(availability({ free: true, trialUsed: false, stock: true, fits: false })).toBe('infrastructure_full');
    expect(availability({ free: true, trialUsed: false, stock: true, fits: true })).toBe('available');
  });

  it('keeps full CPU/RAM/storage reservation for an ended trial until its runtime is confirmed stopped', async () => {
    expect(heldCapacity(free, { trialEndsAt: new Date('2026-12-01T00:00:00Z'), status: 'ACTIVE' }, NOW)).toEqual({
      cpuMillis: 1000, memoryMb: 1024, storageMb: 3072,
    });
    expect(heldCapacity(free, { trialEndsAt: new Date('2026-12-01T00:00:00Z'), status: 'STOPPED' }, NOW)).toEqual({
      cpuMillis: 0, memoryMb: 0, storageMb: 3072,
    });
    const rows = productionLikeRows().map((row) => row.id === 'retention-last' ? { ...row, status: 'ACTIVE' } : row);
    const tx = makeFakeTx(rows);
    // 65,536 active/valid caps + 6,720 retention pool + 3,072 for the still-running row = 75,328; only 5 free slots fit.
    await expect(new NodeScheduler(() => [node(92102)]).freeHeadroom(tx, NOW)).resolves.toBe(5);
  });
});
