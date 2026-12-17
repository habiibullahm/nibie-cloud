import formbody from '@fastify/formbody';
import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { timingSafeEqual } from 'node:crypto';
import type { Config } from '../config/env.js';
import type { MobileAccessService } from '../modules/mobile-access/mobile-access-service.js';
import { VERIFY_COOKIE, type MobileAccessVerifier } from '../modules/mobile-access/verifier.js';

const HOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
const NO_STORE = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'same-origin' };
const VERIFY_PAGE = '<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Verifikasi Nibie Cloud</title>'
  + '<p>Memulai verifikasi kepemilikan Nous…</p><p>Jika tidak berjalan, buka halaman ini dari dashboard Nibie Cloud.</p>'
  + '<script>(function(){var m=/^#ticket=([A-Za-z0-9_-]{43})$/.exec(location.hash);if(!m){document.querySelector("p").textContent="Verifikasi harus dimulai dari dashboard Nibie Cloud.";return;}'
  + 'var f=document.createElement("form");f.method="POST";f.action="/auth/login";var i=document.createElement("input");i.type="hidden";i.name="ticket";i.value=m[1];f.appendChild(i);document.body.appendChild(f);f.submit();})();</script></html>';
const VERIFY_PAGE_HEADERS = {
  ...NO_STORE,
  'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};
const REDIRECT_HEADERS = {
  ...NO_STORE,
  'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
};
const htmlEscape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** A 303 to another origin is blocked by CSP form-action in some embedded browsers; navigate from a page instead. */
const redirectPage = (location: string) => '<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mengarahkan ke Nous Portal…</title>'
  + '<p>Mengarahkan ke Nous Portal…</p>'
  + `<script>location.replace(${JSON.stringify(location).replace(/</g, '\\u003c')});</script>`
  + `<noscript><a href="${htmlEscape(location)}">Lanjutkan ke Nous Portal</a></noscript></html>`;

function hostOf(req: FastifyRequest): string | null {
  const raw = req.headers.host ?? '';
  const host = raw.startsWith('[') ? raw : raw.split(':')[0]!;
  return host.length <= 253 && HOST.test(host) ? host : null;
}

function cookie(value: string, maxAge: number): string {
  return `${VERIFY_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

/**
 * Public verification endpoints, reachable only through the mobile ingress proxy for an unverified
 * instance host. Origin/CSRF is enforced here: POST /auth/login requires the exact agent origin or
 * the configured dashboard origin (the dashboard's one-use ticket form) and a valid single-use ticket.
 * Route logging is disabled so callback query codes/state never enter logs.
 */
export function registerMobileAccessPublicRoutes(app: FastifyInstance, deps: {
  config: Config;
  service: MobileAccessService;
  verifier: MobileAccessVerifier;
}): void {
  const { config, service, verifier } = deps;
  app.register(async (scope) => {
    await scope.register(formbody, { bodyLimit: 4096 });
    await scope.register(rateLimit, { global: false });

    scope.get('/auth/login', { logLevel: 'silent', config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
      reply.headers(VERIFY_PAGE_HEADERS);
      const host = hostOf(req);
      if (!host) return reply.code(403).type('text/plain').send('Akses ditolak.');
      return reply.type('text/html; charset=utf-8').send(VERIFY_PAGE);
    });

    scope.post('/auth/login', { logLevel: 'silent', config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
      reply.headers(NO_STORE);
      const host = hostOf(req);
      if (!host) return reply.code(403).type('text/plain').send('Akses ditolak.');
      const origin = req.headers.origin;
      // Same-origin form from the verification page. Caddy sets Referrer-Policy same-origin so a
      // privacy browser still sends the real Origin instead of "null".
      if (!origin || origin !== 'https://' + host) {
        return reply.code(403).type('text/plain').send('Akses ditolak.');
      }
      const ticket = (req.body as { ticket?: unknown } | undefined)?.ticket;
      if (typeof ticket !== 'string' || ticket.length > 128) return reply.code(403).type('text/plain').send('Akses ditolak.');
      const started = await verifier.startLogin(host, ticket);
      if (!started.ok) return reply.code(403).type('text/plain').send('Akses ditolak.');
      reply.header('Set-Cookie', cookie(started.cookie, 300));
      return reply.code(200).headers(REDIRECT_HEADERS).type('text/html; charset=utf-8').send(redirectPage(started.location));
    });

    scope.get('/auth/callback', { logLevel: 'silent' }, async (req, reply) => {
      reply.headers(NO_STORE);
      const host = hostOf(req);
      if (!host) return reply.code(403).type('text/plain').send('Akses ditolak.');
      const result = await verifier.finishCallback(host, req.url ?? '', req.headers.cookie);
      if (!result.ok) return reply.code(403).type('text/plain').send('Akses ditolak.');
      reply.header('Set-Cookie', cookie('', 0));
      const target = `${config.dashboardOrigin}/dashboard/instances/${encodeURIComponent(result.instanceId)}?mobile=verify`;
      return reply.code(303).header('Location', target).type('text/plain').send('Verifikasi selesai. Kembali ke Nibie Cloud.');
    });
  });
}

/** Loopback-only lookup consumed by Caddy forward_auth; never exposed publicly by the main Caddyfile. */
export function registerMobileAccessIngressRoutes(app: FastifyInstance, deps: {
  config: Config;
  service: MobileAccessService;
}): void {
  const key = deps.config.mobileAccess?.ingressKey;
  if (!key) return;
  app.get('/internal/mobile-access/route', { logLevel: 'silent' }, async (req, reply) => {
    reply.headers({ 'Cache-Control': 'private, no-store' });
    const supplied = req.headers['x-nibie-ingress-key'];
    if (typeof supplied !== 'string' || Buffer.byteLength(supplied) !== Buffer.byteLength(key)
      || !timingSafeEqual(Buffer.from(supplied), Buffer.from(key))) return reply.code(404).send();
    const host = req.headers['x-nibie-host'];
    const path = req.headers['x-nibie-path'];
    if (typeof host !== 'string' || typeof path !== 'string') return reply.code(404).send();
    const upstream = await deps.service.route(host.toLowerCase(), path);
    if (!upstream) return reply.code(404).send();
    return reply.code(204).header('x-nibie-upstream', upstream).send();
  });
}
