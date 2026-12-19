import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrisma } from '../../src/db/client.js';
import { listNotificationHistory } from '../../src/modules/admin/notification-history.js';
import { BillingTick } from '../../src/modules/billing/billing-tick.js';
import { resetDb } from '../helpers/db.js';
import { PRICE, WEBHOOK_TOKEN, makeBilling, seedBilling, webhookBody } from '../helpers/billing-env.js';

// Needs Postgres only: the runtime, SumoPod and SMTP are in-memory fakes, and the clock is injected.
const prisma = createPrisma(process.env.DATABASE_URL!);
let s: Awaited<ReturnType<typeof seedBilling>>;
let env: ReturnType<typeof makeBilling>;

const orderIdOf = async (paymentId: string) => (await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).merchantOrderId;
async function pay(orderId: string) {
  const r = await env.billing.handleSumoPodWebhook({ token: WEBHOOK_TOKEN }, webhookBody({ orderId }));
  if (r.accepted) await r.postActions();
  return r;
}
const makeFreePlan = () => prisma.plan.create({
  data: { slug: 'free', name: 'Free', cpuMillis: 500, memoryMb: 256, pids: 128, storageMb: 1024, monthlyPriceIdr: null },
});
const tickWith = (commands = env.commands) =>
  new BillingTick({ prisma, billing: env.billing, commands, mailer: env.mailer, logger: env.logger, now: () => env.clock.now });

describe('customer notification reliability', () => {
  beforeEach(async () => {
    await resetDb(prisma);
    s = await seedBilling(prisma);
    env = makeBilling(prisma);
  });
  afterAll(() => prisma.$disconnect());

  const queue = (attempts = 0, ageMs?: number) => prisma.customerNotification.create({
    data: {
      tenantId: s.tenant.id, kind: 'payment_received', recipient: s.user.email, dedupeKey: randomUUID(),
      context: { instanceName: 'agent', amountIdr: PRICE }, attempts,
      ...(ageMs === undefined ? {} : { status: 'SENDING', lastAttemptAt: new Date(env.clock.now.getTime() - ageMs) }),
    },
  });

  it('recovers abandoned sends at ten minutes without granting a thirteenth attempt', async () => {
    const retry = await queue(11, 600_000);
    const active = await queue(11, 599_999);
    const exhausted = await queue(12, 600_001);
    const pending = await queue(12);
    await tickWith().runOnce();
    const read = (id: string) => prisma.customerNotification.findUniqueOrThrow({ where: { id } });
    expect(await read(retry.id)).toMatchObject({ status: 'SENT', attempts: 12 });
    expect(await read(active.id)).toMatchObject({ status: 'SENDING', attempts: 11 });
    for (const row of [exhausted, pending]) expect(await read(row.id)).toMatchObject({ status: 'FAILED', attempts: 12 });
    expect(env.mailer.sent).toHaveLength(1);
  });

  it('stops after the twelfth failure and never stores arbitrary error names', async () => {
    const row = await queue(11);
    env.mailer.send = async () => { throw Object.assign(new Error(), { name: s.user.email }); };
    await env.billing.deliverNotificationById(row.id);
    await tickWith().runOnce();
    expect(await prisma.customerNotification.findUniqueOrThrow({ where: { id: row.id } }))
      .toMatchObject({ status: 'FAILED', attempts: 12, lastError: 'Error' });
  });

  it('does not deliver to an unrelated address', async () => {
    const row = await queue();
    await prisma.customerNotification.update({ where: { id: row.id }, data: { recipient: 'other@example.test' } });
    expect(await env.billing.deliverNotificationById(row.id)).toBe(false);
    expect(env.mailer.sent).toHaveLength(0);
  });

  it('allows one SMTP send for concurrent claims', async () => {
    const row = await queue();
    await Promise.all(Array.from({ length: 8 }, () => env.billing.deliverNotificationById(row.id)));
    expect(env.mailer.sent).toHaveLength(1);
    expect(await prisma.customerNotification.findUniqueOrThrow({ where: { id: row.id } }))
      .toMatchObject({ status: 'SENT', attempts: 1 });
  });

  it('retries the database write alone after SMTP acceptance', async () => {
    const row = await queue();
    // Prisma model delegates are proxies. Intercept one write on a scoped client, never mutate the shared delegate.
    let confirmations = 0;
    const scoped = prisma.$extends({ query: { customerNotification: {
      async updateMany({ args, query }) {
        if (args.data.status === 'SENT' && ++confirmations === 1) throw new Error('write unavailable');
        return query(args);
      },
    } } });
    env = makeBilling(scoped as unknown as typeof prisma);
    expect(await env.billing.deliverNotificationById(row.id)).toBe(true);
    expect(confirmations).toBe(2);
    await tickWith().runOnce();
    expect(env.mailer.sent).toHaveLength(1);
    expect(await prisma.customerNotification.findUniqueOrThrow({ where: { id: row.id } }))
      .toMatchObject({ status: 'SENT', attempts: 1 });
  });

  it('does not let an old sender finalize a newer claim', async () => {
    const row = await queue();
    const send = env.mailer.send.bind(env.mailer);
    env.mailer.send = async (mail) => {
      await prisma.customerNotification.update({ where: { id: row.id }, data: { attempts: 2 } });
      await send(mail);
    };
    expect(await env.billing.deliverNotificationById(row.id)).toBe(false);
    expect(await prisma.customerNotification.findUniqueOrThrow({ where: { id: row.id } }))
      .toMatchObject({ status: 'SENDING', attempts: 2, sentAt: null });
  });

  it('blocks foreign subscription references in queued and direct mail', async () => {
    const other = await prisma.tenant.create({ data: { name: 'Other' } });
    const sub = await prisma.subscription.create({
      data: { tenantId: other.id, planId: s.plan.id, intendedName: 'private', status: 'ACTIVE' },
    });
    const row = await queue();
    await prisma.customerNotification.update({ where: { id: row.id }, data: { subscriptionId: sub.id } });
    expect(await env.billing.deliverNotificationById(row.id)).toBe(false);
    expect(await env.billing.sendEmail(s.tenant.id, 'payment_received', { subscriptionId: sub.id, periodEnd: null })).toBe(false);
    expect(env.mailer.sent).toHaveLength(0);
  });

  it('instance activation sends one escaped Indonesian welcome with trial deadline, offer and instance link', async () => {
    env = makeBilling(prisma, { activationEmail: true, maxInstances: 5 });
    const free = await makeFreePlan();
    const { instance } = await env.commands.provision({
      tenantId: s.tenant.id, name: 'agent', planId: free.id, idempotencyKey: randomUUID(), trialDays: 14,
    });
    expect(instance.status).toBe('ACTIVE');
    const row = await prisma.customerNotification.findUniqueOrThrow({ where: { dedupeKey: `instance_ready:${instance.id}` } });
    expect(row).toMatchObject({ kind: 'instance_ready', status: 'SENT', attempts: 1, recipient: 'owner@example.test' });
    expect(row.messageId).toBeTruthy();
    expect(env.mailer.sent).toHaveLength(1);
    const mail = env.mailer.sent[0]!;
    expect(mail.to).toBe('owner@example.test');
    expect(mail.subject).toBe('Instance Hermes Anda sudah aktif - Nibie Cloud');
    expect(mail.text).toContain('agent');
    expect(mail.text).toContain('Rp 50.000');
    expect(mail.text).toContain('WIB');
    expect(mail.html).toContain(`href="https://cloud.example.test/dashboard/instances/${instance.id}"`);
    expect(await env.billing.deliverNotificationById(row.id)).toBe(true);
    expect(env.mailer.sent).toHaveLength(1);
  });

  it('activation email is retried by the billing tick after an SMTP failure without blocking provisioning', async () => {
    env = makeBilling(prisma, { activationEmail: true, maxInstances: 5 });
    const free = await makeFreePlan();
    env.mailer.failNext = true;
    const { instance } = await env.commands.provision({
      tenantId: s.tenant.id, name: 'agent', planId: free.id, idempotencyKey: randomUUID(), trialDays: 14,
    });
    expect(instance.status).toBe('ACTIVE');
    let row = await prisma.customerNotification.findUniqueOrThrow({ where: { dedupeKey: `instance_ready:${instance.id}` } });
    expect(row).toMatchObject({ status: 'PENDING', attempts: 1 });
    expect(env.mailer.sent).toHaveLength(0);

    const sum = await tickWith().runOnce();
    expect(sum.notificationsDelivered).toBe(1);
    row = await prisma.customerNotification.findUniqueOrThrow({ where: { dedupeKey: `instance_ready:${instance.id}` } });
    expect(row).toMatchObject({ status: 'SENT', attempts: 2 });
    expect(row.messageId).toBeTruthy();
    expect(env.mailer.sent).toHaveLength(1);
    expect(env.mailer.sent[0]!.subject).toBe('Instance Hermes Anda sudah aktif - Nibie Cloud');
  });

  it('paid purchase receipt survives an SMTP failure, links to the instance billing page and is not duplicated', async () => {
    env = makeBilling(prisma, { maxInstances: 3 });
    const { payment } = await env.billing.checkout({
      tenantId: s.tenant.id, email: s.user.email, planId: s.plan.id, name: 'My agent', idempotencyKey: randomUUID(),
    });
    env.mailer.failNext = true;
    await pay(await orderIdOf(payment.id));
    const sub = await prisma.subscription.findFirstOrThrow();
    expect(sub.status).toBe('ACTIVE');
    expect(sub.instanceId).not.toBeNull();
    let row = await prisma.customerNotification.findUniqueOrThrow({ where: { dedupeKey: `payment:${payment.id}` } });
    expect(row).toMatchObject({ kind: 'payment_received', status: 'PENDING', attempts: 1 });
    expect(env.mailer.sent).toHaveLength(0);

    expect((await tickWith().runOnce()).notificationsDelivered).toBe(1);
    row = await prisma.customerNotification.findUniqueOrThrow({ where: { dedupeKey: `payment:${payment.id}` } });
    expect(row).toMatchObject({ status: 'SENT', attempts: 2 });
    expect(row.messageId).toBeTruthy();
    expect(env.mailer.sent).toHaveLength(1);
    const mail = env.mailer.sent[0]!;
    expect(mail.to).toBe('owner@example.test');
    expect(mail.subject).toBe('Pembayaran diterima - Nibie Cloud');
    expect(mail.text).toContain('Rp 50.000');
    expect(mail.text).toContain('paket Test small');
    expect(mail.html).toContain(`href="https://cloud.example.test/dashboard/instances/${sub.instanceId}/billing"`);

    expect((await tickWith().runOnce()).notificationsDelivered).toBe(0);
    expect(env.mailer.sent).toHaveLength(1);
  });

  it('a crash after the payment commit still delivers the queued receipt after the tick creates the instance', async () => {
    env = makeBilling(prisma, { maxInstances: 3 });
    const { payment } = await env.billing.checkout({
      tenantId: s.tenant.id, email: s.user.email, planId: s.plan.id, name: 'My agent', idempotencyKey: randomUUID(),
    });
    const r = await env.billing.handleSumoPodWebhook({ token: WEBHOOK_TOKEN }, webhookBody({ orderId: await orderIdOf(payment.id) }));
    expect(r).toMatchObject({ accepted: true, outcome: 'activated' });
    expect(env.mailer.sent).toHaveLength(0);
    const row = await prisma.customerNotification.findUniqueOrThrow({ where: { dedupeKey: `payment:${payment.id}` } });
    expect(row.status).toBe('PENDING');

    const sum = await tickWith().runOnce();
    expect(sum.repaired).toBe(1);
    expect(sum.notificationsDelivered).toBe(1);
    const sub = await prisma.subscription.findFirstOrThrow();
    expect(sub.instanceId).not.toBeNull();
    expect(env.mailer.sent).toHaveLength(1);
    expect(env.mailer.sent[0]!.html).toContain(`href="https://cloud.example.test/dashboard/instances/${sub.instanceId}/billing"`);
  });

  it('free-to-paid upgrade sends upgrade_completed with the plan, amount and billing link', async () => {
    env = makeBilling(prisma, { maxInstances: 3 });
    const free = await makeFreePlan();
    const { instance } = await env.commands.provision({
      tenantId: s.tenant.id, name: 'agent', planId: free.id, idempotencyKey: randomUUID(),
    });
    const { payment } = await env.billing.upgrade({
      tenantId: s.tenant.id, email: s.user.email, instanceId: instance.id, planId: s.plan.id, idempotencyKey: randomUUID(),
    });
    const orderId = await orderIdOf(payment.id);
    const result = await env.billing.handleSumoPodWebhook({ token: WEBHOOK_TOKEN }, webhookBody({ orderId }));
    if (!result.accepted) throw new Error('Expected accepted upgrade payment');
    expect(await env.billing.deliverNotificationByKey(`payment:${payment.id}`)).toBe(false);
    expect(env.mailer.sent).toHaveLength(0);
    await result.postActions();
    expect(env.mailer.sent).toHaveLength(1);
    const mail = env.mailer.sent[0]!;
    expect(mail.subject).toBe('Upgrade paket berhasil - Nibie Cloud');
    expect(mail.text).toContain('paket Test small');
    expect(mail.text).toContain('Rp 50.000');
    expect(mail.html).toContain(`href="https://cloud.example.test/dashboard/instances/${instance.id}/billing"`);
    const row = await prisma.customerNotification.findUniqueOrThrow({ where: { dedupeKey: `payment:${payment.id}` } });
    expect(row).toMatchObject({ kind: 'upgrade_completed', status: 'SENT' });
  });

  it('top-up receipt is queued, retried after an SMTP failure and links to Billing', async () => {
    env = makeBilling(prisma, { wallet: true });
    const topup = await env.billing.wallet!.startTopup({
      tenantId: s.tenant.id, email: s.user.email, amountIdr: 75_000, idempotencyKey: randomUUID(),
    });
    const order = (await prisma.walletTopup.findUniqueOrThrow({ where: { id: topup.id } })).merchantOrderId;
    env.mailer.failNext = true;
    const r = await env.billing.handleSumoPodWebhook({ token: WEBHOOK_TOKEN }, webhookBody({ orderId: order, amount: 75_000 }));
    expect(r).toMatchObject({ accepted: true, outcome: 'topped_up' });
    if (r.accepted) await r.postActions();
    let row = await prisma.customerNotification.findUniqueOrThrow({ where: { dedupeKey: `topup:${topup.id}` } });
    expect(row).toMatchObject({ kind: 'topup_received', status: 'PENDING', attempts: 1 });
    expect(env.mailer.sent).toHaveLength(0);

    expect((await tickWith().runOnce()).notificationsDelivered).toBe(1);
    row = await prisma.customerNotification.findUniqueOrThrow({ where: { dedupeKey: `topup:${topup.id}` } });
    expect(row).toMatchObject({ status: 'SENT', attempts: 2 });
    expect(env.mailer.sent).toHaveLength(1);
    expect(env.mailer.sent[0]!.subject).toBe('Top-up saldo diterima - Nibie Cloud');
    expect(env.mailer.sent[0]!.text).toContain('Rp 75.000');
    expect(env.mailer.sent[0]!.html).toContain('href="https://cloud.example.test/dashboard/billing"');
  });

  it('billing reminders deep-link to the instance billing page', async () => {
    env = makeBilling(prisma, { maxInstances: 3 });
    const { payment } = await env.billing.checkout({
      tenantId: s.tenant.id, email: s.user.email, planId: s.plan.id, name: 'My agent', idempotencyKey: randomUUID(),
    });
    await pay(await orderIdOf(payment.id));
    env.mailer.sent.length = 0;
    const sub = await prisma.subscription.findFirstOrThrow();
    env.clock.now = new Date('2026-12-25T00:00:00.000Z'); // 6 days before 2026-12-31 period end
    await tickWith().runOnce();
    expect(env.mailer.sent).toHaveLength(1);
    expect(env.mailer.sent[0]!.subject).toBe('Langganan berakhir 7 hari lagi - Nibie Cloud');
    expect(env.mailer.sent[0]!.html).toContain(`href="https://cloud.example.test/dashboard/instances/${sub.instanceId}/billing"`);
  });

  it('does not backfill historical deletions without a retention event', async () => {
    const { payment } = await env.billing.checkout({
      tenantId: s.tenant.id, email: s.user.email, planId: s.plan.id, name: 'Old agent', idempotencyKey: randomUUID(),
    });
    await pay(await orderIdOf(payment.id));
    const sub = await prisma.subscription.findFirstOrThrow();
    await prisma.subscription.update({ where: { id: sub.id }, data: { status: 'ENDED' } });
    await prisma.instance.update({ where: { id: sub.instanceId! }, data: { status: 'DELETED', deletedAt: env.clock.now } });
    env.mailer.sent.length = 0;
    await tickWith().runOnce();
    expect(env.mailer.sent).toHaveLength(0);
  });

  it('paid deletion notice waits for the instance to be DELETED and is retried after an SMTP failure', async () => {
    env = makeBilling(prisma, { maxInstances: 3 });
    const { payment } = await env.billing.checkout({
      tenantId: s.tenant.id, email: s.user.email, planId: s.plan.id, name: 'My agent', idempotencyKey: randomUUID(),
    });
    await pay(await orderIdOf(payment.id));
    env.mailer.sent.length = 0;
    const sub = await prisma.subscription.findFirstOrThrow();
    const inst = await prisma.instance.findUniqueOrThrow({ where: { id: sub.instanceId! } });
    await prisma.subscription.update({
      where: { id: sub.id },
      data: { status: 'SUSPENDED', suspendedAt: env.clock.now, retentionEndsAt: env.clock.now },
    });
    const calls: string[] = [];
    const queued = Object.assign(Object.create(env.commands) as typeof env.commands, {
      delete: async (_t: string, instanceId: string) => { calls.push(instanceId); return { instance: null as never, jobId: 'queued' }; },
    });
    const tick = tickWith(queued);
    await tick.runOnce();
    expect(calls).toEqual([inst.id]);
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })).status).toBe('ENDED');
    expect(env.mailer.sent.filter((m) => m.subject === 'Instance dihapus - Nibie Cloud')).toHaveLength(0);
    expect(await prisma.billingNotice.count({ where: { subscriptionId: sub.id, kind: 'deleted' } })).toBe(0);

    // The queued delete completes later; an SMTP failure releases the claim and the next tick retries.
    await prisma.instance.update({ where: { id: inst.id }, data: { status: 'DELETED', deletedAt: new Date() } });
    env.mailer.failNext = true;
    await tick.runOnce();
    expect(env.mailer.sent.filter((m) => m.subject === 'Instance dihapus - Nibie Cloud')).toHaveLength(0);
    await tick.runOnce();
    expect(env.mailer.sent.filter((m) => m.subject === 'Instance dihapus - Nibie Cloud')).toHaveLength(1);
    expect(env.mailer.sent.find((m) => m.subject === 'Instance dihapus - Nibie Cloud')?.html)
      .not.toContain(`/dashboard/instances/${inst.id}/billing`);
    expect(await prisma.billingNotice.count({ where: { subscriptionId: sub.id, kind: 'deleted' } })).toBe(1);
    await tick.runOnce();
    expect(env.mailer.sent.filter((m) => m.subject === 'Instance dihapus - Nibie Cloud')).toHaveLength(1);
  });

  it('admin notification history merges durable emails with legacy trial and billing notices, including failed attempts', async () => {
    const inst = await prisma.instance.create({
      data: {
        tenantId: s.tenant.id, planId: s.plan.id, nodeId: s.node.id, name: 'agent', idempotencyKey: randomUUID(),
        image: 'x', status: 'DELETED', trialEndsAt: new Date('2026-12-10T00:00:00.000Z'),
      },
    });
    const sub = await prisma.subscription.create({
      data: { tenantId: s.tenant.id, planId: s.plan.id, instanceId: inst.id, intendedName: 'agent', status: 'ACTIVE' },
    });
    const old = new Date('2026-12-01T00:00:00.000Z');
    const mid = new Date('2026-12-05T00:00:00.000Z');
    const recent = new Date('2026-12-18T00:00:00.000Z');
    await prisma.trialNotice.create({ data: { instanceId: inst.id, kind: 'trial_7d', sentAt: old } });
    await prisma.billingNotice.create({ data: { subscriptionId: sub.id, kind: 'renewal_7d', periodEnd: new Date('2026-12-31T00:00:00.000Z'), sentAt: mid } });
    await prisma.customerNotification.create({
      data: {
        tenantId: s.tenant.id, instanceId: inst.id, subscriptionId: sub.id, kind: 'payment_received',
        dedupeKey: 'history-test', recipient: s.user.email, status: 'FAILED', attempts: 12,
        lastError: 'MailSendError', context: { instanceName: 'agent' }, createdAt: recent,
      },
    });

    const history = await listNotificationHistory(prisma, { tenantId: s.tenant.id });
    expect(history.map((n) => n.source)).toEqual(expect.arrayContaining(['email', 'trial', 'billing']));
    expect(history).toHaveLength(3);
    expect(history[0]).toMatchObject({
      source: 'email', kind: 'payment_received', status: 'FAILED', attempts: 12, lastError: 'MailSendError',
      instanceId: inst.id, instanceName: 'agent', subscriptionId: sub.id, recipient: s.user.email,
    });
    expect(history.find((n) => n.source === 'trial')).toMatchObject({ kind: 'trial_7d', status: 'SENT', instanceId: inst.id });
    expect(history.find((n) => n.source === 'billing')).toMatchObject({ kind: 'renewal_7d', status: 'SENT', subscriptionId: sub.id });

    const scoped = await listNotificationHistory(prisma, { instanceId: inst.id });
    expect(scoped).toHaveLength(3);
  });
});
