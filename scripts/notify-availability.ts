import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { loadConfig } from '../src/config/env.js';
import { createPrisma } from '../src/db/client.js';
import { readHostUsage } from '../src/modules/admin/host-usage.js';
import { createMailer, type Mailer } from '../src/modules/billing/mailer.js';
import { stockLeft, storageAdmissionBudget, totalLoad, validStorageMeasurement } from '../src/modules/instances/capacity.js';
import { NodeScheduler } from '../src/modules/instances/node-scheduler.js';
import type { PlacementNode } from '../src/modules/runtime/fleet.js';
import { createLogger } from '../src/shared/logger.js';

const normalize = (s: string) => s.trim().toLowerCase();
const limit = z.number().int().positive();
const localSchema = z.object({ local: z.object({
  name: z.literal('jkt-1'), region: z.string(), cpuMillis: limit, memoryMb: limit, storageMb: limit,
}) });

// Never open RuntimeFleet: even its health checks would contact remote agents.
async function localPlacement(db: PrismaClient): Promise<PlacementNode> {
  const file = process.env.HERMES_RUNTIME_FLEET_FILE;
  if (!file) throw new Error('Missing fleet');
  const { local } = localSchema.parse(JSON.parse(await readFile(file, 'utf8')));
  const node = await db.runtimeNode.findUniqueOrThrow({ where: { name: local.name } });
  const host = await readHostUsage();
  if (!node.schedulable || node.region !== local.region || !host || !validStorageMeasurement({
    observedAt: host.ts, now: Date.now(), totalMb: host.volumesTotalMb, usedMb: host.volumesUsedMb, peakMb: host.volumesPeakMb,
  })) throw new Error('No current local capacity');
  return { id: node.id, cpuMillis: local.cpuMillis, memoryMb: local.memoryMb,
    storageMb: storageAdmissionBudget(local.storageMb, host.volumesTotalMb),
    volumesTotalMb: host.volumesTotalMb, volumesUsedMb: host.volumesUsedMb, hostUsageAt: host.ts,
    ...(host.volumesPeakMb !== undefined ? { volumesPeakMb: host.volumesPeakMb } : {}) };
}

function message(origin: string, instanceId?: string) {
  return instanceId ? {
    subject: 'Lanjutkan instance setelah masa uji coba',
    text: `Kalau ingin tetap memakai instance setelah masa uji coba, cek pilihan paket dan upgrade di ${origin}/dashboard/instances/${instanceId}/billing\n\nKetersediaan paket dicek kembali saat pemesanan.\n\nNibie Cloud`,
  } : {
    subject: 'Slot gratis Nibie Cloud tersedia',
    text: `Saat ini ada slot gratis untuk membuat instance. Cek ketersediaan dan mulai di ${origin}/dashboard/deploy\n\nSlot bisa berubah dan belum dipesan untuk akunmu.\n\nNibie Cloud`,
  };
}

type Options = {
  placement: () => Promise<PlacementNode>;
  origin: string;
  maxTotal: number | null;
  regions: string[];
  billing: boolean;
  paidCheckoutOpen: boolean;
  suppressed: Set<string>;
  send?: Mailer;
};

export async function campaign(db: PrismaClient, o: Options) {
  if (o.send && !o.send.enabled) throw new Error('SMTP disabled');
  const stats = { owners: 0, skipped: 0, free: 0, upgrade: 0, accepted: 0, uncertain: 0 };
  const owners = await db.tenantMember.findMany({ where: { role: 'OWNER' }, select: {
    tenantId: true, user: { select: { email: true } },
  } });
  const seen = new Set<string>();
  const blocked = new Set([...o.suppressed].map(normalize));
  for (const { user } of owners) {
    const email = normalize(user.email);
    if (seen.has(email)) blocked.add(email);
    seen.add(email);
  }
  stats.owners = owners.length;
  for (const { tenantId, user } of owners) {
    const recipient = normalize(user.email);
    const dedupeKey = 'availability-v1:' + createHash('sha256').update(recipient).digest('hex');
    stats.skipped++;
    if (blocked.has(recipient) || !z.email().safeParse(recipient).success) continue;
    const tenant = await db.tenant.findUnique({ where: { id: tenantId }, select: {
      freeTrialUsedAt: true, subscriptions: { take: 1, select: { id: true } },
      members: { where: { role: 'OWNER' }, select: { user: { select: { email: true } } } },
      instances: { select: { id: true, status: true, nodeId: true, recoveryNodeId: true, trialEndsAt: true,
        plan: { select: { monthlyPriceIdr: true } }, trialNotices: { take: 1, select: { id: true } } } },
    } });
    if (!tenant || tenant.members.length !== 1 || tenant.members[0]?.user.email !== user.email ||
        tenant.subscriptions.length || tenant.instances.some(i => i.trialNotices.length || i.plan.monthlyPriceIdr !== null)) continue;
    if (await db.customerNotification.count({ where: { OR: [
      { dedupeKey },
      { recipient: { equals: recipient, mode: 'insensitive' }, kind: { startsWith: 'availability_' } },
      { tenantId, kind: { startsWith: 'trial_' } },
    ] } }) ||
        await db.auditLog.count({ where: { action: 'beta.upgrade_offer_sent', targetId: { in: tenant.instances.map(i => i.id) } } })) continue;
    const live = tenant.instances.filter(i => i.status !== 'DELETED');
    if (live.length > 1) continue;
    const instance = live[0];
    const node = await o.placement();
    const scheduler = new NodeScheduler(() => [node]);
    const now = new Date();
    if (instance) {
      if (!o.billing || !o.paidCheckoutOpen || (instance.status !== 'ACTIVE' && instance.status !== 'STOPPED') || instance.nodeId !== node.id || instance.recoveryNodeId ||
          !instance.trialEndsAt || instance.trialEndsAt <= now) continue;
      const fits = await scheduler.preview(db, now, { currentInstanceId: instance.id, fixedNodeId: node.id, regions: o.regions });
      const plans = await db.plan.findMany({ where: { active: true, monthlyPriceIdr: { gt: 0 } } });
      let available = false;
      for (const plan of plans) {
        if (fits(plan) && await stockLeft(db, plan, now) !== 0) { available = true; break; }
      }
      if (!available) continue;
    } else {
      if (tenant.freeTrialUsedAt || tenant.instances.some(i => i.trialEndsAt)) continue;
      // Campaign claims do not reserve capacity, so the scheduler cannot see earlier invitations.
      const needed = stats.free + 1;
      if (o.maxTotal !== null && await totalLoad(db, now) + needed > o.maxTotal) continue;
      if (await scheduler.freeHeadroom(db, now, needed) < needed) continue;
    }

    // Only the winner of the unique insert can send. Neither status is reclaimable by BillingTick.
    if (o.send) {
      const claim = await db.customerNotification.createMany({ skipDuplicates: true, data: [{
        tenantId, recipient, dedupeKey, instanceId: instance?.id ?? null, kind: instance ? 'availability_upgrade' : 'availability_free',
        status: 'CAMPAIGN_CLAIMED', attempts: 1, lastAttemptAt: now,
      }] });
      if (!claim.count) continue;
    }
    stats.skipped--;
    stats[instance ? 'upgrade' : 'free']++;
    if (!o.send) continue;
    let messageId: string | null = null;
    try {
      await o.send.send({ to: recipient, ...message(o.origin, instance?.id), onAccepted: info => { messageId = info.messageId; } });
    } catch {
      stats.uncertain++;
      await db.customerNotification.update({ where: { dedupeKey }, data: { status: 'CAMPAIGN_UNKNOWN' } });
      break;
    }
    await db.customerNotification.update({ where: { dedupeKey }, data: { status: 'SENT', sentAt: new Date(), messageId } });
    stats.accepted++;
  }
  return stats;
}

async function main() {
  const args = process.argv.slice(2);
  const mode = args[0] ?? '--dry-run';
  if (args.length > 1 || !['--dry-run', '--founder-test', '--send'].includes(mode)) throw new Error('Invalid mode');
  const cfg = loadConfig();
  const origin = cfg.dashboardOrigin;
  if (!origin || !origin.startsWith('https://') || new URL(origin).origin !== origin) throw new Error('Invalid dashboard');
  const mailer = createMailer(cfg.mail, createLogger());
  if (mode === '--founder-test') {
    const to = z.email().parse(normalize(process.env.FOUNDER_EMAIL ?? ''));
    if (!mailer.enabled || !cfg.adminEmails.includes(to)) throw new Error('Invalid test configuration');
    await mailer.send({ to, subject: '[Tes] Nibie Cloud', text: 'Tes pengiriman SMTP. Tidak ada email pelanggan yang dikirim.' });
    console.log(JSON.stringify({ mode, accepted: 1 }));
    return;
  }
  const db = createPrisma(cfg.databaseUrl);
  try {
    const suppressed = new Set((process.env.AVAILABILITY_SUPPRESS_EMAILS ?? '').split(',').map(normalize).filter(Boolean).map(s => z.email().parse(s)));
    const stats = await campaign(db, { origin, placement: () => localPlacement(db), maxTotal: cfg.maxTotalInstances,
      regions: cfg.paidNodeRegions ?? [], suppressed,
      billing: cfg.billing !== null && !(cfg.nodeEnv === 'production' && cfg.billing.sumopod.env === 'sandbox'),
      paidCheckoutOpen: cfg.paidCheckoutOpen,
      ...(mode === '--send' ? { send: mailer } : {}) });
    console.log(JSON.stringify({ mode, stats }));
    if (stats.uncertain) process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(() => { console.error('Availability campaign aborted. Check configuration and delivery history.'); process.exitCode = 1; });
}
