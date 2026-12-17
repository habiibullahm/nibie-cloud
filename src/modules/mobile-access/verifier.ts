import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { request } from 'node:http';
import { OwnerTransaction, ownerFingerprint, type OwnerContext } from './canary-transaction.js';

/** Host-only browser correlation cookie for the first-party verification flow. */
export const VERIFY_COOKIE = '__Host-nibie-ma';

const sha256 = (input: string) => createHash('sha256').update(input).digest();
const hex = (input: string) => sha256(input).toString('hex');

export function mobileHostnamePattern(domain: string): RegExp {
  const escaped = domain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^agent-[a-z2-7]{12}\\.${escaped}$`);
}

export interface UpstreamRequest {
  hostPort: number;
  method: 'GET' | 'POST';
  path: string;
  host: string;
  cookie?: string;
}
export interface UpstreamResponse {
  status: number;
  location: string;
  cookie: string;
  body: string;
}
export type UpstreamRequester = (req: UpstreamRequest) => Promise<UpstreamResponse>;

/** Loopback call to the instance Webapp, preserving the public Host header. Never follows redirects. */
export function createUpstreamRequester(timeoutMs = 10_000): UpstreamRequester {
  return (req) => new Promise((resolve, reject) => {
    const r = request({
      host: '127.0.0.1', port: req.hostPort, method: req.method, path: req.path,
      headers: {
        host: req.host, 'x-forwarded-proto': 'https', ...(req.cookie ? { cookie: req.cookie } : {}),
      },
    }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        body += chunk;
        if (body.length > 65_536) res.destroy(new Error('Oversized'));
      });
      res.on('error', reject);
      res.on('end', () => resolve({
        status: res.statusCode ?? 0,
        location: res.headers.location ?? '',
        cookie: (res.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]).join('; '),
        body,
      }));
    });
    r.on('error', reject);
    r.setTimeout(timeoutMs, () => r.destroy(new Error('Timeout')));
    r.end();
  });
}

export function readCookie(header: string | undefined, name: string): string | null {
  const matches = (header ?? '').split(/;\s*/).filter((v) => v.startsWith(name + '='));
  if (matches.length !== 1) return null;
  const value = matches[0]!.slice(name.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}

type Attempt = {
  context: OwnerContext;
  tx: OwnerTransaction;
  ticketHash: Buffer;
  ticketUsed: boolean;
  hostPort: number;
  pkce?: string;
};

export type LoginResult = { ok: true; location: string; cookie: string } | { ok: false; status: number };
export type CallbackResult = { ok: true; instanceId: string } | { ok: false; status: number };

export interface VerifierDeps {
  hostnamePattern: RegExp;
  now?: () => number;
  ttlMs?: number;
  upstream?: UpstreamRequester;
}

/**
 * First-party owner verification for production onboarding. Attempts live in this backend process only;
 * a restart discards pending attempts (fail closed). One active attempt per instance hostname.
 * It never forwards Hermes cookies/tokens to the browser; it only records a hashed verified subject.
 */
export class MobileAccessVerifier {
  private readonly attempts = new Map<string, Attempt>();
  private readonly now: () => number;
  private readonly ttlMs: number;
  private readonly upstream: UpstreamRequester;

  constructor(private readonly d: VerifierDeps) {
    this.now = d.now ?? Date.now;
    this.ttlMs = d.ttlMs ?? 300_000;
    this.upstream = d.upstream ?? createUpstreamRequester();
  }

  begin(context: OwnerContext, hostPort: number): { ticket: string; expiresAt: number } {
    this.prune();
    const tx = new OwnerTransaction(context, {
      now: this.now, ttlMs: this.ttlMs, hostnamePattern: this.d.hostnamePattern, errorMessage: 'Invalid verification context',
    });
    const ticket = randomBytes(32).toString('base64url');
    this.attempts.set(context.hostname, {
      context, tx, ticketHash: sha256(ticket), ticketUsed: false, hostPort,
    });
    return { ticket, expiresAt: tx.expiresAt };
  }

  /** Redeem the one-use dashboard ticket, fetch Hermes's native PKCE redirect and keep its cookies server-side. */
  async startLogin(hostname: string, ticket: string): Promise<LoginResult> {
    const attempt = this.live(hostname);
    if (!attempt || attempt.ticketUsed || !/^[A-Za-z0-9_-]{43}$/.test(ticket)
      || !timingSafeEqual(attempt.ticketHash, sha256(ticket))) return { ok: false, status: 403 };
    attempt.ticketUsed = true;
    try {
      const login = await this.upstream({
        hostPort: attempt.hostPort, method: 'GET', path: '/auth/login?provider=nous', host: hostname,
      });
      if (![302, 303, 307].includes(login.status) || !login.location || !login.cookie) throw new Error('login');
      const cookie = attempt.tx.start(attempt.context, login.location);
      attempt.pkce = login.cookie;
      return { ok: true, location: login.location, cookie };
    } catch {
      this.attempts.delete(hostname);
      return { ok: false, status: 403 };
    }
  }

  /** Validate state/cookie, exchange the code server-side, read /api/auth/me and store only the subject hash. */
  async finishCallback(hostname: string, rawUrl: string, cookieHeader: string | undefined): Promise<CallbackResult> {
    const attempt = this.live(hostname);
    if (!attempt?.pkce) return { ok: false, status: 403 };
    let state = '', code = '';
    try {
      const url = new URL(rawUrl, 'https://' + hostname);
      if (url.pathname !== '/auth/callback' || url.searchParams.size !== 2) return { ok: false, status: 403 };
      const stateValues = url.searchParams.getAll('state'), codeValues = url.searchParams.getAll('code');
      if (stateValues.length !== 1 || codeValues.length !== 1) return { ok: false, status: 403 };
      state = stateValues[0]!; code = codeValues[0]!;
    } catch {
      return { ok: false, status: 403 };
    }
    const cookie = readCookie(cookieHeader, VERIFY_COOKIE);
    if (!cookie || !code || !state || !attempt.tx.consume(attempt.context, cookie, state)) return { ok: false, status: 403 };
    const pkce = attempt.pkce;
    delete attempt.pkce;
    try {
      const callback = await this.upstream({
        hostPort: attempt.hostPort, method: 'GET', host: hostname,
        path: '/auth/callback?' + new URLSearchParams({ code, state }), cookie: pkce,
      });
      if (![302, 303].includes(callback.status) || !callback.cookie) throw new Error('callback');
      const identity = await this.upstream({
        hostPort: attempt.hostPort, method: 'GET', host: hostname, path: '/api/auth/me', cookie: callback.cookie,
      });
      if (identity.status !== 200) throw new Error('identity');
      const user = JSON.parse(identity.body) as { provider?: unknown; user_id?: unknown; expires_at?: unknown };
      if (user.provider !== 'nous' || typeof user.user_id !== 'string' || !user.user_id.trim() || user.user_id === 'local'
        || !Number.isFinite(user.expires_at) || (user.expires_at as number) <= this.now() / 1000) throw new Error('identity');
      if (!attempt.tx.markVerified(attempt.context, hex('nous:' + user.user_id))) throw new Error('binding');
      return { ok: true, instanceId: attempt.context.instanceId };
    } catch {
      this.attempts.delete(hostname);
      return { ok: false, status: 403 };
    }
  }

  /** Called only by the authenticated dashboard session that began the transaction. */
  confirm(context: OwnerContext): string | null {
    const attempt = this.live(context.hostname);
    if (!attempt) return null;
    const subjectHash = attempt.tx.takeVerifiedSubject(context);
    if (!subjectHash) return null;
    this.attempts.delete(context.hostname);
    return subjectHash;
  }

  /** Visible for tests/diagnostics: whether a host currently has an unexpired attempt. */
  pending(hostname: string): boolean {
    return this.live(hostname) !== null;
  }

  private live(hostname: string): Attempt | null {
    const attempt = this.attempts.get(hostname);
    if (!attempt) return null;
    if (this.now() >= attempt.tx.expiresAt) {
      this.attempts.delete(hostname);
      return null;
    }
    return attempt;
  }

  private prune(): void {
    const now = this.now();
    for (const [hostname, attempt] of this.attempts) {
      if (now >= attempt.tx.expiresAt) this.attempts.delete(hostname);
    }
    if (this.attempts.size > 10_000) this.attempts.clear();
  }
}

export { ownerFingerprint };
