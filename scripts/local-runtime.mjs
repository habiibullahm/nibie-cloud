import { docker, project } from './local-docker.mjs';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';

const { DATABASE_URL, REDIS_URL, NODE_ENV } = process.env;
if (NODE_ENV === 'production' ||
    DATABASE_URL !== 'postgresql://hermes:hermes_dev_only@127.0.0.1:55433/hermes' ||
    REDIS_URL !== 'redis://:hermes_dev_only@127.0.0.1:56380') {
  throw new Error('Expected the development URLs from compose.yaml and a non-production environment.');
}

const compose = ['compose', '-p', project, '-f', 'compose.yaml', '-f', 'compose.local.yaml'];
const image = 'hermes-stub:0.2.0';
try {
  docker('image', 'inspect', image);
} catch {
  execFileSync('docker', ['build', '--builder', 'default', '--network=none', '-t', image, 'test/fixtures/hermes-stub'], { stdio: 'inherit' });
}

const bindings = docker('ps', '--format', '{{.Label "com.docker.compose.project"}}|{{.Ports}}');
for (const line of bindings.split('\n')) {
  if (!line.startsWith(project + '|') && /:(55433|56380)->/.test(line)) {
    throw new Error('Another Docker project owns port 55433 or 56380. Local setup stopped before migration.');
  }
}
execFileSync('docker', [...compose, 'up', '-d', '--wait', 'postgres', 'redis', 'gateway', 'auth'], { stdio: 'inherit' });
if (docker(...compose, 'port', 'postgres', '5432') !== '127.0.0.1:55433' ||
    docker(...compose, 'port', 'redis', '6379') !== '127.0.0.1:56380') {
  throw new Error('Unexpected local Compose port bindings.');
}

const psql = [...compose, 'exec', '-T', 'postgres', 'psql', '-X', '-U', 'hermes', '-d', 'hermes', '-v', 'ON_ERROR_STOP=1', '-Atc'];
process.env.REDISCLI_AUTH = new URL(REDIS_URL).password;
const deadline = Date.now() + 60000;
while (true) {
  try {
    if (docker(...psql, 'SELECT 1') === '1' &&
        docker(...compose, 'exec', '-T', '-e', 'REDISCLI_AUTH', 'redis', 'redis-cli', 'ping') === 'PONG') break;
  } catch {
    // Compose has no health checks. Both services may still be starting.
  }
  if (Date.now() >= deadline) throw new Error('Local PostgreSQL or Redis did not become ready.');
  await delay(1000);
}

function prisma(...args) {
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', ...args], {
    stdio: 'inherit', env: { ...process.env, CHECKPOINT_DISABLE: '1' },
  });
}
// Switching branches can leave a generated client for a different schema.
const require = createRequire(import.meta.url);
let generated;
try {
  generated = readFileSync(require.resolve('.prisma/client/schema.prisma', {
    paths: [require.resolve('@prisma/client')],
  }), 'utf8');
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND' && error.code !== 'ENOENT') throw error;
}
const normalize = text => text.replace(/\s+/g, ' ').trim();
if (!generated || normalize(generated) !== normalize(readFileSync('prisma/schema.prisma', 'utf8'))) {
  prisma('generate');
}
prisma('migrate', 'deploy');
docker(...psql, `
  BEGIN;
  INSERT INTO "RuntimeNode" (id, name, region)
  VALUES (gen_random_uuid(), 'local', 'local') ON CONFLICT (name) DO NOTHING;
  INSERT INTO "Plan" (id, slug, name, active, "cpuMillis", "memoryMb", pids, "storageMb")
  VALUES (gen_random_uuid(), 'demo-small', 'Demo small', true, 500, 256, 128, 1024)
  ON CONFLICT (slug) DO NOTHING;
  COMMIT;
`);
console.log('Local PostgreSQL, Redis, local node, demo-small and ' + image + ' ready.');
