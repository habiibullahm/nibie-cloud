import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrisma } from '../../src/db/client.js';
import { firstMonthEligible } from '../../src/modules/billing/first-month.js';
import { resetDb } from '../helpers/db.js';
import { seedBilling } from '../helpers/billing-env.js';

// Eligibility reads Payment rows only; Postgres is the only dependency.
const prisma = createPrisma(process.env.DATABASE_URL!);
const NOW = new Date('2026-12-05T00:00:00.000Z');
const HOUR = 3_600_000;
let s: Awaited<ReturnType<typeof seedBilling>>;

async function payment(o: { tenantId?: string; purpose?: 'NEW' | 'RENEWAL' | 'PLAN_CHANGE'; status?: 'PENDING' | 'PAID' | 'EXPIRED' | 'FAILED'; firstMonth?: boolean; expiresAt?: Date; subStatus?: 'PENDING_PAYMENT' | 'ENDED' }) {
  const sub = await prisma.subscription.create({
    data: { tenantId: o.tenantId ?? s.tenant.id, planId: s.plan.id, intendedName: 'agent', idempotencyKey: randomUUID(), status: o.subStatus ?? 'PENDING_PAYMENT' },
  });
  return prisma.payment.create({
    data: {
      subscriptionId: sub.id, merchantOrderId: `nc-${randomUUID()}`, amountIdr: 10_000,
      purpose: o.purpose ?? 'NEW', status: o.status ?? 'PENDING', firstMonth: o.firstMonth ?? false,
      expiresAt: o.expiresAt ?? new Date(NOW.getTime() + HOUR),
    },
  });
}

const eligible = (tenantId = s.tenant.id) => prisma.$transaction((tx) => firstMonthEligible(tx, tenantId, NOW));

describe('firstMonthEligible', () => {
  beforeEach(async () => {
    await resetDb(prisma);
    s = await seedBilling(prisma);
  });
  afterAll(async () => { await prisma.$disconnect(); });

  it('is true for a tenant with no payments', async () => {
    expect(await eligible()).toBe(true);
  });

  it('is false after a PAID NEW payment', async () => {
    await payment({ status: 'PAID' });
    expect(await eligible()).toBe(false);
  });

  it('is false after only a PAID RENEWAL payment', async () => {
    await payment({ purpose: 'RENEWAL', status: 'PAID' });
    expect(await eligible()).toBe(false);
  });

  it('ignores payments of other tenants', async () => {
    await payment({ tenantId: s.other.id, status: 'PAID' });
    expect(await eligible()).toBe(true);
  });

  it('is false while an unexpired promo payment is open', async () => {
    await payment({ firstMonth: true });
    expect(await eligible()).toBe(false);
  });

  it('is true again after the open promo payment expired', async () => {
    await payment({ firstMonth: true, status: 'EXPIRED' });
    expect(await eligible()).toBe(true);
    await payment({ firstMonth: true, expiresAt: new Date(NOW.getTime() - HOUR) });
    expect(await eligible()).toBe(true);
  });

  it('ignores an open promo invoice of an upgrade that was replaced (its subscription ENDED)', async () => {
    await payment({ firstMonth: true, subStatus: 'ENDED' });
    expect(await eligible()).toBe(true);
  });

  it('still counts a PAID payment on an ENDED subscription (a returning customer)', async () => {
    await payment({ status: 'PAID', subStatus: 'ENDED' });
    expect(await eligible()).toBe(false);
  });

  it('is not affected by an open normal-price payment or a failed promo payment', async () => {
    await payment({});
    await payment({ firstMonth: true, status: 'FAILED' });
    expect(await eligible()).toBe(true);
  });

  it('is not changed by a wallet top-up', async () => {
    await prisma.walletTopup.create({
      data: { tenantId: s.tenant.id, merchantOrderId: `wt-${randomUUID()}`, amountIdr: 50_000, status: 'PAID', idempotencyKey: randomUUID(), expiresAt: new Date(NOW.getTime() + HOUR), paidAt: NOW },
    });
    expect(await eligible()).toBe(true);
  });
});
