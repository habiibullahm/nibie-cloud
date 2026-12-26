import type { InstanceStatus } from '@prisma/client';

const DAY_MS = 86_400_000;
const addDays = (d: Date, days: number): Date => new Date(d.getTime() + days * DAY_MS);

export type TrialNoticeKind = 'trial_7d' | 'trial_1d' | 'trial_ended' | 'trial_deletion_warning' | 'trial_deleted';

/** When the data of an ended trial is deleted: the end plus the retention. */
export function trialDataUntil(trialEndsAt: Date, retentionDays: number): Date {
  return addDays(trialEndsAt, retentionDays);
}

/** True once no new trial may start. Says nothing about trials that already run: those keep their own end date. */
export function freeTrialClosed(c: { freeTrialDays: number; freeTrialClosesAt?: Date }, now: Date): boolean {
  return c.freeTrialDays > 0 && c.freeTrialClosesAt !== undefined && now.getTime() >= c.freeTrialClosesAt.getTime();
}

/** True from the trial end on. An instance without a trial end (paid, or created before the trial existed) never ended. */
export function isEndedTrial(i: { trialEndsAt: Date | null }, now: Date): boolean {
  return i.trialEndsAt !== null && now.getTime() >= i.trialEndsAt.getTime();
}

export interface PlanCapacity { cpuMillis: number; memoryMb: number; storageMb: number }

/**
 * What an instance holds of its node. Only an ended trial whose runtime is confirmed STOPPED releases CPU/RAM;
 * that state can only come back through a paid upgrade, which reserves its own capacity. Until then an ended
 * trial keeps its full plan reservation, and stopped retention disk is measured separately by NodeScheduler.
 */
export function heldCapacity(plan: PlanCapacity & { monthlyPriceIdr: number | null }, i: { trialEndsAt: Date | null; status?: InstanceStatus }, now: Date): PlanCapacity {
  if (plan.monthlyPriceIdr === null && isEndedTrial(i, now) && i.status === 'STOPPED') {
    return { cpuMillis: 0, memoryMb: 0, storageMb: plan.storageMb };
  }
  return { cpuMillis: plan.cpuMillis, memoryMb: plan.memoryMb, storageMb: plan.storageMb };
}

const RUNNING: InstanceStatus[] = ['ACTIVE', 'DEGRADED', 'STARTING', 'CONFIGURING'];

/**
 * What the trial tick must do with a free instance now. `delete` once the data deadline has passed (whatever the
 * state, so a stuck instance does not outlive it), `stop` once the trial has ended and the instance still runs.
 * An instance that is already stopped, or is being deleted, needs nothing until the deadline.
 */
export function trialAction(i: { trialEndsAt: Date | null; status: InstanceStatus }, now: Date, retentionDays: number): 'stop' | 'delete' | null {
  if (i.trialEndsAt === null) return null;
  if (i.status === 'DELETING' || i.status === 'DELETED') return null;
  const t = now.getTime();
  if (t >= trialDataUntil(i.trialEndsAt, retentionDays).getTime()) return 'delete';
  if (t >= i.trialEndsAt.getTime() && RUNNING.includes(i.status)) return 'stop';
  return null;
}

/** Order matters: a notice is never sent after a later one was. `trial_deleted` is sent by the tick itself. */
const CHAIN: TrialNoticeKind[] = ['trial_7d', 'trial_1d', 'trial_ended', 'trial_deletion_warning', 'trial_deleted'];

function holds(kind: TrialNoticeKind, trialEndsAt: Date, now: Date, retentionDays: number): boolean {
  const t = now.getTime();
  const end = trialEndsAt.getTime();
  const dataUntil = trialDataUntil(trialEndsAt, retentionDays).getTime();
  switch (kind) {
    case 'trial_7d': return t < end && t >= end - 7 * DAY_MS;
    case 'trial_1d': return t < end && t >= end - DAY_MS;
    case 'trial_ended': return t >= end && t < dataUntil;
    // At least a day after the stop, so a short retention does not skip the "ended" mail.
    case 'trial_deletion_warning': return t < dataUntil && t >= Math.max(dataUntil - 7 * DAY_MS, end + DAY_MS);
    case 'trial_deleted': return false;
  }
}

/**
 * The one reminder to send now, or null. `sent` are the kinds already recorded for the instance. Only the most
 * advanced applicable kind is considered, and nothing is sent when that kind or a later one was already sent: after
 * downtime a customer gets the current reminder, not a backlog.
 */
export function dueTrialNotice(trialEndsAt: Date, now: Date, retentionDays: number, sent: readonly TrialNoticeKind[]): TrialNoticeKind | null {
  let latest: TrialNoticeKind | null = null;
  for (const k of CHAIN) if (holds(k, trialEndsAt, now, retentionDays)) latest = k;
  if (latest === null) return null;
  const idx = CHAIN.indexOf(latest);
  return sent.some((k) => CHAIN.indexOf(k) >= idx) ? null : latest;
}
