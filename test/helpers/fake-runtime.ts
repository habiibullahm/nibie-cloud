import { ImageBackupError, ImageRestoreError, NetworkPolicyMissingError, VolumeQuotaMissingError } from '../../src/shared/errors.js';
import { backupVolumeName } from '../../src/modules/runtime/hardening.js';
import {
  AUTH_REJECTED_DETAIL,
  type DiskQuotaMode, type EgressPolicyMode, type HealthResult, type RuntimeInspection, type RuntimeManager, type RuntimeSpec,
  type VolumeBackupResult, type VolumeBackupSpec, type VolumeRestoreSpec,
} from '../../src/modules/runtime/types.js';

/**
 * In-memory RuntimeManager for tests that care about what the control plane asks the runtime
 * for (specs, probe keys), not about Docker. Mirrors the real manager's key semantics: the key a
 * container was created with is fixed at creation, and only that key is accepted afterwards.
 */
export class FakeRuntime implements RuntimeManager {
  readonly ensured: RuntimeSpec[] = [];
  readonly probeKeys: (string | undefined)[] = [];
  /** When true, every authenticated probe is answered like a gateway that rejects the key. */
  rejectKey = false;
  restarts = 0;
  /** The quota `ensure()` reports for the volume (what a real manager read from Docker). */
  volumeQuotaMb: number | null = null;
  /** When true `ensure()` refuses like a manager that found an unquotaed volume while enforcing. */
  quotaMissing = false;
  /** When true `ensure()` refuses like a manager that found a tenant network without the policy bridge name. */
  networkPolicyMissing = false;
  /** Used bytes per instance id, as `volumeUsage()` reports them. */
  readonly usage = new Map<string, number>();
  /** When set, `volumeUsage()` throws it (e.g. a RuntimeUnavailableError). */
  usageError: Error | null = null;
  /** When false, `imageAvailable()` refuses the image (default true so unrelated tests need no setup). */
  imageIsAvailable = true;
  /** When true, `backupVolume()` fails like an archive/verify error. */
  backupFailure = false;
  /** When true, `restoreVolume()` fails. */
  restoreFailure = false;
  /** When true, `recreate()` fails like a Docker error after the old container has been removed. */
  recreateFailure = false;
  readonly backups = new Map<string, { ref: string; files: Map<string, string>; verifiedAt: Date; fileCount: number }>();
  readonly volumeFiles = new Map<string, Map<string, string>>();
  readonly restoredBackups: string[] = [];
  readonly removedBackupVolumes: string[] = [];
  private readonly containers = new Map<string, { key: string | undefined; running: boolean; image: string }>();

  async ensure(spec: RuntimeSpec): Promise<{ hostPort: number | null; volumeQuotaMb: number | null }> {
    this.ensured.push(spec);
    if (this.networkPolicyMissing) throw new NetworkPolicyMissingError();
    if (this.quotaMissing) throw new VolumeQuotaMissingError();
    if (!this.containers.has(spec.instanceId)) {
      this.containers.set(spec.instanceId, { key: spec.apiServerKey, running: false, image: spec.image });
    }
    return { hostPort: null, volumeQuotaMb: this.volumeQuotaMb };
  }

  /** Lines `logs()` returns (the tail is applied like the real manager does). */
  logLines: string[] = [];
  lastLogTail = 0;

  async logs(id: string, opts: { tail: number }): Promise<string[]> {
    this.lastLogTail = opts.tail;
    return this.containers.has(id) ? this.logLines.slice(-opts.tail) : [];
  }

  /** Every spec `recreate()` was called with, so tests can see which environment a container would get. */
  readonly recreated: RuntimeSpec[] = [];

  async recreate(spec: RuntimeSpec): Promise<{ hostPort: number | null; volumeQuotaMb: number | null }> {
    this.recreated.push(spec);
    this.containers.delete(spec.instanceId);
    if (this.recreateFailure) throw new Error('recreate failed');
    return this.ensure(spec);
  }

  /** Mirrors the real manager: refuses only when quotas are enforced and the volume has none. */
  async assertVolumeQuota(_id: string, mode: DiskQuotaMode): Promise<void> {
    if (mode === 'enforce' && this.quotaMissing) throw new VolumeQuotaMissingError();
  }

  /** Mirrors the real manager: refuses only when the policy is enforced and the network lacks the name. */
  async assertNetworkPolicy(_id: string, mode: EgressPolicyMode): Promise<void> {
    if (mode === 'enforce' && this.networkPolicyMissing) throw new NetworkPolicyMissingError();
  }

  async start(id: string): Promise<void> {
    const c = this.containers.get(id);
    if (c) c.running = true;
  }

  async stop(id: string): Promise<void> {
    const c = this.containers.get(id);
    if (c) c.running = false;
  }

  async restart(id: string): Promise<void> {
    this.restarts += 1;
    await this.start(id);
  }

  /** Simulates the container disappearing (crash plus removal) while the volume survives. */
  vanish(id: string): void {
    this.containers.delete(id);
  }

  /** Simulates the container being present with a specific image (used by interrupted-job reconciliation). */
  setContainer(id: string, o: { image: string; running: boolean; key?: string | undefined }): void {
    this.containers.set(id, { key: o.key, running: o.running, image: o.image });
  }

  async inspect(id: string): Promise<RuntimeInspection> {
    const c = this.containers.get(id);
    return {
      state: !c ? 'absent' : c.running ? 'running' : 'created',
      exitCode: null, oomKilled: false, startedAt: c?.running ? new Date() : null,
      hostPort: c?.running ? 40000 : null, volumePresent: true, image: c?.image ?? null,
    };
  }

  async checkHealth(id: string, apiServerKey?: string): Promise<HealthResult> {
    this.probeKeys.push(apiServerKey);
    const c = this.containers.get(id);
    if (!c?.running) return { ok: false, latencyMs: 0, detail: 'runtime not running' };
    if (apiServerKey !== undefined && (this.rejectKey || apiServerKey !== c.key)) {
      return { ok: false, latencyMs: 0, detail: AUTH_REJECTED_DETAIL };
    }
    return { ok: true, latencyMs: 0, detail: 'HTTP 200' };
  }

  async volumeUsage(): Promise<Map<string, number>> {
    if (this.usageError) throw this.usageError;
    return new Map(this.usage);
  }

  async remove(id: string): Promise<void> {
    this.containers.delete(id);
  }

  async imageAvailable(_id: string, _image: string): Promise<boolean> {
    return this.imageIsAvailable;
  }

  async backupVolume(spec: VolumeBackupSpec): Promise<VolumeBackupResult> {
    if (this.backupFailure) throw new ImageBackupError();
    const ref = backupVolumeName(spec.instanceId);
    const files = new Map(this.volumeFiles.get(spec.instanceId) ?? []);
    const backup = { ref, files, verifiedAt: new Date(), fileCount: files.size };
    this.backups.set(spec.instanceId, backup);
    return { ref, verifiedAt: backup.verifiedAt, fileCount: backup.fileCount };
  }

  async restoreVolume(spec: VolumeRestoreSpec): Promise<void> {
    if (this.restoreFailure) throw new ImageRestoreError();
    const backup = this.backups.get(spec.instanceId);
    if (!backup || backup.ref !== spec.backupRef) throw new ImageRestoreError();
    const restored = new Map(backup.files);
    // Mirror Docker restore: the live volume's .env files are excluded from backups but kept across restore.
    for (const [path, content] of this.volumeFiles.get(spec.instanceId) ?? []) {
      const base = path.split('/').at(-1) ?? '';
      if (base === '.env' || base.startsWith('.env.')) restored.set(path, content);
    }
    this.volumeFiles.set(spec.instanceId, restored);
    this.restoredBackups.push(spec.backupRef);
  }

  async removeBackupVolume(instanceId: string): Promise<void> {
    this.removedBackupVolumes.push(backupVolumeName(instanceId));
    this.backups.delete(instanceId);
  }
}
