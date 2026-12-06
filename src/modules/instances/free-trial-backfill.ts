import type { PrismaClient } from '@prisma/client';

/**
 * The end date given on the command line: an ISO 8601 date with a time zone (for example `2027-01-06T16:59:00Z`), in the
 * future. A bare date or a date without an offset is refused, so the end never depends on the machine's zone.
 */
export function parseTrialEnd(raw: string | undefined, now: Date): Date {
  if (!raw || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(raw.trim())) {
    throw new Error('The end date must be an ISO 8601 time with a zone, e.g. 2027-01-06T16:59:00Z or 2027-01-06T23:59:00+07:00.');
  }
  const d = new Date(raw.trim());
  if (Number.isNaN(d.getTime())) throw new Error('The end date is not a valid date.');
  if (d.getTime() <= now.getTime()) throw new Error('The end date must be in the future.');
  return d;
}

export interface BackfillCounts { instances: number; tenants: number }

/**
 * Gives every live free instance without a trial end the shared end date, and marks its account as having used its trial
 * (one trial per account). Counts only. Idempotent: an instance that has a trial end, and an account that is already
 * marked, are left alone, so running it again changes nothing. A paid instance, a deleted instance and one being deleted
 * are never touched.
 */
export async function setFreeTrialEnd(prisma: PrismaClient, endsAt: Date, now: Date): Promise<BackfillCounts> {
  return prisma.$transaction(async (tx) => {
    const live = { status: { notIn: ['DELETING', 'DELETED'] as Array<'DELETING' | 'DELETED'> }, plan: { monthlyPriceIdr: null } };
    const instances = await tx.instance.updateMany({ where: { ...live, trialEndsAt: null }, data: { trialEndsAt: endsAt } });
    const tenants = await tx.tenant.updateMany({
      where: { freeTrialUsedAt: null, instances: { some: live } }, data: { freeTrialUsedAt: now },
    });
    return { instances: instances.count, tenants: tenants.count };
  });
}
