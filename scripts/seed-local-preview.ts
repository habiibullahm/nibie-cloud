import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createPrisma } from '../src/db/client.js';

assert(!process.env.DOCKER_HOST && !process.env.DOCKER_CONTEXT &&
  process.env.NODE_ENV !== 'production' && process.env.SUMOPOD_ENV !== 'production',
  'Local development only');
const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
assert.match(docker('context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'), /^(unix|npipe):\/\/\//);
assert.equal(docker('compose', '-p', 'nibie-cloud-local', 'port', 'postgres', '5432'), '127.0.0.1:55433');

const db = createPrisma('postgresql://hermes:hermes_dev_only@127.0.0.1:55433/hermes');
const planId = '00000000-0000-4000-8000-000000005433';
const planName = 'Preview Plus';
const amountIdr = 75000;
const actorEmail = 'admin@example.test';
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
const paidAt = ago(60);

try {
  const results = await db.$transaction(async tx => {
    const node = await tx.runtimeNode.findUniqueOrThrow({ where: { name: 'local' } });
    const plan = await tx.plan.upsert({
      where: { id: planId }, update: {},
      create: { id: planId, slug: 'local-preview-plus', name: planName, monthlyPriceIdr: amountIdr,
        cpuMillis: 1000, memoryMb: 2048, storageMb: 10240, pids: 256 },
    });
    assert.equal(plan.slug, 'local-preview-plus');
    assert.equal(plan.monthlyPriceIdr, amountIdr);
    const results = [];
    const tenants = new Set<string>();
    for (const [index, account] of ['qa', 'admin'].entries()) {
      const email = account + '@example.test';
      const members = await tx.tenantMember.findMany({ where: { user: { email } } });
      assert.equal(members.length, 1, 'Expected one existing membership for ' + account);
      const { tenantId } = members[0]!;
      assert(!tenants.has(tenantId));
      tenants.add(tenantId);
      const id = (suffix: number) => '00000000-0000-4000-800' + (index + 1) + '-' + String(suffix).padStart(12, '0');
      const instanceId = id(1);
      const subscriptionId = id(2);
      const paymentId = id(3);
      const ticketId = id(4);
      const name = 'preview-' + account;
      const existing = await tx.instance.findUnique({ where: { id: instanceId } });
      if (existing) {
        assert.equal(existing.tenantId, tenantId);
        assert.equal(existing.idempotencyKey, name);
        assert.equal(existing.planId, planId);
      } else {
        assert.equal(await tx.walletEntry.count({ where: { tenantId } }), 0);
        await tx.wallet.create({ data: { tenantId, balanceIdr: 125000 } });
        await tx.instance.create({ data: { id: instanceId, tenantId, planId, nodeId: node.id,
          name, idempotencyKey: name, status: 'STOPPED', image: 'hermes-stub:0.2.0', createdAt: paidAt } });
        await tx.instanceEvent.createMany({ data: [
          { instanceId, type: 'created', message: 'Instance pratinjau dibuat', createdAt: paidAt },
          { instanceId, type: 'stopped', message: 'Dihentikan oleh pemilik', createdAt: ago(55) },
        ] });
        await tx.subscription.create({ data: { id: subscriptionId, tenantId, instanceId, planId,
          intendedName: name, status: 'ACTIVE', autoRenew: false, createdAt: ago(61),
          currentPeriodEnd: new Date(paidAt.getTime() + 30 * 86400000) } });
        await tx.payment.create({ data: { id: paymentId, subscriptionId, merchantOrderId: name,
          amountIdr, purpose: 'NEW', status: 'PAID', method: 'WALLET', paidAt, createdAt: ago(61), expiresAt: ago(31) } });
        await tx.invoice.create({ data: { tenantId, paymentId, number: 'LOCAL/' + account.toUpperCase(),
          kind: 'HOSTING_NEW', planName, instanceName: name, amountIdr, paidAt, createdAt: paidAt } });
        await tx.walletEntry.createMany({ data: [
          { tenantId, kind: 'ADMIN_CREDIT', refId: id(5), actorEmail, note: 'Saldo pratinjau lokal',
            amountIdr: 200000, balanceAfterIdr: 200000, createdAt: ago(65) },
          { tenantId, kind: 'HOSTING', refId: paymentId, amountIdr: -amountIdr, balanceAfterIdr: 125000, createdAt: paidAt },
        ] });
        await tx.auditLog.create({ data: { id: id(6), actorEmail, action: 'wallet.adjust',
          targetType: 'tenant', targetId: tenantId, reason: 'Saldo pratinjau lokal', detail: { amountIdr: 200000 }, createdAt: ago(65) } });
        await tx.supportTicket.create({ data: { id: ticketId, tenantId, createdByEmail: email,
          category: 'PAYMENT', subject: 'Invoice untuk ' + name, status: 'ANSWERED', createdAt: ago(40),
          lastMessageAt: ago(35), messages: { create: [
            { author: 'CUSTOMER', authorEmail: email, body: 'Di mana saya bisa mencetak invoice?', createdAt: ago(40) },
            { author: 'ADMIN', authorEmail: actorEmail, body: 'Buka Billing, pilih invoice, lalu klik Cetak.', createdAt: ago(35) },
          ] } } });
        await tx.waitlistEntry.create({ data: { id: id(7), email, name, useCase: 'Evaluasi asisten internal',
          status: 'REGISTERED', createdAt: ago(180), confirmedAt: ago(175), invitedAt: ago(150), registeredAt: ago(120) } });
        await tx.betaInvite.create({ data: { id: id(8), email: name + '@example.test', addedBy: actorEmail,
          note: 'Undangan lokal ' + account, createdAt: ago(90), revokedAt: ago(70) } });
      }
      const counts = {
        instances: await tx.instance.count({ where: { id: instanceId, status: 'STOPPED' } }),
        events: await tx.instanceEvent.count({ where: { instanceId } }),
        subscriptions: await tx.subscription.count({ where: { instanceId, id: subscriptionId, status: 'ACTIVE' } }),
        payments: await tx.payment.count({ where: { subscriptionId, id: paymentId, status: 'PAID' } }),
        invoices: await tx.invoice.count({ where: { paymentId, tenantId } }),
        tickets: await tx.supportTicket.count({ where: { id: ticketId, tenantId } }),
        messages: await tx.supportTicketMessage.count({ where: { ticketId } }),
        audit: await tx.auditLog.count({ where: { id: id(6), targetId: tenantId } }),
        waitlist: await tx.waitlistEntry.count({ where: { id: id(7) } }),
        invites: await tx.betaInvite.count({ where: { id: id(8) } }),
      };
      for (const [key, count] of Object.entries(counts)) {
        assert(count >= (['events', 'messages'].includes(key) ? 2 : 1), 'Missing preview data for ' + key);
      }
      const ledger = await tx.walletEntry.aggregate({ where: { tenantId }, _sum: { amountIdr: true }, _count: true });
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { tenantId } });
      assert.equal(wallet.balanceIdr, ledger._sum.amountIdr);
      results.push({ account, instanceId, ...counts, entries: ledger._count, balance: wallet.balanceIdr, created: !existing });
    }
    return results;
  }, { timeout: 15000 });
  console.log(results);
} finally {
  await db.$disconnect();
}
