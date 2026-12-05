import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrisma } from '../../src/db/client.js';
import { setFreeTrialEnd } from '../../src/modules/instances/free-trial-backfill.js';
import { resetDb } from '../helpers/db.js';

const prisma = createPrisma(process.env.DATABASE_URL!);
const NOW = new Date('2026-12-10T00:00:00.000Z');
const END = new Date('2027-01-06T16:59:00.000Z');

describe('setFreeTrialEnd', () => {
  let nodeId: string;
  let free: { id: string };
  let paid: { id: string };

  beforeEach(async () => {
    await resetDb(prisma);
    nodeId = (await prisma.runtimeNode.create({ data: { name: 'jkt-1', region: 'jkt' } })).id;
    free = await prisma.plan.create({ data: { slug: 'free', name: 'Free', cpuMillis: 500, memoryMb: 256, pids: 128, storageMb: 1024, monthlyPriceIdr: null } });
    paid = await prisma.plan.create({ data: { slug: 'paid', name: 'Paid', cpuMillis: 1000, memoryMb: 512, pids: 128, storageMb: 2048, monthlyPriceIdr: 50_000 } });
  });
  afterAll(() => prisma.$disconnect());

  const tenant = (name: string) => prisma.tenant.create({ data: { name } });
  const instance = (tenantId: string, planId: string, status: 'ACTIVE' | 'STOPPED' | 'DELETED' | 'DELETING' = 'ACTIVE', trialEndsAt: Date | null = null) =>
    prisma.instance.create({ data: { tenantId, planId, nodeId, name: 'a', idempotencyKey: randomUUID(), image: 'x', status, trialEndsAt } });

  it('dates every live free instance, marks its account, and leaves the rest alone', async () => {
    const a = await tenant('a');
    const b = await tenant('b');
    const c = await tenant('c');
    const d = await tenant('d');
    const e = await tenant('e');
    const live = await instance(a.id, free.id);
    const stopped = await instance(b.id, free.id, 'STOPPED');
    const onPaid = await instance(c.id, paid.id);
    const gone = await instance(d.id, free.id, 'DELETED');
    const going = await instance(e.id, free.id, 'DELETING');

    expect(await setFreeTrialEnd(prisma, END, NOW)).toEqual({ instances: 2, tenants: 2 });

    const trial = async (id: string) => (await prisma.instance.findUniqueOrThrow({ where: { id } })).trialEndsAt;
    expect(await trial(live.id)).toEqual(END);
    expect(await trial(stopped.id)).toEqual(END);
    for (const i of [onPaid, gone, going]) expect(await trial(i.id)).toBeNull();
    const used = async (id: string) => (await prisma.tenant.findUniqueOrThrow({ where: { id } })).freeTrialUsedAt;
    expect(await used(a.id)).toEqual(NOW);
    expect(await used(b.id)).toEqual(NOW);
    for (const t of [c, d, e]) expect(await used(t.id)).toBeNull();
  });

  it('is idempotent and keeps an earlier end date', async () => {
    const a = await tenant('a');
    const early = new Date('2026-12-20T00:00:00.000Z');
    const keep = await instance(a.id, free.id, 'ACTIVE', early);
    const fresh = await instance((await tenant('b')).id, free.id);

    expect(await setFreeTrialEnd(prisma, END, NOW)).toEqual({ instances: 1, tenants: 2 });
    expect((await prisma.instance.findUniqueOrThrow({ where: { id: keep.id } })).trialEndsAt).toEqual(early);
    expect((await prisma.instance.findUniqueOrThrow({ where: { id: fresh.id } })).trialEndsAt).toEqual(END);
    expect(await setFreeTrialEnd(prisma, new Date('2027-02-01T00:00:00.000Z'), new Date('2026-12-11T00:00:00.000Z'))).toEqual({ instances: 0, tenants: 0 });
    expect((await prisma.instance.findUniqueOrThrow({ where: { id: fresh.id } })).trialEndsAt).toEqual(END);
  });
});
