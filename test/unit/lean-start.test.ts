import { randomUUID } from 'node:crypto';
import type { Plan } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { loadConfig } from '../../src/config/env.js';
import { runtimeSpec } from '../../src/modules/instances/runtime-apply.js';
import { agentCall } from '../../src/modules/runtime/agent-protocol.js';
import { buildContainerConfig } from '../../src/modules/runtime/hardening.js';
import { applyLeanStart, ConfigUnreadableError, configuredEnvNames } from '../../src/modules/runtime/hermes-config.js';

const V1 = `nousresearch/hermes-agent@sha256:${'b'.repeat(64)}`;
const OLD = `nousresearch/hermes-agent@sha256:${'a'.repeat(64)}`;

describe('configuredEnvNames', () => {
  it('returns only names that are set to something, never values', () => {
    const file = [
      '# DISCORD_BOT_TOKEN=commented', 'SLACK_BOT_TOKEN=', 'WHATSAPP_ENABLED=false', 'EMAIL_ADDRESS=""', 'IRC_SERVER= # later',
      'export MATRIX_HOMESERVER="https://m.example"', "TWILIO_AUTH_TOKEN='s3cret'", 'not a line',
    ].join('\r\n');
    expect(configuredEnvNames(file)).toEqual(['MATRIX_HOMESERVER', 'TWILIO_AUTH_TOKEN']);
    expect(configuredEnvNames(null)).toEqual([]);
  });
});

describe('applyLeanStart', () => {
  it('switches off unused platforms and optional default plugins, but never Telegram or the mobile connector', () => {
    const out = parse(applyLeanStart(null, [])!);
    expect(out.plugins.disabled).toHaveLength(20);
    expect(out.plugins.disabled).toContain('platforms/discord');
    expect(out.plugins.disabled).not.toContain('platforms/telegram');
    expect(out._default_plugins_installed).toEqual(['google', 'qqbot', 'weixin']);
  });

  it('keeps every other key, comment and earlier choice of the file', () => {
    const out = applyLeanStart('# mine\nplugins:\n  clone_timeout_seconds: 300\n  disabled:\n    - my-plugin\n    - slack-platform\nmodel:\n  default: x\n', [])!;
    expect(out).toContain('# mine');
    const doc = parse(out);
    expect(doc.model).toEqual({ default: 'x' });
    expect(doc.plugins.clone_timeout_seconds).toBe(300);
    expect(doc.plugins.disabled.slice(0, 2)).toEqual(['my-plugin', 'slack-platform']);
    expect(doc.plugins.disabled).not.toContain('platforms/slack');
  });

  it('keeps a platform the customer configured through .env, the platform config or plugins.enabled', () => {
    const file = 'plugins:\n  enabled:\n    - slack-platform\nplatforms:\n  matrix:\n    enabled: true\n  irc:\n    enabled: false\ngateway:\n  platforms:\n    signal: {}\n';
    const doc = parse(applyLeanStart(file, ['DISCORD_BOT_TOKEN', 'QQ_APP_ID'])!);
    for (const used of ['discord', 'slack', 'matrix', 'signal']) expect(doc.plugins.disabled).not.toContain(`platforms/${used}`);
    expect(doc.plugins.disabled).toContain('platforms/irc');
    expect(doc._default_plugins_installed).toEqual(['google', 'weixin']);
  });

  it('runs once: a platform the customer switches on later stays on', () => {
    const once = applyLeanStart(null, [])!;
    expect(applyLeanStart(once, [])).toBeNull();
    expect(applyLeanStart('_default_plugins_installed:\n  - google\nplugins:\n  disabled: []\n', [])).toBeNull();
  });

  it('does not replace a plugins value of an unexpected shape and refuses a broken file', () => {
    expect(parse(applyLeanStart('plugins: none\n', [])!).plugins).toBe('none');
    expect(parse(applyLeanStart('plugins:\n  disabled: all\n', [])!).plugins).toEqual({ disabled: 'all' });
    expect(() => applyLeanStart('plugins: [unclosed\n  : :', [])).toThrow(ConfigUnreadableError);
  });
});

describe('lean start selection', () => {
  const plan = { cpuMillis: 1000, memoryMb: 1024, pids: 256, storageMb: 3072 } as Plan;
  const build = (image: string, leanStartImages?: string[]) => runtimeSpec(
    { masterKey: 'k'.repeat(32), diskQuota: 'off', egressPolicy: 'off', leanStartImages },
    { id: randomUUID(), tenantId: randomUUID(), image }, plan, { env: {}, model: undefined, revision: 1 },
  );
  const warmup = (spec: ReturnType<typeof build>) => buildContainerConfig(spec).Env!.filter((e) => e.startsWith('HERMES_STARTUP_WARMUP_TIMEOUT'));

  it('applies only to a listed image', () => {
    expect(warmup(build(V1, [V1]))).toEqual(['HERMES_STARTUP_WARMUP_TIMEOUT=0']);
    expect(warmup(build(OLD, [V1]))).toEqual([]);
    expect(warmup(build(V1))).toEqual([]);
    expect(build(OLD, [V1])).not.toHaveProperty('leanStart');
  });

  it('passes the runtime agent protocol', () => {
    expect(agentCall.safeParse({ op: 'ensure', spec: build(V1, [V1]) }).success).toBe(true);
  });
});

describe('HERMES_LEAN_START_IMAGES', () => {
  const base = {
    DATABASE_URL: 'postgresql://u:p@127.0.0.1:5433/db', HERMES_IMAGE: 'hermes-stub:0.1.0', ADMIN_TOKEN: 'a'.repeat(24),
    HERMES_MASTER_KEY: 'k'.repeat(32), HERMES_CANARY_IMAGE: `alpine@sha256:${'a'.repeat(64)}`,
  };

  it('is empty by default and splits a list', () => {
    expect(loadConfig(base).leanStartImages).toEqual([]);
    expect(loadConfig({ ...base, HERMES_LEAN_START_IMAGES: `${V1}, ${OLD}` }).leanStartImages).toEqual([V1, OLD]);
  });

  it('must be digest-pinned in production', () => {
    expect(() => loadConfig({ ...base, NODE_ENV: 'production', HERMES_LEAN_START_IMAGES: 'nousresearch/hermes-agent:v1.0.8' })).toThrow('HERMES_LEAN_START_IMAGES');
    expect(() => loadConfig({ ...base, NODE_ENV: 'production', HERMES_LEAN_START_IMAGES: V1 })).not.toThrow('HERMES_LEAN_START_IMAGES');
  });
});
