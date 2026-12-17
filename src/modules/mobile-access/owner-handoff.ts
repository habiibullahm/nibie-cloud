import type { PrismaClient } from '@prisma/client';
import { canaryOwnerResolver } from './canary-owner.js';
import { request } from 'node:http';
import type { AuthClaims } from '../auth/token-verifier.js';
import { canaryFingerprint, type CanaryContext } from './canary-transaction.js';

type Assignment = Omit<CanaryContext, 'sessionId'>;
type Dependencies = {
  /** Private socket fixed by the operator. No client-controlled URL or network fallback. */
  socketPath: string;
  verify: (accessToken: string) => Promise<AuthClaims>;
  /** Recheck OWNER, live canary assignment, client and revision at both steps. */
  resolveOwner: (userId: string) => Promise<Assignment | null>;
};

/** Private server-side entry point. Neither a public route nor an authorization to publish. */
export async function handoff(deps: Dependencies, action: 'begin' | 'confirm', accessToken: string) {
  const claims = await deps.verify(accessToken);
  if (!claims.sessionId || claims.aal !== 'aal2') throw new Error('Verified founder session required');
  const assignment = await deps.resolveOwner(claims.userId);
  if (!assignment || assignment.userId !== claims.userId) throw new Error('Canary owner required');
  const binding = canaryFingerprint({ ...assignment, sessionId: claims.sessionId }).toString('hex');
  return new Promise<string>((resolve, reject) => {
    const failed = () => reject(new Error('Canary handoff unavailable'));
    const req = request({
      socketPath: deps.socketPath, method: 'POST', path: action === 'begin' ? '/begin' : '/confirm',
      headers: { authorization: 'Bearer ' + accessToken, 'x-canary-binding': binding },
      signal: AbortSignal.timeout(8000),
    }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('error', failed);
      res.on('data', chunk => {
        body += chunk;
        if (body.length > 256) res.destroy(new Error('Invalid handoff'));
      });
      res.on('end', () => {
        if (res.statusCode !== 200) return failed();
        if (action === 'confirm') {
          if (!/^subject:[a-f0-9]{64}$/.test(body)) return failed();
          return resolve(body.slice(8));
        }
        if (!/^[A-Za-z0-9_-]{43}$/.test(body)) return failed();
        resolve(body);
      });
    });
    req.on('error', failed);
    req.end();
  });
}

/** Wire only in an isolated control plane, never from a browser-provided assignment or socket path. */
export function createCanaryHandoff(
  prisma: PrismaClient,
  verifier: Pick<Dependencies, 'verify' | 'socketPath'>,
  assignment: Readonly<Assignment>,
  expiresAt: number,
) {
  const deps = { ...verifier, resolveOwner: canaryOwnerResolver(prisma, assignment, expiresAt) };
  return (action: 'begin' | 'confirm', accessToken: string) => handoff(deps, action, accessToken);
}
