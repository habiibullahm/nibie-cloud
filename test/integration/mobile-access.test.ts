import { createCanaryHandoff } from '../../src/modules/mobile-access/owner-handoff.js';
import { canaryOwnerResolver } from '../../src/modules/mobile-access/canary-owner.js';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { createPrisma } from '../../src/db/client.js';
import { MobileAccessService, PROVISION_TIMEOUT_MS } from '../../src/modules/mobile-access/mobile-access-service.js';
import { MobileAccessVerifier, mobileHostnamePattern, VERIFY_COOKIE, type UpstreamRequester } from '../../src/modules/mobile-access/verifier.js';
import { nousSubjectHash } from '../../src/modules/mobile-access/portal-token.js';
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

async function fixture(allowedEmails: string[] = [], extra: Partial<ConstructorParameters<typeof MobileAccessService>[0]> = {}) {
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
    ...extra,
  });
  return { id, tenantId: tenant.id, other: other.id, service, restart, expire: () => { time += PROVISION_TIMEOUT_MS + 1; } };
}

it('allows every eligible owner with an empty rollout list and still denies other tenants', async () => {
  const { id, other, service } = await fixture();
  expect(service.allows('owner@example.test')).toBe(true);
  for (const operation of [service.get, service.enable, service.disable]) {
    await expect(operation.call(service, other, id)).rejects.toThrow('Instance not found');
  }
  await expect(service.setClient(other, id, 'agent:foreign')).rejects.toThrow('Instance not found');
  expect(await prisma.mobileAccess.count()).toBe(0);
});

it('keeps an optional rollout allowlist when one is configured', async () => {
  const { service } = await fixture(['owner@example.test']);
  expect(service.allows('Owner@Example.Test')).toBe(true);
  expect(service.allows('other@example.test')).toBe(false);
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

it('publishes only after verified owner binding and fails closed on revision, owner and disable changes', async () => {
  const { id, tenantId, service, restart } = await fixture([], { verifyPort: 3000 });
  const userId = randomUUID();
  await prisma.user.create({ data: { id: userId, email: 'owner@example.test', members: { create: { tenantId } } } });
  await service.enable(tenantId, id);
  await service.setClient(tenantId, id, 'agent:fixture');
  const { configRevision } = await prisma.instance.findUniqueOrThrow({ where: { id } });
  await prisma.instance.update({ where: { id }, data: { appliedRevision: configRevision } });
  const row = await prisma.mobileAccess.findUniqueOrThrow({ where: { instanceId: id } });
  expect(await service.get(tenantId, id)).toMatchObject({ status: 'AUTH_REQUIRED', statusReason: 'owner_unverified', url: null });
  // Unverified hosts only reach the verification paths on the backend loopback port.
  expect(await service.route(row.hostname, '/api/sessions')).toBeNull();
  expect(await service.route(row.hostname, '/auth/login')).toBe('127.0.0.1:3000');
  expect(await service.route(row.hostname, '/auth/callback')).toBe('127.0.0.1:3000');
  expect(await service.route('unknown.nibie.test', '/')).toBeNull();
  const bound = await service.bindVerifiedOwner({
    tenantId, instanceId: id, userId, revision: configRevision, hostname: row.hostname,
    clientId: 'agent:fixture', subjectHash: 'a'.repeat(64),
  });
  expect(bound).toMatchObject({ status: 'READY', url: `https://${row.hostname}`, readyAt: expect.any(Date) });
  expect(await service.route(row.hostname, '/api/sessions')).toBe(`127.0.0.1:${row.hostPort}`);
  // A new configuration revision invalidates the old binding (fail closed).
  await prisma.instance.update({ where: { id }, data: { configRevision: configRevision + 1 } });
  expect(await service.route(row.hostname, '/api/sessions')).toBeNull();
  expect(await service.get(tenantId, id)).toMatchObject({ status: 'AUTH_REQUIRED', statusReason: 'owner_unverified', url: null });
  await prisma.instance.update({ where: { id }, data: { appliedRevision: configRevision + 1 } });
  await service.bindVerifiedOwner({
    tenantId, instanceId: id, userId, revision: configRevision + 1, hostname: row.hostname,
    clientId: 'agent:fixture', subjectHash: 'a'.repeat(64),
  });
  expect(await service.route(row.hostname, '/api/sessions')).toBe(`127.0.0.1:${row.hostPort}`);
  // Removing the bound OWNER also fails closed.
  await prisma.tenantMember.delete({ where: { userId } });
  expect(await service.route(row.hostname, '/api/sessions')).toBeNull();
  await prisma.tenantMember.create({ data: { userId, tenantId, role: 'OWNER' } });
  await service.disable(tenantId, id);
  expect(await service.route(row.hostname, '/api/sessions')).toBeNull();
  expect(restart).toHaveBeenCalled();
});

it('runs first-party verification through the backend routes and rejects foreign origins/sessions', async () => {
  const email = 'owner@example.test';
  const key = 'test-ingress-key-0123456789abcdef'; // gitleaks:allow
  const userId = randomUUID();
  const sessionId = randomUUID();
  let now = 1_000_000;
  const upstream = vi.fn<UpstreamRequester>(async (req) => {
    if (req.path === '/auth/login?provider=nous') {
      return { status: 302, location: 'https://portal.nousresearch.com/oauth/authorize?' + new URLSearchParams({
        client_id: 'agent:fixture', redirect_uri: `https://${req.host}/auth/callback`, state: 'state-1',
        code_challenge: 'a'.repeat(43), code_challenge_method: 'S256',
      }), cookie: 'hermes_session_pkce_x=abc', body: '' };
    }
    if (req.path.startsWith('/auth/callback?')) return { status: 302, location: '/', cookie: 'hermes_session=abc', body: '' };
    if (req.path === '/api/auth/me') return { status: 200, location: '', cookie: '', body: JSON.stringify({ provider: 'nous', user_id: 'nous-user', expires_at: 5000 }) };
    return { status: 404, location: '', cookie: '', body: '' };
  });
  const verifier = new MobileAccessVerifier({ hostnamePattern: mobileHostnamePattern('nibie.test'), now: () => now, upstream });
  const { id, tenantId, service: mobileAccess } = await fixture([email], { verifier, verifyPort: 3000 });
  const auth = await createTestAuth();
  const identity = new IdentityService({ prisma });
  await identity.resolve({ userId, email });
  await prisma.tenantMember.update({ where: { userId }, data: { tenantId } });
  const instanceService = new InstanceService({
    prisma, runtime: new FakeRuntime(), image: 'fixture:1', production: false, logger: silentLogger,
    masterKey: TEST_MASTER_KEY, diskQuota: 'off', egressPolicy: 'off', pollIntervalMs: 10, healthTimeoutMs: 2000,
  });
  const config = testConfig('fixture:1', TEST_MASTER_KEY, {
    mobileAccess: { domain: 'nibie.test', images: ['fixture:1'], allowedEmails: [email], ingressKey: key },
  });
  const app = buildServer({
    service: instanceService, mobileAccess, mobileVerifier: verifier, logger: silentLogger, config,
    customer: { verify: auth.verify, identity, prisma },
  });
  try {
    const owner = { authorization: 'Bearer ' + await auth.signToken({ sub: userId, email, sessionId }) };
    await app.inject({ method: 'POST', url: `/api/v1/instances/${id}/mobile-access`, headers: owner });
    await app.inject({ method: 'PUT', url: `/api/v1/instances/${id}/mobile-access/client`, headers: owner, payload: { clientId: 'agent:fixture' } });
    const { configRevision } = await prisma.instance.findUniqueOrThrow({ where: { id } });
    await prisma.instance.update({ where: { id }, data: { appliedRevision: configRevision } });
    const row = await prisma.mobileAccess.findUniqueOrThrow({ where: { instanceId: id } });
    const started = await app.inject({ method: 'POST', url: `/api/v1/instances/${id}/mobile-access/verify`, headers: owner });
    expect(started.statusCode).toBe(200);
    const { ticket, verifyUrl } = started.json().verification as { ticket: string; verifyUrl: string };
    expect(verifyUrl).toBe(`https://${row.hostname}/auth/login`);
    const verifyPage = await app.inject({ method: 'GET', url: '/auth/login', headers: { host: row.hostname } });
    expect(verifyPage.statusCode).toBe(200);
    expect(String(verifyPage.headers['content-security-policy'])).toContain("form-action 'self'");
    // Origin null/foreign is rejected (no-referrer regression must not come back).
    for (const origin of ['null', 'https://evil.example', undefined]) {
      const rejected = await app.inject({
        method: 'POST', url: '/auth/login', headers: { host: row.hostname, ...(origin ? { origin } : {}), 'content-type': 'application/x-www-form-urlencoded' }, payload: `ticket=${ticket}`,
      });
      expect(rejected.statusCode).toBe(403);
    }
    const login = await app.inject({
      method: 'POST', url: '/auth/login', headers: { host: row.hostname, origin: `https://${row.hostname}`, 'content-type': 'application/x-www-form-urlencoded' }, payload: `ticket=${ticket}`,
    });
    expect(login.statusCode).toBe(200);
    expect(login.body).toContain('https://portal.nousresearch.com/oauth/authorize');
    expect(String(login.headers['content-security-policy'])).toContain("script-src 'unsafe-inline'");
    const setCookie = String(login.headers['set-cookie']);
    const verifyCookie = setCookie.split(';')[0]!;
    expect(verifyCookie.startsWith(VERIFY_COOKIE + '=')).toBe(true);
    const callback = await app.inject({
      method: 'GET', url: '/auth/callback?code=code-1&state=state-1', headers: { host: row.hostname, cookie: verifyCookie },
    });
    expect(callback.statusCode).toBe(303);
    expect(callback.headers.location).toBe(`${config.dashboardOrigin}/dashboard/instances/${id}?mobile=verify`);
    // Confirm requires the same Nibie session that began the transaction.
    const otherSession = { authorization: 'Bearer ' + await auth.signToken({ sub: userId, email, sessionId: randomUUID() }) };
    expect((await app.inject({ method: 'POST', url: `/api/v1/instances/${id}/mobile-access/confirm`, headers: otherSession })).statusCode).toBe(409);
    const confirmed = await app.inject({ method: 'POST', url: `/api/v1/instances/${id}/mobile-access/confirm`, headers: owner });
    expect(confirmed.statusCode).toBe(200);
    expect(confirmed.json().mobileAccess).toMatchObject({ status: 'READY', url: `https://${row.hostname}` });
    // Ingress lookup requires the shared key and returns the loopback upstream.
    const lookup = await app.inject({
      method: 'GET', url: '/internal/mobile-access/route',
      headers: { 'x-nibie-ingress-key': key, 'x-nibie-host': row.hostname, 'x-nibie-path': '/api/sessions' },
    });
    expect(lookup.statusCode).toBe(204);
    expect(lookup.headers['x-nibie-upstream']).toBe(`127.0.0.1:${row.hostPort}`);
    expect((await app.inject({ method: 'GET', url: '/internal/mobile-access/route', headers: { 'x-nibie-ingress-key': 'wrong', 'x-nibie-host': row.hostname, 'x-nibie-path': '/' } })).statusCode).toBe(404);
  } finally {
    await app.close();
  }
});

it('filters READY browser and native auth responses and checks session subjects at ingress', async () => {
  const { createServer } = await import('node:http');
  let meUser = 'nous-user-1';
  const upstream = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/api/status') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ auth_required: true, auth_providers: ['nous'] }));
      return;
    }
    if (req.method === 'GET' && req.url?.startsWith('/auth/callback')) {
      res.writeHead(302, {
        location: '/',
        'set-cookie': [
          '__Host-hermes_session_at_abc=access-token; Path=/; HttpOnly',
          '__Host-hermes_session_rt_abc=refresh-token; Path=/; HttpOnly',
        ],
      }).end();
      return;
    }
    if (req.method === 'GET' && req.url === '/api/auth/me') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        provider: 'nous', user_id: meUser, expires_at: Math.floor(Date.now() / 1000) + 3600,
      }));
      return;
    }
    if (req.method === 'POST' && (req.url === '/auth/native/token' || req.url === '/auth/native/refresh')) {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        provider: 'nous', user_id: meUser, access_token: 'new-access', refresh_token: 'new-refresh',
      }));
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  const port = (upstream.address() as { port: number }).port;
  const key = 'test-ingress-key-0123456789abcdef'; // gitleaks:allow
  const email = 'owner@example.test';
  const userId = randomUUID();
  const verifyAccessToken = vi.fn(async (token: string) => {
    if (token === 'good') return { ok: true as const, subject: 'nous-user-1' };
    if (token === 'other') return { ok: true as const, subject: 'nous-user-2' };
    return { ok: false as const, reason: 'invalid' as const };
  });
  const verifier = new MobileAccessVerifier({ hostnamePattern: mobileHostnamePattern('nibie.test') });
  const { id, tenantId, service: mobileAccess } = await fixture([email], { verifyPort: 3000, verifier, verifyAccessToken });
  const auth = await createTestAuth();
  const identity = new IdentityService({ prisma });
  await identity.resolve({ userId, email });
  await prisma.tenantMember.update({ where: { userId }, data: { tenantId } });
  const instanceService = new InstanceService({
    prisma, runtime: new FakeRuntime(), image: 'fixture:1', production: false, logger: silentLogger,
    masterKey: TEST_MASTER_KEY, diskQuota: 'off', egressPolicy: 'off', pollIntervalMs: 10, healthTimeoutMs: 2000,
  });
  const config = testConfig('fixture:1', TEST_MASTER_KEY, {
    mobileAccess: { domain: 'nibie.test', images: ['fixture:1'], allowedEmails: [email], ingressKey: key },
  });
  const app = buildServer({
    service: instanceService, mobileAccess, mobileVerifier: verifier, logger: silentLogger, config,
    customer: { verify: auth.verify, identity, prisma },
  });
  try {
    const owner = { authorization: 'Bearer ' + await auth.signToken({ sub: userId, email, sessionId: randomUUID() }) };
    await app.inject({ method: 'POST', url: `/api/v1/instances/${id}/mobile-access`, headers: owner });
    await app.inject({ method: 'PUT', url: `/api/v1/instances/${id}/mobile-access/client`, headers: owner, payload: { clientId: 'agent:fixture' } });
    const { configRevision } = await prisma.instance.findUniqueOrThrow({ where: { id } });
    await prisma.instance.update({ where: { id }, data: { appliedRevision: configRevision } });
    const row = await prisma.mobileAccess.findUniqueOrThrow({ where: { instanceId: id } });
    await prisma.mobileAccess.update({ where: { instanceId: id }, data: { hostPort: port } });
    expect((await mobileAccess.get(tenantId, id)).status).toBe('AUTH_REQUIRED');
    const bound = await mobileAccess.bindVerifiedOwner({
      tenantId, instanceId: id, userId, revision: configRevision, hostname: row.hostname,
      clientId: 'agent:fixture', subjectHash: nousSubjectHash('nous-user-1'),
    });
    expect(bound.status).toBe('READY');
    const lookup = (token: string) => app.inject({
      method: 'GET', url: '/internal/mobile-access/route',
      headers: {
        'x-nibie-ingress-key': key, 'x-nibie-host': row.hostname, 'x-nibie-path': '/api/sessions',
        cookie: `__Host-hermes_session_at_abc=${token}`,
      },
    });
    expect((await lookup('good')).statusCode).toBe(204);
    expect((await lookup('good')).headers['x-nibie-upstream']).toBe(`127.0.0.1:${port}`);
    expect((await lookup('other')).statusCode).toBe(403);
    const callback = (user: string) => {
      meUser = user;
      return app.inject({
        method: 'GET', url: '/auth/callback?code=c&state=s',
        headers: { host: row.hostname, cookie: '__Host-hermes_session_pkce_abc=x' },
      });
    };
    const okCallback = await callback('nous-user-1');
    expect(okCallback.statusCode).toBe(302);
    expect(String(okCallback.headers['set-cookie'])).toContain('hermes_session_at_abc=access-token');
    const deniedCallback = await callback('nous-user-2');
    expect(deniedCallback.statusCode).toBe(403);
    expect(deniedCallback.headers['set-cookie']).toBeUndefined();
    const native = (user: string) => {
      meUser = user;
      return app.inject({
        method: 'POST', url: '/auth/native/token',
        headers: { host: row.hostname, 'content-type': 'application/json' },
        payload: { code: 'c', code_verifier: 'v' },
      });
    };
    const okNative = await native('nous-user-1');
    expect(okNative.statusCode).toBe(200);
    expect(okNative.json().access_token).toBe('new-access');
    const deniedNative = await native('nous-user-2');
    expect(deniedNative.statusCode).toBe(403);
    expect(deniedNative.body).not.toContain('new-access');
  } finally {
    await app.close();
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  }
});
