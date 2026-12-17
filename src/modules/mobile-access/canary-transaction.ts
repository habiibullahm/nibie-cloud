import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { CLIENT_ID } from './client-id.js';

/** From verified Nibie claims and a fresh OWNER lookup, never from callback parameters. */
export type CanaryContext = Readonly<{
  userId: string;
  sessionId: string;
  tenantId: string;
  instanceId: string;
  revision: number;
  hostname: string;
  clientId: string;
}>;
export type OwnerContext = CanaryContext;

const hash = (input: string) => createHash('sha256').update(input).digest();
export const ownerFingerprint = (c: OwnerContext) => hash(JSON.stringify([
  c.userId, c.sessionId, c.tenantId, c.instanceId, c.revision, c.hostname, c.clientId,
  'https://' + c.hostname + '/auth/callback',
]));
export const canaryFingerprint = ownerFingerprint;

const CANARY_HOST = /^agent-verify-[a-f0-9]{16}\.nibie\.app$/;

export interface OwnerTransactionOptions {
  now?: () => number;
  ttlMs?: number;
  hostnamePattern?: RegExp;
  errorMessage?: string;
}

/**
 * One in-memory OAuth transaction pinned to a Nibie session and live instance context.
 * Restart discards it. Only the initiating dashboard session can confirm. No method grants
 * registration ownership by itself.
 */
export class OwnerTransaction {
  private readonly binding: Buffer;
  private readonly expires: number;
  private readonly now: () => number;
  private cookie?: Buffer;
  private state?: Buffer;
  private awaitingConfirmation = false;
  private subjectHash?: string;

  constructor(context: OwnerContext, options: OwnerTransactionOptions = {}) {
    this.now = options.now ?? Date.now;
    const pattern = options.hostnamePattern ?? CANARY_HOST;
    if (![context.userId, context.sessionId, context.tenantId, context.instanceId].every(v => typeof v === 'string' && v.trim())
      || typeof context.hostname !== 'string' || context.hostname.length > 253 || !pattern.test(context.hostname)
      || !CLIENT_ID.test(context.clientId) || !Number.isSafeInteger(context.revision) || context.revision < 0) {
      throw new Error(options.errorMessage ?? 'Invalid canary context');
    }
    this.binding = ownerFingerprint(context);
    this.expires = this.now() + (options.ttlMs ?? 300_000);
  }

  get expiresAt(): number {
    return this.expires;
  }

  /** Inspect the Hermes redirect before passing it to the initiating browser. */
  start(context: OwnerContext, location: string): string {
    if (this.cookie || !this.matches(context)) throw new Error('Canary unavailable');
    const u = new URL(location);
    const q = u.searchParams;
    const one = (name: string) => q.getAll(name).length === 1 ? q.get(name) : null;
    const state = one('state');
    if (u.origin !== 'https://portal.nousresearch.com' || u.pathname !== '/oauth/authorize'
      || u.username || u.password || u.hash || !state || one('client_id') !== context.clientId
      || one('redirect_uri') !== 'https://' + context.hostname + '/auth/callback'
      || one('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(one('code_challenge') ?? '')) {
      throw new Error('Invalid authorization request');
    }
    const cookie = randomBytes(32).toString('base64url');
    this.cookie = hash(cookie);
    this.state = hash(state);
    return cookie;
  }

  /** Consume before code exchange. A failed exchange requires a new transaction. */
  consume(context: OwnerContext, cookie: string, state: string): boolean {
    if (!this.matches(context) || !this.cookie || !this.state
      || !timingSafeEqual(hash(cookie), this.cookie) || !timingSafeEqual(hash(state), this.state)) return false;
    this.state = undefined;
    this.awaitingConfirmation = true;
    return true;
  }

  /** Caller must independently verify the upstream session and pass only its hashed subject. */
  markVerified(context: OwnerContext, subjectHash: string): boolean {
    if (!this.awaitingConfirmation || !this.matches(context) || !/^[a-f0-9]{64}$/.test(subjectHash)) return false;
    this.awaitingConfirmation = false;
    this.subjectHash = subjectHash;
    return true;
  }

  /** Consume the verified subject once; only the initiating dashboard session can take it. */
  takeVerifiedSubject(context: OwnerContext): string | null {
    if (!this.subjectHash || !this.matches(context)) return null;
    const value = this.subjectHash;
    this.subjectHash = undefined;
    return value;
  }

  /** Caller must independently verify the upstream session. This only confirms continuity. */
  confirm(context: OwnerContext): boolean {
    if (!this.awaitingConfirmation || !this.matches(context)) return false;
    this.awaitingConfirmation = false;
    return true;
  }

  protected matches(context: OwnerContext): boolean {
    return this.now() < this.expires && timingSafeEqual(this.binding, ownerFingerprint(context));
  }
}

export class CanaryTransaction extends OwnerTransaction {
  constructor(context: CanaryContext, now = Date.now) {
    super(context, { now, hostnamePattern: CANARY_HOST, errorMessage: 'Invalid canary context' });
  }
}
