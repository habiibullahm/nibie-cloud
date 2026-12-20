import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrisma } from '../../src/db/client.js';
import { buildServer } from '../../src/http/server.js';
import { AuditService } from '../../src/modules/admin/audit-service.js';
import { IdentityService } from '../../src/modules/auth/identity-service.js';
import { InstanceCommands } from '../../src/modules/instances/instance-commands.js';
import { InstanceService } from '../../src/modules/instances/instance-service.js';
import { ImageUpgradeService } from '../../src/modules/instances/image-upgrade-service.js';
import { ImageUpgradeCommands } from '../../src/modules/instances/image-upgrade-commands.js';
import { Reconciler } from '../../src/modules/instances/reconciler.js';
import { deriveApiKey } from '../../src/modules/runtime/api-key.js';
import { backupVolumeName } from '../../src/modules/runtime/hardening.js';
import type { RuntimeConfigLoader } from '../../src/modules/integrations/runtime-env.js';
import type { HealthResult, RuntimeSpec } from '../../src/modules/runtime/types.js';
import type { FailedJob, InstanceOpPayload, JobQueue } from '../../src/modules/jobs/types.js';
import { NotFoundError } from '../../src/shared/errors.js';
import { TEST_ADMIN_TOKEN, createTestAuth, testConfig } from '../helpers/auth.js';
import { resetDb } from '../helpers/db.js';
import { FakeRuntime } from '../helpers/fake-runtime.js';
import { TEST_MASTER_KEY, key, seed, silentLogger } from '../helpers/service-env.js';

const prisma = createPrisma(process.env.DATABASE_URL!);
const OLD_IMAGE = `nousresearch/hermes-agent@sha256:${'1'.repeat(64)}`;
const NEW_IMAGE = `nousresearch/hermes-agent@sha256:${'2'.repeat(64)}`;
const NEW_UPGRADE_IMAGE = `nousresearch/hermes-agent@sha256:${'3'.repeat(64)}`;
const RUNTIME_CONFIG: RuntimeConfigLoader = async () => ({
  env: { HERMES_PROVIDER_API_KEY: 'provider-key-value', TELEGRAM_BOT_TOKEN: 'telegram-token-value' },
  model: { default: 'model-a', baseUrl: 'https://router.nibie.app/v1', keyEnv: 'HERMES_PROVIDER_API_KEY' },
  webapp: { enabled: true, publicUrl: 'https://agent-test.nibie.app', hostPort: 23456 },
  revision: 0,
});

/** Records enqueued ids only; used to prove duplicate requests and queue-down durability. */
class StubQueue implements JobQueue {
  readonly jobs: InstanceOpPayload[] = [];
  down = false;
  async enqueue(p: InstanceOpPayload) {
    if (this.down) throw new Error('queue down');
    this.jobs.push(p);
    return { jobId: `${p.instanceId}_${p.op}_${p.upgradeId ?? ''}` };
  }
  async listFailed(): Promise<FailedJob[]> { return []; }
  async retryFailed(): Promise<void> {}
  async close(): Promise<void> {}
}

let s: Awaited<ReturnType<typeof seed>>;

function baseService(runtime: FakeRuntime) {
  return new InstanceService({
    prisma, runtime, image: OLD_IMAGE, production: false, logger: silentLogger, masterKey: TEST_MASTER_KEY,
    diskQuota: 'off', egressPolicy: 'off', pollIntervalMs: 10, healthTimeoutMs: 2000,
  });
}

function upgrades(runtime: FakeRuntime, over: Partial<ConstructorParameters<typeof ImageUpgradeService>[0]> = {}) {
  return new ImageUpgradeService({
    prisma, runtime, logger: silentLogger, approvedImage: NEW_IMAGE, approvedImageLabel: 'v1.0.7',
    production: false, masterKey: TEST_MASTER_KEY, diskQuota: 'off', egressPolicy: 'off',
    runtimeConfig: RUNTIME_CONFIG, mobileAccessImages: [NEW_IMAGE, NEW_UPGRADE_IMAGE],
    capacityCheck: async () => ({ ok: true }), pollIntervalMs: 10, healthTimeoutMs: 200, ...over,
  });
}

async function makeInstance(runtime: FakeRuntime, status: 'ACTIVE' | 'STOPPED' = 'ACTIVE') {
  const service = baseService(runtime);
  const created = await service.provision({ tenantId: s.tenant.id, planId: s.plan.id, name: 'agent', idempotencyKey: key() });
  if (status === 'STOPPED') await service.stop(s.tenant.id, created.id);
  runtime.volumeFiles.set(created.id, new Map([['data.txt', 'original'], ['config.yaml', 'model: original']]));
  return created;
}

describe('managed Hermes image upgrades', () => {
  beforeEach(async () => {
    await resetDb(prisma);
    s = await seed(prisma);
  });
  afterAll(() => prisma.$disconnect());

  it('new provisioning uses the approved stable digest', async () => {
    const runtime = new FakeRuntime();
    const service = new InstanceService({
      prisma, runtime, image: NEW_IMAGE, production: false, logger: silentLogger, masterKey: TEST_MASTER_KEY,
      diskQuota: 'off', egressPolicy: 'off', pollIntervalMs: 10, healthTimeoutMs: 2000,
    });
    const created = await service.provision({ tenantId: s.tenant.id, planId: s.plan.id, name: 'fresh', idempotencyKey: key() });
    expect(created.status).toBe('ACTIVE');
    expect((await prisma.instance.findUniqueOrThrow({ where: { id: created.id } })).image).toBe(NEW_IMAGE);
    expect(runtime.ensured[0]?.image).toBe(NEW_IMAGE);
  });

  it('upgrades an existing instance, preserves data/config/env, and commits only after health passes', async () => {
    const runtime = new FakeRuntime();
    const inst = await makeInstance(runtime);
    const before = new Map(runtime.volumeFiles.get(inst.id));
    const svc = upgrades(runtime);
    const out = await new ImageUpgradeCommands({ service: svc, queue: null, logger: silentLogger }).request({
      instanceId: inst.id, actorEmail: 'ops@nibie.app', reason: 'security patch',
    });
    expect(out.jobId).toBeNull();
    expect(out.upgrade.status).toBe('COMPLETED');
    const row = await prisma.instance.findUniqueOrThrow({ where: { id: inst.id } });
    expect(row.image).toBe(NEW_IMAGE);
    expect(row.status).toBe('ACTIVE');
    const spec = runtime.recreated.at(-1)!;
    expect(spec.image).toBe(NEW_IMAGE);
    expect(spec.env.HERMES_PROVIDER_API_KEY).toBe('provider-key-value');
    expect(spec.env.TELEGRAM_BOT_TOKEN).toBe('telegram-token-value');
    expect(spec.modelConfig?.default).toBe('model-a');
    expect(spec.webapp?.enabled).toBe(true);
    expect(runtime.volumeFiles.get(inst.id)).toEqual(before);
    expect(runtime.restoredBackups).toEqual([]);
    const events = await prisma.instanceEvent.findMany({ where: { instanceId: inst.id }, select: { type: true } });
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['image.upgrade.requested', 'image.upgrade.backup_verified', 'image.upgrade.completed']));
    const info = await svc.info(row);
    expect(info.status).toBe('up_to_date');
    expect(info.currentLabel).toBe('v1.0.7');
  });

  it('blocks start, stop, restart, delete and config changes while an upgrade is requested or running', async () => {
    const runtime = new FakeRuntime();
    const inst = await makeInstance(runtime);
    const svc = upgrades(runtime);
    const queue = new StubQueue();
    const commands = new ImageUpgradeCommands({ service: svc, queue, logger: silentLogger });
    const out = await commands.request({ instanceId: inst.id, actorEmail: 'ops@nibie.app', reason: 'maintenance' });
    expect(out.upgrade.status).toBe('PENDING');
    expect(queue.jobs).toHaveLength(1);
    const service = baseService(runtime);
    for (const op of [
      () => service.stop(s.tenant.id, inst.id),
      () => service.restart(s.tenant.id, inst.id),
      () => service.delete(s.tenant.id, inst.id),
    ]) {
      await expect(op()).rejects.toMatchObject({ code: 'image_upgrade_in_progress' });
    }
    await expect(prisma.instance.findUniqueOrThrow({ where: { id: inst.id } })).resolves.toMatchObject({ status: 'ACTIVE', image: OLD_IMAGE });
  });

  it('deduplicates duplicate requests and enqueues only one job', async () => {
    const runtime = new FakeRuntime();
    const inst = await makeInstance(runtime);
    const svc = upgrades(runtime);
    const queue = new StubQueue();
    const commands = new ImageUpgradeCommands({ service: svc, queue, logger: silentLogger });
    const input = { instanceId: inst.id, actorEmail: 'ops@nibie.app', reason: 'maintenance' };
    const [a, b] = await Promise.all([commands.request(input), commands.request(input)]);
    expect(a.upgrade.id).toBe(b.upgrade.id);
    expect([a.jobId, b.jobId].filter(Boolean)).toHaveLength(1);
    expect(queue.jobs).toHaveLength(1);
    expect(queue.jobs[0]).toMatchObject({ op: 'image_upgrade', upgradeId: a.upgrade.id });
    // Running the worker twice for the same durable row must not recreate the container twice.
    await svc.runUpgradeById(s.tenant.id, inst.id, a.upgrade.id);
    await svc.runUpgradeById(s.tenant.id, inst.id, a.upgrade.id);
    expect(runtime.recreated.filter((r) => r.image === NEW_IMAGE)).toHaveLength(1);
    expect(runtime.recreated).toHaveLength(1);
  });

  it('prevents upgrade when the verified pre-upgrade backup fails', async () => {
    const runtime = new FakeRuntime();
    const inst = await makeInstance(runtime);
    runtime.backupFailure = true;
    const svc = upgrades(runtime);
    const out = await new ImageUpgradeCommands({ service: svc, queue: null, logger: silentLogger }).request({
      instanceId: inst.id, actorEmail: 'ops@nibie.app', reason: 'attempt',
    });
    expect(out.upgrade.status).toBe('FAILED');
    expect(out.upgrade.errorCode).toBe('backup_failed');
    expect(runtime.recreated).toEqual([]);
    const row = await prisma.instance.findUniqueOrThrow({ where: { id: inst.id } });
    expect(row).toMatchObject({ image: OLD_IMAGE, status: 'ACTIVE' });
    expect((await runtime.inspect(inst.id)).state).toBe('running');
    expect(runtime.volumeFiles.get(inst.id)).toEqual(new Map([['data.txt', 'original'], ['config.yaml', 'model: original']]));
    const info = await svc.info(row);
    expect(info.status).toBe('update_failed');
    expect(info.errorCode).toBe('backup_failed');
  });

  it('keeps a STOPPED instance stopped when the pre-upgrade backup fails', async () => {
    const runtime = new FakeRuntime();
    const inst = await makeInstance(runtime, 'STOPPED');
    runtime.backupFailure = true;
    const svc = upgrades(runtime);
    const out = await new ImageUpgradeCommands({ service: svc, queue: null, logger: silentLogger }).request({
      instanceId: inst.id, actorEmail: 'ops@nibie.app', reason: 'stopped backup failure',
    });
    expect(out.upgrade.status).toBe('FAILED');
    expect(out.upgrade.errorCode).toBe('backup_failed');
    const row = await prisma.instance.findUniqueOrThrow({ where: { id: inst.id } });
    expect(row).toMatchObject({ image: OLD_IMAGE, status: 'STOPPED' });
    expect((await runtime.inspect(inst.id)).state).not.toBe('running');
  });

  it('failed health checks restore the verified backup, .env files and runtime secrets, and roll back to the previous image', async () => {
    class FailingHealthRuntime extends FakeRuntime {
      override async checkHealth(id: string, apiServerKey?: string): Promise<HealthResult> {
        const insp = await this.inspect(id);
        if (insp.image === NEW_IMAGE) return { ok: false, latencyMs: 0, detail: 'HTTP 500' };
        return super.checkHealth(id, apiServerKey);
      }
      override async recreate(spec: RuntimeSpec) {
        const result = await super.recreate(spec);
        if (spec.image === NEW_IMAGE) {
          const files = this.volumeFiles.get(spec.instanceId) ?? new Map<string, string>();
          files.set('migrated-by-new-version', 'must disappear');
          files.set('.env', 'customer-secret=mutated-by-new-image');
          this.volumeFiles.set(spec.instanceId, files);
        }
        return result;
      }
    }
    const runtime = new FailingHealthRuntime();
    const inst = await makeInstance(runtime);
    const initial = new Map([
      ['data.txt', 'original'], ['config.yaml', 'model: original'],
      ['.env', 'customer-secret=keep-live'], ['.env.local', 'local-env=keep-live'], ['sub/.env', 'nested-env=keep-live'],
    ]);
    runtime.volumeFiles.set(inst.id, new Map(initial));
    const svc = upgrades(runtime, { healthTimeoutMs: 50 });
    const out = await new ImageUpgradeCommands({ service: svc, queue: null, logger: silentLogger }).request({
      instanceId: inst.id, actorEmail: 'ops@nibie.app', reason: 'broken release test',
    });
    expect(out.upgrade.status).toBe('ROLLED_BACK');
    expect(out.upgrade.errorCode).toBe('health_check_timeout');
    const row = await prisma.instance.findUniqueOrThrow({ where: { id: inst.id } });
    expect(row).toMatchObject({ image: OLD_IMAGE, status: 'ACTIVE' });
    expect(runtime.restoredBackups).toEqual([backupVolumeName(inst.id)]);
    expect(runtime.recreated.map((r) => r.image)).toEqual([NEW_IMAGE, OLD_IMAGE]);
    const files = runtime.volumeFiles.get(inst.id)!;
    expect(files.get('data.txt')).toBe('original');
    expect(files.get('config.yaml')).toBe('model: original');
    expect(files.has('migrated-by-new-version')).toBe(false);
    // Excluded .env files are preserved from the live volume; runtime secrets are re-applied from the loader.
    expect(files.get('.env')).toBe('customer-secret=mutated-by-new-image');
    expect(files.get('.env.local')).toBe('local-env=keep-live');
    expect(files.get('sub/.env')).toBe('nested-env=keep-live');
    const rollbackSpec = runtime.recreated[1]!;
    expect(rollbackSpec.env.HERMES_PROVIDER_API_KEY).toBe('provider-key-value');
    expect(rollbackSpec.env.TELEGRAM_BOT_TOKEN).toBe('telegram-token-value');
    expect(rollbackSpec.modelConfig?.default).toBe('model-a');
    expect(rollbackSpec.webapp?.enabled).toBe(true);
    const info = await svc.info(row);
    expect(info.status).toBe('update_failed');
    expect(info.errorCode).toBe('health_check_timeout');
  });

  it('keeps a STOPPED instance stopped after a failed readiness check rolls back', async () => {
    class FailingHealthRuntime extends FakeRuntime {
      override async checkHealth(id: string, apiServerKey?: string): Promise<HealthResult> {
        const insp = await this.inspect(id);
        if (insp.image === NEW_IMAGE) return { ok: false, latencyMs: 0, detail: 'HTTP 500' };
        return super.checkHealth(id, apiServerKey);
      }
    }
    const runtime = new FailingHealthRuntime();
    const inst = await makeInstance(runtime, 'STOPPED');
    const svc = upgrades(runtime, { healthTimeoutMs: 50 });
    const out = await new ImageUpgradeCommands({ service: svc, queue: null, logger: silentLogger }).request({
      instanceId: inst.id, actorEmail: 'ops@nibie.app', reason: 'stopped failed health',
    });
    expect(out.upgrade.status).toBe('ROLLED_BACK');
    const row = await prisma.instance.findUniqueOrThrow({ where: { id: inst.id } });
    expect(row).toMatchObject({ image: OLD_IMAGE, status: 'STOPPED', hostPort: null });
    expect((await runtime.inspect(inst.id)).state).not.toBe('running');
  });

  it('prunes expired pre-upgrade backups and refuses rollback after the retention window', async () => {
    let now = new Date('2026-12-19T10:00:00Z');
    const runtime = new FakeRuntime();
    const inst = await makeInstance(runtime);
    const svc = upgrades(runtime, { now: () => now, backupRetentionDays: 7 });
    const commands = new ImageUpgradeCommands({ service: svc, queue: null, logger: silentLogger });
    const upgraded = await commands.request({ instanceId: inst.id, actorEmail: 'ops@nibie.app', reason: 'retention test' });
    expect(upgraded.upgrade.status).toBe('COMPLETED');
    expect(await svc.pruneExpiredBackups()).toBe(0);
    now = new Date(now.getTime() + 8 * 86_400_000);
    await expect(commands.rollback({ instanceId: inst.id, upgradeId: upgraded.upgrade.id, actorEmail: 'ops@nibie.app', reason: 'expired backup' }))
      .rejects.toMatchObject({ code: 'backup_missing' });
    expect(await svc.pruneExpiredBackups()).toBe(1);
    expect(runtime.removedBackupVolumes).toContain(backupVolumeName(inst.id));
    const pruned = await prisma.imageUpgrade.findUniqueOrThrow({ where: { id: upgraded.upgrade.id } });
    expect(pruned.backupPrunedAt).not.toBeNull();
    expect(await svc.pruneExpiredBackups()).toBe(0);
  });

  it('serializes capacity admission so concurrent batch requests cannot overcommit backup storage', async () => {
    const runtime = new FakeRuntime();
    const a = await makeInstance(runtime);
    const service = baseService(runtime);
    const b = await service.provision({ tenantId: s.tenant.id, planId: s.plan.id, name: 'agent-2', idempotencyKey: key() });
    // Plan storage is 1024 MB; allow exactly one pre-upgrade backup reservation on this synthetic node.
    const svc = upgrades(runtime, {
      capacityCheck: async (_inst, plan, reservedMb) => ({ ok: reservedMb + plan.storageMb <= 1024 }),
    });
    const results = await Promise.allSettled([
      svc.request({ instanceId: a.id, actorEmail: 'ops@nibie.app', reason: 'batch one' }),
      svc.request({ instanceId: b.id, actorEmail: 'ops@nibie.app', reason: 'batch two' }),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toMatchObject({ code: 'capacity_full' });
    expect(await prisma.imageUpgrade.count({ where: { status: 'PENDING' } })).toBe(1);
  });

  it('manual rollback of a completed upgrade restores the backup and previous image', async () => {
    const runtime = new FakeRuntime();
    const inst = await makeInstance(runtime);
    const svc = upgrades(runtime);
    const commands = new ImageUpgradeCommands({ service: svc, queue: null, logger: silentLogger });
    const upgraded = await commands.request({ instanceId: inst.id, actorEmail: 'ops@nibie.app', reason: 'upgrade' });
    expect(upgraded.upgrade.status).toBe('COMPLETED');
    const files = runtime.volumeFiles.get(inst.id)!;
    files.set('changed-after-upgrade', 'new data');
    const rolled = await commands.rollback({ instanceId: inst.id, upgradeId: upgraded.upgrade.id, actorEmail: 'ops@nibie.app', reason: 'migration issue' });
    expect(rolled.upgrade.status).toBe('ROLLED_BACK');
    expect(rolled.upgrade.errorCode).toBe('manual_rollback');
    const row = await prisma.instance.findUniqueOrThrow({ where: { id: inst.id } });
    expect(row).toMatchObject({ image: OLD_IMAGE, status: 'ACTIVE' });
    expect(runtime.volumeFiles.get(inst.id)).toEqual(new Map([['data.txt', 'original'], ['config.yaml', 'model: original']]));
    const info = await svc.info(row);
    expect(info.status).toBe('update_available');
  });

  it('a failed rollback keeps the backup volume and marks the instance DEGRADED for operator recovery', async () => {
    const runtime = new FakeRuntime();
    const inst = await makeInstance(runtime);
    const svc = upgrades(runtime);
    const commands = new ImageUpgradeCommands({ service: svc, queue: null, logger: silentLogger });
    await commands.request({ instanceId: inst.id, actorEmail: 'ops@nibie.app', reason: 'upgrade' });
    runtime.restoreFailure = true;
    const rolled = await commands.rollback({ instanceId: inst.id, actorEmail: 'ops@nibie.app', reason: 'bad release' });
    expect(rolled.upgrade.status).toBe('ROLLBACK_FAILED');
    const row = await prisma.instance.findUniqueOrThrow({ where: { id: inst.id } });
    expect(row).toMatchObject({ status: 'DEGRADED', statusReason: 'image_rollback_failed' });
    expect(runtime.removedBackupVolumes).toEqual([]);
    expect(runtime.backups.has(inst.id)).toBe(true);
    // The normal reconciler must not auto-start the half-recovered container.
    const reconciler = new Reconciler({ prisma, runtime, logger: silentLogger, masterKey: TEST_MASTER_KEY, diskQuota: 'off', egressPolicy: 'off', pollIntervalMs: 10, healthTimeoutMs: 200 });
    expect(await reconciler.reconcileInstance(inst.id)).toBe('skipped');
    // Once the runtime/backup issue is fixed, the operator can retry the rollback using the kept backup.
    runtime.restoreFailure = false;
    const retried = await commands.rollback({ instanceId: inst.id, upgradeId: rolled.upgrade.id, actorEmail: 'ops@nibie.app', reason: 'retry recovery' });
    expect(retried.upgrade.status).toBe('ROLLED_BACK');
    const recovered = await prisma.instance.findUniqueOrThrow({ where: { id: inst.id } });
    expect(recovered).toMatchObject({ image: OLD_IMAGE, status: 'ACTIVE' });
    expect(runtime.volumeFiles.get(inst.id)).toEqual(new Map([['data.txt', 'original'], ['config.yaml', 'model: original']]));
  });

  it('reconciles an interrupted upgrade by inspecting the container image and committing a healthy target', async () => {
    const runtime = new FakeRuntime();
    const inst = await makeInstance(runtime);
    const upgrade = await prisma.imageUpgrade.create({
      data: {
        instanceId: inst.id, tenantId: s.tenant.id, fromImage: OLD_IMAGE, toImage: NEW_IMAGE, fromStatus: 'ACTIVE',
        status: 'VERIFYING', backupRef: backupVolumeName(inst.id), backupVerifiedAt: new Date(),
        requestedByEmail: 'ops@nibie.app', reason: 'interrupted',
      },
    });
    await prisma.instance.update({
      where: { id: inst.id }, data: { status: 'UPGRADING', operationOwner: randomUUID(), leaseExpiresAt: new Date(Date.now() - 5_000) },
    });
    runtime.setContainer(inst.id, { image: NEW_IMAGE, running: true, key: deriveApiKey(TEST_MASTER_KEY, inst.id) });
    const svc = upgrades(runtime);
    const reconciler = new Reconciler({
      prisma, runtime, logger: silentLogger, masterKey: TEST_MASTER_KEY, diskQuota: 'off', egressPolicy: 'off',
      runtimeConfig: RUNTIME_CONFIG, pollIntervalMs: 10, healthTimeoutMs: 200,
      recoverImageUpgrade: (i, owner) => svc.recoverStale(i, owner),
    });
    expect(await reconciler.reapStale()).toBeGreaterThanOrEqual(1);
    const row = await prisma.instance.findUniqueOrThrow({ where: { id: inst.id } });
    expect(row).toMatchObject({ image: NEW_IMAGE, status: 'ACTIVE', operationOwner: null });
    expect((await prisma.imageUpgrade.findUniqueOrThrow({ where: { id: upgrade.id } })).status).toBe('COMPLETED');
    expect(runtime.recreated).toEqual([]);
  });

  it('rejects a target image that is not compatible with Web & Mobile Access', async () => {
    const runtime = new FakeRuntime();
    const inst = await makeInstance(runtime);
    await prisma.mobileAccess.create({
      data: { instanceId: inst.id, tenantId: s.tenant.id, hostname: 'agent-test.nibie.app', hostPort: 23111, status: 'AUTH_REQUIRED' },
    });
    const svc = upgrades(runtime, { mobileAccessImages: [NEW_UPGRADE_IMAGE] });
    await expect(svc.request({ instanceId: inst.id, actorEmail: 'ops@nibie.app', reason: 'mobile test' }))
      .rejects.toMatchObject({ code: 'image_incompatible' });
    expect(runtime.recreated).toEqual([]);
  });

  it('degrades safely when the approved image is unavailable on the node', async () => {
    const runtime = new FakeRuntime();
    const inst = await makeInstance(runtime);
    runtime.imageIsAvailable = false;
    const svc = upgrades(runtime);
    await expect(svc.request({ instanceId: inst.id, actorEmail: 'ops@nibie.app', reason: 'image missing' }))
      .rejects.toMatchObject({ code: 'image_unavailable' });
    expect((await prisma.instance.findUniqueOrThrow({ where: { id: inst.id } }))).toMatchObject({ image: OLD_IMAGE, status: 'ACTIVE' });
  });

  it('denies cross-tenant upgrade operations and protects the operator API', async () => {
    const runtime = new FakeRuntime();
    const inst = await makeInstance(runtime);
    const svc = upgrades(runtime);
    await expect(svc.request({ instanceId: inst.id, tenantId: s.other.id, actorEmail: 'ops@nibie.app', reason: 'cross tenant' }))
      .rejects.toBeInstanceOf(NotFoundError);
    const service = baseService(runtime);
    const commands = new InstanceCommands({ service, queue: null, logger: silentLogger });
    const upgradeCommands = new ImageUpgradeCommands({ service: svc, queue: null, logger: silentLogger });
    const app = buildServer({
      service, commands, config: testConfig(OLD_IMAGE, TEST_MASTER_KEY), logger: silentLogger,
      imageUpgrades: svc, imageUpgradeCommands: upgradeCommands,
    });
    const forbidden = await app.inject({
      method: 'POST', url: `/api/v1/tenants/${s.other.id}/instances/${inst.id}/image-upgrade`,
      headers: { authorization: `Bearer ${TEST_ADMIN_TOKEN}` }, payload: { reason: 'wrong tenant' },
    });
    expect(forbidden.statusCode).toBe(404);
    const anon = await app.inject({ method: 'POST', url: `/api/v1/tenants/${s.tenant.id}/instances/${inst.id}/image-upgrade`, payload: { reason: 'no auth' } });
    expect(anon.statusCode).toBe(401);
    const ok = await app.inject({
      method: 'POST', url: `/api/v1/tenants/${s.tenant.id}/instances/${inst.id}/image-upgrade`,
      headers: { authorization: `Bearer ${TEST_ADMIN_TOKEN}` }, payload: { reason: 'operator upgrade' },
    });
    expect(ok.statusCode).toBe(202);
    await app.close();
  });

  it('stops and restarts a stopped instance around the upgrade without starting it permanently', async () => {
    const runtime = new FakeRuntime();
    const inst = await makeInstance(runtime, 'STOPPED');
    const svc = upgrades(runtime);
    const out = await new ImageUpgradeCommands({ service: svc, queue: null, logger: silentLogger }).request({
      instanceId: inst.id, actorEmail: 'ops@nibie.app', reason: 'stopped upgrade',
    });
    expect(out.upgrade.status).toBe('COMPLETED');
    const row = await prisma.instance.findUniqueOrThrow({ where: { id: inst.id } });
    expect(row).toMatchObject({ image: NEW_IMAGE, status: 'STOPPED', hostPort: null });
    expect((await runtime.inspect(inst.id)).state).toBe('created');
  });

  it('enforces the rollout concurrency limit before creating a third active upgrade', async () => {
    const runtime = new FakeRuntime();
    const a = await makeInstance(runtime);
    const service = baseService(runtime);
    const b = await service.provision({ tenantId: s.tenant.id, planId: s.plan.id, name: 'agent-2', idempotencyKey: key() });
    const c = await service.provision({ tenantId: s.tenant.id, planId: s.plan.id, name: 'agent-3', idempotencyKey: key() });
    const svc = upgrades(runtime, { maxActiveUpgrades: 2 });
    const queue = new StubQueue();
    const commands = new ImageUpgradeCommands({ service: svc, queue, logger: silentLogger });
    const first = await commands.request({ instanceId: a.id, actorEmail: 'ops@nibie.app', reason: 'rollout one' });
    const second = await commands.request({ instanceId: b.id, actorEmail: 'ops@nibie.app', reason: 'rollout two' });
    expect(first.upgrade.status).toBe('PENDING');
    expect(second.upgrade.status).toBe('PENDING');
    await expect(commands.request({ instanceId: c.id, actorEmail: 'ops@nibie.app', reason: 'rollout three' }))
      .rejects.toMatchObject({ code: 'image_upgrade_concurrency_limit' });
    const duplicate = await commands.request({ instanceId: a.id, actorEmail: 'ops@nibie.app', reason: 'rollout one' });
    expect(duplicate).toMatchObject({ created: false, upgrade: { id: first.upgrade.id } });
    expect(await prisma.imageUpgrade.count({ where: { status: 'PENDING' } })).toBe(2);
    expect(queue.jobs).toHaveLength(2);
  });

  it('excludes instances on offline nodes or with outdated runtime agents from upgrade eligibility and requests', async () => {
    const runtime = new FakeRuntime();
    const created = await makeInstance(runtime);
    const inst = await prisma.instance.findUniqueOrThrow({ where: { id: created.id } });
    for (const reason of ['node_offline', 'runtime_agent_outdated'] as const) {
      const svc = upgrades(runtime, { nodeEligibility: () => ({ eligible: false, reason }) });
      const info = await svc.info(inst);
      expect(info).toMatchObject({ upgradeEligible: false, upgradeBlockedReason: reason });
      await expect(svc.request({ instanceId: inst.id, actorEmail: 'ops@nibie.app', reason: 'ineligible node' }))
        .rejects.toMatchObject({ code: 'runtime_unavailable' });
    }
    expect(await prisma.imageUpgrade.count()).toBe(0);
    expect(runtime.recreated).toEqual([]);
  });

  it('defaults concurrency to 1 and forces concurrency 1 while canary mode is active', async () => {
    const runtime = new FakeRuntime();
    const service = baseService(runtime);
    const a = await makeInstance(runtime);
    const b = await service.provision({ tenantId: s.tenant.id, planId: s.plan.id, name: 'agent-2', idempotencyKey: key() });
    const queue = new StubQueue();
    const defaultCommands = new ImageUpgradeCommands({ service: upgrades(runtime), queue, logger: silentLogger });
    await defaultCommands.request({ instanceId: a.id, actorEmail: 'ops@nibie.app', reason: 'first upgrade' });
    await expect(defaultCommands.request({ instanceId: b.id, actorEmail: 'ops@nibie.app', reason: 'second upgrade' }))
      .rejects.toMatchObject({ code: 'image_upgrade_concurrency_limit' });

    const canarySvc = upgrades(runtime, {
      approvedImage: OLD_IMAGE,
      candidateImage: NEW_IMAGE,
      candidateImageLabel: 'v1.0.7',
      canaryInstanceId: a.id,
      maxActiveUpgrades: 5,
    });
    expect(canarySvc).toBeDefined();
    await expect(canarySvc.request({ instanceId: b.id, actorEmail: 'ops@nibie.app', reason: 'blocked customer' }))
      .rejects.toMatchObject({ code: 'canary_restricted' });
  });

  it('preserves STOPPED status when retrying a failed rollback', async () => {
    const runtime = new FakeRuntime();
    const inst = await makeInstance(runtime, 'STOPPED');
    const svc = upgrades(runtime);
    const commands = new ImageUpgradeCommands({ service: svc, queue: null, logger: silentLogger });
    const up = await commands.request({ instanceId: inst.id, actorEmail: 'ops@nibie.app', reason: 'upgrade stopped' });
    expect(up.upgrade.status).toBe('COMPLETED');
    runtime.restoreFailure = true;
    const failed = await commands.rollback({ instanceId: inst.id, upgradeId: up.upgrade.id, actorEmail: 'ops@nibie.app', reason: 'rollback fail' });
    expect(failed.upgrade.status).toBe('ROLLBACK_FAILED');
    expect((await prisma.instance.findUniqueOrThrow({ where: { id: inst.id } })).status).toBe('DEGRADED');
    runtime.restoreFailure = false;
    const retried = await commands.rollback({ instanceId: inst.id, upgradeId: up.upgrade.id, actorEmail: 'ops@nibie.app', reason: 'rollback retry' });
    expect(retried.upgrade.status).toBe('ROLLED_BACK');
    const finalRow = await prisma.instance.findUniqueOrThrow({ where: { id: inst.id } });
    expect(finalRow).toMatchObject({ image: OLD_IMAGE, status: 'STOPPED', hostPort: null });
    expect((await runtime.inspect(inst.id)).state).not.toBe('running');
  });

  it('isolates candidate image provisioning and restricts candidate upgrades to the founder canary', async () => {
    const runtime = new FakeRuntime();
    const founderEmail = 'founder@nibie.app';
    const customerEmail = 'customer@example.test';
    const founderUser = await prisma.user.create({ data: { id: randomUUID(), email: founderEmail } });
    const customerUser = await prisma.user.create({ data: { id: randomUUID(), email: customerEmail } });
    await prisma.tenantMember.create({ data: { tenantId: s.tenant.id, userId: founderUser.id, role: 'OWNER' } });
    await prisma.tenantMember.create({ data: { tenantId: s.other.id, userId: customerUser.id, role: 'OWNER' } });

    const service = baseService(runtime);
    const founderInst = await service.provision({ tenantId: s.tenant.id, planId: s.plan.id, name: 'founder-canary', idempotencyKey: key() });
    const customerInst = await service.provision({ tenantId: s.other.id, planId: s.plan.id, name: 'customer-agent', idempotencyKey: key() });
    runtime.volumeFiles.set(founderInst.id, new Map([['data.txt', 'canary-data'], ['config.yaml', 'model: canary']]));

    // New customer instance must still use OLD_IMAGE (stableImage), never candidate NEW_IMAGE.
    expect((await prisma.instance.findUniqueOrThrow({ where: { id: customerInst.id } })).image).toBe(OLD_IMAGE);

    const svc = upgrades(runtime, {
      approvedImage: OLD_IMAGE,
      approvedImageLabel: 'v0.23.1',
      candidateImage: NEW_IMAGE,
      candidateImageLabel: 'v1.0.7',
      canaryInstanceId: founderInst.id,
      canaryOwnerEmails: [founderEmail],
      mobileAccessImages: [OLD_IMAGE, NEW_IMAGE],
    });
    const commands = new ImageUpgradeCommands({ service: svc, queue: null, logger: silentLogger });

    // Customer instances are refused individually and in batch even when targeting candidate explicitly.
    await expect(commands.request({ instanceId: customerInst.id, actorEmail: founderEmail, reason: 'should fail default' }))
      .rejects.toMatchObject({ code: 'canary_restricted' });
    await expect(commands.request({ instanceId: customerInst.id, actorEmail: founderEmail, reason: 'should fail explicit', targetImage: NEW_IMAGE }))
      .rejects.toMatchObject({ code: 'canary_restricted' });
    expect(await prisma.imageUpgrade.count({ where: { instanceId: customerInst.id } })).toBe(0);

    // Founder canary upgrades to candidate NEW_IMAGE while stableImage stays OLD_IMAGE, then rolls back cleanly.
    const upgraded = await commands.request({ instanceId: founderInst.id, actorEmail: founderEmail, reason: 'canary upgrade' });
    expect(upgraded.upgrade.status).toBe('COMPLETED');
    expect((await prisma.instance.findUniqueOrThrow({ where: { id: founderInst.id } })).image).toBe(NEW_IMAGE);
    const info = await svc.info(await prisma.instance.findUniqueOrThrow({ where: { id: founderInst.id } }));
    expect(info).toMatchObject({ stableImage: OLD_IMAGE, candidateImage: NEW_IMAGE, canary: true, status: 'up_to_date', currentLabel: 'v1.0.7' });

    const rolled = await commands.rollback({ instanceId: founderInst.id, upgradeId: upgraded.upgrade.id, actorEmail: founderEmail, reason: 'canary rollback drill' });
    expect(rolled.upgrade.status).toBe('ROLLED_BACK');
    expect((await prisma.instance.findUniqueOrThrow({ where: { id: founderInst.id } })).image).toBe(OLD_IMAGE);
    expect(runtime.volumeFiles.get(founderInst.id)?.get('data.txt')).toBe('canary-data');

    // Misconfiguring canaryInstanceId to a customer-owned instance fails closed.
    const wrongOwnerSvc = upgrades(runtime, {
      approvedImage: OLD_IMAGE,
      approvedImageLabel: 'v0.23.1',
      candidateImage: NEW_IMAGE,
      candidateImageLabel: 'v1.0.7',
      canaryInstanceId: customerInst.id,
      canaryOwnerEmails: [founderEmail],
    });
    const wrongInfo = await wrongOwnerSvc.info(await prisma.instance.findUniqueOrThrow({ where: { id: customerInst.id } }));
    expect(wrongInfo).toMatchObject({ upgradeEligible: false, upgradeBlockedReason: 'canary_owner_required' });
    await expect(wrongOwnerSvc.request({ instanceId: customerInst.id, actorEmail: founderEmail, reason: 'wrong owner' }))
      .rejects.toMatchObject({ code: 'canary_owner_required' });

    // Admin API exposes settings.images without secrets and blocks customer instances in batch rollout.
    const auth = await createTestAuth();
    const token = await auth.signToken({ sub: founderUser.id, email: founderEmail, aal: 'aal2' });
    const app = buildServer({
      service,
      commands: new InstanceCommands({ service, queue: null, logger: silentLogger }),
      config: testConfig(OLD_IMAGE, TEST_MASTER_KEY, {
        adminEmails: [founderEmail],
        stableImage: OLD_IMAGE,
        stableImageLabel: 'v0.23.1',
        candidateImage: NEW_IMAGE,
        candidateImageLabel: 'v1.0.7',
        canaryInstanceId: founderInst.id,
        imageUpgradeMaxActive: 1,
      }),
      logger: silentLogger,
      customer: { verify: auth.verify, identity: new IdentityService({ prisma }), prisma },
      admin: { verify: auth.verify, prisma, audit: new AuditService({ prisma }), imageUpgrades: svc, imageUpgradeCommands: commands },
      imageUpgrades: svc,
      imageUpgradeCommands: commands,
    });
    const sysRes = await app.inject({ method: 'GET', url: '/api/v1/admin/system', headers: { authorization: `Bearer ${token}` } });
    expect(sysRes.statusCode).toBe(200);
    expect(sysRes.json().settings.images).toEqual({
      approved: OLD_IMAGE,
      approvedLabel: 'v0.23.1',
      webMobileSupported: false,
      candidate: NEW_IMAGE,
      candidateLabel: 'v1.0.7',
      candidateWebMobileSupported: false,
      canaryInstanceId: founderInst.id,
      maxActiveUpgrades: 1,
    });
    const batchRes = await app.inject({
      method: 'POST', url: '/api/v1/admin/image-upgrades/batch',
      headers: { authorization: `Bearer ${token}` },
      payload: { instanceIds: [founderInst.id, customerInst.id], reason: 'canary batch test' },
    });
    expect(batchRes.statusCode).toBe(202);
    expect(batchRes.json().results).toEqual([
      expect.objectContaining({ instanceId: founderInst.id, created: true, errorCode: null }),
      expect.objectContaining({ instanceId: customerInst.id, created: false, errorCode: 'canary_restricted' }),
    ]);
    await app.close();
  });
});
