import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { MobileAccessVerifier, mobileHostnamePattern, VERIFY_COOKIE, type UpstreamRequester } from '../../src/modules/mobile-access/verifier.js';

const hostname = 'agent-abcdefghijk2.nibie.app';
const clientId = 'agent:fixture';
const context = {
  userId: 'user-1', sessionId: 'session-1', tenantId: 'tenant-1', instanceId: 'instance-1',
  revision: 1, hostname, clientId,
};
const authorize = (over: Record<string, string> = {}) => 'https://portal.nousresearch.com/oauth/authorize?' + new URLSearchParams({
  response_type: 'code', client_id: clientId, redirect_uri: `https://${hostname}/auth/callback`,
  scope: 'agent_dashboard:access', state: 'state-1', code_challenge: 'a'.repeat(43), code_challenge_method: 'S256', ...over,
});
const subjectHash = createHash('sha256').update('nous:nous-user-1').digest('hex');

function fixture(over: { me?: unknown; authorizeUrl?: string } = {}) {
  let now = 1_000_000;
  const upstream = vi.fn<UpstreamRequester>(async (req) => {
    if (req.path === '/auth/login?provider=nous') {
      return { status: 302, location: over.authorizeUrl ?? authorize(), cookie: 'hermes_session_pkce_x=abc; hermes_sso_attempt_x=def', body: '' };
    }
    if (req.path.startsWith('/auth/callback?')) {
      expect(req.cookie).toBe('hermes_session_pkce_x=abc; hermes_sso_attempt_x=def');
      return { status: 302, location: '/', cookie: 'hermes_session=secret-session-cookie', body: '' };
    }
    if (req.path === '/api/auth/me') {
      expect(req.cookie).toBe('hermes_session=secret-session-cookie');
      return { status: 200, location: '', cookie: '', body: JSON.stringify(over.me ?? { provider: 'nous', user_id: 'nous-user-1', expires_at: 5000 }) };
    }
    return { status: 404, location: '', cookie: '', body: '' };
  });
  const verifier = new MobileAccessVerifier({
    hostnamePattern: mobileHostnamePattern('nibie.app'), now: () => now, upstream,
  });
  return { verifier, upstream, advance: (ms: number) => { now += ms; } };
}

async function verified(v: MobileAccessVerifier) {
  const { ticket } = v.begin(context, 19122);
  const login = await v.startLogin(hostname, ticket);
  if (!login.ok) throw new Error('login failed');
  const callback = await v.finishCallback(hostname, '/auth/callback?code=code-1&state=state-1', `${VERIFY_COOKIE}=${login.cookie}`);
  if (!callback.ok) throw new Error('callback failed');
  return callback;
}

describe('MobileAccessVerifier', () => {
  it('binds a single-use ticket, OAuth state/cookie and original dashboard session to a hashed subject', async () => {
    const { verifier } = fixture();
    const { ticket, expiresAt } = verifier.begin(context, 19122);
    expect(ticket).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(expiresAt).toBe(1_300_000);
    expect(await verifier.startLogin(hostname, 'wrong-ticket')).toEqual({ ok: false, status: 403 });
    const login = await verifier.startLogin(hostname, ticket);
    expect(login.ok).toBe(true);
    if (!login.ok) return;
    expect(login.location).toContain('portal.nousresearch.com');
    expect(login.cookie).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // Ticket replay is rejected.
    expect(await verifier.startLogin(hostname, ticket)).toEqual({ ok: false, status: 403 });
    // Wrong cookie/state is rejected.
    expect(await verifier.finishCallback(hostname, '/auth/callback?code=code-1&state=state-1', `${VERIFY_COOKIE}=${'b'.repeat(43)}`))
      .toEqual({ ok: false, status: 403 });
    expect(await verifier.finishCallback(hostname, '/auth/callback?code=code-1&state=wrong', `${VERIFY_COOKIE}=${login.cookie}`))
      .toEqual({ ok: false, status: 403 });
    const callback = await verifier.finishCallback(hostname, '/auth/callback?code=code-1&state=state-1', `${VERIFY_COOKIE}=${login.cookie}`);
    expect(callback).toEqual({ ok: true, instanceId: context.instanceId });
    // Callback replay is rejected.
    expect(await verifier.finishCallback(hostname, '/auth/callback?code=code-1&state=state-1', `${VERIFY_COOKIE}=${login.cookie}`))
      .toEqual({ ok: false, status: 403 });
    // Another dashboard session or tenant context cannot confirm.
    expect(verifier.confirm({ ...context, sessionId: 'session-2' })).toBeNull();
    expect(verifier.confirm({ ...context, tenantId: 'tenant-2' })).toBeNull();
    expect(verifier.confirm({ ...context, clientId: 'agent:other' })).toBeNull();
    expect(verifier.confirm(context)).toBe(subjectHash);
    expect(verifier.confirm(context)).toBeNull();
  });

  it('rejects expired transactions, substituted clients/callbacks and invalid identity claims', async () => {
    const expired = fixture();
    const started = expired.verifier.begin(context, 19122);
    expired.advance(300_000);
    expect(await expired.verifier.startLogin(hostname, started.ticket)).toEqual({ ok: false, status: 403 });
    expect(expired.verifier.pending(hostname)).toBe(false);

    for (const authorizeUrl of [
      authorize({ client_id: 'agent:other' }),
      authorize({ redirect_uri: 'https://evil.example/auth/callback' }),
      authorize({ code_challenge_method: 'plain' }),
      authorize({ state: 'one' }) + '&state=two',
    ]) {
      const { verifier } = fixture({ authorizeUrl });
      const { ticket } = verifier.begin(context, 19122);
      expect(await verifier.startLogin(hostname, ticket)).toEqual({ ok: false, status: 403 });
      expect(verifier.pending(hostname)).toBe(false);
    }

    for (const me of [
      { provider: 'basic', user_id: 'nous-user-1', expires_at: 5000 },
      { provider: 'nous', user_id: 'local', expires_at: 5000 },
      { provider: 'nous', user_id: 'nous-user-1', expires_at: 900 },
      { provider: 'nous', user_id: '', expires_at: 5000 },
    ]) {
      const { verifier } = fixture({ me });
      const { ticket } = verifier.begin(context, 19122);
      const login = await verifier.startLogin(hostname, ticket);
      if (!login.ok) throw new Error('login failed');
      expect(await verifier.finishCallback(hostname, '/auth/callback?code=code-1&state=state-1', `${VERIFY_COOKIE}=${login.cookie}`))
        .toEqual({ ok: false, status: 403 });
      expect(verifier.confirm(context)).toBeNull();
    }
  });

  it('replaces an older attempt for the same host and rejects production hostname substitution', () => {
    const { verifier } = fixture();
    expect(() => verifier.begin({ ...context, hostname: 'agent-verify-0123456789abcdef.nibie.app' }, 19122)).toThrow();
    expect(() => verifier.begin({ ...context, hostname: 'agent-short.nibie.app' }, 19122)).toThrow();
    const first = verifier.begin(context, 19122);
    const second = verifier.begin(context, 19122);
    expect(second.ticket).not.toBe(first.ticket);
  });
});
