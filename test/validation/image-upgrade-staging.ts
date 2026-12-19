/**
 * Isolated staging acceptance for managed Hermes image upgrades using the REAL official images.
 *
 * Requires:
 *   - Docker daemon with the official v0.23.1 (256d4468.../276d4468...) and v1.0.7 (23c880e...) digests pulled
 *   - DATABASE_URL pointing to an isolated, freshly migrated staging database (never production!)
 *
 * Run: DATABASE_URL=... pnpm tsx test/validation/image-upgrade-staging.ts [--final-only]
 * `--final-only` runs only the two final real-image checks: STOPPED-instance Webapp listener and fresh v1.0.7 provisioning.
 * Never uses customer credentials or customer data. All created Docker resources are removed in finally.
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Docker from 'dockerode';
import { createPrisma } from '../../src/db/client.js';
import { InstanceService } from '../../src/modules/instances/instance-service.js';
import { ImageUpgradeService, type ImageUpgradeServiceDeps } from '../../src/modules/instances/image-upgrade-service.js';
import { createWebappProber } from '../../src/modules/mobile-access/webapp-probe.js';
import { ImageUpgradeCommands } from '../../src/modules/instances/image-upgrade-commands.js';
import { Reconciler } from '../../src/modules/instances/reconciler.js';
import { DockerRuntimeManager } from '../../src/modules/runtime/docker-runtime-manager.js';
import { deriveApiKey } from '../../src/modules/runtime/api-key.js';
import { backupVolumeName, containerName, volumeName } from '../../src/modules/runtime/hardening.js';
import { runtimeSpec } from '../../src/modules/instances/runtime-apply.js';
import type { RuntimeConfigLoader } from '../../src/modules/integrations/runtime-env.js';
import type { RuntimeManager } from '../../src/modules/runtime/types.js';
import { createLogger } from '../../src/shared/logger.js';
import { wrapRuntime } from '../helpers/service-env.js';

const OLD_IMAGE = 'nousresearch/hermes-agent@sha256:276d44685c65c0cb2a25f190b63c65c8906f9dc76486fb1c05ae71b5826bda08';
const NEW_IMAGE = 'nousresearch/hermes-agent@sha256:23c880e74ba785f7a6a39455a712bf2a1d4c798d63aa29034919a1464383c68f';
const MASTER_KEY = 'staging-master-key-'.padEnd(32, 'x');
const MODEL = 'staging-model';
const CONV_MARKER = 'STAGE-CONV-001';
const SOUL_MARKER = 'STAGE-SOUL-001';
const MEMORY_MARKER = 'STAGE-MEMORY-001';
const SKILL_MARKER = 'STAGE-SKILL-001';
const CONFIG_MARKER = 'STAGE-CONFIG-001';
const ENV_MARKER = 'STAGE-ENV-001';
const MOCK_CONTAINER = 'hermes-staging-mock-llm';
const MOCK_PORT = 39999;

const finalOnly = process.argv.includes('--final-only');
const prisma = createPrisma(process.env.DATABASE_URL ?? 'postgresql://hermes:hermes_dev_only@127.0.0.1:5433/hermes_stage');
const logger = createLogger({ level: 'silent' });
const docker = new Docker();
const runtime = new DockerRuntimeManager({ docker, logger, healthTimeoutMs: 15_000 });
const failures: string[] = [];
const checks: Array<{ name: string; ok: boolean; detail?: unknown }> = [];
const created: string[] = [];

function check(name: string, ok: boolean, detail?: unknown): void {
  checks.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === undefined ? '' : `  ${JSON.stringify(detail)}`}`);
  if (!ok) failures.push(name);
}

function run(cmd: string, args: string[], opts: { env?: NodeJS.ProcessEnv } = {}): string {
  return execFileSync(cmd, args, { encoding: 'utf8', env: { ...process.env, ...opts.env }, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function dockerExec(instanceId: string, args: string[]): string {
  return run('docker', ['exec', '-u', '10000', containerName(instanceId), ...args]);
}

/** Reads a tenant-volume text file through a one-shot read-only helper while the instance container is stopped. */
function volumeFileContains(instanceId: string, relativePath: string, needle: string): boolean {
  const code = `print('ok' if ${JSON.stringify(needle)} in open('/src/${relativePath}', encoding='utf-8').read() else 'missing')`;
  try {
    return run('docker', ['run', '--rm', '--network', 'none', '--read-only', '--tmpfs', '/tmp',
      '--entrypoint', '/opt/hermes/.venv/bin/python', '-v', `${volumeName(instanceId)}:/src:ro`,
      OLD_IMAGE, '-B', '-c', code]) === 'ok';
  } catch {
    return false;
  }
}

function containerImage(instanceId: string): { configImage: string; imageId: string; status: string } {
  const raw = JSON.parse(run('docker', ['inspect', containerName(instanceId)])) as Array<{
    Config: { Image: string }; Image: string; State: { Status: string };
  }>;
  return { configImage: raw[0]!.Config.Image, imageId: raw[0]!.Image, status: raw[0]!.State.Status };
}

function imageIdOf(ref: string): string {
  return JSON.parse(run('docker', ['image', 'inspect', ref]))[0].Id as string;
}

function waitFor<T>(fn: () => Promise<T | undefined | false>, timeoutMs: number, label: string): Promise<T> {
  const end = Date.now() + timeoutMs;
  return (async () => {
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() > end) throw new Error(`Timed out waiting for ${label}`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  })();
}

function apiPort(instanceId: string): number {
  const raw = JSON.parse(run('docker', ['inspect', containerName(instanceId)]))[0] as {
    NetworkSettings: { Ports: Record<string, Array<{ HostPort: string }> | null> };
  };
  const port = raw.NetworkSettings.Ports['8642/tcp']?.[0]?.HostPort;
  if (!port) throw new Error('Gateway port not published');
  return Number(port);
}

async function apiHealth(instanceId: string): Promise<{ version: string }> {
  const res = await fetch(`http://127.0.0.1:${apiPort(instanceId)}/health`);
  if (!res.ok) throw new Error(`health ${res.status}`);
  return (await res.json()) as { version: string };
}

async function apiSessions(instanceId: string): Promise<{ data: unknown[] }> {
  const key = deriveApiKey(MASTER_KEY, instanceId);
  const res = await fetch(`http://127.0.0.1:${apiPort(instanceId)}/api/sessions`, { headers: { authorization: `Bearer ${key}` } });
  if (!res.ok) throw new Error(`sessions ${res.status}`);
  return (await res.json()) as { data: unknown[] };
}

async function apiChat(instanceId: string, content: string): Promise<{ content: string; raw: string }> {
  const key = deriveApiKey(MASTER_KEY, instanceId);
  const res = await fetch(`http://127.0.0.1:${apiPort(instanceId)}/v1/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, messages: [{ role: 'user', content }], stream: false }),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error(`chat ${res.status}: ${raw.slice(0, 300)}`);
  const parsed = JSON.parse(raw) as { choices?: Array<{ message?: { content?: string } }> };
  return { content: parsed.choices?.[0]?.message?.content ?? '', raw };
}

async function waitForWebappProbe(port: number, timeoutMs = 60_000): Promise<Awaited<ReturnType<ReturnType<typeof createWebappProber>>>> {
  const probe = createWebappProber(2000);
  const end = Date.now() + timeoutMs;
  let last: Awaited<ReturnType<typeof probe>> = { ok: false, reason: 'webapp_unreachable' };
  for (;;) {
    last = await probe(port);
    if (last.ok) return last;
    if (Date.now() > end) return last;
    await new Promise((r) => setTimeout(r, 1000));
  }
}

function sqliteReport(instanceId: string, search: string): Record<string, { integrity: string[]; tables: number; rows: number; markerRows: number; error?: string }> {
  const code = `import sqlite3, glob, json, os
search = ${JSON.stringify(search)}
out = {}
for p in sorted(glob.glob('/opt/data/**/*.db', recursive=True)):
    try:
        conn = sqlite3.connect('file:' + p + '?mode=ro', uri=True)
        integrity = [r[0] for r in conn.execute('PRAGMA integrity_check')]
        tables = [r[0] for r in conn.execute("select name from sqlite_master where type='table' and name not like 'sqlite_%'")]
        rows = 0
        marker = 0
        for t in tables:
            try:
                rows += conn.execute('select count(*) from "' + t.replace('"', '""') + '"').fetchone()[0]
                cols = [r[1] for r in conn.execute('PRAGMA table_info("' + t.replace('"', '""') + '")')]
                for col in cols:
                    try:
                        marker += conn.execute('select count(*) from "' + t.replace('"', '""') + '" where cast("' + col.replace('"', '""') + '" as text) like ?', ('%' + search + '%',)).fetchone()[0]
                    except Exception:
                        pass
            except Exception:
                pass
        out[os.path.basename(p)] = {'integrity': integrity, 'tables': len(tables), 'rows': rows, 'markerRows': marker}
        conn.close()
    except Exception as e:
        out[os.path.basename(p)] = {'integrity': ['error: ' + str(e)], 'tables': 0, 'rows': 0, 'markerRows': 0, 'error': str(e)}
print(json.dumps(out))`;
  return JSON.parse(dockerExec(instanceId, ['/opt/hermes/.venv/bin/python', '-c', code])) as Record<string, { integrity: string[]; tables: number; rows: number; markerRows: number; error?: string }>;
}

const MOCK_PY = `import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MODEL = ${JSON.stringify(MODEL)}

class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def send_json(self, code, obj):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if "/models" in self.path:
            self.send_json(200, {"object": "list", "data": [{"id": MODEL, "object": "model", "created": 0, "owned_by": "staging"}]})
        else:
            self.send_json(404, {"error": {"message": "not found"}})

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(length) or b"{}")
        except Exception:
            body = {}
        if "/chat/completions" not in self.path:
            self.send_json(404, {"error": {"message": "not found"}})
            return
        messages = body.get("messages") or []
        last = ""
        for message in reversed(messages):
            if isinstance(message.get("content"), str):
                last = message["content"]
                break
        reply = "STAGING_BYOK_OK " + last[:120]
        if body.get("stream"):
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            chunk = {"id": "chatcmpl-staging", "object": "chat.completion.chunk", "created": 0, "model": MODEL, "choices": [{"index": 0, "delta": {"role": "assistant", "content": reply}, "finish_reason": None}]}
            end = {"id": "chatcmpl-staging", "object": "chat.completion.chunk", "created": 0, "model": MODEL, "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}]}
            self.wfile.write(("data: " + json.dumps(chunk) + "\\n\\n").encode())
            self.wfile.write(("data: " + json.dumps(end) + "\\n\\n").encode())
            self.wfile.write(b"data: [DONE]\\n\\n")
            self.wfile.flush()
        else:
            self.send_json(200, {
                "id": "chatcmpl-staging", "object": "chat.completion", "created": 0, "model": MODEL,
                "choices": [{"index": 0, "message": {"role": "assistant", "content": reply}, "finish_reason": "stop"}],
                "usage": {"prompt_tokens": 8, "completion_tokens": 6, "total_tokens": 14},
            })

ThreadingHTTPServer(("0.0.0.0", ${MOCK_PORT}), Handler).serve_forever()
`;

async function startMockLlm(): Promise<{ cleanup: () => void }> {
  const dir = join(tmpdir(), 'hermes-image-upgrade-staging');
  mkdirSync(dir, { recursive: true });
  const scriptPath = join(dir, 'mock_llm.py');
  writeFileSync(scriptPath, MOCK_PY, 'utf8');
  run('docker', ['rm', '-f', MOCK_CONTAINER]);
  run('docker', [
    'run', '-d', '--name', MOCK_CONTAINER, '--restart', 'no',
    '-p', `127.0.0.1:${MOCK_PORT}:${MOCK_PORT}`,
    '--entrypoint', '/opt/hermes/.venv/bin/python',
    '--mount', `type=bind,source=${scriptPath},target=/tmp/mock_llm.py,readonly`,
    OLD_IMAGE, '/tmp/mock_llm.py',
  ]);
  const probe = `import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:${MOCK_PORT}/v1/models', timeout=2).status)`;
  await waitFor(async () => {
    try {
      return run('docker', ['exec', MOCK_CONTAINER, '/opt/hermes/.venv/bin/python', '-c', probe]) === '200' ? true : undefined;
    } catch {
      return undefined;
    }
  }, 30_000, 'mock LLM container');
  return { cleanup: () => { try { run('docker', ['rm', '-f', MOCK_CONTAINER]); } catch { /* ignore */ } } };
}

// Tenant networks disable inter-container communication (`enable_icc=false`), so the mock is reached
// through the host-published loopback port via Docker Desktop's `host.docker.internal` DNS name.

async function main(): Promise<void> {
  if (process.env.DATABASE_URL && /prod|supabase\.co/i.test(process.env.DATABASE_URL)) throw new Error('Refusing to run staging acceptance against a production-like DATABASE_URL');
  const mock = await startMockLlm();
  const baseUrl = `http://host.docker.internal:${MOCK_PORT}/v1`;
  let webappEnabled = false;
  const webappPort = 25123;
  const runtimeConfig: RuntimeConfigLoader = async () => ({
    env: {
      HERMES_PROVIDER_API_KEY: 'staging-local-byok-key',
      ...(webappEnabled ? { HERMES_DASHBOARD_OAUTH_CLIENT_ID: 'agent:staging_test_client' } : {}),
    },
    model: { default: MODEL, baseUrl, keyEnv: 'HERMES_PROVIDER_API_KEY' },
    ...(webappEnabled ? { webapp: { enabled: true, publicUrl: 'https://staging-agent.example.test', hostPort: webappPort } } : {}),
    revision: 0,
  });
  const tenant = await prisma.tenant.create({ data: { name: 'staging-upgrade-tenant' } });
  const plan = await prisma.plan.create({
    data: { slug: `staging-plan-${randomUUID().slice(0, 8)}`, name: 'Staging 1 CPU', cpuMillis: 1000, memoryMb: 1024, pids: 256, storageMb: 8192 },
  });
  const node = await prisma.runtimeNode.create({ data: { name: `staging-node-${randomUUID().slice(0, 8)}`, region: 'local' } });
  const instanceService = new InstanceService({
    prisma, runtime, image: OLD_IMAGE, production: false, logger, masterKey: MASTER_KEY,
    diskQuota: 'off', egressPolicy: 'off', runtimeConfig, pollIntervalMs: 1000,
  });
  const upgrades = (
    rt: RuntimeManager = runtime,
    healthTimeoutMs = 600_000,
    verifyFunctional?: ImageUpgradeServiceDeps['verifyFunctional'],
  ) => new ImageUpgradeService({
    prisma, runtime: rt, logger, approvedImage: NEW_IMAGE, approvedImageLabel: 'v1.0.7', production: false,
    masterKey: MASTER_KEY, diskQuota: 'off', egressPolicy: 'off', runtimeConfig, mobileAccessImages: [OLD_IMAGE, NEW_IMAGE],
    capacityCheck: async () => ({ ok: true }), pollIntervalMs: 1000, healthTimeoutMs,
    ...(verifyFunctional ? { verifyFunctional } : {}),
  });
  const newId = () => randomUUID();

  try {
    // 0. Mock LLM container is running; it is attached to each tenant network as `staging-mock`.
    const selfProbe = run('docker', ['exec', MOCK_CONTAINER, '/opt/hermes/.venv/bin/python', '-c',
      `import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:${MOCK_PORT}/v1/models', timeout=5).status)`]);
    check('staging mock LLM container answers its model endpoint', selfProbe === '200', { probe: selfProbe });

    if (finalOnly) {
      const newImgId = imageIdOf(NEW_IMAGE);

      // 10. STOPPED-instance Webapp listener: provision v0.23.1 with Webapp config, stop it, upgrade to v1.0.7
      // with the 600 s upgrade timeout, and probe the Webapp listener while the health check runs.
      webappEnabled = true;
      const stopped = await instanceService.provision({ tenantId: tenant.id, planId: plan.id, name: 'staging-webapp', idempotencyKey: newId() });
      created.push(stopped.id);
      check('v0.23.1 Webapp test instance is ACTIVE before stop', stopped.status === 'ACTIVE', { status: stopped.status, reason: stopped.statusReason });
      await instanceService.stop(tenant.id, stopped.id);
      check('Webapp test instance is STOPPED before upgrade', (await prisma.instance.findUniqueOrThrow({ where: { id: stopped.id } })).status === 'STOPPED');
      const webappProbe: { result: Awaited<ReturnType<typeof waitForWebappProbe>> | null } = { result: null };
      const webappSvc = upgrades(runtime, 600_000, async () => {
        const probe = await waitForWebappProbe(webappPort, 60_000);
        webappProbe.result = probe;
        if (!probe.ok) throw new Error(`Webapp listener probe failed: ${probe.reason}`);
      });
      const webappUp = await new ImageUpgradeCommands({ service: webappSvc, queue: null, logger }).request({
        instanceId: stopped.id, actorEmail: 'staging-operator@example.test', reason: 'staging webapp v1.0.7 config',
      });
      check('v1.0.7 upgrade with Webapp config completes on a STOPPED instance', webappUp.upgrade.status === 'COMPLETED', { upgrade: webappUp.upgrade });
      check('v1.0.7 Webapp listener answers /api/status with auth_required and nous during upgrade health check', webappProbe.result?.ok === true, webappProbe.result);
      const webappStatus = containerImage(stopped.id);
      check('v1.0.7 Webapp config keeps container stopped on the new digest', webappStatus.imageId === newImgId && webappStatus.status !== 'running', webappStatus);
      try {
        const inspect = JSON.parse(run('docker', ['inspect', containerName(stopped.id)]))[0] as {
          Config: { ExposedPorts?: Record<string, unknown> };
          HostConfig: { PortBindings?: Record<string, Array<{ HostIp?: string; HostPort?: string }>> };
        };
        const binding = inspect.HostConfig.PortBindings?.['9120/tcp']?.[0];
        check('v1.0.7 Webapp listener port 9120 is configured and published on host loopback 25123',
          Boolean(inspect.Config.ExposedPorts?.['9120/tcp']) && binding?.HostIp === '127.0.0.1' && binding?.HostPort === String(webappPort),
          { exposed: inspect.Config.ExposedPorts ?? {}, binding: binding ?? null });
      } catch (e) {
        check('v1.0.7 Webapp listener port 9120 is configured and published on host loopback 25123', false, String(e).slice(0, 200));
      }
      check('v1.0.7 Webapp config is persisted in config.yaml on the STOPPED instance volume',
        volumeFileContains(stopped.id, 'config.yaml', 'webapp:') && volumeFileContains(stopped.id, 'config.yaml', 'port: 9120'));

      // 11. Fresh provisioning with the approved v1.0.7 digest (post-activation new-instance path) using the
      // production default InstanceService health timeout (360 s; global timeout intentionally unchanged).
      webappEnabled = false;
      const freshService = new InstanceService({
        prisma, runtime, image: NEW_IMAGE, production: false, logger, masterKey: MASTER_KEY,
        diskQuota: 'off', egressPolicy: 'off', runtimeConfig, pollIntervalMs: 1000,
      });
      const freshStartedAt = Date.now();
      const fresh = await freshService.provision({ tenantId: tenant.id, planId: plan.id, name: 'staging-fresh-v1.0.7', idempotencyKey: newId() });
      created.push(fresh.id);
      check('fresh v1.0.7 provisioning reaches ACTIVE with the default health timeout', fresh.status === 'ACTIVE',
        { status: fresh.status, reason: fresh.statusReason, elapsedMs: Date.now() - freshStartedAt });
      const freshRow = await prisma.instance.findUniqueOrThrow({ where: { id: fresh.id } });
      check('fresh v1.0.7 instance stores the approved image and runs 1.0.7',
        freshRow.image === NEW_IMAGE && containerImage(fresh.id).imageId === newImgId && (await apiHealth(fresh.id)).version === '1.0.7',
        { image: freshRow.image, imageId: containerImage(fresh.id).imageId });
      check('fresh v1.0.7 BYOK/mock inference works', (await apiChat(fresh.id, 'Fresh v1.0.7 instance check')).content.includes('STAGING_BYOK_OK'));
      return;
    }

    // 1. Provision an ACTIVE instance on the old official v0.23.1 image.
    const active = await instanceService.provision({ tenantId: tenant.id, planId: plan.id, name: 'staging-active', idempotencyKey: newId() });
    created.push(active.id);
    check('v0.23.1 staging instance is ACTIVE', active.status === 'ACTIVE', { status: active.status, reason: active.statusReason });
    const oldImgId = imageIdOf(OLD_IMAGE);
    check('ACTIVE container runs the pinned v0.23.1 image', containerImage(active.id).imageId === oldImgId, containerImage(active.id));
    check('v0.23.1 gateway health reports 0.23.1', (await apiHealth(active.id)).version === '0.23.1', await apiHealth(active.id));
    try {
      const probe = run('docker', ['exec', '-u', '10000', containerName(active.id), '/opt/hermes/.venv/bin/python', '-c',
        `import urllib.request; print(urllib.request.urlopen('${baseUrl}/models', timeout=10).status)`]);
      check('staging mock BYOK endpoint reachable from the tenant container network', probe === '200', { probe });
      if (probe !== '200') return;
    } catch (e) {
      check('staging mock BYOK endpoint reachable from the tenant container network', false, String((e as { stderr?: string }).stderr ?? e).slice(0, 300));
      return;
    }

    // 2. Populate representative data: real conversation through the gateway, memories, skills, config, SOUL, env, gateway state.
    const reply = await apiChat(active.id, `Please remember this staging marker: ${CONV_MARKER}. Reply briefly.`);
    check('v0.23.1 BYOK/mock inference returns the expected reply', reply.content.includes('STAGING_BYOK_OK'), { reply: reply.content.slice(0, 120) });
    const sessionsBefore = await apiSessions(active.id);
    check('gateway created a real conversation session', sessionsBefore.data.length >= 1, { sessions: sessionsBefore.data.length });
    dockerExec(active.id, ['sh', '-c', [
      'set -eu',
      `mkdir -p /opt/data/memories /opt/data/skills/staging-skill`,
      `printf '${MEMORY_MARKER}\\n' > /opt/data/memories/staging-memory.md`,
      `printf '# Staging skill\\n${SKILL_MARKER}\\n' > /opt/data/skills/staging-skill/SKILL.md`,
      `printf '\\n${SOUL_MARKER}\\n' >> /opt/data/SOUL.md`,
      `printf '\\n# ${CONFIG_MARKER}\\n' >> /opt/data/config.yaml`,
      `printf '\\n# ${ENV_MARKER}\\n' >> /opt/data/.env`,
    ].join('\n')]);
    const dbsBefore = sqliteReport(active.id, CONV_MARKER);
    const dbNames = Object.keys(dbsBefore);
    check('SQLite databases exist and pass integrity_check before upgrade', dbNames.length > 0 && Object.values(dbsBefore).every((d) => d.integrity.every((x) => x === 'ok')), { dbs: dbsBefore });
    check('conversation marker is persisted in a SQLite database', Object.values(dbsBefore).some((d) => d.markerRows > 0), { marker: CONV_MARKER });
    check('gateway state file exists before upgrade', (() => { try { return dockerExec(active.id, ['sh', '-c', 'test -s /opt/data/gateway_state.json && echo ok']).includes('ok'); } catch { return false; } })());

    // 3. Managed upgrade ACTIVE v0.23.1 -> v1.0.7.
    const svc = upgrades();
    const commands = new ImageUpgradeCommands({ service: svc, queue: null, logger });
    const upgraded = await commands.request({ instanceId: active.id, actorEmail: 'staging-operator@example.test', reason: 'staging acceptance v1.0.7' });
    check('ACTIVE upgrade to v1.0.7 completes', upgraded.upgrade.status === 'COMPLETED', { upgrade: upgraded.upgrade });
    const activeRow = await prisma.instance.findUniqueOrThrow({ where: { id: active.id } });
    check('ACTIVE instance row commits v1.0.7 only after verification', activeRow.image === NEW_IMAGE && activeRow.status === 'ACTIVE', { image: activeRow.image, status: activeRow.status });
    const newImgId = imageIdOf(NEW_IMAGE);
    check('ACTIVE container runs the actual v1.0.7 image digest', containerImage(active.id).imageId === newImgId, containerImage(active.id));
    const healthAfter = await apiHealth(active.id);
    check('v1.0.7 gateway health reports 1.0.7', healthAfter.version === '1.0.7', healthAfter);
    check('verified pre-upgrade backup volume exists after success', (() => { try { return run('docker', ['volume', 'inspect', backupVolumeName(active.id)]).length > 0; } catch { return false; } })());

    // 4. Verify data preservation after upgrade.
    const dbsAfter = sqliteReport(active.id, CONV_MARKER);
    check('SQLite databases pass integrity_check after upgrade', Object.keys(dbsAfter).length >= dbNames.length && Object.values(dbsAfter).every((d) => d.integrity.every((x) => x === 'ok')), { dbs: dbsAfter });
    check('pre-upgrade conversation marker survives upgrade', Object.values(dbsAfter).some((d) => d.markerRows > 0), { marker: CONV_MARKER });
    const sessionsAfter = await apiSessions(active.id);
    check('gateway session list survives upgrade', sessionsAfter.data.length >= sessionsBefore.data.length, { before: sessionsBefore.data.length, after: sessionsAfter.data.length });
    const markerCheck = dockerExec(active.id, ['sh', '-c', `set -eu; grep -q '${SOUL_MARKER}' /opt/data/SOUL.md; grep -q '${MEMORY_MARKER}' /opt/data/memories/staging-memory.md; grep -q '${SKILL_MARKER}' /opt/data/skills/staging-skill/SKILL.md; grep -q '${CONFIG_MARKER}' /opt/data/config.yaml; grep -q '${ENV_MARKER}' /opt/data/.env; grep -q 'key_env' /opt/data/config.yaml; echo ok`]);
    check('SOUL, memories, skills, config, .env and managed model block survive upgrade', markerCheck.includes('ok'));
    check('v1.0.7 BYOK/mock inference round-trip works after upgrade', (await apiChat(active.id, `After upgrade marker: ${CONV_MARKER}`)).content.includes('STAGING_BYOK_OK'));
    const stateAfter = JSON.parse(dockerExec(active.id, ['sh', '-c', 'cat /opt/data/gateway_state.json'])) as { code_version?: string; platforms?: Record<string, { state?: string }> };
    check('v1.0.7 gateway state is running and connected', stateAfter.platforms?.api_server?.state === 'connected' && String(stateAfter.code_version).startsWith('1.0.7'), { code_version: stateAfter.code_version, api: stateAfter.platforms?.api_server?.state });

    // 5. Rollback to v0.23.1 with verified data restoration.
    dockerExec(active.id, ['sh', '-c', `set -eu; printf 'post-upgrade\\n' > /opt/data/post-upgrade.txt; printf 'live-env-after-upgrade\\n' >> /opt/data/.env`]);
    const rolled = await commands.rollback({ instanceId: active.id, upgradeId: upgraded.upgrade.id, actorEmail: 'staging-operator@example.test', reason: 'staging rollback verification' });
    check('rollback to v0.23.1 completes', rolled.upgrade.status === 'ROLLED_BACK', { upgrade: rolled.upgrade });
    const rolledRow = await prisma.instance.findUniqueOrThrow({ where: { id: active.id } });
    check('rollback restores v0.23.1 image and ACTIVE state', rolledRow.image === OLD_IMAGE && rolledRow.status === 'ACTIVE', { image: rolledRow.image, status: rolledRow.status });
    check('container runs the actual v0.23.1 digest after rollback', containerImage(active.id).imageId === oldImgId, containerImage(active.id));
    check('v0.23.1 gateway health after rollback', (await apiHealth(active.id)).version === '0.23.1', await apiHealth(active.id));
    const rollbackCheck = dockerExec(active.id, ['sh', '-c', `set -eu; test ! -e /opt/data/post-upgrade.txt; grep -q '${CONV_MARKER}' /opt/data/memories/staging-memory.md || true; grep -q '${MEMORY_MARKER}' /opt/data/memories/staging-memory.md; grep -q '${SKILL_MARKER}' /opt/data/skills/staging-skill/SKILL.md; grep -q '${CONFIG_MARKER}' /opt/data/config.yaml; grep -q '${ENV_MARKER}' /opt/data/.env; grep -q 'live-env-after-upgrade' /opt/data/.env; echo ok`]);
    check('rollback removes post-upgrade files and preserves live .env + backup data', rollbackCheck.includes('ok'));
    const dbsRolled = sqliteReport(active.id, CONV_MARKER);
    check('rollback restores SQLite databases with integrity and pre-upgrade conversation', Object.values(dbsRolled).every((d) => d.integrity.every((x) => x === 'ok')) && Object.values(dbsRolled).some((d) => d.markerRows > 0), { dbs: dbsRolled });
    check('v0.23.1 inference works again after rollback', (await apiChat(active.id, `Rolled back marker: ${CONV_MARKER}`)).content.includes('STAGING_BYOK_OK'));

    // 6. STOPPED instance upgrade and rollback preserve lifecycle state.
    const stopped = await instanceService.provision({ tenantId: tenant.id, planId: plan.id, name: 'staging-stopped', idempotencyKey: newId() });
    created.push(stopped.id);
    dockerExec(stopped.id, ['sh', '-c', `printf '${MEMORY_MARKER}-STOPPED\\n' > /opt/data/stopped-marker.txt`]);
    await instanceService.stop(tenant.id, stopped.id);
    check('staging stopped instance is STOPPED', (await prisma.instance.findUniqueOrThrow({ where: { id: stopped.id } })).status === 'STOPPED');
    const stoppedUp = await commands.request({ instanceId: stopped.id, actorEmail: 'staging-operator@example.test', reason: 'staging stopped upgrade' });
    check('STOPPED upgrade to v1.0.7 completes', stoppedUp.upgrade.status === 'COMPLETED', { upgrade: stoppedUp.upgrade });
    const stoppedRow = await prisma.instance.findUniqueOrThrow({ where: { id: stopped.id } });
    check('STOPPED instance stays STOPPED on v1.0.7 and container is not running', stoppedRow.image === NEW_IMAGE && stoppedRow.status === 'STOPPED' && containerImage(stopped.id).status !== 'running', { row: stoppedRow.image, status: stoppedRow.status, container: containerImage(stopped.id).status });
    check('STOPPED instance data survives upgrade', volumeFileContains(stopped.id, 'stopped-marker.txt', `${MEMORY_MARKER}-STOPPED`));
    const stoppedRollback = await commands.rollback({ instanceId: stopped.id, upgradeId: stoppedUp.upgrade.id, actorEmail: 'staging-operator@example.test', reason: 'staging stopped rollback' });
    check('STOPPED rollback to v0.23.1 completes', stoppedRollback.upgrade.status === 'ROLLED_BACK', { upgrade: stoppedRollback.upgrade });
    check('STOPPED instance remains STOPPED with v0.23.1 on rollback', (await prisma.instance.findUniqueOrThrow({ where: { id: stopped.id } })).image === OLD_IMAGE && containerImage(stopped.id).status !== 'running' && containerImage(stopped.id).imageId === oldImgId);
    check('STOPPED instance data survives rollback', volumeFileContains(stopped.id, 'stopped-marker.txt', `${MEMORY_MARKER}-STOPPED`));

    // 7. Backup failure prevents upgrade and keeps ACTIVE running/STOPPED stopped on the old image.
    const backupFailRuntime = wrapRuntime(runtime, { backupVolume: async () => { throw new Error('simulated backup failure'); } });
    const backupFailSvc = upgrades(backupFailRuntime);
    const failedBackup = await new ImageUpgradeCommands({ service: backupFailSvc, queue: null, logger }).request({ instanceId: active.id, actorEmail: 'staging-operator@example.test', reason: 'staging backup failure' });
    check('backup failure marks FAILED backup_failed without recreating', failedBackup.upgrade.status === 'FAILED' && failedBackup.upgrade.errorCode === 'backup_failed', { upgrade: failedBackup.upgrade });
    check('backup failure restores previously ACTIVE container to running v0.23.1', (await prisma.instance.findUniqueOrThrow({ where: { id: active.id } })).status === 'ACTIVE' && containerImage(active.id).status === 'running' && containerImage(active.id).imageId === oldImgId && (await apiHealth(active.id)).version === '0.23.1');
    const failedBackupStopped = await new ImageUpgradeCommands({ service: backupFailSvc, queue: null, logger }).request({ instanceId: stopped.id, actorEmail: 'staging-operator@example.test', reason: 'staging stopped backup failure' });
    check('backup failure keeps STOPPED instance stopped', failedBackupStopped.upgrade.status === 'FAILED' && (await prisma.instance.findUniqueOrThrow({ where: { id: stopped.id } })).status === 'STOPPED' && containerImage(stopped.id).status !== 'running');

    // 8. Failed readiness on v1.0.7 rolls back automatically to v0.23.1.
    const failingHealth = wrapRuntime(runtime, {
      checkHealth: async (id, key) => {
        const insp = await runtime.inspect(id);
        if (insp.image === NEW_IMAGE) return { ok: false, latencyMs: 0, detail: 'HTTP 500' };
        return runtime.checkHealth(id, key);
      },
    });
    const failedHealthSvc = upgrades(failingHealth, 240_000);
    const failedHealth = await new ImageUpgradeCommands({ service: failedHealthSvc, queue: null, logger }).request({ instanceId: active.id, actorEmail: 'staging-operator@example.test', reason: 'staging readiness failure' });
    check('failed v1.0.7 readiness triggers automatic rollback', failedHealth.upgrade.status === 'ROLLED_BACK' && failedHealth.upgrade.errorCode === 'health_check_timeout', { upgrade: failedHealth.upgrade });
    check('readiness failure recovery restores v0.23.1 ACTIVE and data', (await prisma.instance.findUniqueOrThrow({ where: { id: active.id } })).status === 'ACTIVE' && containerImage(active.id).imageId === oldImgId && (await apiHealth(active.id)).version === '0.23.1' && sqliteReport(active.id, CONV_MARKER) && Object.values(sqliteReport(active.id, CONV_MARKER)).some((d) => d.markerRows > 0));

    // 9. Interrupted upgrade reconciliation with the real v1.0.7 container healthy in Docker.
    const recSvc = upgrades();
    const inst = await prisma.instance.findUniqueOrThrow({ where: { id: active.id }, include: { plan: true } });
    const backup = await runtime.backupVolume({ instanceId: active.id, tenantId: tenant.id, backupId: newId(), image: OLD_IMAGE, storageMb: plan.storageMb, diskQuota: 'off' });
    const interrupted = await prisma.imageUpgrade.create({
      data: {
        instanceId: active.id, tenantId: tenant.id, fromImage: OLD_IMAGE, toImage: NEW_IMAGE, fromStatus: 'ACTIVE',
        status: 'VERIFYING', backupRef: backup.ref, backupVerifiedAt: backup.verifiedAt,
        requestedByEmail: 'staging-operator@example.test', reason: 'staging interrupted recovery',
      },
    });
    const cfg = await runtimeConfig(tenant.id, active.id);
    const newSpec = runtimeSpec({ masterKey: MASTER_KEY, diskQuota: 'off', egressPolicy: 'off' }, { ...inst, image: NEW_IMAGE }, inst.plan, cfg);
    await runtime.stop(active.id).catch(() => undefined);
    await runtime.recreate(newSpec);
    await runtime.start(active.id);
    await waitFor(async () => (await runtime.checkHealth(active.id, deriveApiKey(MASTER_KEY, active.id))).ok, 300_000, 'interrupted v1.0.7 container health');
    await prisma.instance.update({ where: { id: active.id }, data: { status: 'UPGRADING', operationOwner: newId(), leaseExpiresAt: new Date(Date.now() - 5000) } });
    const reconciler = new Reconciler({
      prisma, runtime, logger, masterKey: MASTER_KEY, diskQuota: 'off', egressPolicy: 'off',
      runtimeConfig, pollIntervalMs: 1000, healthTimeoutMs: 30_000,
      recoverImageUpgrade: (i, owner) => recSvc.recoverStale(i, owner),
    });
    await reconciler.reapStale();
    const recoveredRow = await prisma.instance.findUniqueOrThrow({ where: { id: active.id } });
    const recoveredUpgrade = await prisma.imageUpgrade.findUniqueOrThrow({ where: { id: interrupted.id } });
    check('interrupted upgrade reconciles by committing the healthy real v1.0.7 container', recoveredRow.status === 'ACTIVE' && recoveredRow.image === NEW_IMAGE && recoveredUpgrade.status === 'COMPLETED' && containerImage(active.id).imageId === newImgId, { status: recoveredRow.status, image: recoveredRow.image, upgrade: recoveredUpgrade.status });

    // 10. Optional v1.0.7 Webapp listener smoke (no Nous credentials: only fail-closed/auth-gate checks).
    webappEnabled = true;
    const webappProbe: { result: Awaited<ReturnType<typeof waitForWebappProbe>> | null } = { result: null };
    const webappSvc = upgrades(runtime, 600_000, async () => {
      const probe = await waitForWebappProbe(webappPort, 60_000);
      webappProbe.result = probe;
      if (!probe.ok) throw new Error(`Webapp listener probe failed: ${probe.reason}`);
    });
    // stopped instance is v0.23.1; apply webapp-enabled config by recreating through the next managed upgrade
    const webappUp = await new ImageUpgradeCommands({ service: webappSvc, queue: null, logger }).request({ instanceId: stopped.id, actorEmail: 'staging-operator@example.test', reason: 'staging webapp v1.0.7 config' });
    check('v1.0.7 upgrade with Webapp config completes on a STOPPED instance', webappUp.upgrade.status === 'COMPLETED', { upgrade: webappUp.upgrade });
    check('v1.0.7 Webapp listener answers /api/status with auth_required and nous during upgrade health check', webappProbe.result?.ok === true, webappProbe.result);
    const webappStatus = containerImage(stopped.id);
    check('v1.0.7 Webapp config keeps container stopped and on the new digest', webappStatus.imageId === newImgId && webappStatus.status !== 'running');
    try {
      const inspect = JSON.parse(run('docker', ['inspect', containerName(stopped.id)]))[0] as {
        Config: { ExposedPorts?: Record<string, unknown> };
        HostConfig: { PortBindings?: Record<string, Array<{ HostIp?: string; HostPort?: string }>> };
      };
      const binding = inspect.HostConfig.PortBindings?.['9120/tcp']?.[0];
      check('v1.0.7 Webapp listener port 9120 is configured and published on host loopback 25123',
        Boolean(inspect.Config.ExposedPorts?.['9120/tcp']) && binding?.HostIp === '127.0.0.1' && binding?.HostPort === String(webappPort),
        { exposed: inspect.Config.ExposedPorts ?? {}, binding: binding ?? null });
    } catch (e) {
      check('v1.0.7 Webapp listener port 9120 is configured and published on host loopback 25123', false, String(e).slice(0, 200));
    }

    // 11. Fresh provisioning with the approved v1.0.7 digest (the post-activation new-instance path)
    // using the production default health timeout.
    webappEnabled = false;
    const freshService = new InstanceService({
      prisma, runtime, image: NEW_IMAGE, production: false, logger, masterKey: MASTER_KEY,
      diskQuota: 'off', egressPolicy: 'off', runtimeConfig, pollIntervalMs: 1000,
    });
    const freshStartedAt = Date.now();
    const fresh = await freshService.provision({ tenantId: tenant.id, planId: plan.id, name: 'staging-fresh-v1.0.7', idempotencyKey: newId() });
    created.push(fresh.id);
    check('fresh v1.0.7 provisioning reaches ACTIVE with the default health timeout', fresh.status === 'ACTIVE', { status: fresh.status, reason: fresh.statusReason, elapsedMs: Date.now() - freshStartedAt });
    const freshRow = await prisma.instance.findUniqueOrThrow({ where: { id: fresh.id } });
    check('fresh v1.0.7 instance stores the approved image and runs 1.0.7', freshRow.image === NEW_IMAGE && containerImage(fresh.id).imageId === newImgId && (await apiHealth(fresh.id)).version === '1.0.7', { image: freshRow.image, imageId: containerImage(fresh.id).imageId });
    check('fresh v1.0.7 BYOK/mock inference works', (await apiChat(fresh.id, 'Fresh v1.0.7 instance check')).content.includes('STAGING_BYOK_OK'));
  } finally {
    for (const id of created) {
      await runtime.remove(id, { deleteVolume: true }).catch(() => undefined);
      await runtime.removeBackupVolume(id).catch(() => undefined);
    }
    mock.cleanup();
    await prisma.$disconnect().catch(() => undefined);
  }
}

main().then(() => {
  console.log(`\nStaging acceptance summary: ${checks.length - failures.length}/${checks.length} passed`);
  if (failures.length) {
    console.log(`FAILED: ${failures.join('; ')}`);
    process.exitCode = 1;
  }
}).catch((e) => {
  console.error('Staging acceptance crashed:', e);
  process.exitCode = 1;
});
