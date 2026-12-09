import { describe, expect, it } from 'vitest';
import { inviteCounts, isInviteExpired } from '../../src/modules/beta/invites.js';

const NOW = new Date('2026-12-09T03:00:00.000Z');
const PAST = new Date('2026-12-06T03:00:00.000Z');
const FUTURE = new Date('2026-12-20T03:00:00.000Z');

describe('beta invite expiry helpers', () => {
  it('classifies expiry correctly against now and revokedAt', () => {
    expect(isInviteExpired({ expiresAt: FUTURE, revokedAt: null }, NOW)).toBe(false);
    expect(isInviteExpired({ expiresAt: null, revokedAt: null }, NOW)).toBe(false);
    expect(isInviteExpired({ expiresAt: NOW, revokedAt: null }, NOW)).toBe(true);
    expect(isInviteExpired({ expiresAt: PAST, revokedAt: null }, NOW)).toBe(true);
    // Revoked invites count as revoked rather than expired even when expiresAt is in the past.
    expect(isInviteExpired({ expiresAt: PAST, revokedAt: PAST }, NOW)).toBe(false);
  });

  it('counts active, expired and revoked invites in mutually exclusive buckets', () => {
    const counts = inviteCounts(
      [
        { expiresAt: FUTURE, revokedAt: null },
        { expiresAt: null, revokedAt: null },
        { expiresAt: PAST, revokedAt: null },
        { expiresAt: NOW, revokedAt: null },
        { expiresAt: PAST, revokedAt: NOW },
        { expiresAt: FUTURE, revokedAt: NOW },
      ],
      NOW,
    );
    expect(counts).toEqual({ active: 2, expired: 2, revoked: 2 });
  });
});
