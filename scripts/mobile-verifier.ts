/** Standalone, one founder, no customer API routes. Private requests use a mode-0600 Unix socket. */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { chmodSync } from 'node:fs';
import { createTokenVerifier } from '../src/modules/auth/token-verifier.js';
import { canaryFingerprint, CanaryTransaction, type CanaryContext } from '../src/modules/mobile-access/canary-transaction.js';

const host = process.env.CANARY_HOST ?? '';
if (!/^agent-verify-[a-f0-9]{16}\.nibie\.app$/.test(host)) throw Error('Invalid host');
const origin = 'https://' + host;
const issuer = process.env.CANARY_SUPABASE_URL ?? '';
const verify = /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(issuer) ? createTokenVerifier({ supabaseUrl: issuer }) : null;
const cookieName = '__Host-nibie-verify';
const random = () => randomBytes(32).toString('base64url');
const same = (a: string, b: string) => !!a && Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const cookie = (s: string) => cookieName + '=' + s + '; Path=/; Max-Age=300; HttpOnly; Secure; SameSite=Lax';
type Attempt = { context: CanaryContext; tx: CanaryTransaction; ticket: string; pkce?: string; subject?: string };
let active: Attempt | undefined;
function reply(res: ServerResponse, status: number, message = 'Akses ditolak.') {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store' });
  res.end(message);
}

// The private client is a trusted Nibie owner-session bridge, never the public proxy.
async function control(req: IncomingMessage, res: ServerResponse) {
  if (!verify || req.method !== 'POST' || !req.headers.authorization?.startsWith('Bearer ')) return reply(res, 403);
  const token = req.headers.authorization.slice(7);
  const claims = await verify(token);
  if (!claims.sessionId || claims.aal !== 'aal2' || claims.userId !== process.env.CANARY_OWNER_ID) return reply(res, 403);
  const me = await fetch('https://api.cloud.nibie.app/api/v1/me', {
    headers: { authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(5000),
  });
  if (!me.ok) return reply(res, 403);
  const principal = await me.json() as { id: string; tenantId: string; admin: boolean };
  if (principal.id !== claims.userId || !principal.admin || !principal.tenantId || principal.tenantId !== process.env.CANARY_TENANT_ID) return reply(res, 403);
  const context = {
    userId: claims.userId, sessionId: claims.sessionId, tenantId: principal.tenantId,
    instanceId: process.env.CANARY_INSTANCE_ID ?? '', revision: Number(process.env.CANARY_REVISION),
    hostname: host, clientId: process.env.CANARY_CLIENT_ID ?? '',
  };
  const supplied = req.headers['x-canary-binding'];
  if (typeof supplied !== 'string' || !same(supplied, canaryFingerprint(context).toString('hex'))) return reply(res, 403);
  if (req.url === '/begin' && !active) {
    const attempt = { context, tx: new CanaryTransaction(context), ticket: random() };
    active = attempt;
    setTimeout(() => { if (active === attempt) active = undefined; }, 300000).unref();
    return reply(res, 200, attempt.ticket);
  }
  if (req.url === '/confirm' && active?.subject && active.tx.confirm(context)) {
    const subjectHash = createHash('sha256').update('nous:' + active.subject).digest('hex');
    active = undefined;
    return reply(res, 200, 'subject:' + subjectHash);
  }
  reply(res, 403);
}

// The only upstream is the dedicated loopback Webapp. Keep its PKCE and session cookies server-side.
async function upstream(path: string, cookies?: string) {
  const { request } = await import('node:http');
  return new Promise<{ status: number; location: string; cookies: string; body: string }>((resolve, reject) => {
    const r = request({ host: '127.0.0.1', port: 19122, path, headers: {
      host, 'x-forwarded-proto': 'https', ...(cookies ? { cookie: cookies } : {}),
    } }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { body += chunk; if (body.length > 65536) response.destroy(new Error('Oversized')); });
      response.on('error', reject);
      response.on('end', () => resolve({
        status: response.statusCode ?? 0, location: response.headers.location ?? '', body,
        cookies: (response.headers['set-cookie'] ?? []).map(c => c.split(';')[0]).join('; '),
      }));
    });
    r.on('error', reject);
    r.setTimeout(10000, () => r.destroy(new Error('Timeout')));
    r.end();
  });
}

async function browser(req: IncomingMessage, res: ServerResponse) {
  if (req.headers.host !== host || req.headers.authorization || req.headers.upgrade ||
    (req.headers.origin && req.headers.origin !== origin)) return reply(res, 403);
  const raw = req.url ?? '';
  const attempt = active;
  if (raw === '/auth/login' && req.method === 'GET') {
    const csrf = random();
    // Keep the OAuth correlation cookie intact if a visitor reloads during the exchange.
    if (!attempt?.pkce) res.setHeader('Set-Cookie', cookie(csrf));
    if (!attempt?.ticket) return reply(res, 200, 'Verifikasi internal Nibie Cloud. Menunggu sesi pemilik Nibie Cloud. Akses agen ditutup.');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' });
    res.end('<!doctype html><html lang="id"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Verifikasi Nibie</title><form method="post"><input type="hidden" name="csrf" value="' + csrf + '"><label>Kode sekali pakai dari Nibie <input name="ticket" autocomplete="off" required pattern="[A-Za-z0-9_\\-]{43}"></label><button>Lanjut ke Nous</button></form></html>');
    return;
  }
  if (!attempt) return reply(res, 403);
  if (raw === '/auth/login' && req.method === 'POST') {
    let data = '';
    for await (const part of req) { data += part; if (data.length > 512) return reply(res, 403); }
    const supplied = new URLSearchParams(data).get('ticket');
    if (!attempt.ticket || !supplied || !same(supplied, attempt.ticket)) {
      const cookies = (req.headers.cookie ?? '').split(/;\s*/).filter(Boolean);
      console.error('login-post-rejected', JSON.stringify({
        ticketPresent: !!attempt.ticket, suppliedLength: supplied?.length ?? 0, bodyLength: data.length,
        cookieCount: cookies.length, hasVerifyCookie: cookies.some((v) => v.startsWith(cookieName + '=')),
        origin: req.headers.origin ?? null, contentType: req.headers['content-type'] ?? null,
      }));
      return reply(res, 403);
    }
    attempt.ticket = '';
    const login = await upstream('/auth/login?provider=nous');
    if (![302, 303, 307].includes(login.status) || !login.cookies || active !== attempt) return reply(res, 403);
    const correlation = attempt.tx.start(attempt.context, login.location);
    attempt.pkce = login.cookies;
    res.setHeader('Set-Cookie', cookie(correlation));
    res.setHeader('Location', login.location);
    return reply(res, 303, 'Nous Portal');
  }
  if (req.method !== 'GET' || !raw.startsWith('/auth/callback?') || !attempt.pkce) return reply(res, 403);
  const q = new URL(raw, origin).searchParams;
  const cookies = (req.headers.cookie ?? '').split(/;\s*/).filter(v => v.startsWith(cookieName + '='));
  const state = q.get('state'), code = q.get('code');
  if (!state || !code || q.size !== 2 || cookies.length !== 1 ||
    !attempt.tx.consume(attempt.context, cookies[0]!.slice(cookieName.length + 1), state)) return reply(res, 403);
  res.setHeader('Set-Cookie', cookie('').replace('Max-Age=300', 'Max-Age=0'));
  const pkce = attempt.pkce;
  delete attempt.pkce;
  const callback = await upstream('/auth/callback?' + new URLSearchParams({ code, state }), pkce);
  if (callback.status !== 302 || !callback.cookies) return reply(res, 403);
  const identity = await upstream('/api/auth/me', callback.cookies);
  if (identity.status !== 200 || active !== attempt) return reply(res, 403);
  const user = JSON.parse(identity.body);
  if (user.provider !== 'nous' || typeof user.user_id !== 'string' || !user.user_id.trim() || user.user_id === 'local' ||
    !Number.isFinite(user.expires_at) || user.expires_at <= Date.now() / 1000) return reply(res, 403);
  attempt.subject = user.user_id;
  reply(res, 200, 'Sesi Nous terverifikasi. Konfirmasi di Nibie Cloud. Akses agen tetap ditutup.');
}

function server(handler: typeof browser) {
  return createServer({ requestTimeout: 15000, headersTimeout: 10000 }, (req, res) => {
    handler(req, res).catch(() => { if (!res.headersSent) reply(res, 403); else res.destroy(); });
  });
}
process.umask(0o077);
if (verify) server(control).listen('control.sock', () => chmodSync('control.sock', 0o600));
server(browser).listen(19121, '127.0.0.1');
