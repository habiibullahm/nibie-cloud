import type Docker from 'dockerode';
import { createHash } from 'node:crypto';
import { DNS_RESOLV_SUBPATH, DNS_RESOLV_VOLUME } from './dns-resolv-conf.js';
import { ValidationError } from '../../shared/errors.js';
import { WEBAPP_PORT } from './hermes-config.js';
import type { RuntimeSpec } from './types.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const CONTAINER_PORT = 8642;
export const DATA_MOUNT = '/opt/data';
export const LABEL_MANAGED = 'hermes.cloud/managed';
export const LABEL_INSTANCE = 'hermes.cloud/instance-id';
export const LABEL_TENANT = 'hermes.cloud/tenant-id';
export const LABEL_PURPOSE = 'hermes.cloud/purpose';
export const UPGRADE_BACKUP_PURPOSE = 'image-upgrade-backup';

/**
 * Capabilities the official `nousresearch/hermes-agent` image needs from its s6-overlay init.
 * Empirically determined on nibie-cloud (Milestone 2.2 canary matrix): with `CapDrop: ['ALL']`
 * and nothing re-added, cont-init dies with
 *   s6-applyuidgid: fatal: unable to set supplementary group list: Operation not permitted
 *   chown: changing ownership of '/run/hermes-service': Operation not permitted
 * and the container exit-loops. Adding exactly these eight makes the gateway reach ACTIVE with
 * authenticated HTTP 200. Removing any of SETUID/SETGID/CHOWN/DAC_OVERRIDE/FOWNER breaks boot.
 */
export const S6_REQUIRED_CAPS = [
  'SETUID',
  'SETGID',
  'CHOWN',
  'DAC_OVERRIDE',
  'FOWNER',
  'KILL',
  'AUDIT_WRITE',
  'SETFCAP',
] as const;

/**
 * tmpfs mounts required for a read-only root filesystem. s6-overlay writes its supervision tree
 * to /run and its service definitions under /var/run; without these a `--read-only` container
 * dies with `s6-rmrf: fatal: unable to remove /run/s6: Read-only file system` (verified).
 */
export const S6_TMPFS: Record<string, string> = {
  '/run': 'rw,exec,nosuid,size=64m',
  '/tmp': 'rw,noexec,nosuid,size=64m',
  '/var/run': 'rw,exec,nosuid,size=16m',
};

/**
 * Bounds container log files on the host (outside the volume quota): worst case about 30 MB per
 * tenant. Without this the json-file driver grows without limit.
 */
export const LOG_CONFIG = {
  Type: 'json-file',
  Config: { 'max-size': '10m', 'max-file': '3' },
} as const;

function uuid(id: string): string {
  if (!UUID.test(id)) throw new ValidationError('Invalid instance id');
  return id.toLowerCase();
}

/** Docker resource names derive only from instance UUIDs, never customer text. */
export const containerName = (id: string): string => `hermes-${uuid(id)}`;
export const volumeName = (id: string): string => `hermes-data-${uuid(id)}`;
export const networkName = (id: string): string => `hermes-net-${uuid(id)}`;
/** Short-lived helper container used only to archive/restore a tenant volume during a managed image upgrade. */
export const upgradeContainerName = (id: string): string => `hermes-upgrade-${uuid(id)}`;
/** One temporary backup volume per instance; overwritten by the next upgrade and never a tenant data volume. */
export const backupVolumeName = (id: string): string => `hermes-upgrade-backup-${uuid(id)}`;
export const isBackupVolumeName = (name: string): boolean => /^hermes-upgrade-backup-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(name);

export const BRIDGE_NAME_OPTION = 'com.docker.network.bridge.name';

/**
 * Linux interface name of a tenant's bridge: `hn` plus the first 12 hex characters of the instance
 * UUID (14 characters, under the 15 character limit). The host ruleset in `ops/egress/` matches the
 * `hn` prefix, so every tenant network must carry exactly this name.
 */
export const bridgeName = (id: string): string => `hn${uuid(id).replace(/-/g, '').slice(0, 12)}`;

/** 10.128.0.0/10 split into 16384 /24 networks, outside Docker's default pools and the host LAN. */
const TENANT_SUBNET_COUNT = 16_384;

export function networkSubnets(
  networks: Array<{ IPAM?: { Config?: Array<{ Subnet?: string }> | null } | null }>,
): Set<string> {
  const used = new Set<string>();
  for (const n of networks) for (const c of n.IPAM?.Config ?? []) if (c.Subnet) used.add(c.Subnet);
  return used;
}

/** Deterministic first free /24 for a tenant network; Docker's default pool exhausts at 31 networks. */
export function tenantNetworkSubnet(instanceId: string, used: ReadonlySet<string> = new Set()): string {
  const id = uuid(instanceId);
  const start = createHash('sha256').update('tenant-network:' + id).digest().readUInt16BE(0) % TENANT_SUBNET_COUNT;
  for (let i = 0; i < TENANT_SUBNET_COUNT; i++) {
    const index = (start + i) % TENANT_SUBNET_COUNT;
    const subnet = `10.${128 + (index >> 8)}.${index & 255}.0/24`;
    if (!used.has(subnet)) return subnet;
  }
  throw new Error('No free tenant subnet');
}

/** Tenant network: its own bridge with the policy-matched name, ICC off and IPv6 off. */
export function buildNetworkConfig(instanceId: string, tenantId?: string, subnet?: string): Docker.NetworkCreateOptions {
  const id = uuid(instanceId);
  return {
    Name: networkName(id),
    Driver: 'bridge',
    EnableIPv6: false,
    ...(subnet ? { IPAM: { Driver: 'default', Config: [{ Subnet: subnet }] } } : {}),
    Options: {
      [BRIDGE_NAME_OPTION]: bridgeName(id),
      'com.docker.network.bridge.enable_icc': 'false',
    },
    Labels: {
      [LABEL_MANAGED]: 'true',
      [LABEL_INSTANCE]: id,
      ...(tenantId ? { [LABEL_TENANT]: uuid(tenantId) } : {}),
    },
  };
}

export function buildContainerConfig(spec: RuntimeSpec): Docker.ContainerCreateOptions {
  const id = uuid(spec.instanceId);
  uuid(spec.tenantId);
  const { cpuMillis, memoryMb, pids, storageMb } = spec.limits;
  if (!Number.isInteger(cpuMillis) || cpuMillis < 50) throw new ValidationError('cpuMillis must be an integer >= 50');
  if (!Number.isInteger(memoryMb) || memoryMb < 32) throw new ValidationError('memoryMb must be an integer >= 32');
  if (!Number.isInteger(pids) || pids < 8) throw new ValidationError('pids must be an integer >= 8');
  if (!Number.isInteger(storageMb) || storageMb < 64) throw new ValidationError('storageMb must be an integer >= 64');

  for (const key of Object.keys(spec.env)) {
    if (/^DOCKER_/i.test(key)) throw new ValidationError('Environment key not allowed');
  }
  const webappPort = spec.webapp?.enabled ? spec.webapp.hostPort : null;
  if (webappPort !== null && (!Number.isInteger(webappPort) || webappPort < 1024 || webappPort > 65535)) {
    throw new ValidationError('webapp.hostPort must be an integer between 1024 and 65535');
  }

  const envMap: Record<string, string> = { ...spec.env };
  if (!envMap.API_SERVER_HOST) {
    envMap.API_SERVER_HOST = '0.0.0.0';
  }
  if (!envMap.API_SERVER_PORT) {
    envMap.API_SERVER_PORT = String(CONTAINER_PORT);
  }
  if (spec.apiServerKey && !envMap.API_SERVER_KEY) {
    envMap.API_SERVER_KEY = spec.apiServerKey;
  }

  if (spec.leanStart) {
    // Hermes then loads the model SDK and tools with the first chat instead of at every boot.
    envMap.HERMES_STARTUP_WARMUP_TIMEOUT = '0';
  }

  const hostConfig: Docker.HostConfig = {
      Privileged: false,
      // The official image's s6-overlay init must create /run/hermes-service, drop privileges to
      // hermes (10000:10000) and chown the data volume. Those are exactly these capabilities,
      // verified by canary matrix on nibie-cloud (drop-all alone exit-loops with
      // "s6-applyuidgid: unable to set supplementary group list").
      CapDrop: ['ALL'],
      CapAdd: [...S6_REQUIRED_CAPS],
      SecurityOpt: ['no-new-privileges:true'],
      ReadonlyRootfs: true,
      Tmpfs: { ...S6_TMPFS },
      Memory: memoryMb * 1048576,
      MemorySwap: memoryMb * 1048576,
      NanoCpus: cpuMillis * 1_000_000,
      PidsLimit: pids,
      // Never `true`: the image is PID 1 with its own s6-overlay dispatcher.
      Init: false,
      RestartPolicy: { Name: 'no' },
      LogConfig: { Type: LOG_CONFIG.Type, Config: { ...LOG_CONFIG.Config } },
      Binds: [`${volumeName(id)}:${DATA_MOUNT}`],
      NetworkMode: networkName(id),
      // Loopback only: the Webapp is reached through the host's tunnel and proxy, never on a public interface.
      PortBindings: {
        [`${CONTAINER_PORT}/tcp`]: [{ HostIp: '127.0.0.1', HostPort: '0' }],
        ...(webappPort !== null ? { [`${WEBAPP_PORT}/tcp`]: [{ HostIp: '127.0.0.1', HostPort: String(webappPort) }] } : {}),
      },
    };

  if (spec.runtime) {
    hostConfig.Runtime = spec.runtime;
  }

  // Docker's embedded resolver (the loopback address it writes into /etc/resolv.conf) is not
  // reachable from inside a gVisor sandbox, so a runsc tenant gets no DNS unless it is pointed at a
  // real resolver directly (verified on a real runsc host, 2026-11-13: name lookups failed, lookups
  // by address did not).
  if (spec.dns && spec.dns.length > 0) {
    hostConfig.Dns = [...spec.dns];
  }

  // HostConfig.Dns above only changes what the embedded resolver forwards to; the container still
  // queries 127.0.0.11 first, and that embedded resolver is the part unreachable from inside a
  // gVisor sandbox (verified on a real runsc host, 2026-11-14: Dns was set correctly, resolv.conf
  // still said 127.0.0.11, and name lookups still failed while a raw query straight to a resolver
  // worked). Bypass the embedded resolver entirely by bind-mounting a real resolv.conf, seeded by
  // `ensureDnsResolvConf`, over the container's own.
  if (spec.runtime === 'runsc' && spec.dns && spec.dns.length > 0) {
    hostConfig.Mounts = [
      {
        Target: '/etc/resolv.conf',
        Source: DNS_RESOLV_VOLUME,
        Type: 'volume',
        ReadOnly: true,
        VolumeOptions: { Subpath: DNS_RESOLV_SUBPATH, NoCopy: false, Labels: {}, DriverConfig: { Name: '', Options: {} } },
      },
    ];
  }

  return {
    name: containerName(id),
    Image: spec.image,
    Cmd: ['gateway', 'run'],
    Env: Object.entries(envMap).map(([k, v]) => `${k}=${v}`),
    ExposedPorts: { [`${CONTAINER_PORT}/tcp`]: {}, ...(webappPort !== null ? { [`${WEBAPP_PORT}/tcp`]: {} } : {}) },
    Labels: {
      [LABEL_MANAGED]: 'true',
      [LABEL_INSTANCE]: id,
      [LABEL_TENANT]: spec.tenantId.toLowerCase(),
    },
    HostConfig: hostConfig,
  };
}
