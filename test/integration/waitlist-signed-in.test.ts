import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Config } from '../../src/config/env.js';
import { createPrisma } from '../../src/db/client.js';
import { buildServer } from '../../src/http/server.js';
import { AuditService } from '../../src/modules/admin/audit-service.js';
import { IdentityService } from '../../src/modules/auth/identity-service.js';
import { InstanceService } from '../../src/modules/instances/instance-service.js';
import { createTestAuth, testConfig } from '../helpers/auth.js';
import { admission } from '../helpers/admission.js';
import { FakeMailer } from '../helpers/billing-env.js';
import { resetDb } from '../helpers/db.js';
import { FakeRuntime } from '../helpers/fake-runtime.js';
import { TEST_MASTER_KEY, seed, silentLogger } from '../helpers/service-env.js';

// Needs Postgres only: the runtime and the mailer are fakes.
const prisma = createPrisma(process.env.DATABASE_URL!);
const IMAGE = 'hermes-stub:0.2.0';
const BOSS = 'boss@nibie.app';
const PAST = new Date('2026-11-01T00:00:00.000Z');
let auth: Awaited<ReturnType<typeof createTestAuth>>;
let s: Awaited<ReturnType<typeof seed>>;
let mailer: FakeMailer;

function app(o: { slots?: number; mail?: boolean; cfg?: Partial<Config> } = {}) {
  const { fleet, placement } = admission(s.node.id, s.plan, o.slots ?? 1);
  const service = new InstanceService({
    placement, prisma, runtime: new FakeRuntime(), image: IMAGE, production: false, logger: silentLogger,
    masterKey: TEST_MASTER_KEY, diskQuota: 'off', egressPolicy: 'off', pollIntervalMs: 10, healthTimeoutMs: 2000,
  });
  return buildServer({
    service, logger: silentLogger,
    config: testConfig(IMAGE, TEST_MASTER_KEY, { adminEmails: [BOSS], freeTrialDays: 14, ...o.cfg }),
    customer: { verify: auth.verify, identity: new IdentityService({ prisma }), prisma, fleet },
    admin: { verify: auth.verify, prisma, audit: new AuditService({ prisma }), placement },
    mailer: o.mail === false ? null : mailer,
  });
}
type App = ReturnType<typeof app>;
const headers = async (email: string) => ({ authorization: `Bearer ${await auth.signToken({ sub: randomUUID(), email })}` });
const join = (a: App, h: Record<string, string>) => a.inject({ method: 'POST', url: '/api/v1/waitlist', headers: h });
const mine = async (a: App, h: Record<string, string>) => (await a.inject({ method: 'GET', url: '/api/v1/waitlist', headers: h })).json().status;
const row = (email: string) => prisma.waitlistEntry.findUnique({ where: { email } });

/** Uses the only slot, so Starter Free is full. */
async function fill() {
  const tenant = await prisma.tenant.create({ data: { name: 'other' } });
  return prisma.instance.create({
    data: { tenantId: tenant.id, planId: s.plan.id, nodeId: s.node.id, name: 'agent', idempotencyKey: randomUUID(), image: IMAGE, status: 'ACTIVE' },
  });
}

describe('one-click waiting list for a signed-in customer', () => {
  beforeAll(async () => { auth = await createTestAuth(); });
  beforeEach(async () => { await resetDb(prisma); s = await seed(prisma); mailer = new FakeMailer(); });
  afterAll(() => prisma.$disconnect());

  it('needs a sign-in, and Caddy forwards the path', async () => {
    expect((await join(app(), {})).statusCode).toBe(401);
    expect(readFileSync('deploy/Caddyfile', 'utf8')).toMatch(/path .* \/api\/v1\/waitlist /);
  });

  it('joins as WAITING without a confirmation email, and joining twice changes nothing', async () => {
    const a = app();
    await fill();
    const h = await headers('Sari@Example.test');
    expect(await mine(a, h)).toBe('none');
    expect((await join(a, h)).json()).toEqual({ status: 'waiting' });
    const first = await row('sari@example.test');
    expect(first).toMatchObject({ status: 'WAITING', name: 'sari' });
    expect((await join(a, h)).json()).toEqual({ status: 'waiting' });
    expect(await row('sari@example.test')).toEqual(first);
    expect(await mine(a, h)).toBe('waiting');
    expect(mailer.sent).toHaveLength(0);
  });

  it('refuses while a free slot is open, so one click cannot close Starter Free for others', async () => {
    const a = app();
    const r = await join(a, await headers('sari@example.test'));
    expect(r.statusCode).toBe(409);
    expect(r.json().error.code).toBe('free_slot_available');
    expect(await prisma.waitlistEntry.count()).toBe(0);
  });

  it('refuses an account that used its trial, one that holds an instance, and a platform without email', async () => {
    const a = app();
    await fill();
    const h = await headers('sari@example.test');
    const tenantId = (await a.inject({ method: 'GET', url: '/api/v1/me', headers: h })).json().tenantId as string;
    await prisma.tenant.update({ where: { id: tenantId }, data: { freeTrialUsedAt: PAST } });
    expect((await join(a, h)).json().error.code).toBe('free_trial_used');
    await prisma.tenant.update({ where: { id: tenantId }, data: { freeTrialUsedAt: null } });
    await prisma.instance.create({
      data: { tenantId, planId: s.plan.id, nodeId: s.node.id, name: 'mine', idempotencyKey: randomUUID(), image: IMAGE, status: 'STOPPED' },
    });
    expect((await join(a, h)).json().error.code).toBe('instance_limit_reached');
    expect((await join(app({ mail: false }), await headers('b@example.test'))).json().error.code).toBe('waitlist_unavailable');
    expect(await prisma.waitlistEntry.count()).toBe(0);
  });

  it('confirms an unconfirmed entry in place, keeps a live invitation, and puts a lapsed one at the back', async () => {
    const a = app();
    await fill();
    const base = { name: 'x', useCase: 'x', createdAt: PAST };
    const soon = new Date(Date.now() + 3_600_000);
    await prisma.waitlistEntry.createMany({ data: [
      { ...base, email: 'new@example.test', status: 'UNCONFIRMED', confirmTokenHash: 'h', confirmExpiresAt: soon },
      { ...base, email: 'live@example.test', status: 'INVITED', invitedAt: PAST, inviteExpiresAt: soon },
      { ...base, email: 'late@example.test', status: 'INVITED', invitedAt: PAST, inviteExpiresAt: PAST },
    ] });
    expect((await join(a, await headers('new@example.test'))).json().status).toBe('waiting');
    expect(await row('new@example.test')).toMatchObject({ status: 'WAITING', createdAt: PAST, confirmTokenHash: null });
    expect((await join(a, await headers('live@example.test'))).json().status).toBe('invited');
    expect(await row('live@example.test')).toMatchObject({ status: 'INVITED', invitedAt: PAST });
    expect((await join(a, await headers('late@example.test'))).json().status).toBe('waiting');
    const late = (await row('late@example.test'))!;
    expect(late).toMatchObject({ status: 'WAITING', invitedAt: null, inviteExpiresAt: null });
    expect(late.createdAt.getTime()).toBeGreaterThan(PAST.getTime());
  });

  it('an admin invitation sends the account holder to the deploy page', async () => {
    const a = app();
    const other = await fill();
    await join(a, await headers('sari@example.test'));
    await prisma.instance.update({ where: { id: other.id }, data: { status: 'DELETED' } });
    const admin = { authorization: `Bearer ${await auth.signToken({ email: BOSS, aal: 'aal2' })}` };
    const entry = (await row('sari@example.test'))!;
    const r = await a.inject({ method: 'POST', url: `/api/v1/admin/waitlist/${entry.id}/invite`, headers: admin, payload: { reason: 'slot free' } });
    expect(r.json().emailSent).toBe(true);
    expect(mailer.sent[0]!.text).toContain('/dashboard/deploy');
    expect(mailer.sent[0]!.text).not.toContain('/dashboard/register');
  });
});
