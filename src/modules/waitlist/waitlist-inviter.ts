import { freeTrialRoom, type TrialLimits } from '../instances/capacity.js';
import type { PrismaClient, WaitlistEntry, WaitlistStatus } from '@prisma/client';
import type { Logger } from '../../shared/logger.js';
import { renderWaitlistInvite } from '../billing/email-templates.js';
import type { Mailer } from '../billing/mailer.js';
import { freeBetaUsed, MAX_INVITE_FAILURES, reservedInvites } from '../instances/free-beta.js';
import { purgeUnconfirmed } from './waitlist.js';
import { CapacityFullError } from '../../shared/errors.js';
import type { NodeScheduler } from '../instances/node-scheduler.js';

const HOUR_MS = 3_600_000;
/** How long an invited person holds their slot before it goes to the next one in line. */
export const CLAIM_WINDOW_MS = 48 * HOUR_MS;
/** One tick never invites more than this many, however many slots open at once. */
const MAX_PER_RUN = 25;

export interface InviteSummary {
  /** Entries moved to REGISTERED because the person now holds a free instance. */
  registered: number;
  /** Invitations sent in this run. */
  invited: number;
  /** Invitations that could not be sent (the entry goes back to WAITING and keeps its place). */
  failed: number;
  /** Unconfirmed entries deleted because their confirmation link expired. */
  purged: number;
}

export interface WaitlistInviterDeps {
  prisma: PrismaClient;
  mailer: Mailer;
  logger: Logger;
  /** `FREE_BETA_SLOTS`. 0 or less: nobody is ever invited. */
  slots: number;
  /** Legacy automatic mode: claim and invite the oldest waiting entries. Default false; manual approval is the production flow. */
  automatic?: boolean;
  /** Where the invitation sends the person, e.g. `https://cloud.nibie.app/dashboard/register`. */
  registerUrl: string;
  /** `FREE_TRIAL_DAYS` and `FREE_RETENTION_DAYS`, so the invitation says how long the free instance runs. */
  trialDays?: number;
  retentionDays?: number;
  now?: () => Date;
  /** `run()` does nothing when called again sooner than this (the scheduler ticks every 15 s). Default 1 minute. */
  minIntervalMs?: number;
  placement?: NodeScheduler;
}

/**
 * Maintenance sweep for the waiting list. Each run (1) deletes unconfirmed entries whose link expired and (2) marks
 * entries REGISTERED once the person holds a free instance. Automatic invitation is opt-in (`automatic: true`) for
 * isolated/legacy callers; the production path uses `inviteWaitlistEntry` after manual admin approval. When automatic
 * mode is enabled, the slot arithmetic runs under one database advisory lock, so two replicas or overlapping runs
 * cannot invite the same slot twice; the entry is claimed (INVITED) before the email is sent and goes back to WAITING
 * when sending fails, the same pattern as the billing notices.
 */
export class WaitlistInviter {
  private lastRun = 0;
  private readonly now: () => Date;

  constructor(private readonly d: WaitlistInviterDeps) {
    this.now = d.now ?? (() => new Date());
  }

  /** Throttled entry point for the scheduler. Never throws. */
  async run(): Promise<InviteSummary | null> {
    const t = Date.now();
    if (t - this.lastRun < (this.d.minIntervalMs ?? 60_000)) return null;
    this.lastRun = t;
    try {
      return await this.runOnce();
    } catch (e) {
      this.d.logger.error({ errName: (e as Error).name }, 'waiting list run failed');
      return null;
    }
  }

  async runOnce(): Promise<InviteSummary> {
    const { prisma, mailer, logger } = this.d;
    const now = this.now();
    const sum: InviteSummary = { registered: 0, invited: 0, failed: 0, purged: 0 };

    // Nobody confirmed these addresses: keep nothing about them.
    sum.purged = await purgeUnconfirmed(prisma, now);

    // Anyone who got a free instance, invited or not, is done waiting.
    const done = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT e."id" FROM "WaitlistEntry" e
      WHERE e."status" IN ('WAITING', 'INVITED')
        AND EXISTS (
          SELECT 1 FROM "User" u
          JOIN "TenantMember" m ON m."userId" = u."id"
          JOIN "Instance" i ON i."tenantId" = m."tenantId"
          JOIN "Plan" p ON p."id" = i."planId"
          WHERE lower(u."email") = e."email" AND i."status" <> 'DELETED' AND p."monthlyPriceIdr" IS NULL)`;
    if (done.length > 0) {
      sum.registered = (await prisma.waitlistEntry.updateMany({
        where: { id: { in: done.map((r) => r.id) }, status: { in: ['WAITING', 'INVITED'] } },
        data: { status: 'REGISTERED', registeredAt: now },
      })).count;
    }

    if (this.d.slots <= 0) return sum;
    if (this.d.automatic !== true) return sum;
    if (!mailer.enabled) {
      logger.debug('mail is not configured; the waiting list cannot invite anyone');
      return sum;
    }

    const expiresAt = new Date(now.getTime() + CLAIM_WINDOW_MS);
    const claimed = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('waitlist-invite'))`;
      const room = this.d.slots - (await freeBetaUsed(tx, now)) - (await reservedInvites(tx, now));
      if (room <= 0) return [];
      const freePlan = await this.d.placement?.freeDemand(tx);
      if (this.d.placement && !freePlan) return [];
      const next = await tx.waitlistEntry.findMany({
        where: { status: 'WAITING', inviteFailures: { lt: MAX_INVITE_FAILURES } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: Math.min(room, MAX_PER_RUN),
      });
      const won: typeof next = [];
      for (const e of next) {
        let reservedNodeId: string | undefined;
        if (this.d.placement && freePlan) {
          try { reservedNodeId = await this.d.placement.select(tx, freePlan, now); }
          catch (error) { if (error instanceof CapacityFullError) break; throw error; }
        }
        const cas = await tx.waitlistEntry.updateMany({
          where: { id: e.id, status: 'WAITING' }, data: { status: 'INVITED', invitedAt: now, inviteExpiresAt: expiresAt, reservedNodeId },
        });
        if (cas.count === 1) won.push(e);
      }
      return won;
    }, { timeout: 30_000 });

    for (const e of claimed) {
      let sent = false;
      try {
        await mailer.send({ to: e.email, ...renderWaitlistInvite({ name: e.name, claimUntil: expiresAt, registerUrl: this.d.registerUrl, ...(this.d.trialDays ? { trialDays: this.d.trialDays } : {}), ...(this.d.retentionDays !== undefined ? { retentionDays: this.d.retentionDays } : {}) }) });
        sent = true;
      } catch (err) {
        logger.warn({ errName: (err as Error).name }, 'waiting list invitation not sent');
      }
      if (sent) {
        sum.invited += 1;
      } else {
        sum.failed += 1;
        // Back in line with its place kept; a repeatedly failing address is skipped after MAX_INVITE_FAILURES.
        await prisma.waitlistEntry.updateMany({
          where: { id: e.id, status: 'INVITED', invitedAt: now },
          data: { status: 'WAITING', invitedAt: null, inviteExpiresAt: null, reservedNodeId: null, inviteFailures: { increment: 1 } },
        });
      }
    }
    if (sum.invited > 0) logger.info({ invited: sum.invited }, 'waiting list invitations sent');
    return sum;
  }
}

export type ManualInviteOutcome =
  | { kind: 'invited'; entry: WaitlistEntry; expiresAt: Date; emailSent: boolean }
  | { kind: 'not_found' }
  | { kind: 'not_invitable'; status: WaitlistStatus }
  | { kind: 'capacity_full' }
  | { kind: 'capacity_unavailable' };

export interface ManualInviteDeps {
  trialLimits?: TrialLimits;
  prisma: PrismaClient;
  placement?: NodeScheduler;
  mailer: Mailer | null;
  logger: Pick<Logger, 'warn'>;
  registerUrl: string;
  /** Where someone who already has an account creates their instance. */
  deployUrl?: string;
  trialDays?: number;
  retentionDays?: number;
  now?: () => Date;
}

/**
 * Manual admin approval for one confirmed waiting entry. Reserves one free-plan slot on a node under the
 * runtime-capacity lock (so paid reservations and concurrent invites/provisioning stay safe), marks the entry
 * INVITED for 48 hours, and sends the invitation email. Never auto-invites or consumes capacity on its own.
 */
export async function inviteWaitlistEntry(deps: ManualInviteDeps, entryId: string): Promise<ManualInviteOutcome> {
  const now = deps.now?.() ?? new Date();
  if (!deps.placement) return { kind: 'capacity_unavailable' };
  const claimed = await deps.prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('waitlist-invite'))`;
    const entry = await tx.waitlistEntry.findUnique({ where: { id: entryId } });
    if (!entry) return { kind: 'not_found' as const };
    if (entry.status === 'UNCONFIRMED' || entry.status === 'REGISTERED'
      || (entry.status === 'INVITED' && entry.inviteExpiresAt !== null && entry.inviteExpiresAt.getTime() > now.getTime())) {
      return { kind: 'not_invitable' as const, status: entry.status };
    }
    const freePlan = await deps.placement!.freeDemand(tx);
    if (!freePlan) return { kind: 'capacity_unavailable' as const };
    let reservedNodeId: string;
    try {
      reservedNodeId = await deps.placement!.select(tx, freePlan, now);
    } catch (error) {
      if (error instanceof CapacityFullError) return { kind: 'capacity_full' as const };
      throw error;
    }
    if (deps.trialLimits && await freeTrialRoom(tx, now, deps.trialLimits) <= 0) {
      return { kind: 'capacity_full' as const };
    }
    const expiresAt = new Date(now.getTime() + CLAIM_WINDOW_MS);
    const updated = await tx.waitlistEntry.update({
      where: { id: entry.id },
      data: { status: 'INVITED', invitedAt: now, inviteExpiresAt: expiresAt, reservedNodeId, inviteFailures: 0 },
    });
    return { kind: 'invited' as const, entry: updated, expiresAt };
  }, { timeout: 30_000 });

  if (claimed.kind !== 'invited') return claimed;
  let emailSent = false;
  if (deps.mailer?.enabled) {
    try {
      const hasAccount = deps.deployUrl !== undefined
        && (await deps.prisma.user.count({ where: { email: { equals: claimed.entry.email, mode: 'insensitive' } } })) > 0;
      await deps.mailer.send({
        to: claimed.entry.email,
        ...renderWaitlistInvite({
          name: claimed.entry.name, claimUntil: claimed.expiresAt,
          registerUrl: hasAccount ? deps.deployUrl! : deps.registerUrl, hasAccount,
          ...(deps.trialDays ? { trialDays: deps.trialDays } : {}),
          ...(deps.retentionDays !== undefined ? { retentionDays: deps.retentionDays } : {}),
        }),
      });
      emailSent = true;
    } catch (err) {
      deps.logger.warn({ errName: (err as Error).name }, 'manual waiting list invitation not sent');
    }
  }
  return { ...claimed, emailSent };
}
