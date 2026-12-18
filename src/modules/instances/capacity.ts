import type { Plan, Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * How much of the server (or, with `planId`, of one plan) is spoken for: instances that exist (any state but DELETED, they
 * still hold RAM and disk), paid subscriptions still waiting for their instance, and purchases in progress (an unexpired
 * pending invoice). Compared with MAX_TOTAL_INSTANCES, or with the plan's stock, before a new purchase or creation is accepted.
 * An ended free trial is left out: it is stopped, no longer holds a free slot, and holds only its disk measure in
 * `NodeScheduler`; an upgrade of it is still counted while its invoice is open, through the pending purchase below.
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

/** True when the plan's stock applies: a priced plan with a limit. The free plan has no stock counter; scheduler headroom limits it. */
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
/** Safety factor over measured/peak volume usage for stopped expired-trial retention rows. */
export const RETENTION_PEAK_FACTOR = 2;
/** Smallest reserve per stopped retention row, even when measured usage is tiny. */
export const RETENTION_MIN_STORAGE_MB = 256;
/** Older host snapshots are ignored for measured storage reservations. */
export const HOST_USAGE_STALE_MS = 15 * 60_000;
/** Small clock skew tolerated for host snapshots; anything further in the future is invalid. */
export const HOST_USAGE_FUTURE_SKEW_MS = 60_000;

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

/**
 * Storage reserved for stopped expired-trial volumes. They cannot run or grow in this state; only
 * a paid upgrade can reactivate one, and that path rechecks the scheduler with the full target plan.
 * Reserve a measured/peak-derived pool (with a safety factor and per-row floor), capped by each
 * row's plan quota. Without a host usage measurement, keep the full quota reservation (fail safe).
 */
export interface RetentionMeasurement {
  usedMb?: number | null;
  peakMb?: number | null;
  totalMb?: number | null;
  observedAt?: string | number | Date | null;
  now?: number | Date;
}

const nonNegative = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

export function retentionStorageReserves(capsMb: readonly number[], measured: RetentionMeasurement = {}): number[] {
  const full = capsMb.map((cap) => Math.max(0, cap));
  if (capsMb.length === 0) return [];
  const total = typeof measured.totalMb === 'number' && Number.isFinite(measured.totalMb) && measured.totalMb > 0 ? measured.totalMb : null;
  if (!nonNegative(measured.usedMb) || total === null || measured.usedMb > total) return full;
  const observed = measured.observedAt instanceof Date
    ? measured.observedAt.getTime()
    : typeof measured.observedAt === 'number'
      ? measured.observedAt
      : typeof measured.observedAt === 'string' ? Date.parse(measured.observedAt) : Number.NaN;
  const now = measured.now instanceof Date ? measured.now.getTime() : typeof measured.now === 'number' ? measured.now : Date.now();
  if (!Number.isFinite(observed) || !Number.isFinite(now)) return full;
  if (observed > now + HOST_USAGE_FUTURE_SKEW_MS || now - observed > HOST_USAGE_STALE_MS) return full;
  const peak = nonNegative(measured.peakMb) && measured.peakMb > measured.usedMb ? measured.peakMb : measured.usedMb;
  const totalCap = full.reduce((sum, cap) => sum + cap, 0);
  const measuredPool = Math.ceil(peak * RETENTION_PEAK_FACTOR);
  const floorPool = capsMb.length * RETENTION_MIN_STORAGE_MB;
  let left = Math.min(totalCap, Math.max(floorPool, measuredPool));
  const reserves = capsMb.map(() => 0);
  // Water-fill equally up to each row's quota so the pool is neither exceeded nor under-reserved.
  while (left > 0) {
    const open = capsMb.map((_, i) => i).filter((i) => reserves[i]! < full[i]!);
    if (open.length === 0) break;
    const share = Math.floor(left / open.length);
    if (share === 0) {
      for (let k = 0; k < left && k < open.length; k += 1) reserves[open[k]!]! += 1;
      break;
    }
    let usedShare = 0;
    for (const i of open) {
      const take = Math.min(share, full[i]! - reserves[i]!);
      reserves[i]! += take;
      usedShare += take;
    }
    if (usedShare === 0) break;
    left -= usedShare;
  }
  return reserves;
}
