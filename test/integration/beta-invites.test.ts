import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Config } from '../../src/config/env.js';
import { createPrisma } from '../../src/db/client.js';
import { buildServer } from '../../src/http/server.js';
import { IdentityService } from '../../src/modules/auth/identity-service.js';
import { addInvite, isInvited, listInvites, normalizeEmail, revokeInvite } from '../../src/modules/beta/invites.js';
import { InstanceService } from '../../src/modules/instances/instance-service.js';
import { createTestAuth, testConfig } from '../helpers/auth.js';
import { resetDb } from '../helpers/db.js';
import { FakeRuntime } from '../helpers/fake-runtime.js';
import { TEST_MASTER_KEY, seed, silentLogger } from '../helpers/service-env.js';

const prisma = createPrisma(process.env.DATABASE_URL!);
const IMAGE = 'hermes-stub:0.2.0';
const ENV_ONLY = 'env-only@example.test';
const TABLE_ONLY = 'table-only@example.test';
const STRANGER = 'stranger@example.test';

let auth: Awaited<ReturnType<typeof createTestAuth>>;
let s: Awaited<ReturnType<typeof seed>>;

/** Legacy invites must neither gate registration nor bypass capacity. */
function app(cfg: Partial<Config> = {}) {
  const service = new InstanceService({
    prisma, runtime: new FakeRuntime(), image: IMAGE, production: false, logger: silentLogger,
    masterKey: TEST_MASTER_KEY, diskQuota: 'off', egressPolicy: 'off', pollIntervalMs: 10, healthTimeoutMs: 2000,
  });
  return buildServer({
    service, logger: silentLogger,
    config: testConfig(IMAGE, TEST_MASTER_KEY, { betaAllowedEmails: [ENV_ONLY], freeBetaSlots: 0, ...cfg }),
    customer: { verify: auth.verify, identity: new IdentityService({ prisma }), prisma },
  });
}

async function user(email: string) {
  const token = await auth.signToken({ sub: randomUUID(), email });
  return { authorization: `Bearer ${token}` };
}
const plansFor = async (a: ReturnType<typeof app>, headers: Record<string, string>) =>
  ((await a.inject({ method: 'GET', url: '/api/v1/plans', headers })).json().plans as Array<{ slug: string; available: boolean }>).filter((p) => p.available).map((p) => p.slug);
const create = (a: ReturnType<typeof app>, headers: Record<string, string>) =>
  a.inject({ method: 'POST', url: '/api/v1/instances', headers: { ...headers, 'idempotency-key': randomUUID() }, payload: { name: 'agent', planId: s.plan.id } });

describe('beta invite list', () => {
  beforeAll(async () => { auth = await createTestAuth(); });
  beforeEach(async () => { await resetDb(prisma); s = await seed(prisma); });
  afterAll(() => prisma.$disconnect());

  describe('service', () => {
    it('stores the address trimmed and lowercase and matches it any way it is typed', async () => {
      expect(normalizeEmail('  Mixed.Case@Example.TEST ')).toBe('mixed.case@example.test');
      const row = await addInvite(prisma, { email: '  Mixed.Case@Example.TEST ', note: 'friend', addedBy: 'admin@example.test' });
      expect(row).toMatchObject({ email: 'mixed.case@example.test', note: 'friend', addedBy: 'admin@example.test', revokedAt: null });
      expect(await isInvited(prisma, 'MIXED.case@example.test')).toBe(true);
      expect(await isInvited(prisma, 'someone-else@example.test')).toBe(false);
    });

    it('adding the same address twice keeps one row', async () => {
      const first = await addInvite(prisma, { email: TABLE_ONLY });
      const second = await addInvite(prisma, { email: TABLE_ONLY.toUpperCase(), note: 'again' });
      expect(second.id).toBe(first.id);
      expect(await prisma.betaInvite.count()).toBe(1);
      expect(second.note).toBe('again');
    });

    it('revokes without deleting, reports whether anything was revoked, and re-adding restores access', async () => {
      await addInvite(prisma, { email: TABLE_ONLY });
      expect(await revokeInvite(prisma, TABLE_ONLY)).toBe(true);
      expect(await isInvited(prisma, TABLE_ONLY)).toBe(false);
      expect(await revokeInvite(prisma, TABLE_ONLY)).toBe(false);
      expect(await revokeInvite(prisma, 'never-invited@example.test')).toBe(false);
      expect(await prisma.betaInvite.count()).toBe(1);
      await addInvite(prisma, { email: TABLE_ONLY });
      expect(await isInvited(prisma, TABLE_ONLY)).toBe(true);
    });

    it('sets a 14-day default expiry, blocks expired invites, and refreshes expiry on re-invite', async () => {
      const t0 = new Date('2026-12-01T00:00:00.000Z');
      const row = await addInvite(prisma, { email: TABLE_ONLY, now: t0 });
      expect(row.expiresAt?.toISOString()).toBe('2026-12-15T00:00:00.000Z');
      expect(await isInvited(prisma, TABLE_ONLY, new Date('2026-12-14T23:59:59.000Z'))).toBe(true);
      expect(await isInvited(prisma, TABLE_ONLY, new Date('2026-12-15T00:00:00.000Z'))).toBe(false);
      const renewed = await addInvite(prisma, { email: TABLE_ONLY, expiresInDays: 7, now: new Date('2026-12-16T00:00:00.000Z') });
      expect(renewed.expiresAt?.toISOString()).toBe('2026-12-23T00:00:00.000Z');
      expect(await isInvited(prisma, TABLE_ONLY, new Date('2026-12-16T00:00:01.000Z'))).toBe(true);
    });

    it('lists active invites newest first, and revoked ones only on request', async () => {
      await addInvite(prisma, { email: 'a@example.test' });
      await new Promise((r) => setTimeout(r, 5));
      await addInvite(prisma, { email: 'b@example.test' });
      await addInvite(prisma, { email: 'c@example.test' });
      await revokeInvite(prisma, 'b@example.test');
      expect((await listInvites(prisma)).map((r) => r.email)).toEqual(['c@example.test', 'a@example.test']);
      expect((await listInvites(prisma, { includeRevoked: true })).map((r) => r.email).sort()).toEqual(['a@example.test', 'b@example.test', 'c@example.test']);
    });
  });

  describe('customer API at official launch', () => {
    it('does not let invites bypass exhausted server capacity', async () => {
      const a = app({ maxTotalInstances: 1 });
      expect((await create(a, await user('first@example.test'))).statusCode).toBe(202);
      for (const email of [ENV_ONLY, TABLE_ONLY.toUpperCase(), STRANGER]) {
        const h = await user(email);
        expect(await plansFor(a, h)).toEqual([]);
        const res = await create(a, h);
        expect(res.statusCode).toBe(409);
        expect(res.json().error.code).toBe('capacity_full');
      }
      expect(await prisma.instance.count()).toBe(1);
    });

    it('lets any signed-in customer take a free slot when free slots are open, regardless of invites', async () => {
      const a = app({ freeBetaSlots: 0, maxTotalInstances: 1 });
      const h = await user(STRANGER);
      expect(await plansFor(a, h)).toEqual(['test-small']);
      expect((await create(a, h)).statusCode).toBe(202);
      // The second customer sees the slot is full, whether or not they hold an invite.
      const invited = await user(ENV_ONLY);
      expect(await plansFor(a, invited)).toEqual([]);
      expect((await create(a, invited)).statusCode).toBe(409);
    });

    it('never lets a customer create a priced plan through this route; only an admin may', async () => {
      const ADMIN = 'boss@example.test';
      const paid = await prisma.plan.create({ data: { slug: 'paid', name: 'Paid', cpuMillis: 1000, memoryMb: 1024, pids: 256, storageMb: 1024, monthlyPriceIdr: 25_000 } });
      const a = app({ freeBetaSlots: 1, adminEmails: [ADMIN] });
      const createPaid = (headers: Record<string, string>) =>
        a.inject({ method: 'POST', url: '/api/v1/instances', headers: { ...headers, 'idempotency-key': randomUUID() }, payload: { name: 'agent', planId: paid.id } });
      for (const email of [ENV_ONLY, TABLE_ONLY, STRANGER]) {
        const res = await createPaid(await user(email));
        expect(res.statusCode).toBe(403);
        expect(res.json().error.code).toBe('provisioning_not_enabled');
      }
      expect(await prisma.instance.count()).toBe(0);
      // The admin keeps direct creation for testing, matched case-insensitively.
      expect((await createPaid(await user('Boss@Example.Test'))).statusCode).toBe(202);
    });
  });
});
