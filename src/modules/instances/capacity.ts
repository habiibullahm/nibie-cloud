import type { Plan, Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * How much of the server (or, with `planId`, of one plan) is spoken for: instances that exist (any state but DELETED, they
 * still hold RAM and disk), paid subscriptions still waiting for their instance, and purchases in progress (an unexpired
 * pending invoice). Compared with MAX_TOTAL_INSTANCES, or with the plan's stock, before a new purchase or creation is accepted.
 * An ended free trial is left out: it is stopped, gave its FREE_BETA_SLOTS slot back and holds only its disk (`NodeScheduler`);
 * an upgrade of it is still counted while its invoice is open, through the pending purchase below.
 */
export async function totalLoad(db: Db, now: Date, planId?: string): Promise<number> {
  const plan = planId ? { planId } : {};
  const [instances, unfulfilled, inProgress] = await Promise.all([
    db.instance.count({
      // Spelled as OR, not NOT: Prisma's NOT would also drop rows whose trialEndsAt is null (SQL three-valued logic).
      where: {
        ...plan,
        status: { not: 'DELETED' },
        OR: [{ trialEndsAt: null }, { trialEndsAt: { gt: now } }, { plan: { monthlyPriceIdr: { not: null } } }],
      },
    }),
    db.subscription.count({ where: { ...plan, instanceId: null, status: { in: ['ACTIVE', 'GRACE', 'SUSPENDED'] } } }),
    db.subscription.count({ where: { ...plan, status: 'PENDING_PAYMENT', payments: { some: { status: 'PENDING', expiresAt: { gt: now } } } } }),
  ]);
  return instances + unfulfilled + inProgress;
}

/** True when the plan's stock applies: a priced plan with a limit. The free plan is limited by FREE_BETA_SLOTS instead. */
export function hasStock(plan: Pick<Plan, 'monthlyPriceIdr' | 'stockLimit'>): plan is { monthlyPriceIdr: number; stockLimit: number } {
  return plan.monthlyPriceIdr !== null && plan.stockLimit !== null;
}

/** Stock still for sale on this plan, or null when its stock does not apply (no limit, or the free plan). */
export async function stockLeft(db: Db, plan: Pick<Plan, 'id' | 'monthlyPriceIdr' | 'stockLimit'>, now: Date): Promise<number | null> {
  if (!hasStock(plan)) return null;
  return Math.max(0, plan.stockLimit - (await totalLoad(db, now, plan.id)));
}

/** Leave room on the tenant XFS volume for filesystem overhead, backups and restore working space. */
export const STORAGE_ADMISSION_RATIO = 0.9;

/**
 * The storage budget placement may use. A configured budget can never exceed the safe share of the
 * node's actual tenant filesystem: `volumesTotalMb` comes from the host usage snapshot (the XFS
 * volume mount, not the root disk). When the snapshot is absent (dev/tests) the configured value is
 * kept. Existing instances are never moved or stopped by this cap; it only stops new commitments.
 */
export function storageAdmissionBudget(configuredMb: number, volumesTotalMb: number | null | undefined): number {
  if (typeof volumesTotalMb !== 'number' || !Number.isFinite(volumesTotalMb) || volumesTotalMb <= 0) return configuredMb;
  return Math.min(configuredMb, Math.floor(volumesTotalMb * STORAGE_ADMISSION_RATIO));
}
