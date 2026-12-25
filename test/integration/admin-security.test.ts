import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrisma } from '../../src/db/client.js';
import { buildServer } from '../../src/http/server.js';
import { AuditService } from '../../src/modules/admin/audit-service.js';
import { createKey } from '../../src/modules/admin/api-keys.js';
import { IdentityService } from '../../src/modules/auth/identity-service.js';
import { InstanceService } from '../../src/modules/instances/instance-service.js';
import { securityAlerts } from '../../src/modules/ops/security-alerts.js';
import { createTestAuth, testConfig } from '../helpers/auth.js';
import { resetDb } from '../helpers/db.js';
import { FakeRuntime } from '../helpers/fake-runtime.js';
import { TEST_MASTER_KEY, seed, silentLogger } from '../helpers/service-env.js';

const prisma = createPrisma(process.env.DATABASE_URL!);
const IMAGE = 'hermes-stub:0.2.0';
const BOSS = 'boss@nibie.app';
const BOSS_ID = randomUUID();
const URL = '/api/v1/admin/security';
const HOUR = 3_600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString();

let auth: Awaited<ReturnType<typeof createTestAuth>>;
let app: ReturnType<typeof buildServer>;

const session = async (email = BOSS, aal = 'aal2') => ({ authorization: `Bearer ${await auth.signToken({ sub: email === BOSS ? BOSS_ID : randomUUID(), email, aal })}` });
const keyOf = async (scope: 'FULL' | 'READ' | 'SECURITY_INGEST') =>
  ({ authorization: `Bearer ${(await createKey(prisma, { name: scope, scope, expiresInDays: 30, createdByUserId: BOSS_ID, createdByEmail: BOSS })).plaintext}` });
const get = (path: string, headers: Record<string, string>) => app.inject({ method: 'GET', url: URL + path, headers });
const post = (path: string, headers: Record<string, string>, payload: object) => app.inject({ method: 'POST', url: URL + path, headers, payload });

const A = 'NF-aaaaaaaaaaaa';
const B = 'NF-bbbbbbbbbbbb';
const finding = (id: string, more: object = {}) => ({ id, severity: 'high', rule: 'branch_unprotected', path: 'api', detail: 'main accepts a force push', count: 1, ...more });
const control = (id: string, findings: object[], more: object = {}) =>
  ({ id, title: 'Default branches', status: findings.length ? 'fail' : 'pass', complete: true, summary: `${findings.length} finding(s)`, findings, ...more });
const report = (hours: number, controls: object[], more: object = {}) =>
  ({ schema: 'nibie.harness.evidence/v1', product: 'demo-platform', profile: 'platform', generatedAt: ago(hours), durationMs: 900, result: 'pass', controls, ...more });
const audit = { schema: 'nibie.security.audit/v1', product: 'demo-company', auditedAt: '2026-12-24T00:00:00.000Z', findings: [
  { id: 'DEMO-SEC-001', title: 'Old weakness', severity: 'high', confidence: 'Confirmed', evidence: 'Seen in the audit', remediation: 'Fix it', firstSeenAt: '2026-12-24T00:00:00.000Z' }] };

describe('Security Center', () => {
  beforeAll(async () => { auth = await createTestAuth(); });
  beforeEach(async () => {
    await resetDb(prisma);
    await seed(prisma);
    const service = new InstanceService({ prisma, runtime: new FakeRuntime(), image: IMAGE, production: false, logger: silentLogger, masterKey: TEST_MASTER_KEY, diskQuota: 'off', egressPolicy: 'off' });
    app = buildServer({
      service, logger: silentLogger, config: testConfig(IMAGE, TEST_MASTER_KEY, { adminEmails: [BOSS] }),
      customer: { verify: auth.verify, identity: new IdentityService({ prisma }), prisma },
      admin: { verify: auth.verify, prisma, audit: new AuditService({ prisma }) },
    });
  });
  afterAll(() => prisma.$disconnect());

  it('shows findings to an admin with a second factor and to nobody else', async () => {
    expect((await post('/scans', await session(), report(1, [control('PLT-BRANCH-01', [finding(A)])]))).statusCode).toBe(201);
    const id = (await prisma.securityFinding.findFirstOrThrow()).id;
    const accept = { until: new Date(Date.now() + 24 * HOUR).toISOString(), reason: 'try it' };
    const outsiders: [string, Record<string, string>][] = [
      ['nobody', {}], ['a customer', await session('customer@example.test')], ['an admin without a second factor', await session(BOSS, 'aal1')],
      ['a full key', await keyOf('FULL')], ['a read key', await keyOf('READ')], ['a scanner key', await keyOf('SECURITY_INGEST')],
    ];
    for (const [who, headers] of outsiders) {
      for (const res of [await get('/overview', headers), await get('/findings', headers), await get('/scans', headers), await post(`/findings/${id}/accept`, headers, accept)]) {
        expect([401, 403], who).toContain(res.statusCode);
        expect(res.body, who).not.toContain('force push');
      }
    }
    // The customer API knows nothing of it either.
    const customer = await app.inject({ method: 'GET', url: '/api/v1/security/findings', headers: await session('customer@example.test') });
    expect(customer.statusCode).toBe(404);
    const mine = await get('/findings', await session());
    expect(mine.json().findings).toMatchObject([{ externalId: A, severity: 'high', source: 'SCAN' }]);
    expect(mine.headers['cache-control']).toBe('no-store');
  });

  it('a scanner key can report and do nothing else; a read key changes nothing', async () => {
    const scanner = await keyOf('SECURITY_INGEST');
    const sent = await post('/scans', scanner, report(1, [control('PLT-BRANCH-01', [finding(A)])]));
    expect(sent.statusCode).toBe(201);
    expect(sent.json()).toMatchObject({ new: 1, passed: false });
    expect(sent.body).not.toContain('force push');
    const reader = await keyOf('READ');
    const call = (method: 'GET' | 'POST', path: string, headers: Record<string, string>, payload?: object) => app.inject({ method, url: `/api/v1/admin${path}`, headers, ...(payload ? { payload } : {}) });
    for (const res of [
      await call('GET', '/overview', scanner), await call('GET', '/customers', scanner), await call('POST', '/mcp', scanner, {}),
      await call('POST', '/beta-invites', scanner, { email: 'a@example.test', reason: 'nope' }), await call('POST', '/beta-invites', reader, { email: 'a@example.test', reason: 'nope' }),
      await call('POST', '/security/scans', reader, report(0.5, [control('PLT-BRANCH-01', [])])),
    ]) {
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('key_scope');
    }
    expect((await call('GET', '/overview', reader)).statusCode).toBe(200);
    expect(await prisma.betaInvite.count()).toBe(0);
  });

  it('stores a repeated scan once and tracks new, resolved and returning findings', async () => {
    const h = await session();
    const first = report(5, [control('PLT-BRANCH-01', [finding(A), finding(B)])]);
    expect((await post('/scans', h, first)).json()).toMatchObject({ duplicate: false, new: 2 });
    expect((await post('/scans', h, first)).json()).toMatchObject({ duplicate: true });
    expect((await post('/scans', h, report(4, [control('PLT-BRANCH-01', [finding(A), finding(B)])]))).json()).toMatchObject({ new: 0, resolved: 0 });
    expect(await prisma.securityFinding.count()).toBe(2);
    expect(await prisma.securityScan.count()).toBe(2);

    expect((await post('/scans', h, report(3, [control('PLT-BRANCH-01', [finding(A)])]))).json()).toMatchObject({ resolved: 1 });
    expect((await get('/findings?state=resolved', h)).json().findings).toMatchObject([{ externalId: B }]);
    expect((await post('/scans', h, report(2, [control('PLT-BRANCH-01', [finding(A), finding(B)])]))).json()).toMatchObject({ new: 0, regressed: 1 });
    const back = await prisma.securityFinding.findFirstOrThrow({ where: { externalId: B } });
    expect(back).toMatchObject({ resolvedAt: null, firstSeenAt: new Date(first.generatedAt) });
    expect(back.regressedAt).not.toBeNull();
    // An old report arriving late must not overwrite what is known now.
    expect((await post('/scans', h, report(2.5, [control('PLT-BRANCH-01', [])]))).statusCode).toBe(409);
  });

  it('a check without an answer never passes and never closes a finding, whatever the report claims', async () => {
    const h = await session();
    await post('/scans', h, report(9, [control('PLT-BRANCH-01', [finding(A)])]));
    const claims = [
      control('PLT-BRANCH-01', [], { status: 'not_run' }), control('PLT-BRANCH-01', [], { status: 'fail' }),
      control('PLT-BRANCH-01', [], { complete: false }), control('PLT-BRANCH-01', [], { status: 'not_configured' }),
    ];
    for (const [i, c] of claims.entries()) {
      expect((await post('/scans', h, report(8 - i, [c]))).json()).toMatchObject({ passed: false, complete: false, resolved: 0 });
    }
    const overview = (await get('/overview', h)).json();
    expect(overview.live.high).toBe(1);
    expect(overview.gaps).toMatchObject([{ id: 'PLT-BRANCH-01' }]);
    expect(overview.lastCompleteScan.observedAt).toBe((await prisma.securityScan.findFirstOrThrow({ orderBy: { observedAt: 'asc' } })).observedAt.toISOString());
    expect(overview.categories.find((c: { category: string }) => c.category === 'dependencies').state).toBe('none');
    expect((await post('/scans', h, report(-3, [control('PLT-BRANCH-01', [])]))).statusCode).toBe(400);
  });

  it('keeps imported audits apart from scans, with their own dates', async () => {
    const h = await session();
    expect((await post('/scans', h, audit)).statusCode).toBe(201);
    const overview = (await get('/overview', h)).json();
    expect(overview).toMatchObject({ live: { high: 0 }, historical: { high: 1 }, products: [], lastCompleteScan: null, lastAudit: { observedAt: audit.auditedAt } });
    expect((await get('/findings', h)).json().findings).toMatchObject([{ externalId: 'DEMO-SEC-001', source: 'AUDIT', firstSeenAt: audit.auditedAt }]);
    // A scan of the same product cannot close an audit finding.
    await post('/scans', h, report(1, [control('AUD-ANY-01', [])], { product: 'demo-company' }));
    expect(await prisma.securityFinding.count({ where: { resolvedAt: null } })).toBe(1);
    const fixed = { ...audit, auditedAt: '2026-12-24T12:00:00.000Z', findings: [{ ...audit.findings[0], resolvedAt: '2026-12-24T12:00:00.000Z' }] };
    expect((await post('/scans', h, fixed)).json()).toMatchObject({ new: 0, resolved: 1 });
  });

  it('never stores an address or a credential, even from a faulty reporter', async () => {
    const h = await session();
    const token = `ghp_${'a1B2'.repeat(9)}`;
    const leak = `found person@gmail.com with ${token} at postgres://user:hunter22@db/x and Bearer abcdefgh12345678`;
    await post('/scans', h, report(1, [control('SEC-PII-01', [finding(A, { path: `dump/person@gmail.com-${token}`, detail: leak })], { summary: leak, title: leak })]));
    const stored = JSON.stringify([await prisma.securityFinding.findMany(), await prisma.securityScan.findMany(), await prisma.auditLog.findMany()]);
    for (const secret of ['person@gmail.com', token, 'hunter22', 'abcdefgh12345678']) expect(stored).not.toContain(secret);
    expect(stored).toContain('[email]');
  });

  it('accepts a risk only with a reason and an end date, and reopens it afterwards', async () => {
    const h = await session();
    await post('/scans', h, report(3, [control('PLT-BRANCH-01', [finding(A)])]));
    const { id } = await prisma.securityFinding.findFirstOrThrow();
    const until = (days: number) => new Date(Date.now() + days * 24 * HOUR).toISOString();
    for (const body of [{ until: until(30) }, { until: until(400), reason: 'too long' }, { until: until(-1), reason: 'already over' }]) {
      expect((await post(`/findings/${id}/accept`, h, body)).statusCode).toBe(400);
    }
    expect((await post(`/findings/${id}/accept`, h, { until: until(30), reason: 'plan has no rules' })).statusCode).toBe(200);
    expect((await get('/findings', h)).json().findings).toEqual([]);
    expect((await get('/findings?state=accepted', h)).json().findings).toHaveLength(1);
    expect(await prisma.auditLog.count({ where: { action: 'POST /security/findings/:id/accept', targetId: id } })).toBe(1);
    // Still reported by the next scan: it stays accepted.
    await post('/scans', h, report(2, [control('PLT-BRANCH-01', [finding(A)])]));
    expect((await get('/findings', h)).json().findings).toEqual([]);
    await prisma.securityFinding.update({ where: { id }, data: { acceptedUntil: new Date(Date.now() - HOUR) } });
    expect((await get('/findings', h)).json().findings).toHaveLength(1);
  });

  it('tells the operator about news, silence, gaps, backups and ending acceptances, without details', async () => {
    const h = await session();
    const keys = async (now = new Date()) => (await securityAlerts(prisma, now)).map((a) => a.key.split(':')[0]).sort();
    expect(await keys()).toEqual([]);
    await post('/scans', h, audit);
    expect(await keys()).toEqual([]);
    await post('/scans', h, report(1, [control('PLT-BACKUP-01', [finding(A, { rule: 'backup_missing' })]), control('PLT-BRANCH-01', [], { status: 'not_run', complete: false })]));
    expect(await keys()).toEqual(['security-backup', 'security-incomplete', 'security-new']);
    expect(await keys(new Date(Date.now() + 48 * HOUR))).toEqual(['security-backup', 'security-stale']);
    await prisma.securityFinding.updateMany({ where: { externalId: A }, data: { acceptedUntil: new Date(Date.now() + 48 * HOUR) } });
    expect(await keys()).toEqual(['security-accept-ending', 'security-incomplete']);
    expect(JSON.stringify(await securityAlerts(prisma, new Date()))).not.toContain('force push');
  });
});
