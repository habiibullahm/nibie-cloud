import { createServer, type Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createNousTokenVerifier, NOUS_PORTAL_ORIGIN, nousSubjectHash } from '../../src/modules/mobile-access/portal-token.js';

let server: Server | undefined;

async function jwksFixture() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test-key', alg: 'RS256', use: 'sig' };
  server = createServer((req, res) => {
    if (req.url === '/jwks') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ keys: [jwk] }));
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  const sign = (claims: Record<string, unknown> = {}, options: { audience?: string; issuer?: string; exp?: number | string } = {}) => {
    const jwt = new SignJWT({ agent_instance_id: 'fixture', oauth_contract_version: 1, ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setIssuer(options.issuer ?? NOUS_PORTAL_ORIGIN)
      .setAudience(options.audience ?? 'agent:fixture')
      .setSubject(typeof claims.sub === 'string' ? claims.sub : 'nous-user-1')
      .setIssuedAt()
      .setExpirationTime(options.exp ?? '1h');
    return jwt.sign(privateKey);
  };
  return { verify: createNousTokenVerifier(`http://127.0.0.1:${port}/jwks`), sign };
}

afterEach(async () => {
  if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
  server = undefined;
});

describe('Nous Portal access token verification', () => {
  it('accepts a valid token for the registered client and extracts the subject', async () => {
    const { verify, sign } = await jwksFixture();
    await expect(verify(await sign(), 'agent:fixture')).resolves.toEqual({ ok: true, subject: 'nous-user-1' });
    expect(nousSubjectHash('nous-user-1')).toMatch(/^[a-f0-9]{64}$/);
  });

  it('rejects another audience, issuer, instance, contract version, local subject or expired token', async () => {
    const { verify, sign } = await jwksFixture();
    await expect(verify(await sign({}, { audience: 'agent:other' }), 'agent:fixture')).resolves.toEqual({ ok: false, reason: 'invalid' });
    await expect(verify(await sign({}, { issuer: 'https://evil.example' }), 'agent:fixture')).resolves.toEqual({ ok: false, reason: 'invalid' });
    await expect(verify(await sign({ agent_instance_id: 'other' }), 'agent:fixture')).resolves.toEqual({ ok: false, reason: 'invalid' });
    await expect(verify(await sign({ oauth_contract_version: 2 }), 'agent:fixture')).resolves.toEqual({ ok: false, reason: 'invalid' });
    await expect(verify(await sign({ sub: 'local' }), 'agent:fixture')).resolves.toEqual({ ok: false, reason: 'invalid' });
    await expect(verify(await sign({}, { exp: Math.floor(Date.now() / 1000) - 120 }), 'agent:fixture')).resolves.toEqual({ ok: false, reason: 'expired' });
    await expect(verify('not-a-jwt', 'agent:fixture')).resolves.toEqual({ ok: false, reason: 'invalid' });
  });

  it('reports an unreachable JWKS as unavailable', async () => {
    const { privateKey } = await generateKeyPair('RS256');
    const token = await new SignJWT({ agent_instance_id: 'fixture', oauth_contract_version: 1 })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setIssuer(NOUS_PORTAL_ORIGIN).setAudience('agent:fixture').setSubject('nous-user-1')
      .setIssuedAt().setExpirationTime('1h').sign(privateKey);
    const verify = createNousTokenVerifier('http://127.0.0.1:1/jwks');
    await expect(verify(token, 'agent:fixture')).resolves.toEqual({ ok: false, reason: 'unavailable' });
  });
});
