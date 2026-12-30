import { loadConfig } from '../../src/config/env.js';
import { expect, it } from 'vitest';
import { freeTrialClosed, trialAction } from '../../src/modules/instances/free-trial.js';

const freeTrialClosesAt = new Date('2027-01-01T00:00:00+07:00');
const c = { freeTrialDays: 14, freeTrialClosesAt };

it('is open through 31 December 2026 23:59:59 WIB and closed from midnight', () => {
  expect(freeTrialClosed(c, new Date('2026-12-31T23:59:59.999+07:00'))).toBe(false);
  expect(freeTrialClosed(c, new Date('2027-01-01T00:00:00+07:00'))).toBe(true);
});

it('never closes without a trial or without a moment', () => {
  const later = new Date('2028-01-01T00:00:00Z');
  expect(freeTrialClosed({ ...c, freeTrialDays: 0 }, later)).toBe(false);
  expect(freeTrialClosed({ freeTrialDays: 14 }, later)).toBe(false);
});

it('leaves a trial that started in the last minute running for its full 14 days', () => {
  const trialEndsAt = new Date(Date.parse('2026-12-31T23:59:00+07:00') + 14 * 86_400_000);
  expect(trialAction({ trialEndsAt, status: 'ACTIVE' }, new Date('2027-01-14T23:58:00+07:00'), 14)).toBeNull();
  expect(trialAction({ trialEndsAt, status: 'ACTIVE' }, new Date('2027-01-14T23:59:00+07:00'), 14)).toBe('stop');
});

it('keeps admission opt-in and rejects a reserve larger than total capacity', () => {
  const base = {
    DATABASE_URL: 'postgresql://localhost/test', HERMES_IMAGE: 'hermes-stub:0.2.0',
    HERMES_CANARY_IMAGE: `alpine@sha256:${'a'.repeat(64)}`,
    ADMIN_TOKEN: 'a'.repeat(24), HERMES_MASTER_KEY: 'k'.repeat(32),
  };
  expect(loadConfig(base)).toMatchObject({ reservedPaidSlots: 0 });
  expect(loadConfig(base).maxActiveFreeTrials).toBeUndefined();
  const limits = { ...base, RESERVED_PAID_SLOTS: '7', MAX_ACTIVE_FREE_TRIALS: '20' };
  expect(() => loadConfig(limits)).toThrow('RESERVED_PAID_SLOTS');
  expect(() => loadConfig({ ...limits, MAX_TOTAL_INSTANCES: '6' })).toThrow('RESERVED_PAID_SLOTS');
  expect(loadConfig({ ...limits, MAX_TOTAL_INSTANCES: '27' })).toMatchObject({
    maxActiveFreeTrials: 20, reservedPaidSlots: 7, maxTotalInstances: 27,
  });
});
