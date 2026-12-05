import type { Prisma } from '@prisma/client';

export type PlanPromoTerms = { monthlyPriceIdr: number; firstMonthPriceIdr: number | null };

/**
 * Whether a tenant may still get a plan's first month price: it has never had a hosting payment verified (any
 * purpose, so a returning customer is not eligible), and has no unexpired open invoice at the promo price. An open promo
 * invoice of a subscription that already ENDED (an upgrade the customer replaced with another one) does not block: the
 * new request takes the promo. Wallet top-ups and AI credit are not hosting payments and do not count. Call it inside the
 * per-tenant advisory lock.
 */
export async function firstMonthEligible(tx: Prisma.TransactionClient, tenantId: string, now: Date = new Date()): Promise<boolean> {
  const blocking = await tx.payment.findFirst({
    where: {
      subscription: { tenantId },
      OR: [
        { status: 'PAID' },
        { status: 'PENDING', firstMonth: true, expiresAt: { gt: now }, subscription: { status: { not: 'ENDED' } } },
      ],
    },
    select: { id: true },
  });
  return blocking === null;
}

/** The amount of a new purchase: the promo only when eligible, set, and lower than the monthly price. */
export function priceFor(plan: PlanPromoTerms, eligible: boolean): { amountIdr: number; firstMonth: boolean } {
  const promo = plan.firstMonthPriceIdr;
  if (eligible && promo !== null && promo < plan.monthlyPriceIdr) return { amountIdr: promo, firstMonth: true };
  return { amountIdr: plan.monthlyPriceIdr, firstMonth: false };
}
