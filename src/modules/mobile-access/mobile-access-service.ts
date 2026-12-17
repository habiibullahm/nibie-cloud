import { CLIENT_ID } from './client-id.js';
import { randomBytes, randomInt } from 'node:crypto';
import { createServer } from 'node:net';
import { Prisma, type MobileAccess, type MobileAccessStatus, type PrismaClient } from '@prisma/client';
import { AppError, ConflictError, NotFoundError, ValidationError } from '../../shared/errors.js';
import type { Logger } from '../../shared/logger.js';
import type { WebappProber } from './webapp-probe.js';

/** Host loopback ports for Webapps: below Linux's ephemeral range, so Docker's random ports never take them. */
export const PORT_MIN = 21000;
export const PORT_MAX = 28999;
/** A customer-owned Nous Portal client id, the shape Hermes's Nous sign-in requires (`agent:{instance_id}`). */
export { CLIENT_ID } from './client-id.js';
/** How long the container may take to come back with the Webapp before the attempt is reported as failed. */
export const PROVISION_TIMEOUT_MS = 5 * 60_000;
export const NOUS_PORTAL_CLIENTS_URL = 'https://portal.nousresearch.com/local-dashboards';
export interface MobileAccessView {
  status: MobileAccessStatus;
  /** Only published after owner verification. */
  url: string | null;
  /** Redirect URI the customer registers on their Nous Portal client. */
  callbackUrl: string | null;
  oauthClientId: string | null;
  statusReason: string | null;
  readyAt: Date | null;
  instanceRunning: boolean;
  /** Null when this instance can use the feature; otherwise why not (`image_unsupported`, `node_unsupported`). */
  unavailableReason: 'image_unsupported' | 'node_unsupported' | null;
  nousPortalUrl: string;
}

type OwnedInstance = {
  id: string; tenantId: string; status: string; image: string; configRevision: number; appliedRevision: number;
  node: { agentManaged: boolean };
};

interface Deps {
  prisma: PrismaClient;
  logger: Logger;
  cfg: { domain: string; images: string[]; allowedEmails: string[] };
  probe: WebappProber;
  /** Recreates the container so a changed configuration applies (the job queue's restart). */
  restart: (tenantId: string, instanceId: string) => Promise<unknown>;
  now?: () => Date;
}

const running = (status: string): boolean => status === 'ACTIVE' || status === 'DEGRADED';

class MobileAccessUnavailableError extends AppError {
  constructor(code: 'image_unsupported' | 'node_unsupported' | 'instance_not_running') {
    const msg = {
      image_unsupported: 'This instance runs a Hermes version without the Webapp',
      node_unsupported: 'Mobile access is not available on this instance\'s server yet',
      instance_not_running: 'Start the instance first',
    }[code];
    super(msg, 409, code);
  }
}

/** Local preparation only. A public client ID and a healthy listener cannot prove Nous account ownership. */
export class MobileAccessService {
  private readonly now: () => Date;
  constructor(private readonly d: Deps) {
    this.now = d.now ?? (() => new Date());
  }

  /** Rollout allowlist (MOBILE_ACCESS_ALLOWED_EMAILS); empty denies everyone. */
  allows(email: string): boolean {
    return this.d.cfg.allowedEmails.includes(email.toLowerCase());
  }

  async isOwner(userId: string, tenantId: string): Promise<boolean> {
    return Boolean(await this.d.prisma.tenantMember.findFirst({ where: { userId, tenantId, role: 'OWNER' }, select: { userId: true } }));
  }

  async get(tenantId: string, instanceId: string): Promise<MobileAccessView> {
    const inst = await this.owned(tenantId, instanceId);
    let row = await this.d.prisma.mobileAccess.findUnique({ where: { instanceId, tenantId } });
    if (row?.oauthClientId && row.status !== 'DISABLED' && !this.unavailable(inst)) row = await this.refresh(inst, row);
    return this.view(inst, row);
  }

  /** Assigns the endpoint, or turns it back on, or retries a failed attempt. Repeating it changes nothing. */
  async enable(tenantId: string, instanceId: string): Promise<MobileAccessView> {
    const inst = await this.owned(tenantId, instanceId);
    this.assertUsable(inst);
    let restart = false;
    for (let attempt = 0; ; attempt++) {
      try {
        restart = await this.d.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "Instance" WHERE id = ${instanceId}::uuid FOR UPDATE`;
          const row = await tx.mobileAccess.findUnique({ where: { instanceId, tenantId } });
          if (!row) {
            await tx.mobileAccess.create({ data: { instanceId, tenantId, hostname: `agent-${newLabel()}.${this.d.cfg.domain}`, hostPort: await freePort(tx), status: 'AUTH_REQUIRED' } });
            return false;
          }
          if (row.status !== 'DISABLED' && row.status !== 'ERROR') return false;
          if (!row.oauthClientId) {
            await tx.mobileAccess.update({ where: { instanceId }, data: { status: 'AUTH_REQUIRED', statusReason: null } });
            return false;
          }
          // Retry by recreating even when the previous revision applied but its listener failed.
          const updated = await tx.instance.update({
            where: { id: instanceId }, data: { configRevision: { increment: 1 } }, select: { configRevision: true },
          });
          await tx.mobileAccess.update({
            where: { instanceId },
            data: { status: 'PROVISIONING', statusReason: null, targetRevision: updated.configRevision, provisioningAt: this.now(), readyAt: null },
          });
          return true;
        });
        break;
      } catch (e) {
        // Two instances picked the same random port or label: pick again.
        if (attempt < 5 && e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') continue;
        throw e;
      }
    }
    if (restart) await this.applyNow(tenantId, instanceId);
    this.d.logger.info({ instanceId }, 'mobile access enabled');
    return this.get(tenantId, instanceId);
  }

  /** Stores the customer's own Nous Portal client id and recreates the container with the Webapp on. */
  async setClient(tenantId: string, instanceId: string, clientId: string): Promise<MobileAccessView> {
    if (typeof clientId !== 'string' || !CLIENT_ID.test(clientId.trim())) {
      throw new ValidationError('The client id must look like agent:… as shown in Nous Portal');
    }
    const id = clientId.trim();
    const inst = await this.owned(tenantId, instanceId);
    this.assertUsable(inst);
    const changed = await this.d.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Instance" WHERE id = ${instanceId}::uuid FOR UPDATE`;
      const row = await tx.mobileAccess.findUnique({ where: { instanceId, tenantId } });
      if (!row || row.status === 'DISABLED') throw new AppError('Enable mobile access first', 409, 'mobile_access_disabled');
      if (row.oauthClientId === id && row.status !== 'ERROR') return false;
      const updated = await tx.instance.update({ where: { id: instanceId }, data: { configRevision: { increment: 1 } }, select: { configRevision: true } });
      await tx.mobileAccess.update({
        where: { instanceId },
        data: { oauthClientId: id, status: 'PROVISIONING', statusReason: null, targetRevision: updated.configRevision, provisioningAt: this.now(), readyAt: null },
      });
      return true;
    }).catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictError('OAuth registration unavailable');
      }
      throw error;
    });
    if (changed) await this.applyNow(tenantId, instanceId);
    this.d.logger.info({ instanceId }, 'mobile access client stored');
    return this.get(tenantId, instanceId);
  }

  /** Keep the hostname, discard the client binding and request a restart when needed. */
  async disable(tenantId: string, instanceId: string): Promise<MobileAccessView> {
    const inst = await this.owned(tenantId, instanceId);
    const changed = await this.d.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Instance" WHERE id = ${instanceId}::uuid FOR UPDATE`;
      const row = await tx.mobileAccess.findUnique({ where: { instanceId, tenantId } });
      if (!row || row.status === 'DISABLED') return false;
      await tx.mobileAccess.update({ where: { instanceId }, data: { status: 'DISABLED', oauthClientId: null, statusReason: null, readyAt: null, provisioningAt: null } });
      if (row.oauthClientId) await tx.instance.update({ where: { id: instanceId }, data: { configRevision: { increment: 1 } } });
      return row.oauthClientId !== null;
    });
    if (changed && running(inst.status)) await this.applyNow(tenantId, instanceId);
    this.d.logger.info({ instanceId }, 'mobile access disabled');
    return this.get(tenantId, instanceId);
  }

  private async applyNow(tenantId: string, instanceId: string): Promise<void> {
    try {
      await this.d.restart(tenantId, instanceId);
    } catch (e) {
      // The row records the attempt; the dashboard shows it as failed after the timeout and offers a retry.
      this.d.logger.warn({ instanceId, errName: (e as Error).name }, 'mobile access restart not started');
    }
  }

  /** A healthy listener still needs independent owner verification. */
  private async refresh(inst: OwnedInstance, row: MobileAccess): Promise<MobileAccess> {
    if (!running(inst.status)) return row;
    const overdue = row.provisioningAt !== null && this.now().getTime() - row.provisioningAt.getTime() > PROVISION_TIMEOUT_MS;
    let next: { status: MobileAccessStatus; statusReason: string | null } | null = null;
    if (inst.appliedRevision < row.targetRevision) {
      if (row.status === 'PROVISIONING' && overdue) next = { status: 'ERROR', statusReason: 'restart_pending' };
    } else {
      const probe = await this.d.probe(row.hostPort);
      if (probe.ok) next = { status: 'AUTH_REQUIRED', statusReason: 'owner_unverified' };
      else if (row.status !== 'PROVISIONING' || overdue) next = { status: 'ERROR', statusReason: probe.reason };
    }
    if (!next || (next.status === row.status && next.statusReason === row.statusReason)) return row;
    const data = { ...next, readyAt: null };
    // Compare-and-set on the status read: a concurrent disable or new client wins.
    const { count } = await this.d.prisma.mobileAccess.updateMany({ where: { instanceId: row.instanceId, status: row.status, targetRevision: row.targetRevision }, data });
    if (count === 0) return (await this.d.prisma.mobileAccess.findUnique({ where: { instanceId: row.instanceId } })) ?? row;
    if (next.status !== row.status) this.d.logger.info({ instanceId: row.instanceId, status: next.status, reason: next.statusReason }, 'mobile access status');
    return { ...row, ...data };
  }

  private unavailable(inst: OwnedInstance): MobileAccessView['unavailableReason'] {
    if (inst.node.agentManaged) return 'node_unsupported';
    if (!this.d.cfg.images.includes(inst.image)) return 'image_unsupported';
    return null;
  }

  private assertUsable(inst: OwnedInstance): void {
    const reason = this.unavailable(inst);
    if (reason) throw new MobileAccessUnavailableError(reason);
    if (!running(inst.status)) throw new MobileAccessUnavailableError('instance_not_running');
  }

  private async owned(tenantId: string, instanceId: string): Promise<OwnedInstance> {
    const inst = await this.d.prisma.instance.findFirst({
      where: { id: instanceId, tenantId, deletedAt: null },
      select: { id: true, tenantId: true, status: true, image: true, configRevision: true, appliedRevision: true, node: { select: { agentManaged: true } } },
    });
    if (!inst || inst.status === 'DELETED' || inst.status === 'DELETING') throw new NotFoundError('Instance not found');
    return inst;
  }

  private view(inst: OwnedInstance, row: MobileAccess | null): MobileAccessView {
    const url = row ? `https://${row.hostname}` : null;
    return {
      status: row?.status === 'READY' ? 'AUTH_REQUIRED' : row?.status ?? 'DISABLED',
      url: null, // No public endpoint until independent OAuth ownership verification.
      callbackUrl: url ? `${url}/auth/callback` : null,
      oauthClientId: row?.oauthClientId ?? null,
      statusReason: row?.statusReason ?? null,
      readyAt: null,
      instanceRunning: running(inst.status),
      unavailableReason: this.unavailable(inst),
      nousPortalUrl: NOUS_PORTAL_CLIENTS_URL,
    };
  }
}

/** 12 base32 characters (60 random bits): opaque, so the hostname reveals no id. Not a secret. */
function newLabel(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz234567';
  return [...randomBytes(12)].map((b) => alphabet[b % 32]).join('');
}

async function freePort(tx: Prisma.TransactionClient): Promise<number> {
  for (let i = 0; i < 20; i++) {
    const port = randomInt(PORT_MIN, PORT_MAX + 1);
    if (await tx.mobileAccess.findUnique({ where: { hostPort: port }, select: { instanceId: true } })) continue;
    // The backend shares the host's network namespace in production: a port another process holds would make the
    // container fail to start, so it is skipped here.
    if (await loopbackPortFree(port)) return port;
  }
  throw new ConflictError('No free mobile access port');
}

function loopbackPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}
