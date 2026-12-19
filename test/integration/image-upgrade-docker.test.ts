import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DockerRuntimeManager } from '../../src/modules/runtime/docker-runtime-manager.js';
import { backupVolumeName, containerName, volumeName } from '../../src/modules/runtime/hardening.js';
import { buildTar, collectCapped, readFirstFile } from '../../src/modules/runtime/tar.js';
import type { RuntimeSpec } from '../../src/modules/runtime/types.js';
import { cleanupDocker, docker, realRuntime, silentLogger } from '../helpers/service-env.js';
import { ensureStubImage } from '../helpers/stub-image.js';

let image: string;

async function writeMarker(instanceId: string, content: string) {
  const container = docker.getContainer(containerName(instanceId));
  await container.putArchive(buildTar('marker.txt', content, { uid: 10000, gid: 10000, mode: 0o644 }), { path: '/opt/data' });
}

async function readMarker(instanceId: string): Promise<string | null> {
  const container = docker.getContainer(containerName(instanceId));
  const stream = await container.getArchive({ path: '/opt/data/marker.txt' });
  return readFirstFile(await collectCapped(stream as AsyncIterable<Buffer>, 64 * 1024));
}

describe('real Docker upgrade backup and restore', () => {
  beforeAll(async () => { image = await ensureStubImage(); });
  afterAll(async () => {
    await cleanupDocker();
    const backupVolumes = await docker.listVolumes({ filters: { name: ['hermes-upgrade-backup-'] } });
    for (const v of backupVolumes.Volumes ?? []) await docker.getVolume(v.Name).remove().catch(() => undefined);
  });

  it('archives, verifies, and restores the tenant volume without touching the persistent volume', async () => {
    const runtime: DockerRuntimeManager = realRuntime();
    const instanceId = randomUUID();
    const tenantId = randomUUID();
    const spec: RuntimeSpec = {
      instanceId, tenantId, image, limits: { cpuMillis: 250, memoryMb: 128, pids: 64, storageMb: 1024 },
      diskQuota: 'off', egressPolicy: 'off', env: { HERMES_INSTANCE_ID: instanceId },
    };
    await runtime.ensure(spec);
    await writeMarker(instanceId, 'before-upgrade');
    // Customer-written .env files are excluded from backup archives but must survive rollback restore.
    const container = docker.getContainer(containerName(instanceId));
    const put = (name: string, content: string) => container.putArchive(buildTar(name, content, { uid: 10000, gid: 10000, mode: 0o644 }), { path: '/opt/data' });
    await put('.env', 'customer=keep');
    expect(await readMarker(instanceId)).toBe('before-upgrade');

    const backup = await runtime.backupVolume({
      instanceId, tenantId, backupId: randomUUID(), image, storageMb: 1024, diskQuota: 'off',
    });
    expect(backup.ref).toBe(backupVolumeName(instanceId));
    expect(backup.fileCount).toBeGreaterThanOrEqual(1);
    expect(await runtime.imageAvailable(instanceId, image)).toBe(true);
    expect(await runtime.imageAvailable(instanceId, `missing-image@sha256:${'f'.repeat(64)}`)).toBe(false);
    const inspected = await runtime.inspect(instanceId);
    expect(inspected.image).toBe(image);

    await writeMarker(instanceId, 'mutated-after-upgrade');
    await put('.env', 'customer=mutated-live');
    expect(await readMarker(instanceId)).toBe('mutated-after-upgrade');
    await runtime.restoreVolume({ instanceId, tenantId, backupRef: backup.ref, image });
    expect(await readMarker(instanceId)).toBe('before-upgrade');
    const envStream = await container.getArchive({ path: '/opt/data/.env' });
    expect(readFirstFile(await collectCapped(envStream as AsyncIterable<Buffer>, 64 * 1024))).toBe('customer=mutated-live');

    // The persistent tenant volume is the same Docker volume and is never removed by upgrade operations.
    const tenantVolume = await docker.getVolume(volumeName(instanceId)).inspect();
    expect(tenantVolume.Name).toBe(volumeName(instanceId));
    expect((await runtime.inspect(instanceId)).volumePresent).toBe(true);

    await runtime.remove(instanceId, { deleteVolume: true });
    await runtime.removeBackupVolume(instanceId);
    const volumes = await docker.listVolumes({ filters: { name: [backupVolumeName(instanceId)] } });
    expect(volumes.Volumes ?? []).toHaveLength(0);
  });
});
