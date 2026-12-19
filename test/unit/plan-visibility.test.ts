import { describe, expect, it } from 'vitest';
import { isHiddenProPlan, PRO_PLAN_SLUGS } from '../../src/modules/billing/plan-visibility.js';

describe('Pro plan visibility', () => {
  it('hides only the Pro slugs while the flag is on', () => {
    expect(PRO_PLAN_SLUGS).toEqual(['pro', 'pro-kredit']);
    expect(isHiddenProPlan({ slug: 'pro' }, true)).toBe(true);
    expect(isHiddenProPlan({ slug: 'pro-kredit' }, true)).toBe(true);
    expect(isHiddenProPlan({ slug: 'hosting' }, true)).toBe(false);
    expect(isHiddenProPlan({ slug: 'hosting-kredit' }, true)).toBe(false);
    expect(isHiddenProPlan({ slug: 'beta-starter' }, true)).toBe(false);
  });

  it('shows every plan again when the flag is off or unset', () => {
    expect(isHiddenProPlan({ slug: 'pro' }, false)).toBe(false);
    expect(isHiddenProPlan({ slug: 'pro-kredit' }, false)).toBe(false);
    expect(isHiddenProPlan({ slug: 'pro' }, undefined)).toBe(false);
  });
});
