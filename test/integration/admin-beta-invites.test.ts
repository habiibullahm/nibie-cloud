import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Config } from '../../src/config/env.js';
import { createPrisma } from '../../src/db/client.js';
import { buildServer } from '../../src/http/server.js';
import { AuditService } from '../../src/modules/admin/audit-service.js';
import { IdentityService } from '../../src/modules/auth/identity-service.js';
import { InstanceService } from '../../src/modules/instances/instance-service.js';
import { maskEmail } from '../../src/modules/beta/invites.js';
import type { Mailer, MailMessage } from '../../src/modules/billing/mailer.js';
import { createTestAuth, testConfig } from '../helpers/auth.js';
import { resetDb } from '../helpers/db.js';
import { FakeRuntime } from '../helpers/fake-runtime.js';
import { TEST_MASTER_KEY, seed, silentLogger } from '../helpers/service-env.js';

const prisma = createPrisma(process.env.DATABASE_URL!);
const IMAGE = 'hermes-stub:0.2.0';
const BOSS = 'boss@nibie.app';
const ENV_INVITED = 'env-invited@example.test';
const GUEST = 'guest@example.test';

let auth: Awaited<ReturnType<typeof createTestAuth>>;

function app(cfg: Partial<Config> = {}, mailer: Mailer | null = null) {
  const service = new InstanceService({ prisma, runtime: new FakeRuntime(), image: IMAGE, production: false, logger: silentLogger, masterKey: TEST_MASTER_KEY, diskQuota: 'off', egressPolicy: 'off' });
  return buildServer({
    service, logger: silentLogger,
    config: testConfig(IMAGE, TEST_MASTER_KEY, { adminEmails: [BOSS], betaAllowedEmails: [ENV_INVITED], freeBetaSlots: 0, ...cfg }),
    customer: { verify: auth.verify, identity: new IdentityService({ prisma }), prisma },
    admin: { verify: auth.verify, prisma, audit: new AuditService({ prisma }) },
    mailer,
  });
}

const as = async (email: string, aal: string | null = 'aal2') => ({ authorization: `Bearer ${await auth.signToken({ sub: randomUUID(), email, aal })}` });
const invite = (a: ReturnType<typeof app>, headers: Record<string, string>, body: unknown) =>
  a.inject({ method: 'POST', url: '/api/v1/admin/beta-invites', headers, payload: body as object });
const revoke = (a: ReturnType<typeof app>, headers: Record<string, string>, id: string, body: unknown = { reason: 'no longer needed' }) =>
  a.inject({ method: 'POST', url: `/api/v1/admin/beta-invites/${id}/revoke`, headers, payload: body as object });
const list = (a: ReturnType<typeof app>, headers: Record<string, string>) =>
  a.inject({ method: 'GET', url: '/api/v1/admin/beta-invites', headers });

describe('admin beta invites', () => {
  beforeAll(async () => { auth = await createTestAuth(); });
  beforeEach(async () => { await resetDb(prisma); await seed(prisma); });
  afterAll(() => prisma.$disconnect());

  it('refuses everyone but an allowlisted admin with a second factor', async () => {
    const a = app();
    expect((await a.inject({ method: 'GET', url: '/api/v1/admin/beta-invites' })).statusCode).toBe(401);
    expect((await list(a, await as(GUEST))).statusCode).toBe(403);
    const mfa = await list(a, await as(BOSS, 'aal1'));
    expect(mfa.statusCode).toBe(403);
    expect(mfa.json().error.code).toBe('mfa_required');
    expect((await invite(a, await as(GUEST), { email: 'x@example.test', reason: 'test reason' })).statusCode).toBe(403);
    expect((await invite(a, await as(BOSS, 'aal1'), { email: 'x@example.test', reason: 'test reason' })).statusCode).toBe(403);
    expect(await prisma.betaInvite.count()).toBe(0);
  });

  it('lists the database invites with the env list and the slot count, and records the read', async () => {
    await prisma.betaInvite.create({ data: { email: 'a@example.test', note: 'friend' } });
    const res = await list(app(), await as(BOSS));
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.fromEnv).toEqual([maskEmail(ENV_INVITED)]);
    expect(JSON.stringify(body)).not.toContain('a@example.test');
    expect(JSON.stringify(body)).not.toContain(ENV_INVITED);
    expect(body.freeBetaSlots).toBe(0);
    expect(body.counts).toEqual({ active: 1, expired: 0, revoked: 0 });
    expect(body.invites).toHaveLength(1);
    expect(body.invites[0]).toMatchObject({ email: '*@example.test', note: 'friend', revokedAt: null, expired: false });
    await new Promise((r) => setTimeout(r, 100));
    expect(await prisma.auditLog.count({ where: { action: 'GET /api/v1/admin/beta-invites' } })).toBe(1);
  });

  it('reports expired flags per invite and counts across active, expired and revoked rows', async () => {
    const past = new Date(Date.now() - 86_400_000);
    const future = new Date(Date.now() + 86_400_000);
    await prisma.betaInvite.createMany({
      data: [
        { email: 'active@example.test', expiresAt: future },
        { email: 'forever@example.test', expiresAt: null },
        { email: 'expired@example.test', expiresAt: past },
        { email: 'revoked@example.test', expiresAt: past, revokedAt: past },
      ],
    });
    const res = await list(app(), await as(BOSS));
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      counts: { active: number; expired: number; revoked: number };
      invites: { email: string; expired: boolean; revokedAt: string | null }[];
    };
    expect(body.counts).toEqual({ active: 2, expired: 1, revoked: 1 });
    expect(body.invites.find((i) => i.email === maskEmail('active@example.test'))?.expired).toBe(false);
    expect(body.invites.find((i) => i.email === maskEmail('forever@example.test'))?.expired).toBe(false);
    expect(body.invites.find((i) => i.email === maskEmail('expired@example.test'))?.expired).toBe(true);
    expect(body.invites.find((i) => i.email === maskEmail('revoked@example.test'))?.expired).toBe(false);
  });

  it('adds an invite with the admin as author, normalizes the email and writes one audit entry with the reason', async () => {
    const res = await invite(app(), await as(BOSS), { email: '  New.Person@Example.TEST ', note: ' met at demo ', reason: 'asked on telegram' });
    expect(res.statusCode).toBe(201);
    expect(res.json().invite).toMatchObject({ email: 'n********n@example.test', note: 'met at demo', addedBy: 'b**s@nibie.app', revokedAt: null });
    expect(res.body).not.toContain('new.person@example.test');
    const rows = await prisma.auditLog.findMany({ where: { targetType: 'beta_invite' } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actorEmail: BOSS, action: 'POST /beta-invites', reason: 'asked on telegram', targetId: res.json().invite.id });
    expect(rows[0]!.detail).toEqual({ email: 'new.person@example.test', expiresAt: expect.any(String) });
  });

  it('emails the invited address and reports it; a failed or missing mailer still saves the invite', async () => {
    const sent: MailMessage[] = [];
    const ok: Mailer = { enabled: true, send: async (m) => { sent.push(m); } };
    const res = await invite(app({}, ok), await as(BOSS), { email: 'mail-me@example.test', note: 'secret note', reason: 'asked on telegram' });
    expect(res.statusCode).toBe(201);
    expect(res.json().emailSent).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe('mail-me@example.test');
    expect(sent[0]!.text).toContain('/dashboard/register');
    expect(sent[0]!.html).toBeUndefined();
    expect(sent[0]!.replyTo).toBeUndefined();
    expect(sent[0]!.text).not.toContain('secret note');
    expect(sent[0]!.text).not.toContain('asked on telegram');

    // With a support contact email set in the panel, replies go there, never to the admin who sent the invite.
    await prisma.supportContact.create({ data: { id: 1, email: 'help@example.test' } });
    await invite(app({}, ok), await as(BOSS), { email: 'reply-me@example.test', reason: 'asked on telegram' });
    expect(sent[1]!.replyTo).toBe('help@example.test');
    expect(sent[1]!.text).toContain('Balas email ini');

    const broken: Mailer = { enabled: true, send: async () => { throw new Error('smtp down'); } };
    const failed = await invite(app({}, broken), await as(BOSS), { email: 'smtp-down@example.test', reason: 'asked on telegram' });
    expect(failed.statusCode).toBe(201);
    expect(failed.json().emailSent).toBe(false);

    const none = await invite(app(), await as(BOSS), { email: 'no-mailer@example.test', reason: 'asked on telegram' });
    expect(none.statusCode).toBe(201);
    expect(none.json().emailSent).toBe(false);
    expect(await prisma.betaInvite.count()).toBe(4);
  });

  it('rejects a bad email, a missing or short reason and unknown fields, and writes nothing', async () => {
    const a = app();
    const h = await as(BOSS);
    for (const body of [
      { email: 'not-an-email', reason: 'long enough' },
      { email: 'ok@example.test' },
      { email: 'ok@example.test', reason: 'x' },
      { email: 'ok@example.test', reason: 'long enough', extra: 1 },
      { email: 'ok@example.test', reason: 'x'.repeat(501) },
    ]) {
      expect((await invite(a, h, body)).statusCode).toBe(400);
    }
    expect(await prisma.betaInvite.count()).toBe(0);
    expect(await prisma.auditLog.count({ where: { targetType: 'beta_invite' } })).toBe(0);
  });

  it('inviting the same address again keeps one row', async () => {
    const a = app();
    const h = await as(BOSS);
    const first = await invite(a, h, { email: GUEST, reason: 'first time' });
    const second = await invite(a, h, { email: GUEST.toUpperCase(), reason: 'second time' });
    expect(second.json().invite.id).toBe(first.json().invite.id);
    expect(await prisma.betaInvite.count()).toBe(1);
  });

  it('revokes an invite, records it once, and a second revoke changes and records nothing', async () => {
    const a = app();
    const h = await as(BOSS);
    const id = (await invite(a, h, { email: GUEST, reason: 'let in' })).json().invite.id as string;
    const res = await revoke(a, h, id, { reason: 'left the beta' });
    expect(res.statusCode).toBe(200);
    expect(res.json().invite.revokedAt).not.toBeNull();
    expect((await revoke(a, h, id)).statusCode).toBe(200);
    const audits = await prisma.auditLog.findMany({ where: { action: 'POST /beta-invites/:inviteId/revoke' } });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ reason: 'left the beta', targetId: id });
    expect((await revoke(a, h, randomUUID())).statusCode).toBe(404);
    expect((await revoke(a, h, 'not-a-uuid')).statusCode).toBe(400);
    expect((await revoke(a, h, id, {})).statusCode).toBe(400);
  });

  it('does not gate customer plans at official launch: adding or revoking an invite leaves availability unchanged', async () => {
    const a = app();
    const boss = await as(BOSS);
    const guest = await as(GUEST, 'aal1');
    const plans = async () => ((await a.inject({ method: 'GET', url: '/api/v1/plans', headers: guest })).json().plans as Array<{ available: boolean }>).filter((p) => p.available).length;
    expect(await plans()).toBe(1);
    const id = (await invite(a, boss, { email: GUEST, reason: 'registration email' })).json().invite.id as string;
    expect(await plans()).toBe(1);
    await revoke(a, boss, id);
    expect(await plans()).toBe(1);
  });
});
