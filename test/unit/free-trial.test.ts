import { describe, expect, it } from 'vitest';
import { dueTrialNotice, isEndedTrial, trialAction, trialDataUntil, type TrialNoticeKind } from '../../src/modules/instances/free-trial.js';

const DAY = 86_400_000;
const end = new Date('2026-12-20T00:00:00.000Z');
const at = (days: number): Date => new Date(end.getTime() + days * DAY);
const RET = 14;

describe('trialDataUntil', () => {
  it('adds the retention days to the end', () => {
    expect(trialDataUntil(end, 14)).toEqual(at(14));
    expect(trialDataUntil(end, 0)).toEqual(end);
  });
});

describe('trialAction', () => {
  const live = { trialEndsAt: end, status: 'ACTIVE' as const };

  it('does nothing before the end', () => {
    expect(trialAction(live, at(-1), RET)).toBeNull();
  });

  it('stops a running instance at the end', () => {
    for (const status of ['ACTIVE', 'DEGRADED', 'STARTING', 'CONFIGURING'] as const) {
      expect(trialAction({ trialEndsAt: end, status }, end, RET)).toBe('stop');
    }
  });

  it('leaves a stopped instance alone between the end and the data deadline', () => {
    expect(trialAction({ trialEndsAt: end, status: 'STOPPED' }, at(1), RET)).toBeNull();
    expect(trialAction({ trialEndsAt: end, status: 'STOPPED' }, at(13.99), RET)).toBeNull();
  });

  it('deletes at the data deadline whatever the status except DELETING and DELETED', () => {
    expect(trialAction({ trialEndsAt: end, status: 'STOPPED' }, at(14), RET)).toBe('delete');
    expect(trialAction(live, at(15), RET)).toBe('delete');
    expect(trialAction({ trialEndsAt: end, status: 'FAILED' }, at(15), RET)).toBe('delete');
    expect(trialAction({ trialEndsAt: end, status: 'DELETING' }, at(15), RET)).toBeNull();
    expect(trialAction({ trialEndsAt: end, status: 'DELETED' }, at(15), RET)).toBeNull();
  });

  it('never touches an instance without a trial end', () => {
    expect(trialAction({ trialEndsAt: null, status: 'ACTIVE' }, at(100), RET)).toBeNull();
  });
});

describe('isEndedTrial', () => {
  it('is true from the end on, false before it and without an end', () => {
    expect(isEndedTrial({ trialEndsAt: end }, at(-1))).toBe(false);
    expect(isEndedTrial({ trialEndsAt: end }, end)).toBe(true);
    expect(isEndedTrial({ trialEndsAt: null }, at(5))).toBe(false);
  });
});

describe('dueTrialNotice', () => {
  const due = (days: number, sent: TrialNoticeKind[] = []) => dueTrialNotice(end, at(days), RET, sent);

  it('is silent early in the trial', () => {
    expect(due(-8)).toBeNull();
  });

  it('sends trial_7d from 7 days before the end', () => {
    expect(due(-7)).toBe('trial_7d');
    expect(due(-7, ['trial_7d'])).toBeNull();
  });

  it('sends trial_1d from 1 day before, even when trial_7d was missed', () => {
    expect(due(-1)).toBe('trial_1d');
    expect(due(-1, ['trial_7d'])).toBe('trial_1d');
  });

  it('never sends trial_7d after trial_1d was sent', () => {
    expect(due(-6, ['trial_1d'])).toBeNull();
  });

  it('sends trial_ended from the end', () => {
    expect(due(0)).toBe('trial_ended');
    expect(due(0, ['trial_7d', 'trial_1d'])).toBe('trial_ended');
    expect(due(3, ['trial_ended'])).toBeNull();
  });

  it('sends trial_deletion_warning 7 days before the data deadline', () => {
    expect(due(6, ['trial_ended'])).toBeNull();
    expect(due(7, ['trial_ended'])).toBe('trial_deletion_warning');
    expect(due(7, ['trial_ended', 'trial_deletion_warning'])).toBeNull();
  });

  it('gives the current notice after downtime, not a backlog', () => {
    expect(due(9)).toBe('trial_deletion_warning');
  });

  it('never returns trial_deleted, and sends nothing once the data deadline has passed', () => {
    expect(due(13.5)).toBe('trial_deletion_warning');
    expect(due(14)).toBeNull();
    expect(due(30)).toBeNull();
  });

  it('works with a short retention', () => {
    expect(dueTrialNotice(end, at(0), 3, [])).toBe('trial_ended');
    expect(dueTrialNotice(end, at(1), 3, ['trial_ended'])).toBe('trial_deletion_warning');
    expect(dueTrialNotice(end, at(1), 3, ['trial_ended', 'trial_deletion_warning'])).toBeNull();
  });
});
