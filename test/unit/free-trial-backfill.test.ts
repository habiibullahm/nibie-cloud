import { describe, expect, it } from 'vitest';
import { parseTrialEnd } from '../../src/modules/instances/free-trial-backfill.js';

const now = new Date('2026-12-10T00:00:00.000Z');

describe('parseTrialEnd', () => {
  it('takes an ISO time with a zone', () => {
    expect(parseTrialEnd('2027-01-06T16:59:00Z', now)).toEqual(new Date('2027-01-06T16:59:00.000Z'));
    expect(parseTrialEnd('2027-01-06T23:59:00+07:00', now)).toEqual(new Date('2027-01-06T16:59:00.000Z'));
    expect(parseTrialEnd(' 2027-01-06T23:59:59.500+07:00 ', now)).toEqual(new Date('2027-01-06T16:59:59.500Z'));
  });

  it.each([undefined, '', '2027-01-06', '2027-01-06T23:59:00', 'next month', '2027-13-45T00:00:00Z', '06/01/2027'])('refuses %j', (raw) => {
    expect(() => parseTrialEnd(raw, now)).toThrow();
  });

  it('refuses a date that is not in the future', () => {
    expect(() => parseTrialEnd('2026-12-10T00:00:00Z', now)).toThrow('future');
    expect(() => parseTrialEnd('2026-12-01T00:00:00Z', now)).toThrow('future');
  });
});
