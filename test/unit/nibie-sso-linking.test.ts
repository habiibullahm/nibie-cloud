import { randomUUID } from 'node:crypto';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWK } from 'jose';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { IdentityService } from '../../src/modules/auth/identity-service.js';
import { createTokenVerifier } from '../../src/modules/auth/token-verifier.js';

const SUPABASE_URL = 'https://abcd.supabase.co';
const ISSUER = `${SUPABASE_URL}/auth/v1`;

let privateKey: CryptoKey;
let publicJwk: JWK;
let verify: ReturnType<typeof createTokenVerifier>;

beforeAll(async () => {
  const pair = await generateKeyPair('ES256');
  privateKey = pair.privateKey;
  publicJwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'ES256', use: 'sig' };
  verify = createTokenVerifier({ supabaseUrl: SUPABASE_URL, keys: createLocalJWKSet({ keys: [publicJwk] }) });
});

describe('D10 tamper-proof router_user_id claims and tenant linking', () => {
  it('reads routerUserId strictly from app_metadata and ignores spoofed user_metadata', async () => {
    const sub = randomUUID();
    const validJwt = await new SignJWT({
      role: 'authenticated',
      email: 'alice@example.test',
      aal: 'aal1',
      app_metadata: { router_user_id: 'router-user-42' },
      user_metadata: { router_user_id: 'spoofed-attacker-id' },
    })
      .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
      .setSubject(sub)
      .setIssuer(ISSUER)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

    const claims = await verify(validJwt);
    expect(claims.routerUserId).toBe('router-user-42');

    const spoofedOnlyJwt = await new SignJWT({
      role: 'authenticated',
      email: 'mallory@example.test',
      aal: 'aal1',
      user_metadata: { router_user_id: 'spoofed-id' },
    })
      .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
      .setSubject(randomUUID())
      .setIssuer(ISSUER)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

    const spoofClaims = await verify(spoofedOnlyJwt);
    expect(spoofClaims.routerUserId).toBeUndefined();
  });

  it('links tenant.routerUserId on existing tenant only when unset and unowned', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const mockPrisma = {
      tenantMember: {
        findUnique: vi.fn().mockResolvedValue({
          tenantId: 'tenant-1',
          userId: 'user-1',
          user: { id: 'user-1', email: 'alice@example.test' },
          tenant: { routerUserId: null },
        }),
      },
      user: { update: vi.fn() },
      tenant: { findFirst, updateMany },
    };

    const service = new IdentityService({ prisma: mockPrisma as never });
    const principal = await service.resolve({
      userId: 'user-1',
      email: 'alice@example.test',
      routerUserId: 'router-user-42',
    });

    expect(principal).toEqual({ userId: 'user-1', tenantId: 'tenant-1', email: 'alice@example.test' });
    expect(findFirst).toHaveBeenCalledWith({ where: { routerUserId: 'router-user-42' }, select: { id: true } });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'tenant-1', routerUserId: null },
      data: { routerUserId: 'router-user-42' },
    });
  });

  it('never overwrites an already-linked tenant.routerUserId or links a conflicting owner', async () => {
    const updateMany = vi.fn();
    const mockPrisma = {
      tenantMember: {
        findUnique: vi.fn().mockResolvedValue({
          tenantId: 'tenant-1',
          userId: 'user-1',
          user: { id: 'user-1', email: 'alice@example.test' },
          tenant: { routerUserId: 'existing-router-id' },
        }),
      },
      user: { update: vi.fn() },
      tenant: { findFirst: vi.fn(), updateMany },
    };

    const service = new IdentityService({ prisma: mockPrisma as never });
    await service.resolve({
      userId: 'user-1',
      email: 'alice@example.test',
      routerUserId: 'different-router-id',
    });
    expect(updateMany).not.toHaveBeenCalled();

    mockPrisma.tenantMember.findUnique.mockResolvedValue({
      tenantId: 'tenant-2',
      userId: 'user-2',
      user: { id: 'user-2', email: 'bob@example.test' },
      tenant: { routerUserId: null },
    });
    mockPrisma.tenant.findFirst.mockResolvedValue({ id: 'tenant-1' });
    await service.resolve({
      userId: 'user-2',
      email: 'bob@example.test',
      routerUserId: 'existing-router-id',
    });
    expect(updateMany).not.toHaveBeenCalled();
  });
});
