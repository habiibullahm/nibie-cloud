import Docker from 'dockerode';
import { AppError, ImageBackupError, ImageRestoreError, NetworkPolicyMissingError, RuntimeUnavailableError, VolumeQuotaMissingError } from '../../shared/errors.js';
import type { Logger } from '../../shared/logger.js';
import {
  BRIDGE_NAME_OPTION,
  CONTAINER_PORT,
  DATA_MOUNT,
  LABEL_INSTANCE,
  LABEL_MANAGED,
  LABEL_PURPOSE,
  LABEL_TENANT,
  UPGRADE_BACKUP_PURPOSE,
  backupVolumeName,
  bridgeName,
  buildContainerConfig,
  buildNetworkConfig,
  containerName,
  isBackupVolumeName,
  networkName,
  networkSubnets,
  tenantNetworkSubnet,
  upgradeContainerName,
  volumeName,
} from './hardening.js';
import { demuxLogs } from './docker-logs.js';
import { applyLeanStart, applyModelBlock, applyWebappBlock, ConfigUnreadableError, configuredEnvNames, type ModelConfig, type WebappConfig } from './hermes-config.js';
import { buildTar, collectCapped, MAX_CONFIG_BYTES, readFirstFile } from './tar.js';
import {
  AUTH_REJECTED_DETAIL,
  type DiskQuotaMode, type EgressPolicyMode, type HealthResult, type RuntimeInspection, type RuntimeManager, type RuntimeSpec, type RuntimeState,
  type VolumeBackupResult, type VolumeBackupSpec, type VolumeRestoreSpec,
} from './types.js';
import { isQuotaUnsupported, readVolumeQuotaMb, sizedVolumeOpts } from './volume-quota.js';

interface DfVolume {
  Name?: string;
  Labels?: Record<string, string> | null;
  UsageData?: { Size?: number } | null;
}

const CONNECTION_CODES = new Set(['ECONNREFUSED', 'ENOENT', 'EACCES', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE']);

function statusCode(e: unknown): number | undefined {
  return (e as { statusCode?: number }).statusCode;
}

/** Reads only whether a `/api/sessions` payload is non-empty; never reads titles, prompts, or messages. */
export function parseHasSessions(body: unknown): boolean | undefined {
  if (Array.isArray(body)) return body.length > 0;
  if (body && typeof body === 'object' && Array.isArray((body as { sessions?: unknown }).sessions)) {
    return (body as { sessions: unknown[] }).sessions.length > 0;
  }
  return undefined;
}

/** Docker is the data plane. Daemon connectivity problems become RuntimeUnavailableError. */
function translate(e: unknown): never {
  if (e instanceof AppError) throw e; // already a typed, sanitized error
  const code = (e as { code?: string }).code;
  if (code && CONNECTION_CODES.has(code)) throw new RuntimeUnavailableError();
  // Never forward raw Docker messages: they can embed env values or host paths.
  const err = new Error(`Docker operation failed (status ${statusCode(e) ?? 'n/a'})`);
  throw err;
}

async function guard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    return translate(e);
  }
}

export class DockerRuntimeManager implements RuntimeManager {
  private readonly docker: Docker;
  private readonly logger: Logger;
  private readonly healthTimeoutMs: number;

  constructor(opts: { docker?: Docker; logger: Logger; healthTimeoutMs?: number }) {
    this.docker = opts.docker ?? new Docker();
    this.logger = opts.logger;
    this.healthTimeoutMs = opts.healthTimeoutMs ?? 2000;
  }

  async ensure(spec: RuntimeSpec): Promise<{ hostPort: number | null; volumeQuotaMb: number | null }> {
    const config = buildContainerConfig(spec); // validates before touching Docker
    return guard(async () => {
      await this.ensureNetwork(spec);
      const volumeQuotaMb = await this.ensureVolume(spec);
      const existing = await this.findContainer(spec.instanceId);
      if (!existing) {
        await this.ensureImage(spec.image);
        let createdHere = true;
        try {
          await this.docker.createContainer(config);
        } catch (e) {
          if (statusCode(e) !== 409) throw e; // lost a race with a concurrent ensure
          createdHere = false;
        }
        if (createdHere && (spec.modelConfig !== undefined || spec.webapp !== undefined || spec.leanStart)) {
          try {
            await this.applyConfig(containerName(spec.instanceId), spec.modelConfig, spec.webapp, spec.leanStart ?? false);
          } catch (e) {
            // Never leave an unseeded container behind: the next ensure would skip the seed and start it.
            await this.docker.getContainer(containerName(spec.instanceId)).remove({ force: true }).catch(() => undefined);
            throw e;
          }
        }
      }
      this.logger.info({ instanceId: spec.instanceId }, 'runtime ensured');
      return { hostPort: null, volumeQuotaMb };
    });
  }

  async recreate(spec: RuntimeSpec): Promise<{ hostPort: number | null; volumeQuotaMb: number | null }> {
    buildContainerConfig(spec); // validate before removing anything
    await guard(async () => {
      try {
        await this.docker.getContainer(containerName(spec.instanceId)).remove({ force: true });
      } catch (e) {
        if (statusCode(e) !== 404) throw e;
      }
    });
    return this.ensure(spec);
  }

  async assertVolumeQuota(instanceId: string, mode: DiskQuotaMode): Promise<void> {
    if (mode !== 'enforce') return;
    await guard(async () => {
      let volume: Docker.VolumeInspectInfo;
      try {
        volume = await this.docker.getVolume(volumeName(instanceId)).inspect();
      } catch (e) {
        if (statusCode(e) === 404) throw new VolumeQuotaMissingError();
        throw e;
      }
      if (readVolumeQuotaMb(volume) === null) throw new VolumeQuotaMissingError();
    });
  }

  async assertNetworkPolicy(instanceId: string, mode: EgressPolicyMode): Promise<void> {
    if (mode !== 'enforce') return;
    await guard(async () => {
      let network: Docker.NetworkInspectInfo;
      try {
        network = await this.docker.getNetwork(networkName(instanceId)).inspect();
      } catch (e) {
        if (statusCode(e) === 404) throw new NetworkPolicyMissingError();
        throw e;
      }
      if (network.Options?.[BRIDGE_NAME_OPTION] !== bridgeName(instanceId)) throw new NetworkPolicyMissingError();
    });
  }

  async start(instanceId: string): Promise<void> {
    await guard(async () => {
      try {
        await this.docker.getContainer(containerName(instanceId)).start();
      } catch (e) {
        if (statusCode(e) !== 304) throw e; // already started
      }
    });
  }

  async stop(instanceId: string, timeoutSec = 10): Promise<void> {
    await guard(async () => {
      try {
        await this.docker.getContainer(containerName(instanceId)).stop({ t: timeoutSec });
      } catch (e) {
        if (statusCode(e) !== 304 && statusCode(e) !== 404) throw e;
      }
    });
  }

  async logs(instanceId: string, opts: { tail: number }): Promise<string[]> {
    const tail = Math.max(1, Math.min(Math.floor(opts.tail), 500));
    return guard(async () => {
      try {
        const raw = await this.docker.getContainer(containerName(instanceId)).logs({ stdout: true, stderr: true, tail, follow: false, timestamps: true });
        const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw));
        // Bounded in bytes as well: a few very long lines must not become a huge response.
        return demuxLogs(buf.length > 256 * 1024 ? buf.subarray(buf.length - 256 * 1024) : buf).slice(-tail);
      } catch (e) {
        if (statusCode(e) === 404) return [];
        throw e;
      }
    });
  }

  async restart(instanceId: string): Promise<void> {
    await guard(() => this.docker.getContainer(containerName(instanceId)).restart({ t: 10 }));
  }

  async inspect(instanceId: string): Promise<RuntimeInspection> {
    return guard(async () => {
      const volumePresent = await this.volumeExists(instanceId);
      let info: Docker.ContainerInspectInfo;
      try {
        info = await this.docker.getContainer(containerName(instanceId)).inspect();
      } catch (e) {
        if (statusCode(e) === 404) {
          return { state: 'absent', exitCode: null, oomKilled: false, startedAt: null, hostPort: null, volumePresent, image: null };
        }
        throw e;
      }
      const s = info.State;
      const state = (['created', 'running', 'exited', 'restarting', 'dead'].includes(s.Status)
        ? s.Status
        : s.Running ? 'running' : 'exited') as RuntimeState;
      const bound = info.NetworkSettings.Ports?.[`${CONTAINER_PORT}/tcp`]?.[0]?.HostPort;
      const started = s.StartedAt && !s.StartedAt.startsWith('0001') ? new Date(s.StartedAt) : null;
      return {
        state,
        exitCode: state === 'running' || state === 'created' ? null : s.ExitCode,
        oomKilled: Boolean(s.OOMKilled),
        startedAt: started,
        hostPort: state === 'running' && bound ? Number(bound) : null,
        volumePresent,
        image: info.Config?.Image ?? null,
      };
    });
  }

  async checkHealth(instanceId: string, apiServerKey?: string): Promise<HealthResult> {
    const i = await this.inspect(instanceId);
    if (i.state !== 'running' || !i.hostPort) {
      return { ok: false, latencyMs: 0, detail: `runtime not running (${i.state})` };
    }
    const t0 = Date.now();
    try {
      const headers: Record<string, string> = {};
      if (apiServerKey) {
        headers['Authorization'] = `Bearer ${apiServerKey}`;
      }
      // Query loopback gateway status
      const res = await fetch(`http://127.0.0.1:${i.hostPort}/api/sessions`, {
        headers,
        signal: AbortSignal.timeout(this.healthTimeoutMs),
      });
      const latencyMs = Date.now() - t0;
      if (apiServerKey) {
        // With a key, only an authenticated 200 is ready; 401 means the gateway rejected our key.
        const hasSessions = res.status === 200 ? parseHasSessions(await res.json().catch(() => null)) : undefined;
        return {
          ok: res.status === 200,
          latencyMs,
          detail: res.status === 401 ? AUTH_REJECTED_DETAIL : `HTTP ${res.status}`,
          ...(hasSessions !== undefined ? { hasSessions } : {}),
        };
      }
      // Without a key, 200 or 401 (gateway alive and enforcing auth) confirms the daemon is up.
      return { ok: res.status === 200 || res.status === 401, latencyMs, detail: `HTTP ${res.status}` };
    } catch (e) {
      const name = (e as Error).name === 'TimeoutError' ? 'timeout' : 'connection failed';
      return { ok: false, latencyMs: Date.now() - t0, detail: name };
    }
  }

  async remove(instanceId: string, opts: { deleteVolume: boolean }): Promise<void> {
    await guard(async () => {
      const ignore404 = async (fn: () => Promise<unknown>) => {
        try {
          await fn();
        } catch (e) {
          if (statusCode(e) !== 404) throw e;
        }
      };
      await ignore404(() => this.docker.getContainer(containerName(instanceId)).remove({ force: true }));
      await ignore404(() => this.docker.getNetwork(networkName(instanceId)).remove());
      if (opts.deleteVolume) await ignore404(() => this.docker.getVolume(volumeName(instanceId)).remove());
    });
  }

  async imageAvailable(_instanceId: string, image: string): Promise<boolean> {
    return guard(async () => {
      try {
        await this.docker.getImage(image).inspect();
        return true;
      } catch (e) {
        if (statusCode(e) === 404) return false;
        throw e;
      }
    });
  }

  async backupVolume(spec: VolumeBackupSpec): Promise<VolumeBackupResult> {
    const ref = backupVolumeName(spec.instanceId);
    return guard(async () => {
      await this.ensureUpgradeBackupVolume(spec, ref);
      const script = [
        'set -eu',
        'mkdir -p /backup',
        'rm -rf /backup/verify',
        'rm -f /backup/data.tar /backup/verified /backup/count',
        'tar -C /src --exclude="./.env" --exclude="./.env.*" --exclude="*/.env" --exclude="*/.env.*" -cf /backup/data.tar .',
        'entries=$(tar -tf /backup/data.tar | grep -v "/$" | wc -l | tr -d " ")',
        // Actual restore verification: extract the whole archive into a temp directory inside the backup volume,
        // compare the restored regular-file/symlink count, then remove the temp copy before marking verified.
        'mkdir -p /backup/verify',
        'tar -C /backup/verify -xpf /backup/data.tar',
        'restored=$(find /backup/verify \\( -type f -o -type l \\) | wc -l | tr -d " ")',
        'test "$entries" = "$restored"',
        'rm -rf /backup/verify',
        'printf "%s\\n" "$restored" > /backup/count',
        'printf "ok\\n" > /backup/verified',
        'printf "nibie-backup-ok %s\\n" "$restored"',
      ].join('\n');
      let lines: string[];
      try {
        lines = await this.runUpgradeHelper({
          instanceId: spec.instanceId, tenantId: spec.tenantId, image: spec.image, runtime: spec.runtime,
          script, backupRef: ref, writeBackup: true, readOnlySource: true,
        });
      } catch (e) {
        if (e instanceof AppError) throw e;
        throw new ImageBackupError();
      }
      const match = lines.map((l) => /^nibie-backup-ok (\d+)$/.exec(l.trim())).find(Boolean);
      if (!match) throw new ImageBackupError();
      return { ref, verifiedAt: new Date(), fileCount: Number(match[1]) };
    });
  }

  async restoreVolume(spec: VolumeRestoreSpec): Promise<void> {
    if (!isBackupVolumeName(spec.backupRef) || spec.backupRef !== backupVolumeName(spec.instanceId)) {
      throw new ImageRestoreError();
    }
    await guard(async () => {
      const script = [
        'set -eu',
        'test "$(cat /backup/verified)" = ok',
        'test -f /backup/data.tar',
        'tar -tf /backup/data.tar >/dev/null',
        // .env files are excluded from backups by policy; keep the live volume's .env files across a restore
        // so rollback never drops customer-written env files. Runtime secrets come from the encrypted store.
        ': > /tmp/env.list',
        '(cd /src && find . -type f \\( -name ".env" -o -name ".env.*" \\) | sed "s|^\\./||" > /tmp/env.list)',
        'if [ -s /tmp/env.list ]; then tar -C /src -cf /tmp/env.tar -T /tmp/env.list; fi',
        'find /src -mindepth 1 -maxdepth 1 -exec rm -rf {} +',
        'tar -C /src -xpf /backup/data.tar',
        'if [ -s /tmp/env.list ]; then tar -C /src -xpf /tmp/env.tar; fi',
        'printf "nibie-restore-ok\\n"',
      ].join('\n');
      try {
        const lines = await this.runUpgradeHelper({
          instanceId: spec.instanceId, tenantId: spec.tenantId, image: spec.image, runtime: spec.runtime,
          script, backupRef: spec.backupRef, writeBackup: false, readOnlySource: false,
        });
        if (!lines.some((l) => l.trim() === 'nibie-restore-ok')) throw new ImageRestoreError();
      } catch (e) {
        if (e instanceof AppError) throw e;
        throw new ImageRestoreError();
      }
    });
  }

  async removeBackupVolume(instanceId: string): Promise<void> {
    const ref = backupVolumeName(instanceId);
    if (!isBackupVolumeName(ref)) return;
    await guard(async () => {
      try {
        await this.docker.getVolume(ref).remove({ force: true });
      } catch (e) {
        if (statusCode(e) !== 404) throw e;
      }
    });
  }

  private async ensureUpgradeBackupVolume(spec: VolumeBackupSpec, ref: string): Promise<void> {
    const enforce = spec.diskQuota === 'enforce';
    let existing: Docker.VolumeInspectInfo | null = null;
    try {
      existing = await this.docker.getVolume(ref).inspect();
    } catch (e) {
      if (statusCode(e) !== 404) throw e;
    }
    if (existing) {
      const quota = readVolumeQuotaMb(existing);
      if (enforce && quota === null) throw new ImageBackupError();
      if (enforce && quota !== null && quota < spec.storageMb) {
        await this.docker.getVolume(ref).remove({ force: true });
      } else {
        return;
      }
    }
    try {
      await this.docker.createVolume({
        Name: ref,
        Labels: {
          [LABEL_MANAGED]: 'true',
          [LABEL_PURPOSE]: UPGRADE_BACKUP_PURPOSE,
          [LABEL_INSTANCE]: spec.instanceId,
          [LABEL_TENANT]: spec.tenantId,
        },
        ...(enforce ? { Driver: 'local', DriverOpts: sizedVolumeOpts(spec.storageMb) } : {}),
      });
    } catch (e) {
      if (enforce && isQuotaUnsupported(e)) throw new ImageBackupError();
      if (statusCode(e) !== 409) throw e;
    }
  }

  /** Runs a short-lived, networkless tar helper against only the tenant volume and its upgrade backup volume. */
  private async runUpgradeHelper(o: {
    instanceId: string; tenantId: string; image: string; runtime?: 'runc' | 'runsc';
    script: string; backupRef: string; writeBackup: boolean; readOnlySource: boolean;
  }): Promise<string[]> {
    await this.ensureImage(o.image);
    const name = upgradeContainerName(o.instanceId);
    const previous = this.docker.getContainer(name);
    try {
      await previous.remove({ force: true });
    } catch (e) {
      if (statusCode(e) !== 404) throw e;
    }
    const hostConfig: Docker.HostConfig = {
      NetworkMode: 'none',
      ReadonlyRootfs: true,
      Tmpfs: { '/tmp': 'rw,noexec,nosuid,size=32m' },
      CapDrop: ['ALL'],
      CapAdd: ['CHOWN', 'DAC_OVERRIDE', 'FOWNER'],
      SecurityOpt: ['no-new-privileges:true'],
      Memory: 256 * 1048576,
      MemorySwap: 256 * 1048576,
      PidsLimit: 64,
      Init: false,
      RestartPolicy: { Name: 'no' },
      Binds: [
        `${volumeName(o.instanceId)}:/src${o.readOnlySource ? ':ro' : ''}`,
        `${o.backupRef}:/backup${o.writeBackup ? '' : ':ro'}`,
      ],
      ...(o.runtime ? { Runtime: o.runtime } : {}),
    };
    const container = await this.docker.createContainer({
      name,
      Image: o.image,
      User: '0:0',
      Entrypoint: ['/bin/sh', '-c'],
      Cmd: [o.script],
      Env: ['HOME=/tmp'],
      Labels: {
        [LABEL_MANAGED]: 'true',
        [LABEL_PURPOSE]: UPGRADE_BACKUP_PURPOSE,
        [LABEL_INSTANCE]: o.instanceId,
        [LABEL_TENANT]: o.tenantId,
      },
      HostConfig: hostConfig,
    });
    try {
      await container.start();
      const result = await container.wait();
      const raw = await container.logs({ stdout: true, stderr: true }).catch(() => Buffer.alloc(0));
      const logs = demuxLogs(Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw)));
      if ((result as { StatusCode?: number }).StatusCode !== 0) {
        throw new ImageBackupError();
      }
      return logs;
    } finally {
      await container.remove({ force: true }).catch(() => undefined);
    }
  }

  async volumeUsage(): Promise<Map<string, number>> {
    return guard(async () => {
      // `type=volume` limits the (otherwise heavy) system df to volumes. The query goes in `options`:
      // docker-modem mangles a query string written into `path`.
      const res = await new Promise<{ Volumes?: DfVolume[] | null }>((resolve, reject) => {
        this.docker.modem.dial(
          { path: '/system/df?', method: 'GET', options: { type: 'volume' }, statusCodes: { 200: true, 500: 'server error' } },
          (err: Error | null, data: unknown) => (err ? reject(err) : resolve((data ?? {}) as { Volumes?: DfVolume[] | null })),
        );
      });
      const usage = new Map<string, number>();
      for (const v of res.Volumes ?? []) {
        // Upgrade backup volumes are temporary copies, never tenant usage.
        if (v.Labels?.[LABEL_PURPOSE] === UPGRADE_BACKUP_PURPOSE || (v.Name && isBackupVolumeName(v.Name))) continue;
        const id = v.Labels?.[LABEL_INSTANCE];
        const size = v.UsageData?.Size;
        if (!id || !v.Labels?.[LABEL_MANAGED] || typeof size !== 'number' || size < 0) continue;
        usage.set(id.toLowerCase(), size);
      }
      return usage;
    });
  }

  /** Writes the managed `model:` and `webapp:` blocks and the lean-start defaults into the (stopped) container's data volume, keeping the rest of the file. */
  private async applyConfig(name: string, model: ModelConfig | null | undefined, webapp: WebappConfig | undefined, leanStart: boolean): Promise<void> {
    const c = this.docker.getContainer(name);
    const read = async (file: string): Promise<string | null> => {
      try {
        const stream = await c.getArchive({ path: `${DATA_MOUNT}/${file}` });
        return readFirstFile(await collectCapped(stream as AsyncIterable<Buffer>, MAX_CONFIG_BYTES));
      } catch (e) {
        if (statusCode(e) !== 404) throw e;
        return null;
      }
    };
    const existing = await read('config.yaml');
    let next: string | null = null;
    if (model !== undefined) next = applyModelBlock(existing, model);
    if (webapp !== undefined) next = applyWebappBlock(next ?? existing, webapp) ?? next;
    if (leanStart) {
      try {
        // Only the variable names of the customer's .env are used, to keep a platform they configured switched on.
        next = applyLeanStart(next ?? existing, configuredEnvNames(await read('.env'))) ?? next;
      } catch (e) {
        // Saving memory is optional: a file that cannot be read must not block a create or an image upgrade.
        if (!(e instanceof ConfigUnreadableError)) throw e;
        this.logger.warn({ container: name }, 'lean start defaults skipped: configuration not readable');
      }
    }
    if (next === null) return;
    // uid/gid 10000 is the `hermes` user the image drops to (ADR 0002).
    await c.putArchive(buildTar('config.yaml', next, { uid: 10000, gid: 10000, mode: 0o644 }), { path: DATA_MOUNT });
  }

  private async findContainer(instanceId: string): Promise<boolean> {
    try {
      await this.docker.getContainer(containerName(instanceId)).inspect();
      return true;
    } catch (e) {
      if (statusCode(e) === 404) return false;
      throw e;
    }
  }

  private async volumeExists(instanceId: string): Promise<boolean> {
    try {
      await this.docker.getVolume(volumeName(instanceId)).inspect();
      return true;
    } catch (e) {
      if (statusCode(e) === 404) return false;
      throw e;
    }
  }

  /**
   * Creates the tenant volume with its size quota. Returns the quota in MB (null when there is none).
   * An existing volume without a quota is refused while quotas are enforced: it must never run unbounded.
   */
  private async ensureVolume(spec: RuntimeSpec): Promise<number | null> {
    const name = volumeName(spec.instanceId);
    const enforce = spec.diskQuota === 'enforce';
    let existing: Docker.VolumeInspectInfo | null = null;
    try {
      existing = await this.docker.getVolume(name).inspect();
    } catch (e) {
      if (statusCode(e) !== 404) throw e;
    }
    if (existing) {
      const quota = readVolumeQuotaMb(existing);
      if (enforce && quota === null) throw new VolumeQuotaMissingError();
      return quota;
    }
    try {
      await this.docker.createVolume({
        Name: name,
        Labels: { [LABEL_MANAGED]: 'true', [LABEL_INSTANCE]: spec.instanceId, [LABEL_TENANT]: spec.tenantId },
        ...(enforce ? { Driver: 'local', DriverOpts: sizedVolumeOpts(spec.limits.storageMb) } : {}),
      });
    } catch (e) {
      if (enforce && isQuotaUnsupported(e)) throw new VolumeQuotaMissingError();
      throw e;
    }
    return enforce ? spec.limits.storageMb : null;
  }

  /**
   * Creates the tenant network with the bridge name the host egress ruleset matches. With the policy
   * enforced, a network that exists without that name is never reused: Docker cannot rename a bridge in
   * place, and a container on it would bypass the rules.
   */
  private async ensureNetwork(spec: RuntimeSpec): Promise<void> {
    const name = networkName(spec.instanceId);
    const enforce = spec.egressPolicy === 'enforce';
    const wanted = bridgeName(spec.instanceId);
    const checkExisting = (n: Docker.NetworkInspectInfo): void => {
      if (enforce && n.Options?.[BRIDGE_NAME_OPTION] !== wanted) throw new NetworkPolicyMissingError();
    };
    try {
      checkExisting(await this.docker.getNetwork(name).inspect());
      return;
    } catch (e) {
      if (statusCode(e) !== 404) throw e;
    }
    try {
      // Docker's default address pool only holds 31 networks. Give new tenant networks an explicit
      // subnet from our own range, skipping any subnet already in use by another Docker network.
      const lister = this.docker as unknown as {
        listNetworks?: () => Promise<Array<{ IPAM?: { Config?: Array<{ Subnet?: string }> | null } | null }>>;
      };
      const used = typeof lister.listNetworks === 'function' ? networkSubnets(await lister.listNetworks()) : new Set<string>();
      await this.docker.createNetwork(buildNetworkConfig(spec.instanceId, spec.tenantId, tenantNetworkSubnet(spec.instanceId, used)));
    } catch (e) {
      if (statusCode(e) === 409) {
        // Lost a race with a concurrent ensure: judge the winner, never retry.
        checkExisting(await this.docker.getNetwork(name).inspect());
        return;
      }
      // Docker answers 403 when another network already owns this bridge name.
      if (enforce && statusCode(e) === 403 && /same bridge name/i.test((e as Error).message ?? '')) {
        this.logger.warn({ instanceId: spec.instanceId, reason: 'bridge_name_conflict' }, 'tenant bridge name already in use');
        throw new NetworkPolicyMissingError('Tenant bridge name is already in use');
      }
      throw e;
    }
  }

  private async ensureImage(image: string): Promise<void> {
    try {
      await this.docker.getImage(image).inspect();
    } catch (e) {
      if (statusCode(e) !== 404) throw e;
      await new Promise<void>((resolve, reject) => {
        this.docker.pull(image, (err: Error | null, stream: NodeJS.ReadableStream) => {
          if (err) return reject(err);
          this.docker.modem.followProgress(stream, (e2: Error | null) => (e2 ? reject(e2) : resolve()));
        });
      });
    }
  }
}
