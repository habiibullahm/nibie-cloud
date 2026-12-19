import { docker, project } from './local-docker.mjs';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const command = process.argv[2];
if (process.env.NODE_ENV === 'production') throw new Error('Local development only.');
const services = ['postgres', 'redis', 'gateway', 'auth', 'auth-db', 'inbox'];
if (command === 'status' || command === 'stop') {
  const ids = docker('ps', '-q', '--no-trunc', '--filter', 'label=com.docker.compose.project=' + project,
    '--filter', 'label=com.docker.compose.project.working_dir=' + process.cwd(),
    '--filter', 'label=com.docker.compose.oneoff=False').split('\n').filter(Boolean);
  for (const id of ids) {
    const service = docker('inspect', '-f', '{{index .Config.Labels "com.docker.compose.service"}}', id);
    if (!services.includes(service)) continue;
    console.log(service, command === 'stop' ? docker('stop', id) : docker('inspect', '-f', '{{.State.Status}}', id));
  }
  if (!ids.length) console.log('No running local dependencies.');
} else if (command === 'smoke') {
  for (const path of ['3000/readyz', '3000/api/v1/public/beta-slots', '3100/dashboard/sign-in', '55321/auth/v1/health', '55324/api/v1/info']) {
    const response = await fetch('http://127.0.0.1:' + path, { redirect: 'error', signal: AbortSignal.timeout(10000) });
    console.log(path, response.status);
    if (!response.ok) process.exitCode = 1;
    await response.body?.cancel();
  }
} else if (command === 'billing') {
  // resetDb truncates tables. Never accept a caller-supplied URL.
  const password = randomBytes(24).toString('hex');
  const id = docker('run', '--pull=never', '--rm', '-d', '-p', '127.0.0.1::5432',
    '-e', 'POSTGRES_PASSWORD=' + password, '-e', 'POSTGRES_DB=hermes_test', 'postgres:16.6', '-c', 'fsync=off');
  try {
    const binding = docker('port', id, '5432');
    if (!/^127\.0\.0\.1:\d+$/.test(binding)) throw new Error('Unexpected database binding');
    for (let i = 0; i < 60; i++) {
      try { docker('exec', id, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'); break; }
      catch (error) { if (i === 59) throw error; await delay(500); }
    }
    const env = { NODE_ENV: 'test', DATABASE_URL: 'postgresql://postgres:' + password + '@' + binding + '/hermes_test' };
    for (const key of ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'HOME', 'USERPROFILE']) {
      if (process.env[key]) env[key] = process.env[key];
    }
    const run = (...args) => execFileSync(process.execPath, args, { env, stdio: 'inherit' });
    run('node_modules/prisma/build/index.js', 'migrate', 'deploy');
    const suites = ['admin-api', 'admin-auth', 'admin-api-keys', 'admin-beta-invites', 'admin-plan-stock',
      'beta-invites', 'customer-api', 'customer-auth', 'waitlist', 'billing-api', 'billing-service',
      'billing-tick', 'billing-upgrade', 'billing-plan-change', 'wallet', 'wallet-pay', 'invoices', 'sumopod-webhook', 'ai-credit-purchase',
      'local-payment-simulator', 'revenue-capacity-waitlist', 'free-first'];
    const selected = process.argv.slice(3);
    if (selected.some(name => !suites.includes(name))) throw new Error('Unknown local suite');
    run('node_modules/vitest/vitest.mjs', 'run', ...(selected.length ? selected : suites).map(name => 'test/integration/' + name + '.test.ts'));
  } finally {
    docker('stop', id);
  }
} else throw new Error('Expected status, stop, smoke or billing');
