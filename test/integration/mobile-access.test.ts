import { createCanaryHandoff } from '../../src/modules/mobile-access/owner-handoff.js';
import { canaryOwnerResolver } from '../../src/modules/mobile-access/canary-owner.js';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { createPrisma } from '../../src/db/client.js';
import { MobileAccessService, PROVISION_TIMEOUT_MS } from '../../src/modules/mobile-access/mobile-access-service.js';
import { withMobileAccess } from '../../src/modules/mobile-access/runtime-config.js';
import { readStatus } from '../../src/modules/mobile-access/webapp-probe.js';
import { noRuntimeConfig } from '../../src/modules/integrations/runtime-env.js';
import { applyWebappBlock } from '../../src/modules/runtime/hermes-config.js';
import { resetDb } from '../helpers/db.js';
import { randomUUID } from 'node:crypto';
import { buildServer } from '../../src/http/server.js';
import { IdentityService } from '../../src/modules/auth/identity-service.js';
import { InstanceService } from '../../src/modules/instances/instance-service.js';
import { createTestAuth, testConfig } from '../helpers/auth.js';
import { FakeRuntime } from '../helpers/fake-runtime.js';
import { seed, silentLogger, TEST_MASTER_KEY } from '../helpers/service-env.js';

const prisma = createPrisma(process.env.DATABASE_URL!);
beforeEach(() => resetDb(prisma));
afterAll(() => prisma.$disconnect());

async function fixture(allowedEmails: string[] = []) {
  const { tenant, other, plan, node } = await seed(prisma);
  const { id } = await prisma.instance.create({ data: {
    tenantId: tenant.id, nodeId: node.id, planId: plan.id, image: 'fixture:1', status: 'ACTIVE',
    name: 'mobile', idempotencyKey: 'mobile-test',
  } });
  let time = Date.now();
  const restart = vi.fn(async () => undefined);
  const service = new MobileAccessService({
    prisma, logger: silentLogger, restart, now: () => new Date(time),
    cfg: { domain: 'nibie.test', images: ['fixture:1'], allowedEmails },
    probe: async () => readStatus({ auth_required: true, auth_providers: ['nous'] }),
  });
  return { id, tenantId: tenant.id, other: other.id, service, restart, expire: () => { time += PROVISION_TIMEOUT_MS + 1; } };
}

it('denies other tenants and an empty rollout list, even for a valid instance ID', async () => {
  const { id, other, service } = await fixture();
  expect(service.allows('owner@example.test')).toBe(false);
  for (const operation of [service.get, service.enable, service.disable]) {
    await expect(operation.call(service, other, id)).rejects.toThrow('Instance not found');
  }
  await expect(service.setClient(other, id, 'agent:foreign')).rejects.toThrow('Instance not found');
  expect(await prisma.mobileAccess.count()).toBe(0);
});

it('serializes duplicate enables, recovers an interrupted restart and never promotes an unverified owner', async () => {
  const { id, tenantId, service, restart, expire } = await fixture();
  const enable = () => service.enable(tenantId, id);
  const [a, b] = await Promise.all([enable(), enable()]);
  expect(a.url).toBeNull();
  expect(a.callbackUrl).toMatch(/^https:\/\/agent-[a-z2-7]{12}\.nibie\.test\/auth\/callback$/);
  expect(a.callbackUrl).toBe(b.callbackUrl);
  await expect(service.setClient(tenantId, id, 'invalid')).rejects.toThrow();
  await Promise.all([1, 2].map(() => service.setClient(tenantId, id, 'agent:fixture')));
  expect((await enable()).status).toBe('PROVISIONING');
  expect(restart).toHaveBeenCalledTimes(1);
  expire();
  expect((await service.get(tenantId, id)).statusReason).toBe('restart_pending');
  await enable();
  expect(restart).toHaveBeenCalledTimes(2);
  const load = withMobileAccess(noRuntimeConfig, prisma);
  const cfg = await load(tenantId, id);
  expect(cfg.webapp?.enabled).toBe(true);
  expect(cfg.env.HERMES_DASHBOARD_OAUTH_CLIENT_ID).toBe('agent:fixture');
  expect((await load(tenantId, id)).webapp).toEqual(cfg.webapp);
  await prisma.instance.update({ where: { id }, data: { appliedRevision: cfg.revision } });
  expect(await service.get(tenantId, id)).toMatchObject({ status: 'AUTH_REQUIRED', statusReason: 'owner_unverified', readyAt: null });
  const original = 'model:\n  default: existing\n';
  const active = applyWebappBlock(original, cfg.webapp!);
  expect(active).toContain('default: existing');
  expect(active).not.toContain('agent:fixture');
  await service.disable(tenantId, id);
  const off = await load(tenantId, id);
  expect(off.env.HERMES_DASHBOARD_OAUTH_CLIENT_ID).toBeUndefined();
  expect(applyWebappBlock(active, off.webapp!)).toContain('enabled: false');
  expect(await enable()).toMatchObject({ callbackUrl: a.callbackUrl, status: 'AUTH_REQUIRED', oauthClientId: null });
});

it('rejects missing authentication, other providers and multiple login methods', () => {
  for (const providers of [[], ['basic'], ['nous', 'basic'], undefined]) {
    expect(readStatus({ auth_required: true, auth_providers: providers }).ok).toBe(false);
  }
  expect(readStatus({ auth_required: false, auth_providers: ['nous'] }).ok).toBe(false);
});

it('requires a signed-in allowlisted owner and has no public route lookup', async () => {
  const email = 'owner@example.test';
  const second = 'other@example.test';
  const { id, tenantId, service: mobileAccess } = await fixture([email, second]);
  const auth = await createTestAuth();
  const identity = new IdentityService({ prisma });
  const userId = randomUUID();
  await identity.resolve({ userId, email });
  await prisma.tenantMember.update({ where: { userId }, data: { tenantId } });
  const service = new InstanceService({
    prisma, runtime: new FakeRuntime(), image: 'fixture:1', production: false, logger: silentLogger,
    masterKey: TEST_MASTER_KEY, diskQuota: 'off', egressPolicy: 'off', pollIntervalMs: 10, healthTimeoutMs: 2000,
  });
  const app = buildServer({
    service, mobileAccess, logger: silentLogger, config: testConfig('fixture:1', TEST_MASTER_KEY),
    customer: { verify: auth.verify, identity, prisma },
  });
  try {
    const url = '/api/v1/instances/' + id + '/mobile-access';
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(401);
    const owner = { authorization: 'Bearer ' + await auth.signToken({ sub: userId, email }) };
    const other = { authorization: 'Bearer ' + await auth.signToken({ sub: randomUUID(), email: second }) };
    const res = await app.inject({ method: 'POST', url, headers: owner });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json().mobileAccess.status).toBe('AUTH_REQUIRED');
    for (const method of ['GET', 'POST', 'DELETE'] as const) {
      expect((await app.inject({ method, url, headers: other })).statusCode).toBe(404);
    }
    const change = await app.inject({ method: 'PUT', url: url + '/client', headers: other, payload: { clientId: 'agent:foreign' } });
    expect(change.statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/internal/mobile-access/route' })).statusCode).toBe(404);
  } finally {
    await app.close();
  }
});

it('pins the live OWNER and refuses a second tenant attaching the same OAuth client', async () => {
  const { id, tenantId, other, service, restart } = await fixture();
  const userId = randomUUID();
  await prisma.user.create({ data: { id: userId, email: 'duplicate@example.test', members: { create: { tenantId } } } });
  const second = await prisma.user.create({ data: { id: randomUUID(), email: 'duplicate@example.test', members: { create: { tenantId: other } } } });
  const { planId, nodeId } = await prisma.instance.findUniqueOrThrow({ where: { id } });
  const sibling = await prisma.instance.create({ data: {
    tenantId: other, planId, nodeId, name: 'other', image: 'fixture:1', status: 'ACTIVE', idempotencyKey: 'other',
  } });
  const hostname = 'agent-verify-0123456789abcdef.nibie.app';
  const clientId = 'agent:personal-fixture';
  await service.enable(tenantId, id);
  await service.enable(other, sibling.id);
  await service.setClient(tenantId, id, clientId);
  const { configRevision: revision } = await prisma.instance.findUniqueOrThrow({ where: { id } });
  await prisma.mobileAccess.update({ where: { instanceId: id }, data: { hostname } });
  const pin = { userId, tenantId, instanceId: id, hostname, clientId, revision };
  const until = Date.now() + 60_000;
  const resolve = canaryOwnerResolver(prisma, pin, until);
  expect(await resolve(userId)).toBeNull();
  await prisma.instance.update({ where: { id }, data: { appliedRevision: revision } });
  await service.get(tenantId, id);
  expect(await resolve(userId)).toEqual(pin);
  expect(await resolve(second.id)).toBeNull();
  expect(await canaryOwnerResolver(prisma, { ...pin, userId: second.id }, until)(second.id)).toBeNull();
  expect(await canaryOwnerResolver(prisma, pin, Date.now() - 1)(userId)).toBeNull();
  await expect(service.setClient(other, sibling.id, clientId)).rejects.toMatchObject({ status: 409 });
  expect((await service.get(other, sibling.id)).oauthClientId).toBeNull();
  expect((await prisma.instance.findUniqueOrThrow({ where: { id: sibling.id } })).configRevision).toBe(sibling.configRevision);
  expect(restart).toHaveBeenCalledTimes(1);
  const auth = await createTestAuth();
  const begin = createCanaryHandoff(prisma, { verify: auth.verify, socketPath: 'must-not-connect' }, pin, until);
  const token = (sub: string) => auth.signToken({ sub, aal: 'aal2', sessionId: randomUUID() });
  await expect(begin('begin', await token(second.id))).rejects.toThrow('Canary owner required');
  await service.disable(tenantId, id);
  expect(await resolve(userId)).toBeNull();
  await expect(begin('confirm', await token(userId))).rejects.toThrow('Canary owner required');
});
