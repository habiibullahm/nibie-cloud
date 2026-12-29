import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrisma } from '../../src/db/client.js';
import { buildServer } from '../../src/http/server.js';
import { IdentityService } from '../../src/modules/auth/identity-service.js';
import { BillingService } from '../../src/modules/billing/billing-service.js';
import { createTestAuth, testConfig } from '../helpers/auth.js';
import { makeBilling, seedBilling } from '../helpers/billing-env.js';
import { resetDb } from '../helpers/db.js';
import { TEST_MASTER_KEY } from '../helpers/service-env.js';

const prisma = createPrisma(process.env.DATABASE_URL!);
let auth: Awaited<ReturnType<typeof createTestAuth>>;

function setup(opts: { simulator: boolean }) {
  const config = testConfig('hermes-stub:0.2.0', TEST_MASTER_KEY, {
    localPreviewBilling: true,
    localPaymentSimulator: opts.simulator,
    paidCheckoutOpen: false,
    maxInstancesPerTenant: 1,
    dashboardOrigin: 'http://127.0.0.1:3100',
  });
  const env = makeBilling(prisma);
  const paymentClient = {
    async createInvoice(input: { merchantOrderId: string }) {
      return {
        reference: `LOCAL-${input.merchantOrderId}`,
        paymentUrl: `http://127.0.0.1:3000/api/v1/local-payments/${encodeURIComponent(input.merchantOrderId)}`,
      };
    },
  };
  const billing = new BillingService({
    prisma, paymentClient,
    sumopodAuth: opts.simulator ? { webhookToken: config.adminToken } : null,
    commands: env.commands, mailer: env.mailer, dashboardOrigin: config.dashboardOrigin!,
    maxInstancesPerTenant: 1, maxTotalInstances: null, logger: env.logger,
  });
  const app = buildServer({
    service: env.service, commands: env.commands, logger: env.logger, config,
    customer: { verify: auth.verify, identity: new IdentityService({ prisma }), prisma },
    billing,
  });
  return { app, billing };
}

describe('local payment simulator', () => {
  beforeAll(async () => { auth = await createTestAuth(); });
  beforeEach(async () => { await resetDb(prisma); });
  afterAll(() => prisma.$disconnect());

  it('opens paid plans and completes checkout through the loopback simulator', async () => {
    const seeded = await seedBilling(prisma);
    const { app } = setup({ simulator: true });
    const headers = { authorization: `Bearer ${await auth.signToken({ sub: seeded.user.id, email: seeded.user.email })}` };

    const plans = await app.inject({ method: 'GET', url: '/api/v1/plans', headers });
    expect(plans.statusCode).toBe(200);
    expect((plans.json().plans as Array<{ available: boolean }>).some((plan) => plan.available)).toBe(true);

    const checkout = await app.inject({
      method: 'POST', url: '/api/v1/subscriptions/checkout',
      headers: { ...headers, 'idempotency-key': 'sim-checkout-1' },
      payload: { name: 'agent', planId: seeded.plan.id },
    });
    expect(checkout.statusCode, checkout.body).toBe(201);
    const payment = checkout.json().payment as { id: string; paymentUrl: string };
    expect(payment.paymentUrl).toMatch(/^http:\/\/127\.0\.0\.1:3000\/api\/v1\/local-payments\//);
    const orderId = (await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).merchantOrderId;

    const page = await app.inject({ method: 'GET', url: `/api/v1/local-payments/${orderId}` });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Bayar simulasi');

    // A browser submits the form with this content type and an empty body.
    const paid = await app.inject({
      method: 'POST', url: `/api/v1/local-payments/${orderId}/pay`,
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    });
    expect(paid.statusCode, paid.body).toBe(303);
    expect(paid.headers.location).toMatch(/\/dashboard\/instances\/[0-9a-f-]+\/billing\?payment=/);
    const paymentRow = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(paymentRow.status).toBe('PAID');
    const subscription = await prisma.subscription.findFirstOrThrow({ where: { tenantId: seeded.tenant.id } });
    expect(subscription).toMatchObject({ status: 'ACTIVE' });
    expect(subscription.instanceId).not.toBeNull();
    expect((await prisma.instance.findUniqueOrThrow({ where: { id: subscription.instanceId! } })).status).toBe('ACTIVE');
    await app.close();
  });

  it('keeps paid plans closed when the simulator is off', async () => {
    const seeded = await seedBilling(prisma);
    const { app } = setup({ simulator: false });
    const headers = { authorization: `Bearer ${await auth.signToken({ sub: seeded.user.id, email: seeded.user.email })}` };
    const plans = await app.inject({ method: 'GET', url: '/api/v1/plans', headers });
    expect(plans.statusCode).toBe(200);
    expect((plans.json().plans as Array<{ available: boolean }>).some((plan) => plan.available)).toBe(false);
    expect((await app.inject({ method: 'GET', url: '/api/v1/local-payments/unknown' })).statusCode).toBe(404);
    await app.close();
  });
});
