/**
 * Sends a one-time upgrade offer email to live free (`beta-starter`) instances. Dry-run by default: prints masked counts
 * only and sends nothing unless `--send` is passed. Every send is recorded in `AuditLog` (`beta.upgrade_offer_sent`) so
 * re-runs never double-email the same instance.
 *
 *   DATABASE_URL=... DASHBOARD_ORIGIN=https://cloud.nibie.app pnpm tsx scripts/send-beta-upgrade-offer.ts
 *   DATABASE_URL=... DASHBOARD_ORIGIN=https://cloud.nibie.app SUMOPOD_SMTP_... MAIL_FROM=... pnpm tsx scripts/send-beta-upgrade-offer.ts --send
 *
 * Flags:
 *   --send                     Actually send emails (default: dry-run).
 *   --include-non-paid-region  Also include free instances on nodes outside PAID_NODE_REGIONS (default: skip and flag).
 */
import { createPrisma } from '../src/db/client.js';
import { AuditService } from '../src/modules/admin/audit-service.js';
import { readSupportContact } from '../src/modules/support/contact.js';
import { firstMonthEligible } from '../src/modules/billing/first-month.js';
import { renderBetaUpgradeOffer } from '../src/modules/billing/email-templates.js';
import { createMailer } from '../src/modules/billing/mailer.js';
import { createLogger } from '../src/shared/logger.js';

const ACTION = 'beta.upgrade_offer_sent';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}

const args = new Set(process.argv.slice(2));
const doSend = args.has('--send');
const includeNonPaidRegion = args.has('--include-non-paid-region');
const dashboardOrigin = (process.env.DASHBOARD_ORIGIN ?? 'https://cloud.nibie.app').replace(/\/+$/, '');
const paidRegions = (process.env.PAID_NODE_REGIONS ?? 'id-jakarta')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const logger = createLogger();
const mailCfg =
  process.env.SUMOPOD_SMTP_HOST && process.env.SUMOPOD_SMTP_PORT && process.env.SUMOPOD_SMTP_USER && process.env.SUMOPOD_SMTP_PASS && process.env.MAIL_FROM
    ? {
        host: process.env.SUMOPOD_SMTP_HOST,
        port: Number(process.env.SUMOPOD_SMTP_PORT),
        user: process.env.SUMOPOD_SMTP_USER,
        pass: process.env.SUMOPOD_SMTP_PASS,
        from: process.env.MAIL_FROM,
      }
    : null;
const mailer = createMailer(mailCfg, logger);

if (doSend && !mailer.enabled) {
  console.error('SMTP / MAIL_FROM is not configured; cannot run with --send.');
  process.exit(1);
}

const prisma = createPrisma(databaseUrl);
const audit = new AuditService({ prisma });
const now = new Date();

try {
  const plans = await prisma.plan.findMany({ where: { active: true, monthlyPriceIdr: { not: null } }, orderBy: { monthlyPriceIdr: 'asc' } });
  const promoPlan = plans.find((p) => p.firstMonthPriceIdr !== null && p.monthlyPriceIdr !== null && p.firstMonthPriceIdr < p.monthlyPriceIdr) ?? null;
  const kreditPlan = plans.find((p) => p.includedCreditNano !== null && p.includedCreditNano > 0n && p.monthlyPriceIdr !== null) ?? null;
  const replyTo = (await readSupportContact(prisma)).email ?? undefined;

  const instances = await prisma.instance.findMany({
    where: { status: { not: 'DELETED' }, plan: { monthlyPriceIdr: null } },
    include: {
      node: { select: { name: true, region: true } },
      tenant: { include: { members: { where: { role: 'OWNER' }, include: { user: { select: { email: true } } }, take: 1 } } },
    },
    orderBy: { createdAt: 'asc' },
  });

  const sentIds = new Set(
    (await prisma.auditLog.findMany({ where: { action: ACTION }, select: { targetId: true } }))
      .map((r) => r.targetId)
      .filter((id): id is string => id !== null),
  );

  const stats = { total: instances.length, alreadySent: 0, needsRegionMove: 0, missingEmail: 0, eligiblePromo: 0, regularOnly: 0, sent: 0, failed: 0 };

  for (const inst of instances) {
    if (sentIds.has(inst.id)) {
      stats.alreadySent += 1;
      continue;
    }
    const regionOk = includeNonPaidRegion || paidRegions.length === 0 || (inst.node !== null && paidRegions.includes(inst.node.region));
    if (!regionOk) {
      stats.needsRegionMove += 1;
      continue;
    }
    const to = inst.tenant.members[0]?.user.email;
    if (!to) {
      stats.missingEmail += 1;
      continue;
    }
    const promoOk = promoPlan !== null && (await firstMonthEligible(prisma, inst.tenantId, now));
    if (promoOk) stats.eligiblePromo += 1;
    else stats.regularOnly += 1;

    if (!doSend) continue;

    const msg = renderBetaUpgradeOffer({
      instanceName: inst.name,
      billingUrl: `${dashboardOrigin}/dashboard/instances/${inst.id}/billing`,
      promo: promoOk && promoPlan ? { planName: promoPlan.name, firstIdr: promoPlan.firstMonthPriceIdr!, monthlyIdr: promoPlan.monthlyPriceIdr! } : null,
      kredit: kreditPlan ? { planName: kreditPlan.name, monthlyIdr: kreditPlan.monthlyPriceIdr!, creditUsd: Number(kreditPlan.includedCreditNano!) / 1e9 } : null,
      canReply: Boolean(replyTo),
    });

    try {
      await mailer.send({ to, replyTo, ...msg });
      await audit.record({
        actorEmail: 'operator-script',
        action: ACTION,
        targetType: 'instance',
        targetId: inst.id,
        reason: 'beta-starter upgrade offer campaign',
        detail: { promoOffered: promoOk, nodeRegion: inst.node?.region ?? null },
      });
      stats.sent += 1;
    } catch {
      stats.failed += 1;
    }
  }

  console.log(JSON.stringify({ mode: doSend ? 'send' : 'dry-run', paidRegions, stats }, null, 2));
} finally {
  await prisma.$disconnect();
}
