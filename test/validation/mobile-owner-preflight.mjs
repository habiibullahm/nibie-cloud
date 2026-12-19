/** Offline native Hermes preflight. No published ports, live exchange, secrets or tenant data. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const image = process.argv[2];
if (!/^nousresearch\/hermes-agent@sha256:[a-f0-9]{64}$/.test(image ?? '')) throw Error('Pass a pinned official image');
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', timeout: 220000 }).trim();
const hostname = process.argv[3] ?? 'agent-founder-canary.nibie.test';
if (!/^(?:agent-founder-canary\.nibie\.test|agent-verify-[a-f0-9]{16}\.nibie\.app)$/.test(hostname)) throw Error('Invalid canary host');
const client = process.env.CANARY_CLIENT_ID ?? 'agent:offline-preflight';
if (!/^agent:[A-Za-z0-9._-]{4,128}$/.test(client)) throw Error('Invalid public client ID');
process.env.HERMES_DASHBOARD_OAUTH_CLIENT_ID = client;
const dir = mkdtempSync(join(tmpdir(), 'mobile-preflight-'));
const file = join(dir, 'config.yaml');
const name = 'nibie-mobile-' + randomUUID();
const caps = ['SETUID', 'SETGID', 'CHOWN', 'DAC_OVERRIDE', 'FOWNER', 'KILL', 'AUDIT_WRITE', 'SETFCAP'];
const probe = String.raw`
import os, http.client, json, time, urllib.parse as url
def cpu():
    with open('/sys/fs/cgroup/cpu.stat') as stats:
        return int(dict(line.split() for line in stats)['usage_usec'])
start = time.monotonic()
last, used = start, cpu()
peak = 0
host = '${hostname}'
def get(path, headers={}):
    c = http.client.HTTPConnection('127.0.0.1',9120,timeout=3)
    try:
        c.request('GET',path,headers={'Host':host, **headers})
        r = c.getresponse()
        return r.status, r.getheader('Location',''), r.read(65536)
    finally:
        c.close()
while time.monotonic()-start < 180:
    try:
        status,_,body = get('/api/status')
        if status == 200: break
    except (OSError,http.client.HTTPException): pass
    time.sleep(1)
    now, total = time.monotonic(), cpu()
    peak = max(peak, (total-used)/10000/(now-last))
    last, used = now, total
else: raise SystemExit('Webapp status unavailable')
s=json.loads(body)
assert s.get('auth_required') is True and s.get('auth_providers') == ['nous']
assert get('/api/sessions')[0] == 401
assert get('/api/auth/me')[0] == 401
assert get('/auth/callback?code=invalid&state=invalid')[0] == 400
assert get('/api/ws',{'Connection':'Upgrade','Upgrade':'websocket','Sec-WebSocket-Version':'13','Sec-WebSocket-Key':'dGhlIHNhbXBsZSBub25jZQ=='})[0] == 403  # gitleaks:allow
status,location,_ = get('/auth/login?provider=nous')
assert status in (302,303,307), status
u=url.urlsplit(location)
assert (u.scheme,u.netloc,u.path)==('https','portal.nousresearch.com','/oauth/authorize')
q=url.parse_qs(u.query)
assert q.get('redirect_uri')==['https://'+host+'/auth/callback']
assert q.get('client_id')==[os.environ['HERMES_DASHBOARD_OAUTH_CLIENT_ID']]
assert q.get('code_challenge_method')==['S256'] and q.get('code_challenge') and q.get('state')
print(json.dumps(dict(peakSampleCpuPercent=round(peak,1),seconds=round(time.monotonic()-start,1),anonymousApi=401,anonymousMe=401,missingPKCE=400,anonymousWs=403,authorizeRequest='S256, exact callback, state present')))
`;
let id;
try {
  writeFileSync(file, 'webapp:\n  enabled: true\n  host: 0.0.0.0\n  port: 9120\n  public_url: https://' + hostname + '\n');
  id = docker('create', '--pull=never', '--name', name, '--network=none', '--read-only',
    '--security-opt=no-new-privileges:true', '--cap-drop=ALL', ...caps.map(c => '--cap-add=' + c),
    '--memory=1g', '--memory-swap=1g', '--cpus=1', '--pids-limit=256',
    '--tmpfs=/run:rw,exec,nosuid,size=64m', '--tmpfs=/tmp:rw,noexec,nosuid,size=64m',
    '--tmpfs=/var/run:rw,exec,nosuid,size=16m', '--volume=/opt/data',
    '--env=HERMES_DASHBOARD_OAUTH_CLIENT_ID', image, 'gateway', 'run');
  docker('cp', file, id + ':/opt/data/config.yaml');
  for (const op of ['start', 'restart']) {
    docker(op, id);
    console.log(op, docker('exec', '--user=10000:10000', id, '/opt/hermes/.venv/bin/python', '-c', probe));
    console.log(docker('inspect', '--format', 'OOM={{.State.OOMKilled}} automaticRestarts={{.RestartCount}}', id));
    console.log(docker('exec', '--user=10000:10000', id, 'cat', '/sys/fs/cgroup/memory.peak'), 'peak bytes');
  }
} finally {
  if (id) docker('rm', '-fv', id);
  unlinkSync(file);
  rmdirSync(dir);
}
