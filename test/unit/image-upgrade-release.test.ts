import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/env.js';
import { imageInfoFor, nodeUpgradeEligibilityFor, type ImageInfoConfig } from '../../src/modules/instances/image-info.js';

const OLD_IMAGE = `nousresearch/hermes-agent@sha256:${'1'.repeat(64)}`;
const NEW_IMAGE = `nousresearch/hermes-agent@sha256:${'2'.repeat(64)}`;
const base = {
  DATABASE_URL: 'postgresql://u:p@127.0.0.1:5433/db',
  HERMES_IMAGE: OLD_IMAGE,
  ADMIN_TOKEN: 'a'.repeat(24),
  HERMES_MASTER_KEY: 'k'.repeat(32),
  HERMES_CANARY_IMAGE: `alpine@sha256:${'a'.repeat(64)}`,
};
const config: ImageInfoConfig = {
  stableImage: NEW_IMAGE,
  stableLabel: 'v1.0.7',
  mobileAccessImages: [OLD_IMAGE, NEW_IMAGE],
};

describe('managed image upgrade release controls', () => {
  it('defaults the rollout concurrency cap to 2 and validates the env value', () => {
    expect(loadConfig(base).imageUpgradeMaxActive).toBe(2);
    expect(loadConfig({ ...base, IMAGE_UPGRADE_MAX_ACTIVE: '1' }).imageUpgradeMaxActive).toBe(1);
    expect(loadConfig({ ...base, IMAGE_UPGRADE_MAX_ACTIVE: '4' }).imageUpgradeMaxActive).toBe(4);
    expect(() => loadConfig({ ...base, IMAGE_UPGRADE_MAX_ACTIVE: '0' })).toThrow('IMAGE_UPGRADE_MAX_ACTIVE');
    expect(() => loadConfig({ ...base, IMAGE_UPGRADE_MAX_ACTIVE: '51' })).toThrow('IMAGE_UPGRADE_MAX_ACTIVE');
  });

  it('maps offline nodes and outdated runtime agents to ineligible reasons', () => {
    expect(nodeUpgradeEligibilityFor(() => ({ online: true }), 'node-1')).toEqual({ eligible: true, reason: null });
    expect(nodeUpgradeEligibilityFor(() => ({ online: false, reason: 'node_offline' }), 'node-1'))
      .toEqual({ eligible: false, reason: 'node_offline' });
    expect(nodeUpgradeEligibilityFor(() => ({ online: false, reason: 'agent_outdated' }), 'node-1'))
      .toEqual({ eligible: false, reason: 'runtime_agent_outdated' });
    expect(nodeUpgradeEligibilityFor(() => undefined, 'missing')).toEqual({ eligible: false, reason: 'node_offline' });
  });

  it('exposes upgrade eligibility only for eligible nodes on an outdated, idle instance', () => {
    const online = imageInfoFor(
      { image: OLD_IMAGE, nodeId: 'node-1' }, null,
      { ...config, nodeEligibility: (nodeId) => nodeUpgradeEligibilityFor(() => ({ online: true }), nodeId) },
    );
    expect(online).toMatchObject({ status: 'update_available', upgradeEligible: true, upgradeBlockedReason: null });

    const outdated = imageInfoFor(
      { image: OLD_IMAGE, nodeId: 'node-1' }, null,
      { ...config, nodeEligibility: () => ({ eligible: false, reason: 'runtime_agent_outdated' }) },
    );
    expect(outdated).toMatchObject({ status: 'update_available', upgradeEligible: false, upgradeBlockedReason: 'runtime_agent_outdated' });

    const offline = imageInfoFor(
      { image: OLD_IMAGE, nodeId: 'node-1' }, null,
      { ...config, nodeEligibility: () => ({ eligible: false, reason: 'node_offline' }) },
    );
    expect(offline).toMatchObject({ status: 'update_available', upgradeEligible: false, upgradeBlockedReason: 'node_offline' });

    const current = imageInfoFor({ image: NEW_IMAGE, nodeId: 'node-1' }, null, config);
    expect(current).toMatchObject({ status: 'up_to_date', upgradeEligible: false, upgradeBlockedReason: 'image_up_to_date' });
  });
});
