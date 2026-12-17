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

const hash = (input: string) => createHash('sha256').update(input).digest();
export const canaryFingerprint = (c: CanaryContext) => hash(JSON.stringify([
  c.userId, c.sessionId, c.tenantId, c.instanceId, c.revision, c.hostname, c.clientId,
  'https://' + c.hostname + '/auth/callback',
]));

/**
 * One in-memory transaction for a single isolated verifier process. Restart discards it.
 * Only the initiating dashboard session can confirm. No method grants registration ownership.
 */
export class CanaryTransaction {
  private readonly binding: Buffer;
  private readonly expires: number;
  private cookie?: Buffer;
  private state?: Buffer;
  private awaitingConfirmation = false;

  constructor(context: CanaryContext, private readonly now = Date.now) {
    if (![context.userId, context.sessionId, context.tenantId, context.instanceId].every(v => typeof v === 'string' && v.trim())
      || !/^agent-verify-[a-f0-9]{16}\.nibie\.app$/.test(context.hostname)
      || !CLIENT_ID.test(context.clientId) || !Number.isSafeInteger(context.revision) || context.revision < 0) {
      throw new Error('Invalid canary context');
    }
    this.binding = canaryFingerprint(context);
    this.expires = now() + 300_000;
  }

  /** Inspect the isolated Hermes redirect before passing it to the initiating browser. */
  start(context: CanaryContext, location: string): string {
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
  consume(context: CanaryContext, cookie: string, state: string): boolean {
    if (!this.matches(context) || !this.cookie || !this.state
      || !timingSafeEqual(hash(cookie), this.cookie) || !timingSafeEqual(hash(state), this.state)) return false;
    this.state = undefined;
    this.awaitingConfirmation = true;
    return true;
  }

  /** Caller must independently verify the upstream session. This only confirms continuity. */
  confirm(context: CanaryContext): boolean {
    if (!this.awaitingConfirmation || !this.matches(context)) return false;
    this.awaitingConfirmation = false;
    return true;
  }

  private matches(context: CanaryContext): boolean {
    return this.now() < this.expires && timingSafeEqual(this.binding, canaryFingerprint(context));
  }
}
