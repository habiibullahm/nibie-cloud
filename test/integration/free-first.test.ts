import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Plan } from '@prisma/client';
import type { Config } from '../../src/config/env.js';
import { createPrisma } from '../../src/db/client.js';
import { buildServer } from '../../src/http/server.js';
import { AuditService } from '../../src/modules/admin/audit-service.js';
import { IdentityService } from '../../src/modules/auth/identity-service.js';
import { BillingService } from '../../src/modules/billing/billing-service.js';
import { InstanceCommands } from '../../src/modules/instances/instance-commands.js';
import { InstanceService } from '../../src/modules/instances/instance-service.js';
import { createTestAuth, DASHBOARD_ORIGIN, testConfig } from '../helpers/auth.js';
import { FakeMailer, FakeSumoPod, WEBHOOK_TOKEN, webhookBody } from '../helpers/billing-env.js';
import { resetDb } from '../helpers/db.js';
import { FakeRuntime } from '../helpers/fake-runtime.js';
import { admission } from '../helpers/admission.js';
import { seed, silentLogger, TEST_MASTER_KEY, waitFor } from '../helpers/service-env.js';
import { recordEvent } from '../../src/modules/instances/instance-repo.js';

const prisma = createPrisma(process.env.DATABASE_URL!);
const IMAGE = 'hermes-stub:0.2.0';
const BOSS = 'boss@nibie.app';
let auth: Awaited<ReturnType<typeof createTestAuth>>;
let s: Awaited<ReturnType<typeof seed>>;
let plans: { hosting: Plan; hostingKredit: Plan; pro: Plan; proKredit: Plan };

function runtimeApp(opts: { hideProPlans?: boolean; capacity?: number; cfg?: Partial<Config> } = {}) {
  const { fleet, placement } = admission(s.node.id, s.plan, opts.capacity ?? 2);
  const service = new InstanceService({
    placement, prisma, runtime: new FakeRuntime(), image: IMAGE, production: false, logger: silentLogger,
    masterKey: TEST_MASTER_KEY, diskQuota: 'off', egressPolicy: 'off', pollIntervalMs: 10, healthTimeoutMs: 2000,
  });
  const commands = new InstanceCommands({ service, queue: null, logger: silentLogger });
  const mailer = new FakeMailer();
  const gateway = new FakeSumoPod();
  const hideProPlans = opts.hideProPlans === true;
  const billing = new BillingService({
    prisma, placement, paymentClient: gateway, commands, mailer,
    sumopodAuth: { webhookToken: WEBHOOK_TOKEN }, dashboardOrigin: DASHBOARD_ORIGIN,
    maxInstancesPerTenant: 1, maxTotalInstances: null, logger: silentLogger, now: () => new Date(), hideProPlans,
  });
  const app = buildServer({
    service, commands, billing, mailer, logger: silentLogger,
    config: testConfig(IMAGE, TEST_MASTER_KEY, {
      adminEmails: [BOSS], freeTrialDays: 14, freeRetentionDays: 14, hideProPlans, ...opts.cfg,
    }),
    customer: { verify: auth.verify, identity: new IdentityService({ prisma }), prisma, fleet },
    admin: { verify: auth.verify, prisma, audit: new AuditService({ prisma }), placement },
  });
  return { app, service, commands, billing, gateway, mailer, fleet, placement };
}

async function headers(email: string) {
  return { authorization: `Bearer ${await auth.signToken({ sub: randomUUID(), email })}` };
}

const post = (
  a: ReturnType<typeof runtimeApp>['app'],
  url: string,
  headers: Record<string, string>,
  payload: object,
  key = randomUUID(),
) => a.inject({ method: 'POST', url, headers: { ...headers, 'idempotency-key': key }, payload });

async function createPlans() {
  const specs = { cpuMillis: s.plan.cpuMillis, memoryMb: s.plan.memoryMb, pids: s.plan.pids, storageMb: s.plan.storageMb };
  const hosting = await prisma.plan.create({
    data: { ...specs, slug: 'hosting', name: 'Hosting', monthlyPriceIdr: 25_000, firstMonthPriceIdr: 10_000 },
  });
  const hostingKredit = await prisma.plan.create({
    data: { ...specs, slug: 'hosting-kredit', name: 'Hosting + Kredit AI', monthlyPriceIdr: 50_000, includedCreditNano: 1_500_000_000n },
  });
  const pro = await prisma.plan.create({
    data: { ...specs, slug: 'pro', name: 'Pro', monthlyPriceIdr: 49_000 },
  });
  const proKredit = await prisma.plan.create({
    data: { ...specs, slug: 'pro-kredit', name: 'Pro + Kredit AI', monthlyPriceIdr: 79_000, includedCreditNano: 2_000_000_000n },
  });
  return { hosting, hostingKredit, pro, proKredit };
}

describe('Free-first acquisition and Pro purchase gate', () => {
  beforeAll(async () => { auth = await createTestAuth(); });
  beforeEach(async () => {
    await resetDb(prisma);
    s = await seed(prisma);
    plans = await createPlans();
  });
  afterAll(() => prisma.$disconnect());

  it('hides Pro plans, refuses direct purchase bypasses, keeps Free provisioning, and reopens on rollback', async () => {
    const env = runtimeApp({ hideProPlans: true, capacity: 2 });
    const a = env.app;
    try {
      const h = await headers('new@example.test');
      const listed = await a.inject({ method: 'GET', url: '/api/v1/plans', headers: h });
      expect(listed.statusCode).toBe(200);
      const slugs = listed.json().plans.map((p: { slug: string }) => p.slug);
      expect(slugs).toEqual(['hosting', 'hosting-kredit', 'test-small']);
      expect(slugs).not.toContain('pro');
      expect(slugs).not.toContain('pro-kredit');
      expect(listed.json().plans.find((p: { slug: string }) => p.slug === 'test-small')).toMatchObject({
        available: true, availability: 'available',
      });

      for (const plan of [plans.pro, plans.proKredit]) {
        const refused = await post(a, '/api/v1/subscriptions/checkout', h, { name: 'agent', planId: plan.id });
        expect(refused.statusCode).toBe(409);
        expect(refused.json().error.code).toBe('plan_not_for_sale');
      }
      expect(env.gateway.invoices).toHaveLength(0);
      expect(await prisma.subscription.count()).toBe(0);

      // Free provisioning still works through the existing capacity-aware path.
      const created = await post(a, '/api/v1/instances', h, { name: 'free-agent', planId: s.plan.id });
      expect(created.statusCode).toBe(202);
      const freeId = created.json().instance.id as string;
      await waitFor(async () => (await prisma.instance.findUnique({ where: { id: freeId }, select: { status: true } }))?.status === 'ACTIVE');

      const upgraded = await post(a, '/api/v1/subscriptions/upgrade', h, { instanceId: freeId, planId: plans.pro.id });
      expect(upgraded.statusCode).toBe(409);
      expect(upgraded.json().error.code).toBe('plan_not_for_sale');

      // An existing paid Hosting customer also cannot switch onto a hidden Pro plan.
      const hPaid = await headers('paid@example.test');
      const me = await a.inject({ method: 'GET', url: '/api/v1/me', headers: hPaid });
      const tenantId = me.json().tenantId as string;
      const inst = await prisma.instance.create({
        data: { tenantId, planId: plans.hosting.id, nodeId: s.node.id, name: 'paid-agent', idempotencyKey: randomUUID(), image: IMAGE, status: 'ACTIVE' },
      });
      const sub = await prisma.subscription.create({
        data: {
          tenantId, planId: plans.hosting.id, instanceId: inst.id, intendedName: 'paid-agent',
          idempotencyKey: randomUUID(), status: 'ACTIVE', currentPeriodEnd: new Date(Date.now() + 15 * 86_400_000),
        },
      });
      const changed = await post(a, `/api/v1/subscriptions/${sub.id}/change-plan`, hPaid, { planId: plans.pro.id });
      expect(changed.statusCode).toBe(409);
      expect(changed.json().error.code).toBe('plan_not_for_sale');
      expect(await prisma.subscription.count()).toBe(1);
      expect(await prisma.payment.count()).toBe(0);

      // The existing paid tenant keeps its own current plan visible, while Pro stays absent for new choices.
      const own = await a.inject({ method: 'GET', url: `/api/v1/plans?instanceId=${inst.id}`, headers: hPaid });
      expect(own.json().plans.map((p: { slug: string }) => p.slug)).toEqual(['hosting', 'hosting-kredit', 'test-small']);

      // Rollback: HIDE_PRO_PLANS=false restores listing and purchase.
      const open = runtimeApp({ hideProPlans: false, capacity: 3 });
      try {
        const h2 = await headers('rollback@example.test');
        const reopened = await open.app.inject({ method: 'GET', url: '/api/v1/plans', headers: h2 });
        expect(reopened.json().plans.map((p: { slug: string }) => p.slug)).toEqual(
          expect.arrayContaining(['pro', 'pro-kredit']),
        );
        const bought = await post(open.app, '/api/v1/subscriptions/checkout', h2, { name: 'pro-agent', planId: plans.pro.id });
        expect(bought.statusCode).toBe(201);
      } finally {
        await open.app.close();
      }
    } finally {
      await a.close();
    }
  });

  it('preserves an existing Pro subscription, renewal invoice, and payment callback while Pro is hidden', async () => {
    const env = runtimeApp({ hideProPlans: true, capacity: 2 });
    try {
      const h = await headers('pro@example.test');
      const me = await env.app.inject({ method: 'GET', url: '/api/v1/me', headers: h });
      const tenantId = me.json().tenantId as string;
      const inst = await prisma.instance.create({
        data: { tenantId, planId: plans.pro.id, nodeId: s.node.id, name: 'pro-agent', idempotencyKey: randomUUID(), image: IMAGE, status: 'ACTIVE' },
      });
      const sub = await prisma.subscription.create({
        data: {
          tenantId, planId: plans.pro.id, instanceId: inst.id, intendedName: 'pro-agent',
          idempotencyKey: randomUUID(), status: 'ACTIVE', currentPeriodEnd: new Date(Date.now() + 10 * 86_400_000),
        },
      });

      // The owner still gets the current plan's price/credit fields for billing display, but not as a purchasable option.
      const ownPlans = await env.app.inject({ method: 'GET', url: `/api/v1/plans?instanceId=${inst.id}`, headers: h });
      expect(ownPlans.json().plans.find((p: { id: string }) => p.id === plans.pro.id)).toMatchObject({
        slug: 'pro', available: false, availability: 'sold_out',
      });

      const renewed = await post(env.app, `/api/v1/subscriptions/${sub.id}/renew`, h, {});
      expect(renewed.statusCode).toBe(201);
      const payment = renewed.json().payment as { id: string; purpose: string; status: string; amountIdr: number };
      expect(payment).toMatchObject({ purpose: 'RENEWAL', status: 'PENDING', amountIdr: 49_000 });

      const { merchantOrderId } = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
      const hook = await env.billing.handleSumoPodWebhook(
        { token: WEBHOOK_TOKEN },
        webhookBody({ orderId: merchantOrderId, amount: 49_000 }),
      );
      expect(hook.accepted).toBe(true);
      if (hook.accepted) await hook.postActions();
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('PAID');
      expect((await env.app.inject({ method: 'GET', url: `/api/v1/instances/${inst.id}`, headers: h })).statusCode).toBe(200);
    } finally {
      await env.app.close();
    }
  });

  it('keeps capacity-aware free admission and the existing waitlist flow when Pro is hidden', async () => {
    const env = runtimeApp({ hideProPlans: true, capacity: 1 });
    try {
      const first = await headers('first@example.test');
      const created = await post(env.app, '/api/v1/instances', first, { name: 'free-one', planId: s.plan.id });
      expect(created.statusCode).toBe(202);
      const freeId = created.json().instance.id as string;
      await waitFor(async () => (await prisma.instance.findUnique({ where: { id: freeId }, select: { status: true } }))?.status === 'ACTIVE');

      const slots = await env.app.inject({ method: 'GET', url: '/api/v1/public/beta-slots' });
      expect(slots.statusCode).toBe(200);
      expect(slots.json()).toEqual({ total: 0, remaining: 0 });

      // The account that has the instance hears that, not "server full", although the server is full too.
      const own = await env.app.inject({ method: 'GET', url: '/api/v1/plans', headers: first });
      const ownPlans = own.json().plans as { slug: string; available: boolean; availability: string }[];
      expect(ownPlans.length).toBeGreaterThan(1);
      for (const p of ownPlans) expect(p).toMatchObject({ available: false, availability: 'account_limit' });
      // Its upgrade page is judged on stock and room only.
      const upgrade = await env.app.inject({ method: 'GET', url: `/api/v1/plans?instanceId=${freeId}`, headers: first });
      expect(upgrade.json().plans.map((p: { availability: string }) => p.availability)).not.toContain('account_limit');

      const second = await headers('second@example.test');
      const listed = await env.app.inject({ method: 'GET', url: '/api/v1/plans', headers: second });
      expect(listed.json().plans.find((p: { slug: string }) => p.slug === 'test-small')).toMatchObject({
        available: false, availability: 'infrastructure_full',
      });
      const blocked = await post(env.app, '/api/v1/instances', second, { name: 'free-two', planId: s.plan.id });
      expect(blocked.statusCode).toBe(409);
      expect(blocked.json().error.code).toBe('capacity_full');

      const joined = await env.app.inject({
        method: 'POST', url: '/api/v1/public/waitlist',
        headers: { 'x-forwarded-for': '203.0.113.10' },
        payload: { name: 'Second User', email: 'waiting@example.test', useCase: 'Asisten pribadi' },
      });
      expect(joined.statusCode).toBe(200);
      expect(joined.json()).toEqual({ ok: true });
      expect(env.mailer.sent).toHaveLength(1);
      const html = env.mailer.sent[0]!.html ?? env.mailer.sent[0]!.text;
      const token = /#t=([A-Za-z0-9_-]{43})/.exec(html)?.[1];
      expect(token).toBeTruthy();
      const confirmed = await env.app.inject({
        method: 'POST', url: '/api/v1/public/waitlist/confirm',
        headers: { 'x-forwarded-for': '203.0.113.10' },
        payload: { token },
      });
      expect(confirmed.statusCode).toBe(200);
      expect((await prisma.waitlistEntry.findUniqueOrThrow({ where: { email: 'waiting@example.test' } })).status).toBe('WAITING');
      expect((await env.app.inject({ method: 'GET', url: '/api/v1/public/beta-slots' })).json()).toEqual({ total: 0, remaining: 0 });

      // A duplicate join is idempotent (email unique), and repeated active events still count one instance/tenant.
      const joinedAgain = await env.app.inject({
        method: 'POST', url: '/api/v1/public/waitlist',
        headers: { 'x-forwarded-for': '203.0.113.10' },
        payload: { name: 'Second User', email: 'waiting@example.test', useCase: 'Asisten pribadi' },
      });
      expect(joinedAgain.statusCode).toBe(200);
      expect(env.mailer.sent).toHaveLength(1);
      await recordEvent(prisma, freeId, 'instance.active', 'Health check passed again');

      // Existing admin overview reuses recorded rows for the funnel and reports the switch.
      const admin = { authorization: `Bearer ${await auth.signToken({ email: BOSS, aal: 'aal2' })}` };
      const overview = await env.app.inject({ method: 'GET', url: '/api/v1/admin/overview', headers: admin });
      expect(overview.statusCode).toBe(200);
      expect(overview.json().counts).toMatchObject({
        registrations: 2,
        waitlistJoins: 1,
        waitlistConfirmed: 1,
        provisionedInstances: 1,
        activatedUsers: 1,
      });
      const system = await env.app.inject({ method: 'GET', url: '/api/v1/admin/system', headers: admin });
      expect(system.json().settings.billing.hideProPlans).toBe(true);
    } finally {
      await env.app.close();
    }
  });
});
