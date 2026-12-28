import { expect, it } from 'vitest';
import { availability } from '../../src/modules/instances/availability.js';

const open = { free: true, trialUsed: false, slots: true, stock: true, fits: true };
it.each([
  [open, 'available'],
  [{ ...open, trialUsed: true, slots: false }, 'trial_used'],
  [{ ...open, trialClosed: true, fits: false }, 'trial_closed'],
  [{ ...open, trialClosed: true, trialUsed: true }, 'trial_used'],
  [{ ...open, free: false, trialClosed: true }, 'available'],
  [{ ...open, slots: false }, 'slots_full'],
  [{ ...open, fits: false }, 'infrastructure_full'],
  [{ ...open, accountLimit: true, trialUsed: true, fits: false }, 'account_limit'],
  [{ ...open, accountLimit: true, free: false, stock: false }, 'account_limit'],
  [{ ...open, fits: null }, 'unknown'],
  [{ ...open, free: false, stock: false }, 'sold_out'],
  [{ ...open, free: false, trialUsed: true, slots: false }, 'available'],
] as const)('reports %s as %s', (input, expected) => {
  expect(availability(input)).toBe(expected);
});
