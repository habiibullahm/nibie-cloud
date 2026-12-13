import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { AuthUnavailableError, UnauthorizedError } from '../../shared/errors.js';
import { isUuid } from '../../shared/uuid.js';

export interface AuthClaims {
  /** Supabase Auth user id (`sub`). */
  userId: string;
  email: string;
  /**
   * Authenticator assurance level, read from the token's `aal` claim. Supabase adds the claim only
   * once MFA exists on the account, and a token without it is aal1. Any unrecognised value reads as
   * `aal1` so a malformed claim can never satisfy an aal2 check.
   */
  aal: 'aal1' | 'aal2';
  /** Supabase sign-in session (`session_id`); the same for every token refreshed from one sign-in. Absent when not a UUID. */
  sessionId?: string;
  /** Linked NibieRouter user id stamped into tamper-proof `app_metadata.router_user_id` by the SSO exchange. */
  routerUserId?: string;
}

const ROUTER_USER_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

function readRouterUserId(appMetadata: unknown): string | undefined {
  if (!appMetadata || typeof appMetadata !== 'object') return undefined;
  const raw = (appMetadata as { router_user_id?: unknown }).router_user_id;
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return ROUTER_USER_ID_RE.test(trimmed) ? trimmed : undefined;
}

export interface VerifierOptions {
  /** `https://<project-ref>.supabase.co`, no trailing slash. */
  supabaseUrl: string;
  /** Key resolver. Defaults to the project's remote JWKS; tests inject a local set. */
  keys?: JWTVerifyGetKey;
  clockToleranceSec?: number;
}

/** Asymmetric only: never `none`, never `HS*` (the Supabase docs advise against the shared secret). */
const ALGORITHMS = ['ES256', 'RS256', 'EdDSA'];
const MAX_TOKEN_LENGTH = 8192;
/** The Supabase docs say not to cache the JWKS in the application for longer than 10 minutes. */
const JWKS_CACHE_MS = 10 * 60 * 1000;

/** jose codes that mean "the key set could not be loaded", as opposed to "this token is bad". */
const KEY_SET_FAILURES = new Set(['ERR_JWKS_TIMEOUT', 'ERR_JWKS_INVALID', 'ERR_JOSE_GENERIC']);

/** Anything that is not a jose token/claim error (for example a failed fetch) is a key set failure. */
function keySetUnavailable(e: unknown): boolean {
  return !(e instanceof errors.JOSEError) || KEY_SET_FAILURES.has(e.code);
}

/**
 * Verifies a Supabase access token locally against the project's JWKS. Every token fault, whatever
 * its cause, is the same `UnauthorizedError`; a key set that cannot be loaded is `AuthUnavailableError`
 * so an outage does not look like a sign-out.
 */
export function createTokenVerifier(o: VerifierOptions): (token: string) => Promise<AuthClaims> {
  const issuer = `${o.supabaseUrl}/auth/v1`;
  const keys =
    o.keys ??
    createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`), { cacheMaxAge: JWKS_CACHE_MS });
  const clockTolerance = o.clockToleranceSec ?? 5;

  return async (token) => {
    if (typeof token !== 'string' || token.length === 0 || token.length > MAX_TOKEN_LENGTH) {
      throw new UnauthorizedError();
    }
    let payload;
    try {
      ({ payload } = await jwtVerify(token, keys, {
        issuer,
        audience: 'authenticated',
        algorithms: ALGORITHMS,
        clockTolerance,
        requiredClaims: ['sub', 'exp'],
      }));
    } catch (e) {
      throw keySetUnavailable(e) ? new AuthUnavailableError() : new UnauthorizedError();
    }
    const { sub, email, aal, session_id: sessionId, app_metadata: appMetadata } = payload;
    if (!isUuid(sub) || typeof email !== 'string' || email.length === 0) throw new UnauthorizedError();
    const routerUserId = readRouterUserId(appMetadata);
    return {
      userId: sub,
      email,
      aal: aal === 'aal2' ? 'aal2' : 'aal1',
      ...(isUuid(sessionId) ? { sessionId } : {}),
      ...(routerUserId ? { routerUserId } : {}),
    };
  };
}
