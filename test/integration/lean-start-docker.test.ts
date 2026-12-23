import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { containerName } from '../../src/modules/runtime/hardening.js';
import { buildTar, collectCapped, readFirstFile } from '../../src/modules/runtime/tar.js';
import type { RuntimeSpec } from '../../src/modules/runtime/types.js';
import { cleanupDocker, docker, realRuntime } from '../helpers/service-env.js';
import { ensureStubImage } from '../helpers/stub-image.js';

let image: string;

const put = (id: string, name: string, content: string) => docker.getContainer(containerName(id))
  .putArchive(buildTar(name, content, { uid: 10000, gid: 10000, mode: 0o644 }), { path: '/opt/data' });

async function readConfig(id: string): Promise<string> {
  const stream = await docker.getContainer(containerName(id)).getArchive({ path: '/opt/data/config.yaml' });
  return readFirstFile(await collectCapped(stream as AsyncIterable<Buffer>, 64 * 1024))!;
}

describe('lean start on a real container', () => {
  beforeAll(async () => { image = await ensureStubImage(); });
  afterAll(cleanupDocker);

  const newSpec = (): RuntimeSpec => {
    const instanceId = randomUUID();
    return {
      instanceId, tenantId: randomUUID(), image, limits: { cpuMillis: 250, memoryMb: 128, pids: 64, storageMb: 1024 },
      diskQuota: 'off', egressPolicy: 'off', env: { HERMES_INSTANCE_ID: instanceId },
    };
  };

  it('is written when an existing volume moves to a listed image, keeps configured platforms, and is not repeated', async () => {
    const runtime = realRuntime();
    const spec = newSpec();
    await runtime.ensure(spec);
    await put(spec.instanceId, 'config.yaml', '# mine\nterminal:\n  backend: local\n');
    await put(spec.instanceId, '.env', 'DISCORD_BOT_TOKEN=test-value\nSLACK_BOT_TOKEN=\n');

    await runtime.recreate({ ...spec, leanStart: true });
    const written = await readConfig(spec.instanceId);
    expect(written).toContain('# mine');
    expect(written).not.toContain('test-value');
    const doc = parse(written);
    expect(doc.terminal).toEqual({ backend: 'local' });
    expect(doc.plugins.disabled).toContain('platforms/slack');
    expect(doc.plugins.disabled).not.toContain('platforms/discord');
    const env = (await docker.getContainer(containerName(spec.instanceId)).inspect()).Config.Env;
    expect(env).toContain('HERMES_STARTUP_WARMUP_TIMEOUT=0');

    await put(spec.instanceId, 'config.yaml', written.replace(/^.*platforms\/slack\n/m, ''));
    await runtime.recreate({ ...spec, leanStart: true });
    expect(parse(await readConfig(spec.instanceId)).plugins.disabled).not.toContain('platforms/slack');
  });

  it('does not block the container when config.yaml cannot be parsed', async () => {
    const runtime = realRuntime();
    const spec = newSpec();
    await runtime.ensure(spec);
    const broken = 'plugins: [unclosed\n  : :';
    await put(spec.instanceId, 'config.yaml', broken);
    await runtime.recreate({ ...spec, leanStart: true });
    expect(await readConfig(spec.instanceId)).toBe(broken);
  });
});
