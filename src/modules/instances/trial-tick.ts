import type { Prisma, PrismaClient } from '@prisma/client';
import { ConflictError } from '../../shared/errors.js';
import type { Logger } from '../../shared/logger.js';
import type { BillingService } from '../billing/billing-service.js';
import type { TrialOffer } from '../billing/email-templates.js';
import { firstMonthEligible, priceFor } from '../billing/first-month.js';
import { stockLeft } from './capacity.js';
import { dueTrialNotice, trialAction, trialDataUntil, type TrialNoticeKind } from './free-trial.js';
import type { InstanceCommands } from './instance-commands.js';
import { recordEvent } from './instance-repo.js';
import { PRO_PLAN_SLUGS } from '../billing/plan-visibility.js';

const DAY_MS = 86_400_000;
const BATCH = 200;
/** The first reminder goes out 7 days before the end: instances ending later have nothing to do yet. */
const LOOKAHEAD_DAYS = 7;
/** The "deleted" mail is retried for this long after the deletion, then dropped (mail was off, or the address bounced). */
const DELETED_NOTICE_WINDOW_DAYS = 3;
/** Notices that name what continuing costs. */
const WITH_OFFER: ReadonlySet<TrialNoticeKind> = new Set(['trial_7d', 'trial_1d', 'trial_ended']);

/** What a run reads per instance: the notices already sent, and whether an upgrade invoice can still be paid. */
const rowInclude = (now: Date) => ({
  trialNotices: { select: { kind: true } },
  subscription: { select: { status: true, payments: { where: { status: 'PENDING', expiresAt: { gt: now } }, select: { id: true }, take: 1 } } },
}) satisfies Prisma.InstanceInclude;
type Row = Prisma.InstanceGetPayload<{ include: ReturnType<typeof rowInclude> }>;

export interface TrialTickDeps {
  prisma: PrismaClient;
  commands: InstanceCommands;
  billing: Pick<BillingService, 'sendEmail'>;
  mailerEnabled: boolean;
  /** `FREE_RETENTION_DAYS`. */
  retentionDays: number;
  logger: Logger;
  /** The cheapest way for this tenant to continue, read from the plan table when a mail needs it. */
  offer: (tenantId: string) => Promise<TrialOffer | null>;
}

export interface TrialTickSummary { stopped: number; deleted: number; emails: number }

/**
 * The cheapest priced plan that is for sale, as the offer in the trial mails. Read from the database each time, never
 * hard-coded. The first month is what checkout would ask this tenant, so a promo shows only to a tenant who still gets it.
 */
export async function cheapestOffer(
  prisma: PrismaClient | Prisma.TransactionClient,
  now: Date,
  tenantId: string,
  options: { hideProPlans?: boolean } = {},
): Promise<TrialOffer | null> {
  const plans = await prisma.plan.findMany({
    where: {
      active: true,
      monthlyPriceIdr: { not: null },
      ...(options.hideProPlans ? { slug: { notIn: [...PRO_PLAN_SLUGS] } } : {}),
    },
    orderBy: [{ monthlyPriceIdr: 'asc' }, { slug: 'asc' }],
  });
  for (const p of plans) {
    if ((await stockLeft(prisma, p, now)) === 0) continue;
    const terms = { monthlyPriceIdr: p.monthlyPriceIdr!, firstMonthPriceIdr: p.firstMonthPriceIdr };
    const { amountIdr } = priceFor(terms, await firstMonthEligible(prisma, tenantId, now));
    return { planName: p.name, firstIdr: amountIdr, monthlyIdr: terms.monthlyPriceIdr };
  }
  return null;
}

/**
 * Ends free trials. For every free instance with a trial end it sends the due reminder, stops the instance when the trial
 * is over and deletes it when the kept data is past its deadline. It runs inside the billing tick (one locked run at a
 * time) and every step is idempotent: notices are claimed with a unique row before they are sent (released when sending
 * fails, so the next run retries), and instance changes go through `InstanceCommands`, where a busy instance is retried on
 * the next run. The stop and the deletion never wait for mail.
 */
export class TrialTick {
  constructor(private readonly d: TrialTickDeps) {}

  async runOnce(now: Date): Promise<TrialTickSummary> {
    const sum: TrialTickSummary = { stopped: 0, deleted: 0, emails: 0 };
    const getOffer: TrialTickDeps['offer'] = (tenantId) => this.d.offer(tenantId).catch((e) => {
      this.d.logger.warn({ errName: (e as Error).name }, 'trial offer could not be read; the mail names no price');
      return null;
    });

    let cursor: string | undefined;
    for (;;) {
      const rows = await this.d.prisma.instance.findMany({
        where: {
          trialEndsAt: { not: null, lte: new Date(now.getTime() + LOOKAHEAD_DAYS * DAY_MS) },
          status: { notIn: ['DELETING', 'DELETED'] },
          plan: { monthlyPriceIdr: null },
        },
        include: rowInclude(now),
        orderBy: { id: 'asc' }, take: BATCH, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      for (const row of rows) {
        try {
          await this.processOne(row, now, sum, getOffer);
        } catch (e) {
          // One bad row must not stop the others; the next run retries it.
          this.d.logger.error({ instanceId: row.id, errName: (e as Error).name }, 'trial tick failed for an instance');
        }
      }
      if (rows.length < BATCH) break;
      cursor = rows[rows.length - 1]!.id;
    }

    await this.sendDeletedNotices(now, sum, getOffer);
    return sum;
  }

  private async processOne(
    inst: Row, now: Date, sum: TrialTickSummary, getOffer: TrialTickDeps['offer'],
  ): Promise<void> {
    const trialEndsAt = inst.trialEndsAt!;
    const sub = inst.subscription;
    // A paid upgrade is the billing tick's: it moves the instance onto its plan and clears the trial.
    if (sub && (sub.status === 'ACTIVE' || sub.status === 'GRACE' || sub.status === 'SUSPENDED')) return;
    const paymentOpen = sub?.status === 'PENDING_PAYMENT' && sub.payments.length > 0;

    const action = trialAction(inst, now, this.d.retentionDays);
    if (action === 'delete') {
      // An upgrade invoice that can still be paid keeps the instance; the next run looks again.
      if (paymentOpen) return;
      await this.deleteInstance(inst.tenantId, inst.id, sum);
      return;
    }
    if (action === 'stop') await this.stopInstance(inst.tenantId, inst.id, sum);

    const kind = dueTrialNotice(trialEndsAt, now, this.d.retentionDays, inst.trialNotices.map((n) => n.kind as TrialNoticeKind));
    if (kind) await this.send(inst, kind, now, sum, getOffer);
  }

  private async stopInstance(tenantId: string, instanceId: string, sum: TrialTickSummary): Promise<void> {
    if (await this.tryInstance(() => this.d.commands.stop(tenantId, instanceId), instanceId, 'stop')) {
      sum.stopped += 1;
      await this.eventOnce(instanceId, 'trial.ended', 'Instance stopped: the free trial ended');
    }
  }

  private async deleteInstance(tenantId: string, instanceId: string, sum: TrialTickSummary): Promise<void> {
    // The marker comes first: it is what the "deleted" mail looks for after the instance is gone.
    await this.eventOnce(instanceId, 'trial.retention_elapsed', 'Instance deleted: the retention after the free trial ended');
    if (await this.tryInstance(() => this.d.commands.delete(tenantId, instanceId), instanceId, 'delete')) sum.deleted += 1;
  }

  /** The instance is already deleted when this mail goes out, so it is found by the marker the deletion left. */
  private async sendDeletedNotices(now: Date, sum: TrialTickSummary, getOffer: TrialTickDeps['offer']): Promise<void> {
    if (!this.d.mailerEnabled) return;
    const gone = await this.d.prisma.instance.findMany({
      where: {
        status: 'DELETED', plan: { monthlyPriceIdr: null },
        // Deleted at the data deadline (trial end plus retention): retried for a few days after it, then dropped.
        trialEndsAt: { gt: new Date(now.getTime() - (this.d.retentionDays + DELETED_NOTICE_WINDOW_DAYS) * DAY_MS) },
        events: { some: { type: 'trial.retention_elapsed' } },
        trialNotices: { none: { kind: 'trial_deleted' } },
      },
      select: { id: true, tenantId: true, trialEndsAt: true }, take: BATCH,
    });
    for (const inst of gone) {
      try {
        await this.send(inst, 'trial_deleted', now, sum, getOffer);
      } catch (e) {
        this.d.logger.error({ instanceId: inst.id, errName: (e as Error).name }, 'trial deleted notice failed for an instance');
      }
    }
  }

  /** Claims the (instance, kind) row, sends, and releases the claim if sending failed. */
  private async send(
    inst: { id: string; tenantId: string; trialEndsAt: Date | null }, kind: TrialNoticeKind, now: Date, sum: TrialTickSummary,
    getOffer: TrialTickDeps['offer'],
  ): Promise<void> {
    if (!this.d.mailerEnabled) {
      this.d.logger.warn({ kind }, 'mail is not configured; trial notice skipped');
      return;
    }
    let claimId: string;
    try {
      claimId = (await this.d.prisma.trialNotice.create({ data: { instanceId: inst.id, kind } })).id;
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') return; // another replica or an earlier run sent it
      throw e;
    }
    const trialEndsAt = inst.trialEndsAt!;
    const ok = await this.d.billing.sendEmail(inst.tenantId, kind, {
      instanceId: inst.id, periodEnd: null, trialEndsAt, dataUntil: trialDataUntil(trialEndsAt, this.d.retentionDays),
      ...(WITH_OFFER.has(kind) ? { offer: await getOffer(inst.tenantId) } : {}),
      // A deleted instance has no billing page.
      dashboardPath: kind === 'trial_deleted' ? '/dashboard/instances' : `/dashboard/instances/${inst.id}/billing`,
    });
    if (ok) sum.emails += 1;
    else await this.d.prisma.trialNotice.delete({ where: { id: claimId } }).catch(() => undefined);
  }

  private async eventOnce(instanceId: string, type: string, message: string): Promise<void> {
    if (await this.d.prisma.instanceEvent.findFirst({ where: { instanceId, type }, select: { id: true } })) return;
    await recordEvent(this.d.prisma, instanceId, type, message);
  }

  /** An instance operation that conflicts with one in flight is not an error: the next run tries again. */
  private async tryInstance(fn: () => Promise<unknown>, instanceId: string, what: string): Promise<boolean> {
    try {
      await fn();
      return true;
    } catch (e) {
      if (e instanceof ConflictError) {
        this.d.logger.info({ instanceId, what }, 'instance busy; trial action retried on the next run');
        return false;
      }
      this.d.logger.warn({ instanceId, what, errName: (e as Error).name }, 'trial instance action failed; retried on the next run');
      return false;
    }
  }
}
