import { timingSafeEqual } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { nousSubjectHash } from './portal-token.js';

export interface AuthProxyRequest {
  hostname: string;
  hostPort: number;
  method: string;
  pathWithQuery: string;
  headers: {
    cookie?: string;
    authorization?: string;
    'content-type'?: string;
    accept?: string;
    origin?: string;
    'sec-fetch-site'?: string;
    'user-agent'?: string;
  };
  body?: string;
  subjectHash: string;
}

export interface AuthProxyResponse {
  status: number;
  headers: Record<string, string | string[]>;
  body: string;
}

type UpstreamResponse = { status: number; headers: Record<string, string | string[]>; body: string };

const MAX_RESPONSE_BYTES = 512 * 1024;
const DENY_HEADERS = new Set(['connection', 'keep-alive', 'transfer-encoding', 'content-length', 'date', 'server']);
const OWNER_MISMATCH_MESSAGE = 'Akun Nous ini bukan pemilik agen. '
  + '<a href="/auth/logout">Keluar</a> lalu masuk lagi dengan akun Nous yang benar.';

function callUpstream(req: AuthProxyRequest, path: string, method: string, body?: string, extraHeaders: Record<string, string> = {}): Promise<UpstreamResponse> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = {
      host: req.hostname,
      'x-forwarded-proto': 'https',
      ...(req.headers.cookie ? { cookie: req.headers.cookie } : {}),
      ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}),
      ...(req.headers.accept ? { accept: req.headers.accept } : {}),
      ...(req.headers.origin ? { origin: req.headers.origin } : {}),
      ...(req.headers['sec-fetch-site'] ? { 'sec-fetch-site': req.headers['sec-fetch-site'] } : {}),
      ...(req.headers['user-agent'] ? { 'user-agent': req.headers['user-agent'] } : {}),
      ...(body !== undefined ? { 'content-type': req.headers['content-type'] ?? 'application/json', 'content-length': String(Buffer.byteLength(body)) } : {}),
      ...extraHeaders,
    };
    const r = httpRequest({ host: '127.0.0.1', port: req.hostPort, method, path, headers }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_RESPONSE_BYTES) {
          res.destroy(new Error('Oversized'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('error', reject);
      res.on('end', () => {
        const headers: Record<string, string | string[]> = {};
        for (const [key, value] of Object.entries(res.headers)) {
          if (value === undefined || DENY_HEADERS.has(key.toLowerCase())) continue;
          headers[key.toLowerCase()] = value;
        }
        resolve({ status: res.statusCode ?? 502, headers, body: Buffer.concat(chunks).toString('utf8') });
      });
    });
    r.on('error', reject);
    r.setTimeout(10_000, () => r.destroy(new Error('Timeout')));
    if (body !== undefined) r.write(body);
    r.end();
  });
}

function stripCookiePrefix(name: string): string {
  return name.replace(/^__(?:Host|Secure)-/, '');
}

function cookiePairs(setCookie: string | string[] | undefined): string[] {
  const values = setCookie === undefined ? [] : Array.isArray(setCookie) ? setCookie : [setCookie];
  return values
    .map((line) => line.split(';', 1)[0]!.trim())
    .filter((pair) => pair.includes('=') && pair.slice(pair.indexOf('=') + 1).length > 0);
}

function hasSessionAccessCookie(setCookie: string | string[] | undefined): boolean {
  return cookiePairs(setCookie).some((pair) => {
    const name = stripCookiePrefix(pair.slice(0, pair.indexOf('=')));
    return name === 'hermes_session_at' || name.startsWith('hermes_session_at_');
  });
}

function sameHash(a: string, b: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(a) || !/^[a-f0-9]{64}$/.test(b)) return false;
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

function denyHtml(status: number, message: string): AuthProxyResponse {
  return {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store' },
    body: `<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
      + `<title>Akses ditolak</title><p>${message}</p></body></html>`,
  };
}

function denyJson(status: number, error: string, message: string): AuthProxyResponse {
  return {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' },
    body: JSON.stringify({ error, message }),
  };
}

/**
 * Filters the two Hermes auth responses that issue credentials:
 * - a browser callback is forwarded only when the newly issued session belongs to the verified owner;
 * - native token/refresh responses are forwarded only when their user_id matches the verified owner.
 * This keeps every credential that can later refresh or authorize a session bound to the verified subject.
 */
export async function proxyReadyAuth(req: AuthProxyRequest): Promise<AuthProxyResponse> {
  let pathname: string;
  try {
    pathname = new URL(req.pathWithQuery, `https://${req.hostname}`).pathname;
  } catch {
    return denyJson(400, 'invalid_request', 'Permintaan tidak valid.');
  }
  if (req.method === 'GET' && pathname === '/auth/callback') {
    let upstream: UpstreamResponse;
    try {
      upstream = await callUpstream(req, req.pathWithQuery, 'GET');
    } catch {
      return denyHtml(503, 'Verifikasi sesi gagal. Coba lagi.');
    }
    if (!hasSessionAccessCookie(upstream.headers['set-cookie'])) return upstream;
    const pairs = cookiePairs(upstream.headers['set-cookie']);
    let me: UpstreamResponse;
    try {
      me = await callUpstream(req, '/api/auth/me', 'GET', undefined, { cookie: pairs.join('; ') });
    } catch {
      return denyHtml(503, 'Verifikasi sesi gagal. Coba lagi.');
    }
    if (me.status !== 200) return denyHtml(403, OWNER_MISMATCH_MESSAGE);
    let user: { provider?: unknown; user_id?: unknown; expires_at?: unknown };
    try {
      user = JSON.parse(me.body) as typeof user;
    } catch {
      return denyHtml(403, OWNER_MISMATCH_MESSAGE);
    }
    if (user.provider !== 'nous' || typeof user.user_id !== 'string' || !user.user_id.trim() || user.user_id === 'local'
      || !Number.isFinite(user.expires_at) || (user.expires_at as number) <= Date.now() / 1000
      || !sameHash(nousSubjectHash(user.user_id), req.subjectHash)) {
      return denyHtml(403, OWNER_MISMATCH_MESSAGE);
    }
    return upstream;
  }
  if (req.method === 'POST' && (pathname === '/auth/native/token' || pathname === '/auth/native/refresh')) {
    let upstream: UpstreamResponse;
    try {
      upstream = await callUpstream(req, req.pathWithQuery, 'POST', req.body ?? '');
    } catch {
      return denyJson(503, 'verification_unavailable', 'Verifikasi sesi gagal. Coba lagi.');
    }
    if (upstream.status !== 200) return upstream;
    let payload: { provider?: unknown; user_id?: unknown };
    try {
      payload = JSON.parse(upstream.body) as typeof payload;
    } catch {
      return denyJson(502, 'invalid_upstream', 'Respons login tidak valid.');
    }
    if (payload.provider !== 'nous' || typeof payload.user_id !== 'string' || !payload.user_id.trim()
      || payload.user_id === 'local' || !sameHash(nousSubjectHash(payload.user_id), req.subjectHash)) {
      return denyJson(403, 'owner_mismatch', 'Akun Nous ini bukan pemilik agen.');
    }
    return upstream;
  }
  return denyJson(404, 'not_found', 'Tidak ditemukan.');
}
