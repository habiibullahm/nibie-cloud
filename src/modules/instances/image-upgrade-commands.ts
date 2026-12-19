import type { ImageUpgrade } from '@prisma/client';
import type { Logger } from '../../shared/logger.js';
import type { JobQueue } from '../jobs/types.js';
import type { ImageUpgradeService } from './image-upgrade-service.js';

export interface ImageUpgradeCommandResult {
  upgrade: ImageUpgrade;
  jobId: string | null;
  /** False when an identical active upgrade already existed (idempotent duplicate). */
  created: boolean;
}

export interface BatchUpgradeResult {
  instanceId: string;
  upgradeId: string | null;
  jobId: string | null;
  created: boolean;
  errorCode: string | null;
}

/**
 * Operator-facing mutation entry point. With a queue the durable ImageUpgrade row is created and ids
 * only are enqueued; without one the same service call runs inline. Pending rows are resumed by the
 * maintenance tick, so a Redis outage never loses an accepted request.
 */
export class ImageUpgradeCommands {
  constructor(private readonly d: { service: ImageUpgradeService; queue: JobQueue | null; logger: Logger }) {}

  async request(input: { instanceId: string; tenantId?: string; actorEmail: string; reason: string; targetImage?: string }): Promise<ImageUpgradeCommandResult> {
    const { upgrade, created } = await this.d.service.request(input);
    if (!created) return { upgrade, jobId: null, created: false };
    if (!this.d.queue) {
      await this.d.service.runUpgradeById(upgrade.tenantId, upgrade.instanceId, upgrade.id);
      return { upgrade: (await this.d.service.getUpgrade(upgrade.id)) ?? upgrade, jobId: null, created: true };
    }
    return { upgrade, jobId: await this.enqueue('image_upgrade', upgrade), created: true };
  }

  async rollback(input: { instanceId: string; upgradeId?: string; tenantId?: string; actorEmail: string; reason: string }): Promise<ImageUpgradeCommandResult> {
    const { upgrade, created } = await this.d.service.requestRollback(input);
    if (!created) return { upgrade, jobId: null, created: false };
    if (!this.d.queue) {
      await this.d.service.runRollbackById(upgrade.tenantId, upgrade.instanceId, upgrade.id);
      return { upgrade: (await this.d.service.getUpgrade(upgrade.id)) ?? upgrade, jobId: null, created: true };
    }
    return { upgrade, jobId: await this.enqueue('image_rollback', upgrade), created: true };
  }

  /** Controlled batch rollout: each instance gets its own upgrade row/job; failures are reported per row. */
  async batch(input: { instanceIds: string[]; actorEmail: string; reason: string; tenantId?: string }): Promise<BatchUpgradeResult[]> {
    const results: BatchUpgradeResult[] = [];
    for (const instanceId of [...new Set(input.instanceIds)]) {
      try {
        const out = await this.request({ instanceId, actorEmail: input.actorEmail, reason: input.reason, ...(input.tenantId ? { tenantId: input.tenantId } : {}) });
        results.push({ instanceId, upgradeId: out.upgrade.id, jobId: out.jobId, created: out.created, errorCode: null });
      } catch (e) {
        const code = typeof (e as { code?: unknown }).code === 'string' ? (e as { code: string }).code : 'upgrade_request_failed';
        results.push({ instanceId, upgradeId: null, jobId: null, created: false, errorCode: code });
      }
    }
    return results;
  }

  /** Re-enqueues durable rows accepted before a Redis outage (called by the maintenance tick). */
  async resumePending(): Promise<number> {
    const { service, queue } = this.d;
    if (!queue) return 0;
    const rows = await service.pendingForEnqueue();
    let enqueued = 0;
    for (const row of rows) {
      try {
        const op = row.status === 'ROLLING_BACK' ? 'image_rollback' : 'image_upgrade';
        await queue.enqueue({ op, tenantId: row.tenantId, instanceId: row.instanceId, upgradeId: row.id }, { dedupeKey: `upgrade:${row.id}` });
        enqueued++;
      } catch (e) {
        this.d.logger.warn({ upgradeId: row.id, errName: (e as Error).name }, 'pending image upgrade could not be enqueued; retried by the tick');
      }
    }
    return enqueued;
  }

  private async enqueue(op: 'image_upgrade' | 'image_rollback', upgrade: ImageUpgrade): Promise<string | null> {
    const { queue, logger } = this.d;
    if (!queue) return null;
    try {
      const { jobId } = await queue.enqueue(
        { op, tenantId: upgrade.tenantId, instanceId: upgrade.instanceId, upgradeId: upgrade.id },
        { dedupeKey: `upgrade:${upgrade.id}` },
      );
      return jobId;
    } catch (e) {
      logger.warn({ upgradeId: upgrade.id, errName: (e as Error).name }, 'image upgrade accepted without a job; maintenance tick will enqueue it');
      return null;
    }
  }
}
