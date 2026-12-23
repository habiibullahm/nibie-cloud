import { createHash, randomBytes } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { AppError } from '../../shared/errors.js';

/** The queue is at its cap (`MAX_WAITING` / `MAX_UNCONFIRMED`). */
export class WaitlistFullError extends AppError {
  constructor() {
    super('The waiting list is full right now. Please try again later.', 503, 'waitlist_full');
  }
}

/** No email can be sent (not configured, or the send failed): nobody could be confirmed or invited. */
export class WaitlistUnavailableError extends AppError {
  constructor() {
    super('The waiting list cannot take entries right now. Please try again later.', 503, 'waitlist_unavailable');
  }
}

type Db = PrismaClient | Prisma.TransactionClient;

/** The waiting list refuses new entries beyond this many people in line (a flood must not grow the table without bound). */
export const MAX_WAITING = 2000;
/** Unconfirmed entries are bounded separately: a flood of unconfirmed addresses must not lock real people out of the queue. */
export const MAX_UNCONFIRMED = 1000;
/** How long a confirmation link works. An unconfirmed entry is deleted once its link has expired. */
export const CONFIRM_WINDOW_MS = 24 * 3_600_000;
/** Joining again with an unconfirmed address sends a new link, at most this often per address. */
export const CONFIRM_RESEND_AFTER_MS = 10 * 60_000;
/** Confirmation emails one address can receive while its entry lives (the first link plus re-sends). */
export const MAX_CONFIRM_SENDS = 3;
/** Confirmation emails the whole platform sends per hour at most, whoever asks: a flood must not burn the sending domain. */
export const MAX_CONFIRM_SENDS_PER_HOUR = 100;
const HOUR_MS = 3_600_000;

export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

/** SHA-256 (hex) of a confirmation token. Only the hash is stored; the token is only in the email. */
export const hashConfirmToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** 32 random bytes, base64url: 43 characters. */
export const CONFIRM_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export type JoinResult =
  /** Send a confirmation link carrying `token` to this address. */
  | { kind: 'send'; id: string; token: string; name: string; expiresAt: Date }
  /** Nothing to do: the address is already confirmed, a link was sent to it moments ago, or it has had all its links. */
  | { kind: 'exists' }
  | { kind: 'full' }
  /** The platform-wide hourly send cap is reached; nobody gets a link until it eases. */
  | { kind: 'busy' };

/**
 * Adds a person to the waiting list as UNCONFIRMED and returns the token for the confirmation email. The same address
 * again changes nothing that was stored (no overwrite of the name or use case, no status change); an address that is
 * still unconfirmed only gets a fresh link, at most once per `CONFIRM_RESEND_AFTER_MS`. The caller answers every case
 * the same way, so the list cannot be probed for who joined.
 */
export async function joinWaitlist(db: Db, input: { name: string; email: string; useCase: string }, now: Date = new Date()): Promise<JoinResult> {
  const email = normalizeEmail(input.email);
  const [waiting, unconfirmed] = await Promise.all([
    db.waitlistEntry.count({ where: { status: 'WAITING' } }),
    db.waitlistEntry.count({ where: { status: 'UNCONFIRMED' } }),
  ]);
  // Still no leak: a full list answers the same way for everyone, existing address or not.
  if (waiting >= MAX_WAITING || unconfirmed >= MAX_UNCONFIRMED) return { kind: 'full' };
  // Checked before the address is looked at, so the answer is the same for everyone and reveals nothing about who joined.
  const sentLastHour = await db.waitlistEntry.count({ where: { confirmSentAt: { gt: new Date(now.getTime() - HOUR_MS) } } });
  if (sentLastHour >= MAX_CONFIRM_SENDS_PER_HOUR) return { kind: 'busy' };

  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + CONFIRM_WINDOW_MS);
  const link = { confirmTokenHash: hashConfirmToken(token), confirmSentAt: now, confirmExpiresAt: expiresAt };

  const existing = await db.waitlistEntry.findUnique({ where: { email }, select: { id: true, name: true, status: true, confirmSentAt: true, confirmSends: true } });
  if (existing) {
    if (existing.status !== 'UNCONFIRMED') return { kind: 'exists' };
    if (existing.confirmSentAt && now.getTime() - existing.confirmSentAt.getTime() < CONFIRM_RESEND_AFTER_MS) return { kind: 'exists' };
    // No more links for this address; the entry expires and is purged, after which the person may join afresh.
    if (existing.confirmSends >= MAX_CONFIRM_SENDS) return { kind: 'exists' };
    // Compare-and-set on the previous send time, so two requests at once send one link, not two.
    const cas = await db.waitlistEntry.updateMany({
      where: { id: existing.id, status: 'UNCONFIRMED', confirmSentAt: existing.confirmSentAt },
      data: { ...link, confirmSends: { increment: 1 } },
    });
    return cas.count === 1 ? { kind: 'send', id: existing.id, token, name: existing.name, expiresAt } : { kind: 'exists' };
  }
  try {
    const name = input.name.trim();
    const row = await db.waitlistEntry.create({ data: { email, name, useCase: input.useCase.trim(), status: 'UNCONFIRMED', ...link, confirmSends: 1 }, select: { id: true } });
    return { kind: 'send', id: row.id, token, name, expiresAt };
  } catch (e) {
    if ((e as { code?: string }).code === 'P2002') return { kind: 'exists' };
    throw e;
  }
}

/**
 * A confirmation email could not be sent: clear the send time and give the send back, so the person can ask for a new
 * link at once and a failure on our side does not use up their links or the hourly budget.
 */
export async function forgetConfirmSend(db: Db, id: string): Promise<void> {
  await db.waitlistEntry.updateMany({
    where: { id, status: 'UNCONFIRMED', confirmSends: { gt: 0 } },
    data: { confirmSentAt: null, confirmSends: { decrement: 1 } },
  });
}

export type ConfirmResult = 'confirmed' | 'invalid';

/**
 * Confirms the address behind `token`: the entry becomes WAITING and takes its place in line by the time it joined. A
 * link that was already used answers `confirmed` again (a second click is not an error); an unknown or expired link is
 * `invalid`.
 */
export async function confirmWaitlist(db: Db, token: string, now: Date = new Date()): Promise<ConfirmResult> {
  if (!CONFIRM_TOKEN_PATTERN.test(token)) return 'invalid';
  const e = await db.waitlistEntry.findUnique({
    where: { confirmTokenHash: hashConfirmToken(token) },
    select: { id: true, status: true, confirmExpiresAt: true },
  });
  if (!e) return 'invalid';
  if (e.status !== 'UNCONFIRMED') return 'confirmed';
  if (!e.confirmExpiresAt || e.confirmExpiresAt <= now) return 'invalid';
  await db.waitlistEntry.updateMany({ where: { id: e.id, status: 'UNCONFIRMED' }, data: { status: 'WAITING', confirmedAt: now } });
  return 'confirmed';
}

/** What a signed-in customer sees about their own place: `invited` only while the reserved slot is still held. */
export type OwnWaitlistStatus = 'none' | 'waiting' | 'invited';

export async function ownWaitlistStatus(db: Db, email: string, now: Date = new Date()): Promise<OwnWaitlistStatus> {
  const e = await db.waitlistEntry.findUnique({ where: { email: normalizeEmail(email) }, select: { status: true, inviteExpiresAt: true } });
  if (e?.status === 'WAITING') return 'waiting';
  return e?.status === 'INVITED' && e.inviteExpiresAt && e.inviteExpiresAt > now ? 'invited' : 'none';
}

/**
 * Puts a signed-in customer straight into the queue. Sign-in already proved the address, so there is no confirmation
 * email. An unconfirmed entry keeps its place; a lapsed invitation or an earlier registration joins again at the back.
 * Joining twice changes nothing.
 */
export async function joinWaitlistSignedIn(db: Db, emailInput: string, now: Date = new Date()): Promise<OwnWaitlistStatus> {
  const email = normalizeEmail(emailInput);
  const current = await ownWaitlistStatus(db, email, now);
  if (current !== 'none') return current;
  if ((await db.waitlistEntry.count({ where: { status: 'WAITING' } })) >= MAX_WAITING) throw new WaitlistFullError();

  const waiting = {
    status: 'WAITING' as const, confirmedAt: now, confirmTokenHash: null, confirmExpiresAt: null,
    invitedAt: null, inviteExpiresAt: null, reservedNodeId: null, inviteFailures: 0, registeredAt: null,
  };
  // Each update names the state it leaves, so a concurrent invitation or join is never overwritten.
  const confirmed = await db.waitlistEntry.updateMany({ where: { email, status: 'UNCONFIRMED' }, data: waiting });
  if (confirmed.count === 0) {
    await db.waitlistEntry.updateMany({
      where: { email, OR: [{ status: 'REGISTERED' }, { status: 'INVITED', inviteExpiresAt: { lte: now } }] },
      data: { ...waiting, createdAt: now },
    });
  }
  await db.waitlistEntry.createMany({
    data: [{ email, name: email.split('@')[0]!.slice(0, 100), useCase: 'Dashboard', status: 'WAITING', createdAt: now, confirmedAt: now }],
    skipDuplicates: true,
  });
  return ownWaitlistStatus(db, email, now);
}

/** Deletes unconfirmed entries whose link has expired: nobody confirmed the address, so nothing about it is kept. */
export async function purgeUnconfirmed(db: Db, now: Date = new Date()): Promise<number> {
  return (await db.waitlistEntry.deleteMany({ where: { status: 'UNCONFIRMED', confirmExpiresAt: { lte: now } } })).count;
}

/** Marks the person's entry REGISTERED once they hold a free instance. No entry, or already registered: nothing happens. */
export async function markWaitlistRegistered(db: Db, email: string, now: Date = new Date()): Promise<void> {
  await db.waitlistEntry.updateMany({
    where: { email: normalizeEmail(email), status: { in: ['UNCONFIRMED', 'WAITING', 'INVITED'] } },
    data: { status: 'REGISTERED', registeredAt: now },
  });
}
