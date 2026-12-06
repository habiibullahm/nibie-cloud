import { describe, expect, it } from 'vitest';
import { priceFor } from '../../src/modules/billing/first-month.js';

describe('priceFor', () => {
  it('charges the promo price when eligible and the column is set', () => {
    expect(priceFor({ monthlyPriceIdr: 25_000, firstMonthPriceIdr: 10_000 }, true)).toEqual({ amountIdr: 10_000, firstMonth: true });
  });

  it('charges the monthly price when the plan has no promo', () => {
    expect(priceFor({ monthlyPriceIdr: 25_000, firstMonthPriceIdr: null }, true)).toEqual({ amountIdr: 25_000, firstMonth: false });
  });

  it('charges the monthly price when the tenant is not eligible', () => {
    expect(priceFor({ monthlyPriceIdr: 25_000, firstMonthPriceIdr: 10_000 }, false)).toEqual({ amountIdr: 25_000, firstMonth: false });
  });

  it('falls back to the monthly price when the promo is not lower', () => {
    expect(priceFor({ monthlyPriceIdr: 25_000, firstMonthPriceIdr: 25_000 }, true)).toEqual({ amountIdr: 25_000, firstMonth: false });
    expect(priceFor({ monthlyPriceIdr: 25_000, firstMonthPriceIdr: 30_000 }, true)).toEqual({ amountIdr: 25_000, firstMonth: false });
  });
});
