import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrisma } from '../../src/db/client.js';
import { BillingTick } from '../../src/modules/billing/billing-tick.js';
import { TrialTick } from '../../src/modules/instances/trial-tick.js';
import { NotFoundError } from '../../src/shared/errors.js';
import { resetDb } from '../helpers/db.js';
import { WEBHOOK_TOKEN, makeBilling, seedBilling, webhookBody } from '../helpers/billing-env.js';

// Upgrading a free instance to a paid plan. Needs Postgres only: the runtime, SumoPod and SMTP are in-memory fakes.
const prisma = createPrisma(process.env.DATABASE_URL!);
let s: Awaited<ReturnType<typeof seedBilling>>;
let env: ReturnType<typeof makeBilling>;
let routerCalls: Array<{ tenantId: string; instanceId: string; subscriptionId: string | null }>;
let freeInstanceId: string;

const upgrade = (key: string = randomUUID(), instanceId = freeInstanceId, tenantId = s.tenant.id) =>
  env.billing.upgrade({ tenantId, email: s.user.email, instanceId, planId: s.plan.id, idempotencyKey: key });

async function pay(paymentId: string) {
  const { merchantOrderId } = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
  const r = await env.billing.handleSumoPodWebhook({ token: WEBHOOK_TOKEN }, webhookBody({ orderId: merchantOrderId }));
  if (r.accepted) await r.postActions();
  return r;
}

describe('BillingService.upgrade', () => {
  beforeEach(async () => {
    await resetDb(prisma);
    s = await seedBilling(prisma);
    routerCalls = [];
    env = makeBilling(prisma, { router: { begin: async (x) => { routerCalls.push(x); return 'done'; } } });
    const free = await prisma.plan.create({
      data: { slug: 'free', name: 'Free', cpuMillis: 500, memoryMb: 256, pids: 128, storageMb: 1024, monthlyPriceIdr: null },
    });
    const { instance } = await env.commands.provision({ tenantId: s.tenant.id, name: 'free-agent', planId: free.id, idempotencyKey: 'free-1' });
    freeInstanceId = instance.id;
  });
  afterAll(async () => { await prisma.$disconnect(); });

  it('opens an invoice for the existing instance, which keeps its plan until paid', async () => {
    const { subscription, payment } = await upgrade();
    expect(subscription).toMatchObject({ status: 'PENDING_PAYMENT', instanceId: freeInstanceId, planId: s.plan.id, name: 'free-agent' });
    expect(payment.purpose).toBe('NEW');
    expect(env.sumopod.invoices[0]!.returnUrl).toMatch(new RegExp(`/dashboard/instances/${freeInstanceId}/billing\\?payment=nc-`));
    expect((await prisma.instance.findUniqueOrThrow({ where: { id: freeInstanceId } })).planId).not.toBe(s.plan.id);
  });

  it('a verified payment moves the same instance onto the paid plan and links the router credit', async () => {
    const before = await prisma.instance.findUniqueOrThrow({ where: { id: freeInstanceId } });
    const { subscription, payment } = await upgrade();
    const r = await pay(payment.id);
    expect(r).toMatchObject({ accepted: true, outcome: 'activated' });

    const after = await prisma.instance.findUniqueOrThrow({ where: { id: freeInstanceId } });
    expect(after.planId).toBe(s.plan.id);
    expect(after.configRevision).toBe(before.configRevision + 1);
    expect(await prisma.instance.count()).toBe(1);
    expect(await prisma.instanceEvent.count({ where: { instanceId: freeInstanceId, type: 'plan.changed' } })).toBe(1);
    const sub = await prisma.subscription.findUniqueOrThrow({ where: { id: subscription.id } });
    expect(sub.status).toBe('ACTIVE');
    expect(sub.currentPeriodEnd).not.toBeNull();
    expect(routerCalls).toEqual([{ tenantId: s.tenant.id, instanceId: freeInstanceId, subscriptionId: subscription.id }]);

    // Idempotent: running it again (the billing tick's repair) changes nothing.
    await env.billing.applyPlanChange(subscription.id);
    expect((await prisma.instance.findUniqueOrThrow({ where: { id: freeInstanceId } })).configRevision).toBe(after.configRevision);
  });

  it('replays the same key, refuses a paid instance and another tenant', async () => {
    const key = randomUUID();
    const a = await upgrade(key);
    const b = await upgrade(key);
    expect(b.payment.id).toBe(a.payment.id);
    expect(env.sumopod.invoices).toHaveLength(1);

    await expect(upgrade(randomUUID(), freeInstanceId, s.other.id)).rejects.toBeInstanceOf(NotFoundError);
    await pay(a.payment.id);
    await expect(upgrade()).rejects.toMatchObject({ code: 'already_subscribed' });
  });

  describe('first month promo', () => {
    beforeEach(async () => {
      await prisma.plan.update({ where: { id: s.plan.id }, data: { firstMonthPriceIdr: 10_000 } });
    });

    it('a free-to-paid upgrade of a never-paid tenant gets the promo price', async () => {
      const { payment } = await upgrade();
      expect(payment).toMatchObject({ purpose: 'NEW', amountIdr: 10_000 });
      expect(await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).toMatchObject({ firstMonth: true, amountIdr: 10_000 });
      expect(env.sumopod.invoices[0]).toMatchObject({ amountIdr: 10_000 });
      const { merchantOrderId } = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
      const r = await env.billing.handleSumoPodWebhook({ token: WEBHOOK_TOKEN }, webhookBody({ orderId: merchantOrderId, amount: 10_000 }));
      expect(r).toMatchObject({ accepted: true, outcome: 'activated' });
    });

    it('replaying the same key returns the promo payment unchanged after the promo ended', async () => {
      const key = randomUUID();
      const a = await upgrade(key);
      await prisma.plan.update({ where: { id: s.plan.id }, data: { firstMonthPriceIdr: null } });
      const b = await upgrade(key);
      expect(b.payment).toMatchObject({ id: a.payment.id, amountIdr: 10_000 });
      expect(env.sumopod.invoices).toHaveLength(1);
    });

    it('a second upgrade request releases the first promo invoice and takes the promo itself', async () => {
      const first = await upgrade();
      const second = await upgrade();
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: first.payment.id } })).status).toBe('EXPIRED');
      expect(second.payment.amountIdr).toBe(10_000);
    });

    it('a tenant that already paid for hosting upgrades at the monthly price', async () => {
      const sub = await prisma.subscription.create({ data: { tenantId: s.tenant.id, planId: s.plan.id, intendedName: 'old', status: 'ENDED', idempotencyKey: randomUUID() } });
      await prisma.payment.create({
        data: { subscriptionId: sub.id, merchantOrderId: `nc-${randomUUID()}`, amountIdr: 10_000, purpose: 'NEW', status: 'PAID', firstMonth: true, expiresAt: new Date(), paidAt: new Date() },
      });
      const { payment } = await upgrade();
      expect(payment.amountIdr).toBe(50_000);
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).firstMonth).toBe(false);
    });

    it('upgrades a starter instance via webhook at promo price, then renews via webhook at monthly price and supports late payment + wallet auto-renew', async () => {
      const { subscription, payment: firstPay } = await upgrade();
      expect(firstPay.amountIdr).toBe(10_000);
      expect(env.sumopod.invoices[0]!.expiryMinutes).toBe(360);

      // Even if paid after the 6h window (marked EXPIRED by tick), the webhook still honors the starter upgrade.
      env.clock.advanceDays(1);
      await prisma.payment.update({ where: { id: firstPay.id }, data: { status: 'EXPIRED' } });
      const { merchantOrderId: firstOrder } = await prisma.payment.findUniqueOrThrow({ where: { id: firstPay.id } });
      const upRes = await env.billing.handleSumoPodWebhook({ token: WEBHOOK_TOKEN }, webhookBody({ orderId: firstOrder, amount: 10_000 }));
      expect(upRes).toMatchObject({ accepted: true, outcome: 'activated' });
      if (upRes.accepted) await upRes.postActions();
      expect((await prisma.instance.findUniqueOrThrow({ where: { id: freeInstanceId } })).planId).toBe(s.plan.id);
      const firstInv = await prisma.invoice.findFirstOrThrow({ where: { paymentId: firstPay.id } });
      expect(firstInv).toMatchObject({ kind: 'HOSTING_NEW', amountIdr: 10_000 });

      // Subsequent manual renewal of the converted starter instance charges full monthly price via webhook.
      const beforeEnd = (await prisma.subscription.findUniqueOrThrow({ where: { id: subscription.id } })).currentPeriodEnd!;
      const { payment: renewPay } = await env.billing.renew({ tenantId: s.tenant.id, subscriptionId: subscription.id, email: s.user.email });
      expect(renewPay).toMatchObject({ purpose: 'RENEWAL', amountIdr: 50_000 });
      const { merchantOrderId: renewOrder } = await prisma.payment.findUniqueOrThrow({ where: { id: renewPay.id } });
      const renRes = await env.billing.handleSumoPodWebhook({ token: WEBHOOK_TOKEN }, webhookBody({ orderId: renewOrder, amount: 50_000 }));
      expect(renRes).toMatchObject({ accepted: true, outcome: 'activated' });
      if (renRes.accepted) await renRes.postActions();

      const afterRenew = await prisma.subscription.findUniqueOrThrow({ where: { id: subscription.id } });
      expect(afterRenew.currentPeriodEnd!.getTime()).toBeGreaterThan(beforeEnd.getTime());
      const renewInv = await prisma.invoice.findFirstOrThrow({ where: { paymentId: renewPay.id } });
      expect(renewInv).toMatchObject({ kind: 'HOSTING_RENEWAL', amountIdr: 50_000 });

      // On the last day of the renewed period, wallet auto-renew charges monthly price automatically.
      await prisma.wallet.create({ data: { tenantId: s.tenant.id, balanceIdr: 100_000 } });
      const nextPeriodEnd = afterRenew.currentPeriodEnd!;
      env.clock.advanceDays((nextPeriodEnd.getTime() - env.clock.now.getTime()) / 86_400_000 - 0.5);
      expect(await env.billing.autoRenew(subscription.id, env.clock.now)).toBe(true);
      const afterAuto = await prisma.subscription.findUniqueOrThrow({ where: { id: subscription.id } });
      expect(afterAuto.currentPeriodEnd!.getTime()).toBeGreaterThan(nextPeriodEnd.getTime());
      expect((await prisma.wallet.findUniqueOrThrow({ where: { tenantId: s.tenant.id } })).balanceIdr).toBe(50_000);
    });
  });

  it('refuses an instance that is already on a priced plan', async () => {
    await prisma.instance.update({ where: { id: freeInstanceId }, data: { planId: s.plan.id } });
    await expect(upgrade()).rejects.toMatchObject({ code: 'not_free' });
  });

  it('a second request ends the first; paying the old invoice later never changes the plan', async () => {
    const first = await upgrade();
    const second = await upgrade();
    expect(second.subscription.id).not.toBe(first.subscription.id);
    const old = await prisma.subscription.findUniqueOrThrow({ where: { id: first.subscription.id } });
    expect(old).toMatchObject({ status: 'ENDED', instanceId: null });

    const r = await pay(first.payment.id);
    expect(r).toMatchObject({ accepted: true, outcome: 'paid_after_end' });
    expect((await prisma.instance.findUniqueOrThrow({ where: { id: freeInstanceId } })).planId).not.toBe(s.plan.id);
  });

  it('an ended upgrade still linked to the instance does not block a new one', async () => {
    const first = await upgrade();
    await prisma.subscription.update({ where: { id: first.subscription.id }, data: { status: 'ENDED' } });
    const second = await upgrade();
    expect(second.subscription.instanceId).toBe(freeInstanceId);
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: first.subscription.id } })).instanceId).toBeNull();
  });

  it('going back to a plan already tried in the same visit makes a new invoice', async () => {
    const other = await prisma.plan.create({
      data: { slug: 'other', name: 'Other', cpuMillis: 500, memoryMb: 256, pids: 128, storageMb: 2048, monthlyPriceIdr: 30_000 },
    });
    const keyA = 'visit-1:a';
    await upgrade(keyA);
    await env.billing.upgrade({ tenantId: s.tenant.id, email: s.user.email, instanceId: freeInstanceId, planId: other.id, idempotencyKey: 'visit-1:b' });
    const again = await upgrade(keyA);
    expect(again.subscription).toMatchObject({ status: 'PENDING_PAYMENT', instanceId: freeInstanceId, planId: s.plan.id });
    expect(env.sumopod.invoices).toHaveLength(3);
  });

  it('the billing tick ends an upgrade left unpaid for 7 days and lets the instance be upgraded again', async () => {
    const { subscription } = await upgrade();
    await prisma.subscription.update({ where: { id: subscription.id }, data: { createdAt: env.clock.now } });
    const tick = new BillingTick({ prisma, billing: env.billing, commands: env.commands, mailer: env.mailer, logger: env.logger, now: () => env.clock.now });
    env.clock.advanceDays(8);
    expect((await tick.runOnce()).abandoned).toBe(1);
    expect(await prisma.subscription.findUniqueOrThrow({ where: { id: subscription.id } })).toMatchObject({ status: 'ENDED', instanceId: null });
    expect((await upgrade()).subscription.instanceId).toBe(freeInstanceId);
  });

  it('deleting the instance ends an unpaid upgrade', async () => {
    const { subscription } = await upgrade();
    await env.billing.endForInstance(s.tenant.id, freeInstanceId);
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: subscription.id } })).status).toBe('ENDED');
  });

  describe('a free trial', () => {
    const DAY = 86_400_000;
    const instance = () => prisma.instance.findUniqueOrThrow({ where: { id: freeInstanceId } });
    const trialTick = () => new TrialTick({
      prisma, commands: env.commands, billing: env.billing, mailerEnabled: true, retentionDays: 14, logger: env.logger, offer: async () => null,
    });
    /** The free instance gets a trial of 14 days from the clock's start. */
    const startTrial = () => prisma.instance.update({ where: { id: freeInstanceId }, data: { trialEndsAt: new Date(env.clock.now.getTime() + 14 * DAY) } });

    it('upgrade of an ended trial: after payment the instance is ACTIVE on the paid plan, trialEndsAt is null, the data volume is untouched', async () => {
      await startTrial();
      env.clock.advanceDays(15);
      await trialTick().runOnce(env.clock.now);
      expect((await instance()).status).toBe('STOPPED');

      const removed: unknown[] = [];
      const remove = env.runtime.remove.bind(env.runtime);
      env.runtime.remove = async (id) => { removed.push(id); return remove(id); };
      const { subscription, payment } = await upgrade();
      expect(subscription.instanceId).toBe(freeInstanceId);
      await pay(payment.id);

      const after = await instance();
      expect(after).toMatchObject({ status: 'ACTIVE', planId: s.plan.id, trialEndsAt: null });
      expect(await prisma.instance.count()).toBe(1);
      expect(removed).toEqual([]);
      expect(env.runtime.recreated.some((spec) => spec.instanceId === freeInstanceId)).toBe(true);
    });

    it('upgrade during the trial clears trialEndsAt and restarts the running instance', async () => {
      await startTrial();
      env.clock.advanceDays(3);
      const { payment } = await upgrade();
      await pay(payment.id);
      expect(await instance()).toMatchObject({ status: 'ACTIVE', planId: s.plan.id, trialEndsAt: null });
    });

    it('upgrade of a trial the customer stopped during the trial leaves it stopped', async () => {
      await startTrial();
      await env.commands.stop(s.tenant.id, freeInstanceId);
      const { payment } = await upgrade();
      await pay(payment.id);
      expect(await instance()).toMatchObject({ status: 'STOPPED', planId: s.plan.id, trialEndsAt: null });
    });

    it('the trial tick ignores an instance once it is on a paid plan', async () => {
      await startTrial();
      const { payment } = await upgrade();
      await pay(payment.id);
      // Even with a stale trial end, a paid instance is never stopped or deleted by the trial.
      await prisma.instance.update({ where: { id: freeInstanceId }, data: { trialEndsAt: new Date(env.clock.now.getTime() - DAY) } });
      env.clock.advanceDays(60);
      expect(await trialTick().runOnce(env.clock.now)).toEqual({ stopped: 0, deleted: 0, emails: 0 });
      expect((await instance()).status).toBe('ACTIVE');
    });

    it('the billing tick finishes an upgrade that was cut off after the plan changed', async () => {
      await startTrial();
      env.clock.advanceDays(15);
      await trialTick().runOnce(env.clock.now);
      const { subscription, payment } = await upgrade();
      await pay(payment.id);
      // As if the process died after the plan change but before the start: back to stopped with the trial end still set.
      await env.commands.stop(s.tenant.id, freeInstanceId);
      await prisma.instance.update({ where: { id: freeInstanceId }, data: { trialEndsAt: new Date(env.clock.now.getTime() - DAY) } });
      const tick = new BillingTick({ prisma, billing: env.billing, commands: env.commands, mailer: env.mailer, logger: env.logger, now: () => env.clock.now });
      expect((await tick.runOnce()).repaired).toBe(1);
      expect(await instance()).toMatchObject({ status: 'ACTIVE', planId: s.plan.id, trialEndsAt: null });
      expect((await prisma.subscription.findUniqueOrThrow({ where: { id: subscription.id } })).status).toBe('ACTIVE');
    });
  });

  it('upgrade of a free instance on a Singapore node is refused', async () => {
    const sg = await prisma.runtimeNode.create({ data: { name: 'jkt-2', region: 'sg-singapore' } });
    await prisma.instance.update({ where: { id: freeInstanceId }, data: { nodeId: sg.id } });
    const pinned = makeBilling(prisma, { paidNodeRegions: ['id-jakarta'] });
    const beforeSubs = await prisma.subscription.count();

    await expect(
      pinned.billing.upgrade({
        tenantId: s.tenant.id, email: s.user.email, instanceId: freeInstanceId, planId: s.plan.id, idempotencyKey: randomUUID(),
      }),
    ).rejects.toMatchObject({ status: 409, code: 'region_not_for_paid' });
    expect(await prisma.subscription.count()).toBe(beforeSubs);
  });
});
