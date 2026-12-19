import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { campaign } from '../../scripts/notify-availability.js';
import { createPrisma } from '../../src/db/client.js';
import { seedBilling } from '../helpers/billing-env.js';
import { resetDb } from '../helpers/db.js';

const db = createPrisma(process.env.DATABASE_URL!);
let seed: Awaited<ReturnType<typeof seedBilling>>;
const send = vi.fn(async () => {});
function options(cpuMillis = 1000) {
  return {
    placement: async () => ({ id: seed.node.id, cpuMillis, memoryMb: 2048, storageMb: 8192 }),
    origin: 'https://dashboard.example.test', maxTotal: null, regions: ['local'],
    billing: true, paidCheckoutOpen: true, suppressed: new Set<string>(), send: { enabled: true, send },
  };
}

async function trial(status: 'ACTIVE' | 'STOPPED', remaining = 86400000) {
  return db.instance.create({ data: {
    tenantId: seed.tenant.id, nodeId: seed.node.id, planId: seed.plan.id,
    name: 'test', image: 'stub:1', idempotencyKey: randomUUID(), status,
    trialEndsAt: new Date(Date.now() + remaining),
  } });
}

describe('availability campaign', () => {
  beforeEach(async () => {
    send.mockClear();
    await resetDb(db);
    seed = await seedBilling(db, { price: null });
    await db.plan.create({ data: {
      slug: 'paid', name: 'Paid', cpuMillis: 1000, memoryMb: 512, storageMb: 2048,
      pids: 128, monthlyPriceIdr: 50000,
    } });
  });
  afterAll(() => db.$disconnect());

  it.each(['ACTIVE', 'STOPPED'] as const)('requires open paid checkout for a valid %s trial', async status => {
    await trial(status);
    await campaign(db, { ...options(), billing: false });
    await campaign(db, { ...options(), paidCheckoutOpen: false });
    await campaign(db, options(500));
    expect(send).not.toHaveBeenCalled();
    expect(await campaign(db, options())).toMatchObject({ upgrade: 1, accepted: 1 });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('skips an expired stopped trial', async () => {
    await trial('STOPPED', -1000);
    await campaign(db, options());
    expect(send).not.toHaveBeenCalled();
  });

  it.each(['audit', 'notice', 'outbox'])('suppresses previous offers recorded in %s', async source => {
    const { id } = await trial('ACTIVE');
    if (source === 'audit') await db.auditLog.create({ data: {
      action: 'beta.upgrade_offer_sent', actorEmail: 'operator@example.test', targetId: id,
    } });
    if (source === 'notice') await db.trialNotice.create({ data: { instanceId: id, kind: 'trial_7d' } });
    if (source === 'outbox') await db.customerNotification.create({ data: {
      tenantId: seed.tenant.id, recipient: seed.user.email, kind: 'trial_1d', dedupeKey: randomUUID(),
    } });
    await campaign(db, options());
    expect(send).not.toHaveBeenCalled();
  });

  it('claims only once across concurrent and repeated runs', async () => {
    await Promise.all([campaign(db, options()), campaign(db, options())]);
    await campaign(db, options());
    expect(send).toHaveBeenCalledTimes(1);
    expect(await db.customerNotification.count()).toBe(1);
  });

  it('never claims when there is no free headroom', async () => {
    await campaign(db, options(499));
    expect(send).not.toHaveBeenCalled();
    expect(await db.customerNotification.count()).toBe(0);
  });

  it.each([[500, null], [1000, 1]] as const)('caps invitations at CPU %i and global limit %s', async (cpu, maxTotal) => {
    const user = await db.user.create({ data: { id: randomUUID(), email: 'second@example.test' } });
    await db.tenantMember.create({ data: { tenantId: seed.other.id, userId: user.id } });
    const opts = { ...options(cpu), maxTotal };
    expect(await campaign(db, { ...opts, send: undefined })).toMatchObject({ free: 1, accepted: 0 });
    expect(await db.customerNotification.count()).toBe(0);
    expect(await campaign(db, opts)).toMatchObject({ free: 1, accepted: 1 });
    expect(send).toHaveBeenCalledTimes(1);
  });
});
