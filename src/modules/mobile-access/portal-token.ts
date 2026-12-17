import { createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';

/** Nous Portal OAuth issuer and JWKS used by the Hermes Webapp's Nous provider. */
export const NOUS_PORTAL_ORIGIN = 'https://portal.nousresearch.com';
export const NOUS_JWKS_URL = `${NOUS_PORTAL_ORIGIN}/.well-known/jwks.json`;

export type NousAccessTokenResult =
  | { ok: true; subject: string }
  | { ok: false; reason: 'invalid' | 'expired' | 'unavailable' };

/** Verifies a Nous Portal access token for one registered dashboard client. */
export type NousTokenVerifier = (token: string, clientId: string) => Promise<NousAccessTokenResult>;

const INVALID_CODES = new Set([
  'ERR_JWT_EXPIRED',
  'ERR_JWT_CLAIM_VALIDATION_FAILED',
  'ERR_JWT_INVALID',
  'ERR_JWS_INVALID',
  'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
  'ERR_JWKS_NO_MATCHING_KEY',
  'ERR_JWKS_MULTIPLE_MATCHING_KEYS',
  'ERR_JOSE_ALG_NOT_ALLOWED',
  'ERR_JOSE_NOT_SUPPORTED',
]);

/** Hash stored in MobileAccess.verifiedSubjectHash; never store the raw Nous subject. */
export function nousSubjectHash(subject: string): string {
  return createHash('sha256').update('nous:' + subject).digest('hex');
}

/**
 * Mirrors the Hermes Nous provider's JWT checks (RS256, Portal issuer, bare client ID audience,
 * subject and optional instance/contract claims) so a later session can be compared with the
 * verified owner binding. Invalid/expired tokens are rejected; JWKS/network failures are
 * reported separately so ingress can fail closed instead of treating them as an anonymous request.
 */
export function createNousTokenVerifier(jwksUrl: string = NOUS_JWKS_URL): NousTokenVerifier {
  const jwks = createRemoteJWKSet(new URL(jwksUrl));
  return async (token, clientId) => {
    try {
      const { payload } = await jwtVerify(token, jwks, {
        issuer: NOUS_PORTAL_ORIGIN,
        audience: clientId,
        algorithms: ['RS256'],
        clockTolerance: 60,
        requiredClaims: ['exp', 'iat', 'aud', 'iss', 'sub'],
      });
      const subject = typeof payload.sub === 'string' ? payload.sub.trim() : '';
      if (!subject || subject === 'local') return { ok: false, reason: 'invalid' };
      const instanceId = clientId.startsWith('agent:') ? clientId.slice('agent:'.length) : '';
      if (payload.agent_instance_id !== undefined && payload.agent_instance_id !== instanceId) {
        return { ok: false, reason: 'invalid' };
      }
      if (payload.oauth_contract_version !== undefined && payload.oauth_contract_version !== 1) {
        return { ok: false, reason: 'invalid' };
      }
      return { ok: true, subject };
    } catch (e) {
      const code = (e as { code?: unknown }).code;
      if (code === 'ERR_JWT_EXPIRED') return { ok: false, reason: 'expired' };
      if (typeof code === 'string' && INVALID_CODES.has(code)) return { ok: false, reason: 'invalid' };
      return { ok: false, reason: 'unavailable' };
    }
  };
}
