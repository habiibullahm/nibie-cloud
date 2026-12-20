import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/env.js';
import { imageInfoFor, nodeUpgradeEligibilityFor, type ImageInfoConfig } from '../../src/modules/instances/image-info.js';

const OLD_IMAGE = `nousresearch/hermes-agent@sha256:${'1'.repeat(64)}`;
const NEW_IMAGE = `nousresearch/hermes-agent@sha256:${'2'.repeat(64)}`;
const CANDIDATE_IMAGE = `nousresearch/hermes-agent@sha256:${'3'.repeat(64)}`;
const CANARY_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const FOUNDER_EMAIL = 'founder@nibie.app';
const CUSTOMER_EMAIL = 'customer@example.test';
const base = {
  DATABASE_URL: 'postgresql://u:p@127.0.0.1:5433/db',
  HERMES_IMAGE: OLD_IMAGE,
  ADMIN_TOKEN: 'a'.repeat(24),
  HERMES_MASTER_KEY: 'k'.repeat(32),
  HERMES_CANARY_IMAGE: `alpine@sha256:${'a'.repeat(64)}`,
};
const prodBase = {
  ...base,
  NODE_ENV: 'production',
  HERMES_RUNTIME: 'runsc',
  HERMES_DNS_RESOLVERS: '1.1.1.1',
  HERMES_DISK_QUOTA: 'enforce',
  HERMES_EGRESS_POLICY: 'enforce',
  REDIS_URL: 'redis://:pw@127.0.0.1:6379',
  SECRETS_KEK: Buffer.alloc(32, 7).toString('base64'),
  ADMIN_EMAILS: FOUNDER_EMAIL,
};
const config: ImageInfoConfig = {
  stableImage: NEW_IMAGE,
  stableLabel: 'v1.0.7',
  mobileAccessImages: [OLD_IMAGE, NEW_IMAGE],
};

describe('managed image upgrade release controls', () => {
  it('defaults the rollout concurrency cap to 1 and validates the env value', () => {
    expect(loadConfig(base).imageUpgradeMaxActive).toBe(1);
    expect(loadConfig({ ...base, IMAGE_UPGRADE_MAX_ACTIVE: '2' }).imageUpgradeMaxActive).toBe(2);
    expect(loadConfig({ ...base, IMAGE_UPGRADE_MAX_ACTIVE: '4' }).imageUpgradeMaxActive).toBe(4);
    expect(() => loadConfig({ ...base, IMAGE_UPGRADE_MAX_ACTIVE: '0' })).toThrow('IMAGE_UPGRADE_MAX_ACTIVE');
    expect(() => loadConfig({ ...base, IMAGE_UPGRADE_MAX_ACTIVE: '51' })).toThrow('IMAGE_UPGRADE_MAX_ACTIVE');
  });

  it('preserves backward compatibility when candidate and canary vars are unset', () => {
    const cfg = loadConfig(base);
    expect(cfg.stableImage).toBe(OLD_IMAGE);
    expect(cfg.candidateImage).toBeNull();
    expect(cfg.candidateImageLabel).toBeNull();
    expect(cfg.canaryInstanceId).toBeNull();
  });

  it('validates candidate image and canary instance env isolation rules', () => {
    // Candidate requires canary instance UUID.
    expect(() => loadConfig({ ...base, HERMES_CANDIDATE_IMAGE: CANDIDATE_IMAGE }))
      .toThrow('IMAGE_UPGRADE_CANARY_INSTANCE_ID');
    // Invalid canary UUID rejected.
    expect(() => loadConfig({ ...base, IMAGE_UPGRADE_CANARY_INSTANCE_ID: 'not-a-uuid' }))
      .toThrow('IMAGE_UPGRADE_CANARY_INSTANCE_ID');
    // Canary mode rejects concurrency > 1.
    expect(() => loadConfig({
      ...base,
      HERMES_CANDIDATE_IMAGE: CANDIDATE_IMAGE,
      IMAGE_UPGRADE_CANARY_INSTANCE_ID: CANARY_ID,
      IMAGE_UPGRADE_MAX_ACTIVE: '2',
    })).toThrow('IMAGE_UPGRADE_MAX_ACTIVE');
    // Production requires digest-pinned candidate image and does not echo raw value.
    let errMsg = '';
    try {
      loadConfig({
        ...prodBase,
        HERMES_CANDIDATE_IMAGE: 'nousresearch/hermes-agent:secret-tag',
        IMAGE_UPGRADE_CANARY_INSTANCE_ID: CANARY_ID,
      });
    } catch (e) {
      errMsg = (e as Error).message;
    }
    expect(errMsg).toContain('HERMES_CANDIDATE_IMAGE');
    expect(errMsg).not.toContain('secret-tag');
    // Production canary mode requires ADMIN_EMAILS so owner check can fail closed.
    const noAdmins: Record<string, string | undefined> = {
      ...prodBase,
      HERMES_CANDIDATE_IMAGE: CANDIDATE_IMAGE,
      IMAGE_UPGRADE_CANARY_INSTANCE_ID: CANARY_ID,
    };
    delete noAdmins.ADMIN_EMAILS;
    expect(() => loadConfig(noAdmins)).toThrow('ADMIN_EMAILS');

    // Valid candidate + canary leaves stableImage pinned to HERMES_IMAGE.
    const explicit = loadConfig({
      ...prodBase,
      HERMES_CANDIDATE_IMAGE: CANDIDATE_IMAGE,
      HERMES_CANDIDATE_IMAGE_LABEL: 'v1.0.7',
      IMAGE_UPGRADE_CANARY_INSTANCE_ID: CANARY_ID,
    });
    expect(explicit.stableImage).toBe(OLD_IMAGE);
    expect(explicit.candidateImage).toBe(CANDIDATE_IMAGE);
    expect(explicit.candidateImageLabel).toBe('v1.0.7');
    expect(explicit.canaryInstanceId).toBe(CANARY_ID);
    expect(explicit.imageUpgradeMaxActive).toBe(1);

    // Default short digest label when HERMES_CANDIDATE_IMAGE_LABEL is omitted.
    const defaultLabel = loadConfig({
      ...prodBase,
      HERMES_CANDIDATE_IMAGE: CANDIDATE_IMAGE,
      IMAGE_UPGRADE_CANARY_INSTANCE_ID: CANARY_ID,
    });
    expect(defaultLabel.candidateImageLabel).toBe(`sha256:${'3'.repeat(12)}`);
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

  it('exposes candidate metadata only to the founder-owned canary and restricts all other instances', () => {
    const canaryCfg: ImageInfoConfig = {
      stableImage: OLD_IMAGE,
      stableLabel: 'v0.23.1',
      mobileAccessImages: [OLD_IMAGE, CANDIDATE_IMAGE],
      candidateImage: CANDIDATE_IMAGE,
      candidateLabel: 'v1.0.7',
      canaryInstanceId: CANARY_ID,
      canaryOwnerEmails: [FOUNDER_EMAIL],
      production: true,
    };

    const canary = imageInfoFor({ id: CANARY_ID, image: OLD_IMAGE, nodeId: 'node-1', ownerEmails: [FOUNDER_EMAIL] }, null, canaryCfg);
    expect(canary).toMatchObject({
      stableImage: OLD_IMAGE,
      status: 'update_available',
      upgradeEligible: true,
      upgradeBlockedReason: null,
      canary: true,
      candidateImage: CANDIDATE_IMAGE,
      candidateLabel: 'v1.0.7',
      candidateWebMobileSupported: true,
    });

    const customerOnStable = imageInfoFor({ id: OTHER_ID, image: OLD_IMAGE, nodeId: 'node-1', ownerEmails: [CUSTOMER_EMAIL] }, null, canaryCfg);
    expect(customerOnStable).toMatchObject({
      stableImage: OLD_IMAGE,
      status: 'up_to_date',
      upgradeEligible: false,
      upgradeBlockedReason: 'image_up_to_date',
    });
    expect(customerOnStable.candidateImage).toBeUndefined();
    expect(customerOnStable.canary).toBeUndefined();

    const outdatedCustomer = imageInfoFor({ id: OTHER_ID, image: NEW_IMAGE, nodeId: 'node-1', ownerEmails: [CUSTOMER_EMAIL] }, null, canaryCfg);
    expect(outdatedCustomer).toMatchObject({
      status: 'update_available',
      upgradeEligible: false,
      upgradeBlockedReason: 'canary_restricted',
    });
    expect(outdatedCustomer.candidateImage).toBeUndefined();

    const wrongOwnerCanary = imageInfoFor({ id: CANARY_ID, image: OLD_IMAGE, nodeId: 'node-1', ownerEmails: [CUSTOMER_EMAIL] }, null, canaryCfg);
    expect(wrongOwnerCanary).toMatchObject({
      upgradeEligible: false,
      upgradeBlockedReason: 'canary_owner_required',
    });
    expect(wrongOwnerCanary.candidateImage).toBeUndefined();
    expect(wrongOwnerCanary.canary).toBeUndefined();
  });
});
