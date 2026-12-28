import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrisma } from '../../src/db/client.js';
import { BillingTick } from '../../src/modules/billing/billing-tick.js';
import { cheapestOffer, TrialTick } from '../../src/modules/instances/trial-tick.js';
import { resetDb } from '../helpers/db.js';
import { PRICE, makeBilling, seedBilling } from '../helpers/billing-env.js';

// Needs Postgres only: the runtime, SumoPod and SMTP are in-memory fakes, and the clock is injected.
const prisma = createPrisma(process.env.DATABASE_URL!);
const START = new Date('2026-12-01T00:00:00.000Z');
const RETENTION = 14;

let s: Awaited<ReturnType<typeof seedBilling>>;
let env: ReturnType<typeof makeBilling>;
let freePlan: { id: string };
let instanceId: string;

const subjects = () => env.mailer.sent.map((m) => m.subject);
const instance = () => prisma.instance.findUniqueOrThrow({ where: { id: instanceId } });
const offer = async () => ({ planName: 'Test small', firstIdr: PRICE, monthlyIdr: PRICE });
const tickWith = (o: { mailerEnabled?: boolean; offer?: typeof offer } = {}) =>
  new TrialTick({
    prisma, commands: env.commands, billing: env.billing, mailerEnabled: o.mailerEnabled ?? true, retentionDays: RETENTION,
    logger: env.logger, offer: o.offer ?? offer,
  });
let tick: TrialTick;
/** Runs one tick at START plus `days` (trial created at START with 14 days: it ends on day 14). */
const at = (days: number, t: TrialTick = tick) => {
  env.clock.now = new Date(START.getTime() + days * 86_400_000);
  return t.runOnce(env.clock.now);
};

async function provisionFree(name: string, trialDays?: number) {
  const { instance: i } = await env.commands.provision({
    tenantId: s.tenant.id, name, planId: freePlan.id, idempotencyKey: randomUUID(), ...(trialDays ? { trialDays } : {}),
  });
  return i.id;
}

describe('TrialTick', () => {
  beforeEach(async () => {
    await resetDb(prisma);
    s = await seedBilling(prisma);
    freePlan = await prisma.plan.create({
      data: { slug: 'free', name: 'Free', cpuMillis: 500, memoryMb: 256, pids: 128, storageMb: 1024, monthlyPriceIdr: null },
    });
    env = makeBilling(prisma);
    tick = tickWith();
    instanceId = await provisionFree('agent', 14);
    expect((await instance()).trialEndsAt).toEqual(new Date('2026-12-15T00:00:00.000Z'));
  });
  afterAll(() => prisma.$disconnect());

  it('sends trial_7d once, however often it runs', async () => {
    for (const d of [3, 6.9]) await at(d);
    expect(subjects()).toEqual([]);
    for (const d of [7, 7.01, 8, 10]) await at(d);
    expect(subjects()).toEqual(['Uji coba gratis berakhir 7 hari lagi - Nibie Cloud']);
    expect(await prisma.trialNotice.count({ where: { instanceId, kind: 'trial_7d' } })).toBe(1);
    const mail = env.mailer.sent[0]!;
    expect(mail.to).toBe('owner@example.test');
    expect(mail.text).toContain('"agent"');
    expect(mail.text).toContain(`/dashboard/instances/${instanceId}/billing`);
    expect(mail.text).toContain('Rp ');
  });

  it('sends only the current reminder after downtime, not a backlog', async () => {
    await at(13.5);
    expect(subjects()).toEqual(['Uji coba gratis berakhir besok - Nibie Cloud']);
  });

  it('stops the instance at the end and sends trial_ended', async () => {
    expect((await instance()).status).toBe('ACTIVE');
    const sum = await at(14);
    expect(sum.stopped).toBe(1);
    expect((await instance()).status).toBe('STOPPED');
    expect(await prisma.instanceEvent.count({ where: { instanceId, type: 'trial.ended' } })).toBe(1);
    expect(subjects()).toEqual(['Uji coba gratis berakhir - Nibie Cloud']);
    // Nothing more to do on the next runs.
    const again = await at(15);
    expect(again).toEqual({ stopped: 0, deleted: 0, emails: 0 });
    expect(await prisma.instanceEvent.count({ where: { instanceId, type: 'trial.ended' } })).toBe(1);
  });

  it('warns 7 days before the deletion, then deletes after 14 days and sends trial_deleted once', async () => {
    await at(14);
    await at(20.9);
    expect(subjects()).toEqual(['Uji coba gratis berakhir - Nibie Cloud']);
    await at(21);
    expect(subjects().at(-1)).toBe('Data uji coba akan dihapus permanen - Nibie Cloud');
    expect((await instance()).status).toBe('STOPPED');

    const sum = await at(28);
    expect(sum.deleted).toBe(1);
    expect((await instance()).status).toBe('DELETED');
    expect(subjects().at(-1)).toBe('Instance uji coba dihapus - Nibie Cloud');
    expect(await prisma.instanceEvent.count({ where: { instanceId, type: 'trial.retention_elapsed' } })).toBe(1);

    const before = subjects().length;
    await at(28.1);
    await at(30);
    expect(subjects()).toHaveLength(before);
    expect(await prisma.trialNotice.count({ where: { instanceId, kind: 'trial_deleted' } })).toBe(1);
  });

  it('does not delete while an upgrade payment is pending, and deletes on the next run once it has expired', async () => {
    await at(14);
    env.clock.now = new Date(START.getTime() + 27.99 * 86_400_000);
    await env.billing.upgrade({
      tenantId: s.tenant.id, email: s.user.email, instanceId, planId: s.plan.id, idempotencyKey: randomUUID(),
    });
    // Day 28 is the deadline. The six-hour upgrade invoice is still open.
    const held = await at(28);
    expect(held.deleted).toBe(0);
    expect((await instance()).status).toBe('STOPPED');
    expect((await at(28.1)).deleted).toBe(0);
    expect((await instance()).status).toBe('STOPPED');
    // The invoice expires at 28.24 days. Only then can the retained trial be deleted.
    const later = await at(28.25);
    expect(later.deleted).toBe(1);
    expect((await instance()).status).toBe('DELETED');
  });

  it('leaves an instance alone once its upgrade is paid, even before the plan change is applied', async () => {
    await at(14);
    const { subscription } = await env.billing.upgrade({
      tenantId: s.tenant.id, email: s.user.email, instanceId, planId: s.plan.id, idempotencyKey: randomUUID(),
    });
    await prisma.subscription.update({ where: { id: subscription.id }, data: { status: 'ACTIVE', currentPeriodEnd: new Date(START.getTime() + 60 * 86_400_000) } });
    const sum = await at(30);
    expect(sum.deleted).toBe(0);
    expect((await instance()).status).toBe('STOPPED');
  });

  it('mail off: the stop and the deletion still happen on time, with no claims and no mail', async () => {
    const quiet = tickWith({ mailerEnabled: false });
    env.mailer.enabled = false;
    await at(7, quiet);
    expect((await at(14, quiet)).stopped).toBe(1);
    expect((await instance()).status).toBe('STOPPED');
    expect((await at(28, quiet)).deleted).toBe(1);
    expect((await instance()).status).toBe('DELETED');
    expect(env.mailer.sent).toEqual([]);
    expect(await prisma.trialNotice.count()).toBe(0);
  });

  it('a failed send is retried on the next run, and the stop does not wait for it', async () => {
    env.mailer.failNext = true;
    const sum = await at(14);
    expect(sum.stopped).toBe(1);
    expect(sum.emails).toBe(0);
    expect((await instance()).status).toBe('STOPPED');
    expect(await prisma.trialNotice.count({ where: { instanceId } })).toBe(0);
    const retry = await at(14.01);
    expect(retry.emails).toBe(1);
    expect(subjects()).toEqual(['Uji coba gratis berakhir - Nibie Cloud']);
    expect(await prisma.trialNotice.count({ where: { instanceId, kind: 'trial_ended' } })).toBe(1);
  });

  it('retries the deleted notice when it failed, but never for an instance the customer deleted', async () => {
    await at(14);
    env.mailer.failNext = false;
    await at(21);
    env.mailer.failNext = true;
    await at(28);
    expect((await instance()).status).toBe('DELETED');
    expect(subjects().at(-1)).toBe('Data uji coba akan dihapus permanen - Nibie Cloud');
    await at(28.01);
    expect(subjects().at(-1)).toBe('Instance uji coba dihapus - Nibie Cloud');

    // A customer who deletes the instance by hand during the trial gets no "deleted by the trial" mail.
    const other = (await prisma.instance.create({
      data: { tenantId: s.tenant.id, planId: freePlan.id, nodeId: (await instance()).nodeId, name: 'second', idempotencyKey: randomUUID(), image: 'x', status: 'DELETED', trialEndsAt: new Date('2026-12-15T00:00:00.000Z') },
    })).id;
    const before = subjects().length;
    await at(29);
    expect(subjects()).toHaveLength(before);
    expect(await prisma.trialNotice.count({ where: { instanceId: other } })).toBe(0);
  });

  it('never touches instances with trialEndsAt null or on a paid plan', async () => {
    const none = await provisionFree('no-trial');
    await prisma.instance.update({ where: { id: instanceId }, data: { trialEndsAt: null } });
    const paid = await prisma.instance.create({
      data: { tenantId: s.other.id, planId: s.plan.id, nodeId: (await instance()).nodeId, name: 'paid', idempotencyKey: randomUUID(), image: 'x', status: 'ACTIVE', trialEndsAt: new Date(START.getTime() - 86_400_000) },
    });
    const sum = await at(200);
    expect(sum).toEqual({ stopped: 0, deleted: 0, emails: 0 });
    expect((await prisma.instance.findUniqueOrThrow({ where: { id: none } })).status).toBe('ACTIVE');
    expect((await prisma.instance.findUniqueOrThrow({ where: { id: paid.id } })).status).toBe('ACTIVE');
    expect(env.mailer.sent).toEqual([]);
  });

  it('is run by the billing tick, which reports the counts', async () => {
    const billingTick = new BillingTick({ prisma, billing: env.billing, commands: env.commands, mailer: env.mailer, logger: env.logger, trial: tick, now: () => env.clock.now });
    env.clock.now = new Date(START.getTime() + 14 * 86_400_000);
    const sum = await billingTick.runOnce();
    expect(sum).toMatchObject({ trialStopped: 1, trialDeleted: 0, trialEmails: 1 });
  });
});

describe('cheapestOffer', () => {
  beforeEach(async () => { await resetDb(prisma); });

  it('is the cheapest active priced plan that is not sold out, read from the database', async () => {
    const mk = (slug: string, price: number | null, extra: object = {}) =>
      prisma.plan.create({ data: { slug, name: slug, cpuMillis: 500, memoryMb: 256, pids: 128, storageMb: 1024, monthlyPriceIdr: price, ...extra } });
    expect(await cheapestOffer(prisma, START, randomUUID())).toBeNull();
    await mk('free', null);
    await mk('retired', 10_000, { active: false });
    await mk('mid', 60_000);
    expect(await cheapestOffer(prisma, START, randomUUID())).toEqual({ planName: 'mid', firstIdr: 60_000, monthlyIdr: 60_000 });
    await mk('sold-out', 20_000, { stockLimit: 0 });
    expect(await cheapestOffer(prisma, START, randomUUID())).toMatchObject({ planName: 'mid' });
    await mk('cheap', 30_000, { stockLimit: 1 });
    expect(await cheapestOffer(prisma, START, randomUUID())).toMatchObject({ planName: 'cheap', monthlyIdr: 30_000 });
  });

  it('names the first-month price only to a tenant who still gets it', async () => {
    const seeded = await seedBilling(prisma);
    await prisma.plan.updateMany({ data: { active: false } });
    const plan = await prisma.plan.create({ data: {
      slug: 'promo', name: 'promo', cpuMillis: 500, memoryMb: 256, pids: 128, storageMb: 1024, monthlyPriceIdr: 30_000, firstMonthPriceIdr: 10_000,
    } });
    const tenantId = seeded.tenant.id;
    expect(await cheapestOffer(prisma, START, tenantId)).toEqual({ planName: 'promo', firstIdr: 10_000, monthlyIdr: 30_000 });
    await prisma.subscription.create({ data: {
      tenantId, planId: plan.id, intendedName: 'paid', status: 'ENDED',
      payments: { create: { merchantOrderId: randomUUID(), amountIdr: 30_000, purpose: 'NEW', status: 'PAID', expiresAt: START, paidAt: START } },
    } });
    expect(await cheapestOffer(prisma, START, tenantId)).toEqual({ planName: 'promo', firstIdr: 30_000, monthlyIdr: 30_000 });
  });
});
