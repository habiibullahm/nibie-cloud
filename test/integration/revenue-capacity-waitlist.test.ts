import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Config } from '../../src/config/env.js';
import { createPrisma } from '../../src/db/client.js';
import { buildServer } from '../../src/http/server.js';
import { AuditService } from '../../src/modules/admin/audit-service.js';
import { IdentityService } from '../../src/modules/auth/identity-service.js';
import { BillingService } from '../../src/modules/billing/billing-service.js';
import { InstanceCommands } from '../../src/modules/instances/instance-commands.js';
import { InstanceService } from '../../src/modules/instances/instance-service.js';
import { createTestAuth, testConfig, DASHBOARD_ORIGIN } from '../helpers/auth.js';
import { FakeMailer, FakeSumoPod, WEBHOOK_TOKEN, webhookBody } from '../helpers/billing-env.js';
import { resetDb } from '../helpers/db.js';
import { FakeRuntime } from '../helpers/fake-runtime.js';
import { admission } from '../helpers/admission.js';
import { seed, silentLogger, TEST_MASTER_KEY } from '../helpers/service-env.js';

const prisma = createPrisma(process.env.DATABASE_URL!);
const IMAGE = 'hermes-stub:0.2.0';
const BOSS = 'boss@nibie.app';
let auth: Awaited<ReturnType<typeof createTestAuth>>;
let s: Awaited<ReturnType<typeof seed>>;

function runtimeApp(capacity: number, cfg: Partial<Config> = {}) {
  const { fleet, placement } = admission(s.node.id, s.plan, capacity);
  const service = new InstanceService({
    placement, prisma, runtime: new FakeRuntime(), image: IMAGE, production: false, logger: silentLogger,
    masterKey: TEST_MASTER_KEY, diskQuota: 'off', egressPolicy: 'off', pollIntervalMs: 10, healthTimeoutMs: 2000,
  });
  const commands = new InstanceCommands({ service, queue: null, logger: silentLogger });
  const mailer = new FakeMailer();
  const gateway = new FakeSumoPod();
  const billing = new BillingService({
    prisma, placement, paymentClient: gateway, commands, mailer,
    sumopodAuth: { webhookToken: WEBHOOK_TOKEN }, dashboardOrigin: DASHBOARD_ORIGIN,
    maxInstancesPerTenant: 1, maxTotalInstances: null, logger: silentLogger, now: () => new Date(),
  });
  const app = buildServer({
    service, commands, billing, mailer, logger: silentLogger,
    config: testConfig(IMAGE, TEST_MASTER_KEY, { adminEmails: [BOSS], freeTrialDays: 14, freeRetentionDays: 14, ...cfg }),
    customer: { verify: auth.verify, identity: new IdentityService({ prisma }), prisma, fleet },
    admin: { verify: auth.verify, prisma, audit: new AuditService({ prisma }), placement },
  });
  return { app, service, commands, billing, gateway, mailer, fleet, placement };
}

const headers = async (email: string) => ({ authorization: `Bearer ${await auth.signToken({ sub: randomUUID(), email })}` });
const adminHeaders = async () => ({ authorization: `Bearer ${await auth.signToken({ email: BOSS, aal: 'aal2' })}` });

const createFree = (app: ReturnType<typeof runtimeApp>['app'], h: Record<string, string>, key = randomUUID()) =>
  app.inject({ method: 'POST', url: '/api/v1/instances', headers: { ...h, 'idempotency-key': key }, payload: { name: 'agent', planId: s.plan.id } });

async function paidPlan() {
  return prisma.plan.create({
    data: { slug: `paid-${randomUUID()}`, name: 'Paid', cpuMillis: s.plan.cpuMillis, memoryMb: s.plan.memoryMb, pids: s.plan.pids, storageMb: s.plan.storageMb, monthlyPriceIdr: 25_000 },
  });
}

async function me(a: ReturnType<typeof runtimeApp>['app'], email: string) {
  const res = await a.inject({ method: 'GET', url: '/api/v1/me', headers: await headers(email) });
  expect(res.statusCode).toBe(200);
  return res.json() as { tenantId: string; email: string };
}

async function waiting(email: string, createdAt = new Date('2026-12-01T00:00:00Z')) {
  return prisma.waitlistEntry.create({
    data: { email, name: email.split('@')[0]!, useCase: 'Asisten pribadi', status: 'WAITING', createdAt, confirmedAt: createdAt },
  });
}

describe('revenue-first capacity and manual waitlist', () => {
  beforeAll(async () => { auth = await createTestAuth(); });
  beforeEach(async () => { await resetDb(prisma); s = await seed(prisma); });
  afterAll(() => prisma.$disconnect());

  it('serializes the last trial slot, preserves replay and still offers paid plans', async () => {
    const paid = await paidPlan();
    const { app } = runtimeApp(8, { maxActiveFreeTrials: 1, maxTotalInstances: 8, reservedPaidSlots: 7 });
    const quote = async () => (await app.inject({ method: 'GET', url: '/api/v1/public/beta-slots' })).json().remaining;
    expect(await quote()).toBe(1);
    const callers = await Promise.all(['a@example.test', 'b@example.test'].map(headers));
    const keys = [randomUUID(), randomUUID()];
    const create = (i: number) => createFree(app, callers[i]!, keys[i]!);
    const results = await Promise.all([create(0), create(1)]);
    expect(results.map(r => r.statusCode).sort()).toEqual([202, 409]);
    const winner = results.findIndex(r => r.statusCode === 202);
    expect((await create(winner)).statusCode).toBe(202);
    expect(await quote()).toBe(0);
    const plans = (await app.inject({ method: 'GET', url: '/api/v1/plans', headers: callers[1 - winner] })).json().plans;
    expect(plans).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: paid.id, available: true }),
      expect.objectContaining({ id: s.plan.id, available: false }),
    ]));
    await app.close();
  });

  it('holds the last free slot for the invited account', async () => {
    const { app } = runtimeApp(8, { maxActiveFreeTrials: 1 });
    const entry = await waiting('invite@example.test');
    const invite = await app.inject({ method: 'POST', url: `/api/v1/admin/waitlist/${entry.id}/invite`,
      headers: await adminHeaders(), payload: { reason: 'last trial slot' } });
    expect(invite.statusCode).toBe(200);
    expect((await createFree(app, await headers('other@example.test'))).statusCode).toBe(409);
    expect((await createFree(app, await headers(entry.email))).statusCode).toBe(202);
    await app.close();
  });

  it('requires manual admin approval, rejects duplicate/unconfirmed invites, and tracks conversion', async () => {
    const env = runtimeApp(2);
    const a = env.app;
    const p1 = await waiting('p1@example.test');
    const p2 = await waiting('p2@example.test', new Date('2026-12-01T00:01:00Z'));
    const unconfirmed = await prisma.waitlistEntry.create({
      data: { email: 'raw@example.test', name: 'Raw', useCase: 'x', status: 'UNCONFIRMED' },
    });
    const admin = await adminHeaders();

    const status = await a.inject({ method: 'GET', url: '/api/v1/admin/waitlist', headers: admin });
    expect(status.statusCode).toBe(200);
    expect(status.json().counts).toEqual({ unconfirmed: 1, waiting: 2, invited: 0, lapsed: 0, registered: 0 });
    expect(status.json().freeHeadroom).toBe(2);

    // Manual invitation claims one slot and sends one email; a duplicate click changes nothing.
    const first = await a.inject({ method: 'POST', url: `/api/v1/admin/waitlist/${p1.id}/invite`, headers: admin, payload: { reason: 'slot available' } });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({ emailSent: true, entry: { id: p1.id, status: 'INVITED' } });
    expect(env.mailer.sent.map((m) => m.to)).toEqual(['p1@example.test']);
    expect((await prisma.waitlistEntry.findUniqueOrThrow({ where: { id: p1.id } }))).toMatchObject({ status: 'INVITED', reservedNodeId: s.node.id });
    const again = await a.inject({ method: 'POST', url: `/api/v1/admin/waitlist/${p1.id}/invite`, headers: admin, payload: { reason: 'retry' } });
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('waitlist_already_invited');
    expect(env.mailer.sent).toHaveLength(1);
    const raw = await a.inject({ method: 'POST', url: `/api/v1/admin/waitlist/${unconfirmed.id}/invite`, headers: admin, payload: { reason: 'slot available' } });
    expect(raw.statusCode).toBe(409);
    expect(raw.json().error.code).toBe('waitlist_not_confirmed');
    expect((await prisma.auditLog.count({ where: { action: 'POST /waitlist/:entryId/invite', targetId: p1.id } }))).toBe(1);

    // While someone is still waiting for manual approval, the public free quote stays zero.
    expect((await a.inject({ method: 'GET', url: '/api/v1/public/beta-slots' })).json()).toEqual({ total: 0, remaining: 0 });
    await a.inject({ method: 'POST', url: `/api/v1/admin/waitlist/${p2.id}/invite`, headers: admin, payload: { reason: 'second slot' } });
    expect(await prisma.waitlistEntry.count({ where: { status: 'WAITING' } })).toBe(0);

    // The invited person can claim their reservation; conversion is tracked atomically.
    const p1Headers = await headers('P1@Example.test');
    const created = await createFree(a, p1Headers);
    expect(created.statusCode).toBe(202);
    const row = await prisma.waitlistEntry.findUniqueOrThrow({ where: { id: p1.id } });
    expect(row.status).toBe('REGISTERED');
    expect(row.registeredAt).not.toBeNull();
    expect(row.reservedNodeId).toBeNull();
    const after = await a.inject({ method: 'GET', url: '/api/v1/admin/waitlist', headers: admin });
    expect(after.json().counts.registered).toBe(1);

    // Existing user can still read their instance after the queue/invites.
    const list = await a.inject({ method: 'GET', url: '/api/v1/instances', headers: p1Headers });
    expect(list.statusCode).toBe(200);
    expect(list.json().instances).toHaveLength(1);
  });

  it('keeps paid checkout independent, protects its reservation, and validates capacity before taking payment', async () => {
    const paid = await paidPlan();
    const env = runtimeApp(2);
    const a = env.app;

    const existingHeaders = await headers('existing@example.test');
    const existing = await createFree(a, existingHeaders);
    expect(existing.statusCode).toBe(202);
    const existingId = existing.json().instance.id as string;

    // Queue exists: free signup and waitlist invitations are blocked by the queue/capacity rules, but paid stays open.
    await waiting('waiting@example.test');
    const stranger = await headers('stranger@example.test');
    expect((await createFree(a, stranger)).statusCode).toBe(409);
    const plans = (await a.inject({ method: 'GET', url: '/api/v1/plans', headers: stranger })).json().plans as Array<{ slug: string; available: boolean }>;
    expect(Object.fromEntries(plans.map((p) => [p.slug, p.available]))).toEqual({ [s.plan.slug]: false, [paid.slug]: true });

    // A paid checkout reserves the second slot before any payment.
    const buyer = await me(a, 'buyer@example.test');
    const sale = await env.billing.checkout({ tenantId: buyer.tenantId, email: buyer.email, name: 'buyer-agent', planId: paid.id, idempotencyKey: randomUUID() });
    expect(env.gateway.invoices).toHaveLength(1);
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: sale.subscription.id } })).reservedNodeId).toBe(s.node.id);

    // The paid reservation protects capacity from a manual free invite.
    const admin = await adminHeaders();
    const entry = await prisma.waitlistEntry.findUniqueOrThrow({ where: { email: 'waiting@example.test' } });
    const invite = await a.inject({ method: 'POST', url: `/api/v1/admin/waitlist/${entry.id}/invite`, headers: admin, payload: { reason: 'try free' } });
    expect(invite.statusCode).toBe(409);
    expect(invite.json().error.code).toBe('capacity_full');

    // Paying activates the reserved instance; then the node is full and another checkout fails before an invoice exists.
    const { merchantOrderId } = await prisma.payment.findUniqueOrThrow({ where: { id: sale.payment.id } });
    const hook = await env.billing.handleSumoPodWebhook({ token: WEBHOOK_TOKEN }, webhookBody({ orderId: merchantOrderId, amount: 25_000 }));
    expect(hook.accepted).toBe(true);
    if (hook.accepted) await hook.postActions();
    const paidSub = await prisma.subscription.findUniqueOrThrow({ where: { id: sale.subscription.id } });
    expect(paidSub.instanceId).toBeTruthy();
    expect(await prisma.instance.count({ where: { status: { not: 'DELETED' } } })).toBe(2);
    const third = await me(a, 'third@example.test');
    const invoicesBefore = env.gateway.invoices.length;
    await expect(env.billing.checkout({ tenantId: third.tenantId, email: third.email, name: 'third-agent', planId: paid.id, idempotencyKey: randomUUID() }))
      .rejects.toMatchObject({ code: 'capacity_full' });
    expect(env.gateway.invoices).toHaveLength(invoicesBefore);

    // Existing customer access is unaffected by the full node and queue.
    expect((await a.inject({ method: 'GET', url: `/api/v1/instances/${existingId}`, headers: existingHeaders })).statusCode).toBe(200);
    expect((await a.inject({ method: 'GET', url: `/api/v1/instances/${existingId}/status`, headers: existingHeaders })).statusCode).toBe(200);
  });

  it('serializes concurrent free provisioning and paid checkout so the last slot is never double-booked', async () => {
    const paid = await paidPlan();
    const env = runtimeApp(1);
    const t1 = await me(env.app, 'free@example.test');
    const t2 = await me(env.app, 'paid@example.test');
    const [freeResult, paidResult] = await Promise.allSettled([
      env.commands.provision({ tenantId: t1.tenantId, name: 'free-agent', planId: s.plan.id, idempotencyKey: randomUUID() }),
      env.billing.checkout({ tenantId: t2.tenantId, email: t2.email, name: 'paid-agent', planId: paid.id, idempotencyKey: randomUUID() }),
    ]);
    const winners = [freeResult, paidResult].filter((r) => r.status === 'fulfilled');
    const losers = [freeResult, paidResult].filter((r) => r.status === 'rejected');
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);
    expect((losers[0] as PromiseRejectedResult).reason).toMatchObject({ code: 'capacity_full' });
    expect(await prisma.instance.count()).toBe(freeResult.status === 'fulfilled' ? 1 : 0);
    expect(await prisma.subscription.count({ where: { status: 'PENDING_PAYMENT' } })).toBe(paidResult.status === 'fulfilled' ? 1 : 0);
  });
});
