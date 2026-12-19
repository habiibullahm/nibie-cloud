import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Config } from '../../src/config/env.js';
import { createPrisma } from '../../src/db/client.js';
import { buildServer } from '../../src/http/server.js';
import { AuditService } from '../../src/modules/admin/audit-service.js';
import { IdentityService } from '../../src/modules/auth/identity-service.js';
import { InstanceService } from '../../src/modules/instances/instance-service.js';
import { createTestAuth, testConfig } from '../helpers/auth.js';
import { resetDb } from '../helpers/db.js';
import { FakeRuntime } from '../helpers/fake-runtime.js';
import { TEST_MASTER_KEY, seed, silentLogger } from '../helpers/service-env.js';

import { renderManagedEmail } from '../../src/modules/billing/managed-email.js';
import { renderEmail } from '../../src/modules/billing/email-templates.js';

const prisma = createPrisma(process.env.DATABASE_URL!);
const IMAGE = 'hermes-stub:0.2.0';
const BOSS = 'boss@nibie.app';
const BOSS_ID = randomUUID();

let auth: Awaited<ReturnType<typeof createTestAuth>>;

function app(cfg: Partial<Config> = {}) {
  const service = new InstanceService({ prisma, runtime: new FakeRuntime(), image: IMAGE, production: false, logger: silentLogger, masterKey: TEST_MASTER_KEY, diskQuota: 'off', egressPolicy: 'off' });
  return buildServer({
    service, logger: silentLogger,
    config: testConfig(IMAGE, TEST_MASTER_KEY, { adminEmails: [BOSS], ...cfg }),
    customer: { verify: auth.verify, identity: new IdentityService({ prisma }), prisma },
    admin: { verify: auth.verify, prisma, audit: new AuditService({ prisma }) },
  });
}
type App = ReturnType<typeof app>;

const session = async (aal = 'aal2') => ({ authorization: `Bearer ${await auth.signToken({ sub: BOSS_ID, email: BOSS, aal })}` });
const bearer = (key: string) => ({ authorization: `Bearer ${key}` });
const createKey = (a: App, headers: Record<string, string>, body: unknown = { name: 'laptop', expiresInDays: 30, reason: 'claude code mcp' }) =>
  a.inject({ method: 'POST', url: '/api/v1/admin/api-keys', headers, payload: body as object });
describe('managed lifecycle email', () => {
  beforeAll(async () => { auth = await createTestAuth(); });
  beforeEach(async () => { await resetDb(prisma); await seed(prisma); });
  afterAll(() => prisma.$disconnect());

  it('requires a panel session, checks revisions and retains the mandatory copy', async () => {
    const a = app();
    const url = '/api/v1/admin/email-templates';
    const kind = 'trial_ended';
    const headers = await session();
    const ctx = { instanceName: '<b>Demo</b>', periodEnd: null, dataUntil: new Date('2030-01-01'), dashboardUrl: 'https://example.com' };
    const render = () => renderManagedEmail(prisma, kind, ctx, 'demo@example.com');
    const post = (payload: object, h = headers) => a.inject({ method: 'POST', url: url + '/' + kind, headers: h, payload });
    const body = { subject: 'Judul khusus', html: '<table role="presentation"><tr><td style="padding:16px;background:#ffffff"><p>Halo {{ .InstanceName }}</p>{{ .Content }}<p>{{ .SiteName }} {{ .Email }}</p></td></tr></table>', reason: 'Edit pembuka', updatedAt: null };
    await prisma.emailTemplate.deleteMany({ where: { kind } });
    try {
      expect(await render()).toEqual(renderEmail(kind, ctx));
      const key = bearer((await createKey(a, headers)).json().plaintext);
      for (const h of [key, await session('aal1')]) {
        expect((await a.inject({ url, headers: h })).statusCode).toBe(403);
        expect((await post(body, h)).statusCode).toBe(403);
      }
      const templates = (await a.inject({ url, headers })).json().templates;
      expect(templates).toHaveLength(18);
      for (const template of templates) {
        expect(template.defaultHtml.match(/{{ \.Content }}/g)).toHaveLength(1);
        expect(template.variables).toMatchObject({ SiteName: 'Nibie Cloud', Email: 'demo@example.com' });
        expect(template.contentHtml).toContain('<p');
      }
      for (const html of [
        '<script>x</script>', '<div style="display:none">x</div>',
        '<a href="https://example.org">x</a>', '{{ .Secret }}', '<img src="x">',
        '<div style="background:url(https://example.org)">x</div>', '<p onclick="x()">x</p>',
        '{{ .Content }}',
      ]) {
        expect((await post({ ...body, html: html + '{{ .Content }}' })).statusCode).toBe(400);
      }
      expect((await post({ ...body, html: '<p>Tanpa rincian</p>' })).statusCode).toBe(400);
      expect((await post({ ...body, subject: 'Halo\r\nBcc: demo@example.com' })).statusCode).toBe(400);
      expect((await post({ ...body, subject: '{{ .Content }}' })).statusCode).toBe(400);
      const saved = (await post(body)).json().template;
      expect(saved.updatedAt).toBeTruthy();
      expect((await post(body)).statusCode).toBe(409);
      const mail = await render();
      expect(mail.html).toContain('Halo &lt;b&gt;Demo&lt;/b&gt;');
      expect(mail.html).toContain('Nibie Cloud demo@example.com');
      expect(mail.html).toContain('href="' + ctx.dashboardUrl + '"');
      expect(mail.text).toContain('Halo <b>Demo</b>');
      expect(mail.text).toContain('dihapus permanen');
      expect(mail.text).toContain(ctx.dashboardUrl);
      expect(mail.text).toContain('2030');
      const logs = await prisma.auditLog.findMany({ where: { targetType: 'email_template' } });
      expect(logs).toHaveLength(1);
      expect(logs[0]?.reason).toBe(body.reason);
      expect(JSON.stringify(logs)).not.toContain(body.subject);
      expect(JSON.stringify(logs)).not.toContain(body.html);
      const reset = { reset: true, reason: 'Pulihkan bawaan', updatedAt: saved.updatedAt };
      expect((await post({ ...body, updatedAt: saved.updatedAt })).statusCode).toBe(200);
      expect((await post(reset)).statusCode).toBe(409);
      const current = await prisma.emailTemplate.findUniqueOrThrow({ where: { kind } });
      expect((await post({ ...reset, updatedAt: current.updatedAt.toISOString() })).statusCode).toBe(200);
      expect(await render()).toEqual(renderEmail(kind, ctx));
    } finally {
      await prisma.emailTemplate.deleteMany({ where: { kind } });
      await a.close();
    }
  });
});
