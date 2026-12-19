import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

if (process.env.NODE_ENV === 'production' || process.env.DOCKER_HOST) throw new Error('Local development only.');
const state = join(homedir(), '.nibie-cloud-local');
mkdirSync(state, { recursive: true, mode: 0o700 });
const file = join(state, 'keys.json');
if (!existsSync(file)) {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const key = { ...privateKey.export({ format: 'jwk' }), kid: randomUUID(), alg: 'ES256', use: 'sig', key_ops: ['sign', 'verify'] };
  writeFileSync(file, JSON.stringify({
    LOCAL_AUTH_KEYS: JSON.stringify([key]),
    LOCAL_AUTH_SECRET: randomBytes(32).toString('hex'),
    LOCAL_AUTH_DB_PASSWORD: randomBytes(32).toString('hex'),
    ADMIN_TOKEN: randomBytes(32).toString('hex'),
    HERMES_MASTER_KEY: randomBytes(32).toString('hex'),
    SECRETS_KEK: randomBytes(32).toString('base64'),
  }), { flag: 'wx', mode: 0o600 });
}
const keys = JSON.parse(readFileSync(file, 'utf8'));
const base = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
  /^(path|pathext|systemroot|comspec|home|userprofile|appdata|localappdata|tmp|temp|windir|lang|term|programfiles|programdata|systemdrive)$/i.test(k)));
const auth = 'http://127.0.0.1:55321';
const api = 'http://127.0.0.1:3000';
const web = 'http://127.0.0.1:3100';
const db = {
  DATABASE_URL: 'postgresql://hermes:hermes_dev_only@127.0.0.1:55433/hermes',
  REDIS_URL: 'redis://:hermes_dev_only@127.0.0.1:56380',
};
const { LOCAL_AUTH_KEYS, LOCAL_AUTH_SECRET, LOCAL_AUTH_DB_PASSWORD, ...backendKeys } = keys;
process.env = { ...base, ...db, LOCAL_AUTH_KEYS, LOCAL_AUTH_SECRET, LOCAL_AUTH_DB_PASSWORD };
await import('./local-runtime.mjs');
for (let i = 0; ; i++) {
  const jwks = await fetch(auth + '/auth/v1/.well-known/jwks.json').then(r => r.json()).catch(() => null);
  if (jwks?.keys?.some(k => k.alg === 'ES256')) break;
  if (i === 40) throw new Error('Local Auth signing keys unavailable.');
  await delay(1000);
}
if (process.argv.includes('--prepare')) process.exit(0);
const children = [];
function run(cwd, args, env) {
  const child = spawn(process.execPath, args, { cwd, stdio: 'inherit', env: { ...base, ...env } });
  children.push(child);
  child.once('exit', code => {
    process.exitCode = code ?? 1;
    for (const other of children) if (other !== child) other.kill();
  });
}
run('.', ['--import', 'tsx', 'src/main.ts'], {
  ...db, ...backendKeys, NODE_ENV: 'development', PORT: '3000', DOTENV_CONFIG_PATH: join(state, 'unused'),
  HERMES_IMAGE: 'hermes-stub:0.2.0', HERMES_DISK_QUOTA: 'off', HERMES_EGRESS_POLICY: 'off',
  DOCKER_SOCKET_PATH: process.platform === 'win32' ? '//./pipe/docker_engine' : '/var/run/docker.sock',
  SUPABASE_URL: auth, DASHBOARD_ORIGIN: web, ADMIN_EMAILS: 'admin@example.test', FREE_BETA_SLOTS: '10',
  LOCAL_QA_PASSWORD_ONLY: process.argv.includes('--mfa') ? 'false' : 'true',
  LOCAL_PREVIEW_BILLING: 'true', LOCAL_PAYMENT_SIMULATOR: 'true', WALLET_ENABLED: 'true', PAID_CHECKOUT_OPEN: 'false',
});
run('apps/web', ['node_modules/next/dist/bin/next', 'dev', '-H', '127.0.0.1', '-p', '3100'], {
  NEXT_PUBLIC_SUPABASE_URL: auth, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'local-development',
  NEXT_PUBLIC_HERMES_API_MODE: 'customer', NEXT_PUBLIC_HERMES_API_URL: api,
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: '', NEXT_PUBLIC_EMAIL_CODE_LENGTH: '6', NEXT_TELEMETRY_DISABLED: '1',
});
console.log('Register admin@example.test at ' + web + '/dashboard/register. Local inbox: http://127.0.0.1:55324');
