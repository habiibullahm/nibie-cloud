import { Document, isMap, isSeq, parseDocument, YAMLMap, YAMLSeq } from 'yaml';
import { AppError } from '../../shared/errors.js';

/** The environment variable that carries the provider key; the file only ever names it (`key_env`). */
export const PROVIDER_KEY_ENV = 'HERMES_PROVIDER_API_KEY';

export interface ModelConfig {
  default: string;
  baseUrl: string;
  keyEnv: string;
}

/** Container port of the Hermes Webapp listener (Hermes Mobile, Desktop and the browser connect here). */
export const WEBAPP_PORT = 9120;

export interface WebappConfig {
  enabled: boolean;
  /** `https://<hostname>`: the address Hermes Mobile is given; also the OAuth callback origin. */
  publicUrl: string;
  /** Host loopback port the container's Webapp port is published on. */
  hostPort: number;
}

/** The existing `config.yaml` cannot be parsed, so it is not touched. The customer must fix or reset it. */
export class ConfigUnreadableError extends AppError {
  constructor() {
    super('The instance configuration file could not be read', 409, 'config_unreadable');
  }
}

/**
 * Computes the new text of `/opt/data/config.yaml` with the platform-managed `model:` block (ADR 0003), or
 * `null` when nothing needs to be written. Every other key and comment is preserved. With `model === null`
 * the block is removed only if the platform wrote it (its `key_env` is ours); a customer's own block stays.
 * It also answers Hermes's auto-prune question once (see `applySessionDefaults`).
 */
export function applyModelBlock(existing: string | null, model: ModelConfig | null): string | null {
  if (existing === null && model === null) return null;
  const doc = existing === null ? new Document({}) : parseDocument(existing);
  if (doc.errors.length > 0) throw new ConfigUnreadableError();
  if (doc.contents !== null && !isMap(doc.contents)) throw new ConfigUnreadableError();

  if (model === null) {
    const current = doc.get('model');
    if (isMap(current) && current.get('key_env') === PROVIDER_KEY_ENV) doc.delete('model');
  } else {
    let block = doc.get('model');
    if (!isMap(block)) {
      block = new YAMLMap();
      doc.set('model', block);
    }
    const m = block as YAMLMap;
    m.delete('api_key');
    m.set('default', model.default);
    m.set('provider', 'custom');
    m.set('base_url', model.baseUrl);
    m.set('key_env', model.keyEnv);
  }
  applySessionDefaults(doc);
  const out = doc.toString();
  if (existing !== null && out === existing) return null;
  return out;
}

/**
 * Computes the new text of `config.yaml` with the platform-managed `webapp:` block, or `null` when nothing changes.
 * Enabled: the Webapp listens on all container interfaces (the port is published on host loopback only), with
 * `public_url` set, which makes Hermes refuse to serve it without a sign-in provider (fail closed). Disabled: only a
 * block whose `public_url` is ours is switched off; anything else the customer wrote stays.
 */
export function applyWebappBlock(existing: string | null, webapp: WebappConfig): string | null {
  if (existing === null && !webapp.enabled) return null;
  const doc = existing === null ? new Document({}) : parseDocument(existing);
  if (doc.errors.length > 0) throw new ConfigUnreadableError();
  if (doc.contents !== null && !isMap(doc.contents)) throw new ConfigUnreadableError();

  const current = doc.get('webapp');
  if (webapp.enabled) {
    const block = isMap(current) ? current : new YAMLMap();
    block.set('enabled', true);
    block.set('host', '0.0.0.0');
    block.set('port', WEBAPP_PORT);
    block.set('public_url', webapp.publicUrl);
    doc.set('webapp', block);
  } else if (isMap(current) && current.get('public_url') === webapp.publicUrl) {
    current.set('enabled', false);
    current.delete('public_url');
  }
  const out = doc.toString();
  if (existing !== null && out === existing) return null;
  return out;
}

/** Chat platforms bundled with Hermes v1.x besides Telegram, with the prefix of the environment variables that configure each. */
const OPTIONAL_PLATFORMS: Record<string, string> = {
  a2a: 'A2A_', bluebubbles: 'BLUEBUBBLES_', buzz: 'BUZZ_', discord: 'DISCORD_', email: 'EMAIL_', google_chat: 'GOOGLE_',
  irc: 'IRC_', line: 'LINE_', matrix: 'MATRIX_', mattermost: 'MATTERMOST_', ntfy: 'NTFY_', photon: 'PHOTON_', raft: 'RAFT_',
  signal: 'SIGNAL_', simplex: 'SIMPLEX_', slack: 'SLACK_', sms: 'TWILIO_', teams: 'TEAMS_', whatsapp: 'WHATSAPP_',
  whatsapp_cloud: 'WHATSAPP_CLOUD_',
};

/** Catalog plugins Hermes v1.x installs into every home on its first start; the Hermes Mobile connector is left out on purpose. */
const OPTIONAL_DEFAULT_PLUGINS: Record<string, string> = { google: 'GOOGLE_', qqbot: 'QQ_', weixin: 'WEIXIN_' };

/** Hermes records here which default plugins a home already got, and never installs a recorded one again. */
const DEFAULT_PLUGINS_KEY = '_default_plugins_installed';

/** Names (never values) of the variables an env file sets to something other than empty or off. */
export function configuredEnvNames(envFile: string | null): string[] {
  const names: string[] = [];
  for (const line of (envFile ?? '').split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    const value = m[2]!.replace(/^(["'])(.*)\1$/, '$2');
    if (value !== '' && !value.startsWith('#') && !/^(false|0|no|off)$/i.test(value)) names.push(m[1]!);
  }
  return names;
}

/**
 * Computes the new text of `config.yaml` with the memory-saving defaults for Hermes v1.x, or `null` when nothing changes:
 * chat platforms the customer does not use go to `plugins.disabled`, and optional default plugins are marked as already
 * installed. Written once per volume: a file that already has `_default_plugins_installed` is left alone, so a platform or
 * plugin the customer turns on later stays on. `envNames` are the variables the customer set (`configuredEnvNames`).
 */
export function applyLeanStart(existing: string | null, envNames: readonly string[]): string | null {
  const doc = existing === null ? new Document({}) : parseDocument(existing);
  if (doc.errors.length > 0) throw new ConfigUnreadableError();
  if (doc.contents !== null && !isMap(doc.contents)) throw new ConfigUnreadableError();
  if (doc.has(DEFAULT_PLUGINS_KEY)) return null;

  const listed = (key: 'enabled' | 'disabled'): string[] => {
    const seq = doc.getIn(['plugins', key]);
    return isSeq(seq) ? (seq.toJSON() as unknown[]).map(String) : [];
  };
  const enabled = listed('enabled');
  const disabled = listed('disabled');
  const inUse = (name: string, prefix: string): boolean =>
    envNames.some((n) => n.startsWith(prefix))
    || [name, `platforms/${name}`, `${name}-platform`].some((n) => enabled.includes(n))
    || [['platforms', name], ['gateway', 'platforms', name]].some((path) => doc.hasIn(path) && doc.getIn([...path, 'enabled']) !== false);

  const plugins = doc.get('plugins');
  const current = isMap(plugins) ? plugins.get('disabled') : undefined;
  // A `plugins` or `plugins.disabled` value of an unexpected shape is the customer's to fix; it is not replaced.
  if ((plugins === undefined || plugins === null || isMap(plugins)) && (current === undefined || current === null || isSeq(current))) {
    const add = Object.entries(OPTIONAL_PLATFORMS)
      .filter(([name, prefix]) => !inUse(name, prefix) && !disabled.includes(`platforms/${name}`) && !disabled.includes(`${name}-platform`))
      .map(([name]) => `platforms/${name}`);
    if (add.length > 0) {
      const block = isMap(plugins) ? plugins : new YAMLMap();
      block.set('disabled', doc.createNode([...disabled, ...add]) as YAMLSeq);
      doc.set('plugins', block);
    }
  }
  doc.set(DEFAULT_PLUGINS_KEY, doc.createNode(
    Object.entries(OPTIONAL_DEFAULT_PLUGINS).filter(([name, prefix]) => !inUse(name, prefix)).map(([name]) => name),
  ));
  return doc.toString();
}

/**
 * Hermes asks about auto-prune, in English and straight to the customer's chat, whenever the disk holding its session
 * store looks small. The platform answers once with `sessions.auto_prune: true` (owner decision, 2026-11-17): ended
 * sessions idle for more than 90 days are deleted, pinned and open ones are kept. A value already in the file, the
 * customer's own choice included, is never changed, and neither is a `sessions` key that is not a map.
 */
function applySessionDefaults(doc: Document): void {
  const sessions = doc.get('sessions');
  if (sessions === undefined) {
    const block = new YAMLMap();
    block.set('auto_prune', true);
    doc.set('sessions', block);
  } else if (isMap(sessions) && !sessions.has('auto_prune')) {
    sessions.set('auto_prune', true);
  }
}
