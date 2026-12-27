import type { PrismaClient } from '@prisma/client';
import { ConflictError } from '../../shared/errors.js';
import type { Logger } from '../../shared/logger.js';
import type { InstanceCommands } from '../instances/instance-commands.js';
import type { TrialTick } from '../instances/trial-tick.js';
import { recordEvent } from '../instances/instance-repo.js';
import { MAX_NOTIFICATION_ATTEMPTS, type BillingService } from './billing-service.js';
import { dueNotice, nextTransition, type NoticeKind } from './lifecycle.js';
import type { Mailer } from './mailer.js';
import type { RouterProvisioner } from '../nibierouter/router-provisioner.js';
import type { AiAccountService } from '../nibierouter/ai-account.js';

const DAY_MS = 86_400_000;
/** A purchase nobody paid for within this long is closed, which also frees the tenant's instance cap. */
const ABANDONED_AFTER_DAYS = 7;
const BATCH = 200;
/** A SENDING outbox row older than this is treated as an abandoned delivery attempt (process crash). */
const STALE_NOTIFICATION_MS = 10 * 60_000;
/** Keep one tick's outbox retry bounded even after a long SMTP outage. */
const NOTIFICATION_BATCH = 25;
const NOTIFICATION_CONCURRENCY = 4;

export interface TickSummary {
  expiredPayments: number;
  abandoned: number;
  graced: number;
  suspended: number;
  ended: number;
  repaired: number;
  emails: number;
  routerProvisioned: number;
  autoRenewed: number;
  aiLowReminders: number;
  aiCreditsDelivered: number;
  trialStopped: number;
  trialDeleted: number;
  trialEmails: number;
  notificationsDelivered: number;
}

export interface BillingTickDeps {
  prisma: PrismaClient;
  billing: BillingService;
  commands: InstanceCommands;
  mailer: Mailer;
  logger: Logger;
  /** Retries NibieRouter provisioning (key and credit) that has not reached DONE yet. */
  router?: Pick<RouterProvisioner, 'runPending'>;
  /** Low AI-balance reminders (it throttles itself to once an hour). */
  ai?: Pick<AiAccountService, 'checkLowBalances' | 'retryPurchases'>;
  /** Free trial reminders, stop and deletion. Absent: trials are not enforced. */
  trial?: Pick<TrialTick, 'runOnce'>;
  now?: () => Date;
  /** `run()` does nothing when called again sooner than this (the scheduler ticks every 15 s). Default 5 minutes. */
  minIntervalMs?: number;
  /** WALLET_ENABLED and WALLET_AUTO_RENEW: renew from the wallet before the period ends. */
  autoRenew?: boolean;
}

/**
 * Walks every subscription through the PRD 10 lifecycle. Every step is idempotent and safe to run on two
 * replicas at once: status changes are compare-and-set on the previous status, emails are claimed with a
 * unique row before they are sent, and instance changes go through the ordinary commands (which already
 * refuse to run on top of an operation in flight; the next tick simply tries again).
 */
export class BillingTick {
  private lastRun = 0;
  private readonly now: () => Date;

  constructor(private readonly d: BillingTickDeps) {
    this.now = d.now ?? (() => new Date());
  }

  /** Throttled entry point for the scheduler. Never throws. */
  async run(): Promise<TickSummary | null> {
    const t = Date.now();
    if (t - this.lastRun < (this.d.minIntervalMs ?? 5 * 60_000)) return null;
    this.lastRun = t;
    try {
      return await this.runOnce();
    } catch (e) {
      this.d.logger.error({ errName: (e as Error).name }, 'billing tick failed');
      return null;
    }
  }

  async runOnce(): Promise<TickSummary> {
    const sum: TickSummary = { expiredPayments: 0, abandoned: 0, graced: 0, suspended: 0, ended: 0, repaired: 0, emails: 0, routerProvisioned: 0, autoRenewed: 0, aiLowReminders: 0, aiCreditsDelivered: 0, trialStopped: 0, trialDeleted: 0, trialEmails: 0, notificationsDelivered: 0 };
    const now = this.now();
    const { prisma } = this.d;

    sum.expiredPayments = (await prisma.payment.updateMany({
      where: { status: 'PENDING', expiresAt: { lte: now } }, data: { status: 'EXPIRED' },
    })).count;
    // Wallet top-ups too; one paid after this is still credited by the webhook.
    sum.expiredPayments += (await prisma.walletTopup.updateMany({
      where: { status: 'PENDING', expiresAt: { lte: now } }, data: { status: 'EXPIRED' },
    })).count;

    sum.abandoned = (await prisma.subscription.updateMany({
      where: {
        status: 'PENDING_PAYMENT', createdAt: { lte: new Date(now.getTime() - ABANDONED_AFTER_DAYS * DAY_MS) },
        payments: { none: { OR: [{ status: 'PAID' }, { status: 'PENDING', expiresAt: { gt: now } }] } },
      },
      // An abandoned upgrade also lets go of its free instance, so the customer can start a new one later.
      data: { status: 'ENDED', instanceId: null },
    })).count;

    // Subscriptions whose delete this tick already queued: the enforcement pass below must not queue a twin while the
    // first job still runs (the twin loses the race with a ConflictError and shows up as a failed job).
    const deleteQueued = new Set<string>();
    // Pages by id, not with a Prisma cursor: a row this pass ends leaves the filter, and `skip: 1` would then drop a live one.
    for (let lastId: string | undefined; ;) {
      const subs = await prisma.subscription.findMany({
        where: { status: { in: ['ACTIVE', 'GRACE', 'SUSPENDED'] }, ...(lastId ? { id: { gt: lastId } } : {}) },
        select: { id: true }, orderBy: { id: 'asc' }, take: BATCH,
      });
      for (const sub of subs) {
        try {
          await this.processOne(sub.id, now, sum, deleteQueued);
        } catch (e) {
          // One bad row must not stop the others; the next tick retries it.
          this.d.logger.error({ subscriptionId: sub.id, errName: (e as Error).name }, 'billing tick failed for a subscription');
        }
      }
      if (subs.length < BATCH) break;
      lastId = subs[subs.length - 1]!.id;
    }

    // Enforcement for rows ended by retention: the instance must be gone even if the delete conflicted once.
    const ended = await prisma.subscription.findMany({
      where: { status: 'ENDED', instanceId: { not: null }, instance: { status: { notIn: ['DELETED', 'DELETING'] } } },
      include: { instance: true }, take: BATCH,
    });
    for (const sub of ended) {
      if (!sub.instance || deleteQueued.has(sub.id)) continue;
      await this.tryInstance(() => this.d.commands.delete(sub.tenantId, sub.instance!.id), sub.id, 'delete');
    }
    // The final "deleted" notice goes out only after the instance really is DELETED, and is retried by later ticks.
    await this.sendDeletedNotices(now, sum).catch((e) => this.d.logger.error({ errName: (e as Error).name }, 'sendDeletedNotices failed'));
    // Retry queued receipts/welcome mails (e.g. after an SMTP outage or a crash between commit and post-actions).
    await this.deliverNotifications(now, sum).catch((e) => this.d.logger.error({ errName: (e as Error).name }, 'deliverNotifications failed'));
    // Free trials: reminders, the stop at the end and the deletion after the retention. Separate from the pass above so a
    // failure here never holds back billing, and the other way round.
    if (this.d.trial) {
      try {
        const t = await this.d.trial.runOnce(now);
        sum.trialStopped = t.stopped;
        sum.trialDeleted = t.deleted;
        sum.trialEmails = t.emails;
      } catch (e) {
        this.d.logger.error({ errName: (e as Error).name }, 'trial tick failed');
      }
    }
    // Router provisioning that failed once (router down, key pending) keeps being retried until it is done.
    try {
      sum.routerProvisioned = (await this.d.router?.runPending()) ?? 0;
    } catch (e) {
      this.d.logger.error({ errName: (e as Error).name }, 'router provisioning retry failed');
    }
    // AI credit bought from the wallet whose router call failed: the wallet was charged, so keep delivering it.
    sum.aiCreditsDelivered = (await this.d.ai?.retryPurchases()) ?? 0;
    sum.aiLowReminders = (await this.d.ai?.checkLowBalances((tenantId, c) =>
      this.d.billing.sendEmail(tenantId, 'ai_low_balance', { periodEnd: null, amountIdr: c.thresholdIdr, balanceIdr: c.balanceIdr, dashboardPath: '/dashboard/billing' }),
    )) ?? 0;
    return sum;
  }

  private async processOne(subscriptionId: string, now: Date, sum: TickSummary, deleteQueued: Set<string>): Promise<void> {
    const { prisma } = this.d;
    let sub = await prisma.subscription.findUniqueOrThrow({ where: { id: subscriptionId }, include: { instance: true } });
    if (!['ACTIVE', 'GRACE', 'SUSPENDED'].includes(sub.status)) return;

    // The instance was deleted by someone else (operator, customer before this feature): nothing left to bill.
    if (sub.instance && (sub.instance.status === 'DELETED' || sub.instance.status === 'DELETING')) {
      await prisma.subscription.updateMany({ where: { id: sub.id, status: sub.status }, data: { status: 'ENDED' } });
      return;
    }

    // Repairs for work a crash may have left undone after a verified payment.
    if (!sub.instanceId) {
      await this.d.billing.ensureInstance(sub.id);
      sum.repaired += 1;
    } else if (sub.restartPending) {
      await this.d.billing.restartIfPending(sub.id);
      sum.repaired += 1;
    }
    // A paid upgrade whose plan change a crash left undone, or whose free trial was not cleared yet (stopped trial not restarted).
    if (sub.instance && (sub.instance.planId !== sub.planId || sub.instance.trialEndsAt !== null)) {
      await this.d.billing.applyPlanChange(sub.id);
      sum.repaired += 1;
    }

    // Renewed from the wallet before the period runs out, so no grace or reminder follows.
    if (this.d.autoRenew && (await this.d.billing.autoRenew(sub.id, now))) {
      sum.autoRenewed += 1;
      sub = await prisma.subscription.findUniqueOrThrow({ where: { id: subscriptionId }, include: { instance: true } });
    }

    for (let guard = 0; guard < 4; guard++) {
      const step = nextTransition(sub, now);
      if (!step) break;
      const from = sub.status;
      if (step.to === 'GRACE') {
        const cas = await prisma.subscription.updateMany({ where: { id: sub.id, status: from, currentPeriodEnd: sub.currentPeriodEnd }, data: { status: 'GRACE', graceEndsAt: step.graceEndsAt } });
        if (cas.count === 0) return; // a payment or another replica won
        sum.graced += 1;
      } else if (step.to === 'SUSPENDED') {
        const cas = await prisma.subscription.updateMany({
          where: { id: sub.id, status: from }, data: { status: 'SUSPENDED', suspendedAt: step.suspendedAt, retentionEndsAt: step.retentionEndsAt },
        });
        if (cas.count === 0) return;
        sum.suspended += 1;
        if (sub.instanceId) await recordEvent(prisma, sub.instanceId, 'billing.suspended', 'Instance stopped: the subscription was not renewed');
      } else {
        const { id, instanceId } = sub;
        const cas = await prisma.$transaction(async (tx) => {
          const result = await tx.subscription.updateMany({ where: { id, status: from }, data: { status: 'ENDED' } });
          // Only new transitions opt into deletion mail. Historical retention events are not an outbox.
          if (result.count && instanceId) await tx.instanceEvent.create({
            data: { instanceId, type: 'billing.deletion_notice_due', message: 'Notify after retention deletion completes' },
          });
          return result;
        });
        if (cas.count === 0) return;
        sum.ended += 1;
        if (sub.instanceId) await recordEvent(prisma, sub.instanceId, 'billing.retention_elapsed', 'Instance deleted: the 30-day retention after suspension ended');
        // The delete itself is retried by the enforcement pass if it conflicts; the final notice is sent by
        // sendDeletedNotices once the instance row is actually DELETED.
        if (sub.instance) {
          deleteQueued.add(sub.id);
          await this.tryInstance(() => this.d.commands.delete(sub.tenantId, sub.instanceId!), sub.id, 'delete');
        }
        return;
      }
      sub = await prisma.subscription.findUniqueOrThrow({ where: { id: subscriptionId }, include: { instance: true } });
    }

    // A suspended subscription must have a stopped instance, however many ticks it takes.
    if (sub.status === 'SUSPENDED' && sub.instance && sub.instanceId) {
      const s = sub.instance.status;
      if (s === 'ACTIVE' || s === 'DEGRADED' || s === 'STARTING' || s === 'CONFIGURING') {
        await this.tryInstance(() => this.d.commands.stop(sub.tenantId, sub.instanceId!), sub.id, 'stop');
      }
    }

    if (sub.currentPeriodEnd) {
      const sent = await prisma.billingNotice.findMany({ where: { subscriptionId: sub.id, periodEnd: sub.currentPeriodEnd }, select: { kind: true } });
      const kind = dueNotice(sub, now, sent.map((n) => n.kind));
      if (kind) {
        await this.notify(sub.tenantId, sub.id, kind, sub.currentPeriodEnd, {
          periodEnd: sub.currentPeriodEnd, graceEndsAt: sub.graceEndsAt, retentionEndsAt: sub.retentionEndsAt,
        }, sum);
      }
    }
  }

  /** Claims the (subscription, kind, period) row, sends, and releases the claim if sending failed. */
  private async sendDeletedNotices(now: Date, sum: TickSummary): Promise<void> {
    if (!this.d.mailer.enabled) return;
    const gone = await this.d.prisma.subscription.findMany({
      where: {
        status: 'ENDED',
        instanceId: { not: null },
        instance: { status: 'DELETED', events: { some: { type: 'billing.deletion_notice_due' } } },
        notices: { none: { kind: 'deleted' } },
      },
      select: { id: true, tenantId: true, currentPeriodEnd: true, retentionEndsAt: true, createdAt: true },
      orderBy: { updatedAt: 'asc' },
      take: BATCH,
    });
    for (const sub of gone) {
      try {
        await this.notify(
          sub.tenantId, sub.id, 'deleted', sub.currentPeriodEnd ?? sub.retentionEndsAt ?? sub.createdAt,
          { periodEnd: sub.currentPeriodEnd, retentionEndsAt: sub.retentionEndsAt }, sum,
        );
      } catch (e) {
        this.d.logger.error({ subscriptionId: sub.id, errName: (e as Error).name }, 'deleted notice failed for a subscription');
      }
    }
  }

  /** Delivers pending customer notifications, recovering rows left SENDING by a crashed process. */
  private async deliverNotifications(now: Date, sum: TickSummary): Promise<void> {
    const cutoff = new Date(now.getTime() - STALE_NOTIFICATION_MS);
    const stale = { status: 'SENDING', OR: [{ lastAttemptAt: { lte: cutoff } }, { lastAttemptAt: null, updatedAt: { lte: cutoff } }] };
    await this.d.prisma.customerNotification.updateMany({
      where: { OR: [stale, { status: 'PENDING' }], attempts: { gte: MAX_NOTIFICATION_ATTEMPTS } },
      data: { status: 'FAILED', lastError: 'attempts_exhausted' },
    });
    await this.d.prisma.customerNotification.updateMany({
      where: { ...stale, attempts: { lt: MAX_NOTIFICATION_ATTEMPTS } },
      data: { status: 'PENDING', lastError: 'stale_claim' },
    }).catch((e) => this.d.logger.warn({ errName: (e as Error).name }, 'stale notification recovery failed'));
    if (!this.d.mailer.enabled) return;
    const pending = await this.d.prisma.customerNotification.findMany({
      where: { status: 'PENDING', attempts: { lt: MAX_NOTIFICATION_ATTEMPTS } }, orderBy: { createdAt: 'asc' }, take: NOTIFICATION_BATCH, select: { id: true },
    });
    let index = 0;
    const worker = async (): Promise<void> => {
      for (;;) {
        const item = pending[index++];
        if (!item) return;
        try {
          if (await this.d.billing.deliverNotificationById(item.id)) sum.notificationsDelivered += 1;
        } catch (e) {
          this.d.logger.error({ notificationId: item.id, errName: (e as Error).name }, 'customer notification delivery failed');
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(NOTIFICATION_CONCURRENCY, pending.length) }, () => worker()));
  }

  private async notify(
    tenantId: string, subscriptionId: string, kind: NoticeKind, periodEnd: Date,
    ctx: { periodEnd: Date | null; graceEndsAt?: Date | null; retentionEndsAt?: Date | null }, sum: TickSummary,
  ): Promise<void> {
    if (!this.d.mailer.enabled) {
      this.d.logger.warn({ kind }, 'mail is not configured; billing notice skipped');
      return;
    }
    let claimId: string;
    try {
      claimId = (await this.d.prisma.billingNotice.create({ data: { subscriptionId, kind, periodEnd } })).id;
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') return; // another replica or an earlier tick sent it
      throw e;
    }
    const ok = await this.d.billing.sendEmail(tenantId, kind, { subscriptionId, ...ctx });
    if (ok) sum.emails += 1;
    else await this.d.prisma.billingNotice.delete({ where: { id: claimId } }).catch(() => undefined);
  }

  /** An instance operation that conflicts with one in flight is not an error: the next tick tries again. */
  private async tryInstance(fn: () => Promise<unknown>, subscriptionId: string, what: string): Promise<void> {
    try {
      await fn();
    } catch (e) {
      if (e instanceof ConflictError) {
        this.d.logger.info({ subscriptionId, what }, 'instance busy; billing action retried on the next tick');
        return;
      }
      this.d.logger.warn({ subscriptionId, what, errName: (e as Error).name }, 'billing instance action failed; retried on the next tick');
    }
  }
}

