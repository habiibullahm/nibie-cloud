/** Pro plans hidden from new purchases while `HIDE_PRO_PLANS` is on (slug list from deploy/sql/2026-11-23-pro-plans.sql). */
export const PRO_PLAN_SLUGS = ['pro', 'pro-kredit'] as const;

export function isHiddenProPlan(plan: { slug: string }, hideProPlans: boolean | undefined): boolean {
  return hideProPlans === true && (PRO_PLAN_SLUGS as readonly string[]).includes(plan.slug);
}
