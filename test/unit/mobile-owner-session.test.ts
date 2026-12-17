import type { PrismaClient } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MobileAccessService } from '../../src/modules/mobile-access/mobile-access-service.js';
import { nousSubjectHash, type NousTokenVerifier } from '../../src/modules/mobile-access/portal-token.js';

const hostname = 'agent-fixture.nibie.app';
const ownerHash = nousSubjectHash('nous-user-1');

function fixtureRow() {
  return {
    tenantId: 'tenant-1', hostPort: 19122, oauthClientId: 'agent:fixture', status: 'READY' as const, targetRevision: 2,
    verifiedSubjectHash: ownerHash, verifiedByUserId: 'owner-1', verifiedRevision: 2,
    instance: {
      tenantId: 'tenant-1', status: 'ACTIVE', deletedAt: null, image: 'image@sha256:fixture', configRevision: 2, appliedRevision: 2,
      node: { agentManaged: false },
      tenant: { members: [{ userId: 'owner-1' }] },
    },
  };
}

function makeService(row: ReturnType<typeof fixtureRow>, verify?: NousTokenVerifier) {
  const prisma = {
    mobileAccess: { findUnique: async ({ where }: { where: { hostname: string } }) => (where.hostname === hostname ? row : null) },
  } as unknown as PrismaClient;
  const verifyAccessToken = verify ?? vi.fn<NousTokenVerifier>(async (token) => {
    if (token === 'good') return { ok: true, subject: 'nous-user-1' };
    if (token === 'other') return { ok: true, subject: 'nous-user-2' };
    if (token === 'down') return { ok: false, reason: 'unavailable' };
    if (token === 'expired') return { ok: false, reason: 'expired' };
    return { ok: false, reason: 'invalid' };
  });
  return new MobileAccessService({
    prisma,
    logger: { info: () => undefined, warn: () => undefined, error: () => undefined, debug: () => undefined } as never,
    cfg: { domain: 'nibie.app', images: ['image@sha256:fixture'], allowedEmails: [] },
    probe: async () => ({ ok: true }),
    restart: async () => undefined,
    verifyPort: 3000,
    verifyAccessToken,
  });
}

describe('MobileAccessService subsequent owner binding', () => {
  let row: ReturnType<typeof fixtureRow>;
  beforeEach(() => { row = fixtureRow(); });

  it('checks the verified subject on cookie, bearer and WebSocket token credentials', async () => {
    const service = makeService(row);
    await expect(service.route(hostname, '/api/sessions')).resolves.toBe('127.0.0.1:19122');
    await expect(service.route(hostname, '/api/sessions', { cookie: '__Host-hermes_session_at_abc=good' })).resolves.toBe('127.0.0.1:19122');
    await expect(service.route(hostname, '/api/sessions', { authorization: 'Bearer good' })).resolves.toBe('127.0.0.1:19122');
    await expect(service.route(hostname, '/api/sessions', { query: 'token=good' })).resolves.toBe('127.0.0.1:19122');
  });

  it('denies a valid token for another Nous subject, and fails closed when verification is unavailable', async () => {
    const service = makeService(row);
    await expect(service.routeDecision(hostname, '/api/sessions', { cookie: '__Host-hermes_session_at_abc=other' }))
      .resolves.toEqual({ allow: false, status: 403 });
    await expect(service.route(hostname, '/api/sessions', { authorization: 'Bearer other' })).resolves.toBeNull();
    await expect(service.routeDecision(hostname, '/api/sessions', { query: 'token=down' }))
      .resolves.toEqual({ allow: false, status: 503 });
  });

  it('lets Hermes handle anonymous, expired or invalid sessions and public auth paths', async () => {
    const service = makeService(row);
    await expect(service.route(hostname, '/api/sessions', { cookie: '__Host-hermes_session_at_abc=expired' })).resolves.toBe('127.0.0.1:19122');
    await expect(service.route(hostname, '/api/sessions', { cookie: '__Host-hermes_session_at_abc=invalid' })).resolves.toBe('127.0.0.1:19122');
    await expect(service.route(hostname, '/auth/login', { cookie: '__Host-hermes_session_at_abc=other' })).resolves.toBe('127.0.0.1:19122');
    await expect(service.route(hostname, '/auth/logout', { cookie: '__Host-hermes_session_at_abc=other' })).resolves.toBe('127.0.0.1:19122');
  });

  it('routes credential-issuing auth endpoints through the backend for filtering', async () => {
    const service = makeService(row);
    for (const path of ['/auth/callback', '/auth/native/token', '/auth/native/refresh']) {
      await expect(service.routeDecision(hostname, path, { cookie: '__Host-hermes_session_at_abc=other' }))
        .resolves.toEqual({ allow: true, upstream: '127.0.0.1:3000' });
      await expect(service.authProxyTarget(hostname, path)).resolves.toEqual({ mode: 'ready', hostPort: 19122, subjectHash: ownerHash });
    }
  });

  it('keeps fail-closed routing for removed owners, disabled rows and unverified paths', async () => {
    const service = makeService(row);
    row.instance.tenant.members = [];
    await expect(service.route(hostname, '/api/sessions')).resolves.toBeNull();
    row.instance.tenant.members = [{ userId: 'owner-1' }];
    row.status = 'DISABLED' as never;
    await expect(service.route(hostname, '/api/sessions')).resolves.toBeNull();
    row.status = 'AUTH_REQUIRED' as never;
    await expect(service.route(hostname, '/auth/login')).resolves.toBe('127.0.0.1:3000');
    await expect(service.route(hostname, '/auth/callback')).resolves.toBe('127.0.0.1:3000');
    await expect(service.route(hostname, '/api/sessions')).resolves.toBeNull();
    await expect(service.authProxyTarget(hostname, '/auth/login')).resolves.toEqual({ mode: 'verify' });
  });
});
