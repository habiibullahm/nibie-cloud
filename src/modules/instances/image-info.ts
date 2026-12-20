import type { ImageUpgrade, ImageUpgradeStatus, Instance, PrismaClient } from '@prisma/client';
import type { Config } from '../../config/env.js';
import { ConflictError } from '../../shared/errors.js';

/** Upgrade states that hold the instance busy and block conflicting lifecycle/config operations. */
export const ACTIVE_IMAGE_UPGRADE_STATUSES: readonly ImageUpgradeStatus[] = [
  'PENDING', 'BACKING_UP', 'UPGRADING', 'VERIFYING', 'ROLLING_BACK',
];

export const ACTIVE_IMAGE_UPGRADE_STATUS_SET: ReadonlySet<ImageUpgradeStatus> = new Set(ACTIVE_IMAGE_UPGRADE_STATUSES);

export type ImageUiState = 'up_to_date' | 'update_available' | 'updating' | 'update_failed';

export interface ImageInfo {
  currentImage: string;
  currentLabel: string;
  stableImage: string;
  stableLabel: string;
  status: ImageUiState;
  upgradeId: string | null;
  upgradeStatus: ImageUpgradeStatus | null;
  errorCode: string | null;
  /** Whether the running image is in MOBILE_ACCESS_IMAGES (Web & Mobile Access supported). */
  webMobileSupported: boolean;
  /** Whether the approved stable image is in MOBILE_ACCESS_IMAGES. */
  stableWebMobileSupported: boolean;
  /** Whether an operator can request an upgrade now (not current/busy and the runtime node/agent is eligible). */
  upgradeEligible: boolean;
  /** Machine-readable reason when upgradeEligible is false; null otherwise. */
  upgradeBlockedReason: string | null;
  /** Present only for the designated founder-owned canary instance when candidate mode is configured. */
  candidateImage?: string | null;
  candidateLabel?: string | null;
  canary?: boolean;
  candidateWebMobileSupported?: boolean;
}

export interface ImageInfoConfig {
  stableImage: string;
  stableLabel: string;
  mobileAccessImages: readonly string[];
  candidateImage?: string | null;
  candidateLabel?: string | null;
  canaryInstanceId?: string | null;
  canaryOwnerEmails?: readonly string[];
  production?: boolean;
  /** Runtime node readiness used to exclude offline nodes and outdated runtime agents from upgrade eligibility. */
  nodeEligibility?: (nodeId: string) => { eligible: boolean; reason: string | null };
}

/** True when at least one member email belongs to the configured admin/founder owner list (fails closed in production). */
export function isCanaryOwner(memberEmails: readonly string[], ownerEmails?: readonly string[], production = false): boolean {
  const allowed = new Set((ownerEmails ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean));
  if (allowed.size === 0) return !production;
  return memberEmails.some((e) => allowed.has(e.trim().toLowerCase()));
}

/** Single builder shared by main.ts and admin-routes.ts so image/canary resolution cannot drift. */
export function imageInfoConfigFrom(config: Config, nodeEligibility?: ImageInfoConfig['nodeEligibility']): ImageInfoConfig {
  return {
    stableImage: config.stableImage ?? config.hermesImage,
    stableLabel: config.stableImageLabel ?? config.hermesImage,
    mobileAccessImages: config.mobileAccess?.images ?? [],
    candidateImage: config.candidateImage ?? null,
    candidateLabel: config.candidateImageLabel ?? null,
    canaryInstanceId: config.canaryInstanceId ?? null,
    canaryOwnerEmails: config.adminEmails,
    production: config.nodeEnv === 'production',
    ...(nodeEligibility ? { nodeEligibility } : {}),
  };
}

/** Maps a fleet node status to upgrade eligibility; offline nodes and outdated agents are never eligible. */
export function nodeUpgradeEligibilityFor(
  nodeStatus: (nodeId: string) => { online: boolean; reason?: 'node_offline' | 'agent_outdated' | null } | undefined,
  nodeId: string,
): { eligible: boolean; reason: string | null } {
  const status = nodeStatus(nodeId);
  if (!status) return { eligible: false, reason: 'node_offline' };
  if (status.online) return { eligible: true, reason: null };
  return { eligible: false, reason: status.reason === 'agent_outdated' ? 'runtime_agent_outdated' : 'node_offline' };
}

/** A short, public label for an image reference; never exposes a full credential or host path. */
export function imageLabel(
  image: string,
  stableImage: string,
  stableLabel: string,
  candidateImage?: string | null,
  candidateLabel?: string | null,
): string {
  if (image === stableImage) return stableLabel;
  if (candidateImage && image === candidateImage) return candidateLabel ?? imageLabel(image, stableImage, stableLabel);
  const at = image.indexOf('@sha256:');
  if (at >= 0) return `sha256:${image.slice(at + 8, at + 20)}`;
  return image;
}

export function isImageUpgradeActive(status: ImageUpgradeStatus | null | undefined): boolean {
  return status !== null && status !== undefined && ACTIVE_IMAGE_UPGRADE_STATUS_SET.has(status);
}

export function imageInfoFor(
  instance: Pick<Instance, 'image' | 'nodeId'> & { id?: string; ownerEmails?: readonly string[] },
  latest: Pick<ImageUpgrade, 'id' | 'status' | 'toImage' | 'fromImage' | 'errorCode'> | null | undefined,
  cfg: ImageInfoConfig,
): ImageInfo {
  const supported = new Set(cfg.mobileAccessImages);
  const canaryConfigured = Boolean(cfg.canaryInstanceId);
  const isCanaryId = Boolean(cfg.canaryInstanceId && instance.id && instance.id === cfg.canaryInstanceId);
  const enforceOwner = Boolean(cfg.production || (cfg.canaryOwnerEmails && cfg.canaryOwnerEmails.length > 0));
  const canaryOwned = isCanaryId && (!enforceOwner || isCanaryOwner(instance.ownerEmails ?? [], cfg.canaryOwnerEmails, cfg.production));
  const hasCandidate = Boolean(canaryOwned && cfg.candidateImage);
  const targetImage = hasCandidate ? cfg.candidateImage! : cfg.stableImage;
  let status: ImageUiState;
  let upgradeId: string | null = null;
  let upgradeStatus: ImageUpgradeStatus | null = null;
  let errorCode: string | null = null;
  if (instance.image === targetImage) {
    status = 'up_to_date';
  } else if (latest && isImageUpgradeActive(latest.status)) {
    status = 'updating';
    upgradeId = latest.id;
    upgradeStatus = latest.status;
  } else if (
    latest &&
    (latest.status === 'FAILED' || latest.status === 'ROLLBACK_FAILED' || (latest.status === 'ROLLED_BACK' && latest.errorCode !== 'manual_rollback')) &&
    latest.toImage === targetImage
  ) {
    status = 'update_failed';
    upgradeId = latest.id;
    upgradeStatus = latest.status;
    errorCode = latest.errorCode;
  } else {
    status = 'update_available';
  }
  const node = cfg.nodeEligibility?.(instance.nodeId);
  let upgradeEligible = true;
  let upgradeBlockedReason: string | null = null;
  if (isCanaryId && !canaryOwned) {
    upgradeEligible = false;
    upgradeBlockedReason = 'canary_owner_required';
  } else if (status === 'up_to_date') {
    upgradeEligible = false;
    upgradeBlockedReason = 'image_up_to_date';
  } else if (status === 'updating') {
    upgradeEligible = false;
    upgradeBlockedReason = 'upgrade_in_progress';
  } else if (canaryConfigured && !isCanaryId) {
    upgradeEligible = false;
    upgradeBlockedReason = 'canary_restricted';
  } else if (node && !node.eligible) {
    upgradeEligible = false;
    upgradeBlockedReason = node.reason ?? 'node_offline';
  }
  return {
    currentImage: instance.image,
    currentLabel: imageLabel(
      instance.image,
      cfg.stableImage,
      cfg.stableLabel,
      hasCandidate ? cfg.candidateImage : null,
      hasCandidate ? cfg.candidateLabel : null,
    ),
    stableImage: cfg.stableImage,
    stableLabel: cfg.stableLabel,
    status,
    upgradeId,
    upgradeStatus,
    errorCode,
    webMobileSupported: supported.has(instance.image),
    stableWebMobileSupported: supported.has(cfg.stableImage),
    upgradeEligible,
    upgradeBlockedReason,
    ...(canaryOwned
      ? {
          canary: true,
          ...(hasCandidate
            ? {
                candidateImage: cfg.candidateImage!,
                candidateLabel: cfg.candidateLabel ?? imageLabel(cfg.candidateImage!, cfg.stableImage, cfg.stableLabel),
                candidateWebMobileSupported: supported.has(cfg.candidateImage!),
              }
            : {}),
        }
      : {}),
  };
}

/** Loads the newest upgrade row per instance (and the newest active row when present) for list views. */
export async function loadImageInfos(
  prisma: PrismaClient,
  instances: Array<Pick<Instance, 'id' | 'image' | 'nodeId'> & { ownerEmails?: readonly string[] }>,
  cfg: ImageInfoConfig,
): Promise<Map<string, ImageInfo>> {
  const result = new Map<string, ImageInfo>();
  if (instances.length === 0) return result;
  const rows = await prisma.imageUpgrade.findMany({
    where: { instanceId: { in: instances.map((i) => i.id) } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true, instanceId: true, status: true, toImage: true, fromImage: true, errorCode: true },
  });
  const enforceOwner = Boolean(cfg.production || (cfg.canaryOwnerEmails && cfg.canaryOwnerEmails.length > 0));
  let fetchedCanaryOwners: string[] | null = null;
  if (cfg.canaryInstanceId && enforceOwner) {
    const match = instances.find((i) => i.id === cfg.canaryInstanceId);
    if (match && match.ownerEmails === undefined) {
      const row = await prisma.instance.findUnique({
        where: { id: match.id },
        select: { tenant: { select: { members: { select: { user: { select: { email: true } } } } } } },
      });
      fetchedCanaryOwners = row?.tenant.members.map((m) => m.user.email) ?? [];
    }
  }
  const latestBy = new Map<string, (typeof rows)[number]>();
  const activeBy = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    if (!latestBy.has(row.instanceId)) latestBy.set(row.instanceId, row);
    if (!activeBy.has(row.instanceId) && isImageUpgradeActive(row.status)) activeBy.set(row.instanceId, row);
  }
  for (const inst of instances) {
    const active = activeBy.get(inst.id);
    const latest = active ?? latestBy.get(inst.id) ?? null;
    const ownerEmails = inst.ownerEmails ?? (inst.id === cfg.canaryInstanceId && fetchedCanaryOwners !== null ? fetchedCanaryOwners : undefined);
    result.set(inst.id, imageInfoFor(ownerEmails !== undefined ? { ...inst, ownerEmails } : inst, latest, cfg));
  }
  return result;
}

/** Blocks a start/stop/restart/delete/config change while any managed image upgrade is active for the instance. */
export async function assertNoActiveImageUpgrade(prisma: PrismaClient, instanceId: string): Promise<void> {
  const active = await prisma.imageUpgrade.findFirst({
    where: { instanceId, status: { in: [...ACTIVE_IMAGE_UPGRADE_STATUSES] } },
    select: { id: true, status: true },
  });
  if (active) throw new ConflictError('A Hermes image upgrade is in progress for this instance', 'image_upgrade_in_progress');
}
