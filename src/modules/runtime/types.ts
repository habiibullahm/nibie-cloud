import type { ModelConfig, WebappConfig } from './hermes-config.js';

export interface ResourceLimits {
  cpuMillis: number;
  memoryMb: number;
  pids: number;
  /** Persistent volume quota in MB, enforced by the kernel when the volume is created. */
  storageMb: number;
}

export type SupportedRuntime = 'runc' | 'runsc';

/** `enforce`: tenant volumes are created with a size quota and never run without one. */
export type DiskQuotaMode = 'enforce' | 'off';

/** `enforce`: tenant networks must carry the `hn` bridge name the host ruleset matches. */
export type EgressPolicyMode = 'enforce' | 'off';

export interface RuntimeSpec {
  instanceId: string;
  tenantId: string;
  image: string;
  limits: ResourceLimits;
  diskQuota: DiskQuotaMode;
  egressPolicy: EgressPolicyMode;
  env: Record<string, string>;
  runtime?: SupportedRuntime;
  /**
   * Explicit IPv4 DNS resolvers for the container (Docker `Dns`). Unset: Docker's own embedded
   * resolver, which does not work inside a `runsc` sandbox (see `HERMES_DNS_RESOLVERS`).
   */
  dns?: string[];
  apiServerKey?: string;
  /**
   * Platform-managed `model:` block for `/opt/data/config.yaml` (ADR 0003). Applied only when the container
   * is created (`ensure` of a new container, or `recreate`). `undefined`: leave the file alone. `null`: remove
   * a block the platform wrote earlier. The provider key itself is never here; it travels in `env`.
   */
  modelConfig?: ModelConfig | null;
  /**
   * Platform-managed `webapp:` block (Mobile & Web Access), applied like `modelConfig`. `enabled`: the Webapp
   * listener is configured and its container port is published on `127.0.0.1:hostPort` only. `enabled: false`:
   * a block the platform wrote is switched off. `undefined`: leave the file alone.
   */
  webapp?: WebappConfig;
  /**
   * Memory-saving start for Hermes v1.x (`HERMES_LEAN_START_IMAGES`): no warm-up at boot, and unused chat platforms and
   * optional default plugins are switched off once in `config.yaml`. Applied, like `modelConfig`, when the container is created.
   */
  leanStart?: boolean;
}

export type RuntimeState = 'absent' | 'created' | 'running' | 'exited' | 'restarting' | 'dead';

export interface RuntimeInspection {
  state: RuntimeState;
  exitCode: number | null;
  oomKilled: boolean;
  startedAt: Date | null;
  hostPort: number | null;
  volumePresent: boolean;
  /** Image reference the existing container was created from (`null` when absent). */
  image: string | null;
}

/** A verified, crash-consistent archive of a tenant volume, held outside the tenant volume during an upgrade. */
export interface VolumeBackupSpec {
  instanceId: string;
  tenantId: string;
  backupId: string;
  /** Image used for the short-lived archive helper (already present, pinned by digest in production). */
  image: string;
  storageMb: number;
  diskQuota: DiskQuotaMode;
  runtime?: SupportedRuntime;
}

export interface VolumeBackupResult {
  /** Docker volume name holding `data.tar`, `verified` and `count`; only `hermes-upgrade-backup-<uuid>`. */
  ref: string;
  verifiedAt: Date;
  fileCount: number;
}

export interface VolumeRestoreSpec {
  instanceId: string;
  tenantId: string;
  backupRef: string;
  image: string;
  runtime?: SupportedRuntime;
}

/** `HealthResult.detail` when the gateway answered 401 to the key we sent: restarting cannot fix that. */
export const AUTH_REJECTED_DETAIL = 'auth rejected';

export interface HealthResult {
  ok: boolean;
  latencyMs: number;
  detail: string;
  /** Metadata-only signal that `/api/sessions` returned at least one session (no content read or stored). */
  hasSessions?: boolean;
}

/**
 * The only seam through which the rest of the platform touches containers (PRD 6.3).
 * All operations are keyed by instance UUID; callers never pass container ids,
 * host paths or Docker parameters.
 */
export interface RuntimeManager {
  /**
   * Idempotent: ensures network, volume and an (unstarted) container exist. `volumeQuotaMb` is the
   * quota the volume actually has (null when none).
   */
  ensure(spec: RuntimeSpec): Promise<{ hostPort: number | null; volumeQuotaMb: number | null }>;
  /**
   * Fail-closed guard for the paths that start an existing container without `ensure()` (user start or
   * restart, reconciler restart): throws `VolumeQuotaMissingError` when `mode` is `enforce` and the
   * tenant volume is absent or has no quota. Does nothing when `mode` is `off`.
   */
  assertVolumeQuota(instanceId: string, mode: DiskQuotaMode): Promise<void>;
  /**
   * Removes the container (network and volume stay) and creates it again from `spec`, so a changed
   * environment or model block takes effect. Does not start it. Idempotent like `ensure`.
   */
  recreate(spec: RuntimeSpec): Promise<{ hostPort: number | null; volumeQuotaMb: number | null }>;
  /**
   * Fail-closed guard for the paths that start an existing container without `ensure()`: throws
   * `NetworkPolicyMissingError` when `mode` is `enforce` and the tenant network is absent or lacks the
   * `hn` bridge name the host ruleset matches (a network created before the policy existed). Does
   * nothing when `mode` is `off`.
   */
  assertNetworkPolicy(instanceId: string, mode: EgressPolicyMode): Promise<void>;
  /**
   * Last `tail` lines of the container's output (stdout and stderr), oldest first. Empty when no container
   * exists. Raw: callers must redact before showing it to anyone.
   */
  logs(instanceId: string, opts: { tail: number }): Promise<string[]>;
  start(instanceId: string): Promise<void>;
  /** No-op if already stopped or absent. */
  stop(instanceId: string, timeoutSec?: number): Promise<void>;
  restart(instanceId: string): Promise<void>;
  /** `state: 'absent'` when no container exists. */
  inspect(instanceId: string): Promise<RuntimeInspection>;
  checkHealth(instanceId: string, apiServerKey?: string): Promise<HealthResult>;
  /**
   * Used bytes per tenant volume, keyed by instance id, from a single Docker call. Volumes whose size
   * is unknown or negative are omitted (never reported as 0). Expensive (walks every volume), so
   * callers poll it slowly.
   */
  volumeUsage(): Promise<Map<string, number>>;
  /** No-op if absent. Volume is kept unless `deleteVolume` is true. */
  remove(instanceId: string, opts: { deleteVolume: boolean }): Promise<void>;
  /** True when the pinned image is already present on the node that hosts the instance. */
  imageAvailable(instanceId: string, image: string): Promise<boolean>;
  /** Archives the tenant volume to the per-instance upgrade backup volume and verifies the archive. Idempotent. */
  backupVolume(spec: VolumeBackupSpec): Promise<VolumeBackupResult>;
  /** Replaces the tenant volume's contents from a verified upgrade backup. Never deletes the tenant volume. */
  restoreVolume(spec: VolumeRestoreSpec): Promise<void>;
  /** Removes only the temporary `hermes-upgrade-backup-<uuid>` volume. Refuses every other name. */
  removeBackupVolume(instanceId: string): Promise<void>;
}
