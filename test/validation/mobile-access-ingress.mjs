// Live check of deploy/Caddyfile.mobile-access with the real Caddy image (no Hermes, no database):
//   node test/validation/mobile-access-ingress.mjs
// Caddy, a stand-in for the backend's route lookup and an echo upstream share one network namespace, as Caddy, the
// backend and tenant ports share the host's loopback in production. Needs Docker; removes what it creates.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const KEY = 'test-ingress-key-0123456789abcdefghij'; // gitleaks:allow
const DOMAIN = 'nibie.test';
const GOOD = `agent-abcdefghijk2.${DOMAIN}`;
const NAME = 'ma-ingress-' + process.pid;
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const quiet = (...args) => { try { docker(...args); } catch { /* absent */ } };

const dir = mkdtempSync(join(tmpdir(), 'ma-ingress-'));
writeFileSync(join(dir, 'Caddyfile'), '{\n\tadmin off\n}\nimport /etc/caddy/Caddyfile.mobile-access\n');
// Stand-in for GET /internal/mobile-access/route: test-only success response. It records what
// the lookup received; visitor credentials reach only the loopback lookup for subject verification
// and are never forwarded to the upstream by the lookup.
writeFileSync(join(dir, 'router.mjs'), `
import { createServer } from 'node:http';
import { appendFileSync } from 'node:fs';
createServer((req, res) => {
  appendFileSync('/tmp/lookups.jsonl', JSON.stringify({ url: req.url, headers: req.headers }) + '\\n');
  if (req.url !== '/internal/mobile-access/route' || req.headers['x-nibie-ingress-key'] !== ${JSON.stringify(KEY)} || !req.headers['x-nibie-path']) { res.writeHead(404); return res.end('not found'); }
  if (req.headers['x-nibie-host'] === ${JSON.stringify(GOOD)}) { res.writeHead(204, { 'x-nibie-upstream': '127.0.0.1:2001' }); return res.end(); }
  res.writeHead(404); res.end('not found');
}).listen(3000, '127.0.0.1');
`);
// Client inside the same namespace, so it reaches the loopback-only listener like cloudflared does. node:http, because
// fetch() ignores a Host header.
writeFileSync(join(dir, 'client.mjs'), `
import { request } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
const get = (host, path = '/', headers = {}) => new Promise((resolve, reject) => {
  const req = request({ host: '127.0.0.1', port: 8088, path, headers: { host, 'cf-connecting-ip': '198.51.100.7', ...headers } }, (res) => {
    let body = ''; res.on('data', (c) => (body += c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
  });
  req.on('error', reject); req.end();
});
const ws = (host, path) => new Promise((resolve) => {
  const req = request({ host: '127.0.0.1', port: 8088, path, headers: { host, connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': randomBytes(16).toString('base64') } });
  req.on('response', (res) => { res.resume(); resolve('no upgrade, HTTP ' + res.statusCode); req.destroy(); });
  req.on('upgrade', (res, socket) => {
    const payload = Buffer.from('ping-123'); const mask = randomBytes(4);
    const frame = Buffer.concat([Buffer.from([0x81, 0x80 | payload.length]), mask, Buffer.from(payload.map((b, i) => b ^ mask[i % 4]))]);
    socket.once('data', (d) => { resolve(d.subarray(2).toString() === 'ping-123' ? 'echo ok' : 'wrong echo'); socket.destroy(); });
    socket.write(frame);
  });
  req.on('error', () => resolve('error')); req.end();
});
setTimeout(() => process.exit(2), 10000).unref();
const out = {};
const ok = await get(${JSON.stringify(GOOD)}, '/api/x?token=secret-ws-ticket', { 'x-nibie-ingress-key': 'client-sent', 'x-nibie-upstream': '127.0.0.1:3000', cookie: 'hermes_session=secret-cookie', authorization: 'Bearer secret-bearer' });
out.knownHost = {
  status: ok.status, cfCdnCacheControl: ok.headers['cloudflare-cdn-cache-control'], cdnCacheControl: ok.headers['cdn-cache-control'],
  upstreamSawHttps: /X-Forwarded-Proto: https/i.test(ok.body), upstreamSawClientIp: /X-Forwarded-For: 198\\.51\\.100\\.7/i.test(ok.body),
  hostPreserved: ok.body.includes('Host: ${GOOD}'), upstreamGotCookie: ok.body.includes('secret-cookie'), upstreamGotBearer: ok.body.includes('secret-bearer'),
  ingressKeyLeakedUpstream: /X-Nibie-Ingress-Key/i.test(ok.body), spoofedUpstreamIgnored: ok.body.includes('Hostname:'),
};
const lookups = readFileSync('/tmp/lookups.jsonl', 'utf8');
out.lookupSawCredentials = ['secret-cookie', 'secret-bearer', 'secret-ws-ticket'].filter((s) => lookups.includes(s)).sort();
out.lookupSawPath = lookups.includes('"x-nibie-path":"/api/x"');
out.unknownLabel = (await get('zzzzzzzzzzzz.${DOMAIN}')).status;
out.spoofedUpstreamOnUnknown = (await get('zzzzzzzzzzzz.${DOMAIN}', '/', { 'x-nibie-upstream': '127.0.0.1:2001' })).status;
out.deeperSubdomain = (await get('x.${GOOD}')).status;
out.otherDomain = (await get('evil.example')).status;
out.rawIp = (await get('127.0.0.1')).status;
out.websocketKnownHost = await ws(${JSON.stringify(GOOD)}, '/echo');
out.websocketUnknownHost = await ws('zzzzzzzzzzzz.${DOMAIN}', '/echo');
process.stdout.write(JSON.stringify(out, null, 2), () => process.exit(0));
`);

const snippet = resolve('deploy/Caddyfile.mobile-access');
try {
  docker('run', '-d', '--name', NAME, '-e', `MOBILE_ACCESS_INGRESS_KEY=${KEY}`,
    '-v', `${join(dir, 'Caddyfile')}:/etc/caddy/Caddyfile:ro`, '-v', `${snippet}:/etc/caddy/Caddyfile.mobile-access:ro`, 'caddy:2.10');
  docker('run', '-d', '--name', NAME + '-router', '--network', `container:${NAME}`, '-v', `${dir}:/w:ro`, 'node:22-alpine', 'node', '/w/router.mjs');
  docker('run', '-d', '--name', NAME + '-echo', '--network', `container:${NAME}`, 'traefik/whoami:v1.10', '--port', '2001');
  execFileSync('node', ['-e', 'setTimeout(()=>{},2500)']);
  // The client reads the router's lookup log, so it runs where that file is.
  docker('cp', join(dir, 'client.mjs'), NAME + '-router:/tmp/client.mjs');
  const result = JSON.parse(docker('exec', NAME + '-router', 'node', '/tmp/client.mjs'));
  console.log(result);
  assert.deepEqual(result.knownHost, {
    status: 200, cfCdnCacheControl: 'no-store', cdnCacheControl: 'no-store',
    upstreamSawHttps: true, upstreamSawClientIp: true, hostPreserved: true,
    upstreamGotCookie: true, upstreamGotBearer: true, ingressKeyLeakedUpstream: false, spoofedUpstreamIgnored: true,
  });
  assert.deepEqual(result.lookupSawCredentials, ['secret-bearer', 'secret-cookie', 'secret-ws-ticket']);
  assert.equal(result.lookupSawPath, true);
  for (const key of ['unknownLabel', 'spoofedUpstreamOnUnknown', 'deeperSubdomain', 'otherDomain', 'rawIp']) {
    assert.equal(result[key], 404, key);
  }
  assert.equal(result.websocketKnownHost, 'echo ok');
  assert.equal(result.websocketUnknownHost, 'no upgrade, HTTP 404');
} catch (e) {
  console.error(String(e.stderr ?? e));
  console.error(docker('logs', NAME));
  process.exitCode = 1;
} finally {
  quiet('rm', '-f', NAME, NAME + '-router', NAME + '-echo');
}
