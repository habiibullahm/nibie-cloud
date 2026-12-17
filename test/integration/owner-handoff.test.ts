import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createTestAuth } from '../helpers/auth.js';
import { canaryFingerprint } from '../../src/modules/mobile-access/canary-transaction.js';
import { handoff } from '../../src/modules/mobile-access/owner-handoff.js';

it('requires signed aal2 and a current owner assignment over a local socket', async () => {
  const auth = await createTestAuth();
  const userId = randomUUID(), sessionId = randomUUID();
  const owner = { userId, tenantId: randomUUID(), instanceId: randomUUID(), revision: 1,
    hostname: 'agent-verify-0123456789abcdef.nibie.app', clientId: 'agent:fixture' };
  const socketPath = process.platform === 'win32' ? String.raw`\\.\pipe\canary-${randomUUID()}` : join(tmpdir(), randomUUID());
  const expected = canaryFingerprint({ ...owner, sessionId }).toString('hex');
  let calls = 0;
  const server = createServer((req, res) => {
    calls++;
    if (req.headers['x-canary-binding'] !== expected) return res.writeHead(403).end();
    res.end(req.url === '/begin' ? 'a'.repeat(43) : 'subject:' + 'b'.repeat(64));
  });
  await new Promise<void>(resolve => server.listen(socketPath, resolve));
  try {
    const deps = { socketPath, verify: auth.verify, resolveOwner: async () => owner };
    const signed = (aal: string, sid = sessionId) => auth.signToken({ sub: userId, aal, sessionId: sid });
    const token = await signed('aal2');
    await expect(handoff(deps, 'begin', await signed('aal1'))).rejects.toThrow();
    await expect(handoff({ ...deps, resolveOwner: async () => null }, 'begin', token)).rejects.toThrow();
    expect(calls).toBe(0);
    expect(await handoff(deps, 'begin', token)).toHaveLength(43);
    await expect(handoff(deps, 'confirm', await signed('aal2', randomUUID()))).rejects.toThrow();
    await expect(handoff({ ...deps, resolveOwner: async () => ({ ...owner, revision: 2 }) }, 'confirm', token)).rejects.toThrow();
    expect(await handoff(deps, 'confirm', token)).toBe('b'.repeat(64));
  } finally { server.close(); }
});
