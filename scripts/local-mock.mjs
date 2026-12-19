import { cpSync, existsSync, mkdirSync, symlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

// Keep mock builds separate from the authenticated dashboard and its .env files.
if (process.env.NODE_ENV === 'production') throw new Error('Local preview only.');
const cwd = resolve('.superpowers/web-mock');
mkdirSync(cwd, { recursive: true });
if (!existsSync(resolve(cwd, 'node_modules'))) {
  symlinkSync(resolve('apps/web/node_modules'), resolve(cwd, 'node_modules'), 'junction');
}
const env = {
  ...process.env, NEXT_PUBLIC_HERMES_API_MODE: 'mock', NEXT_PUBLIC_HERMES_API_URL: '',
  NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '',
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: '', NEXT_TELEMETRY_DISABLED: '1', HERMES_ADMIN_TOKEN: '',
};
const next = 'node_modules/next/dist/bin/next';
const options = { cwd, stdio: 'inherit', env };
for (const name of ['public', 'package.json', 'next.config.ts']) {
  cpSync(resolve('apps/web', name), resolve(cwd, name), { recursive: true });
}
if (process.argv.includes('--refresh') || !existsSync(resolve(cwd, '.next/BUILD_ID'))) {
  for (const name of ['src', 'tsconfig.json', 'postcss.config.mjs']) {
    cpSync(resolve('apps/web', name), resolve(cwd, name), { recursive: true });
  }
  execFileSync(process.execPath, [next, 'build', '--webpack'], options);
}
const child = spawn(process.execPath, [next, 'start', '-H', '127.0.0.1', '-p', '3101'], options);
child.once('exit', code => { process.exitCode = code ?? 1; });
