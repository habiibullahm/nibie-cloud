import { CLIENT_ID } from './client-id.js';
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:net';
import { Prisma, type MobileAccess, type MobileAccessStatus, type PrismaClient } from '@prisma/client';
import { AppError, ConflictError, NotFoundError, ValidationError } from '../../shared/errors.js';
import type { Logger } from '../../shared/logger.js';
import type { WebappProber } from './webapp-probe.js';
import type { MobileAccessVerifier } from './verifier.js';
import { createNousTokenVerifier, nousSubjectHash, type NousTokenVerifier } from './portal-token.js';
import { assertNoActiveImageUpgrade } from '../instances/image-info.js';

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

export interface MobileRouteCredential {
  cookie?: string;
  authorization?: string;
  query?: string;
}
export type MobileRouteDecision =
  | { allow: true; upstream: string }
  | { allow: false; status: 403 | 404 | 503 };
export type AuthProxyTarget =
  | { mode: 'verify' }
  | { mode: 'ready'; hostPort: number; subjectHash: string };

const AUTH_PROXY_PATHS = new Set(['/auth/callback', '/auth/native/token', '/auth/native/refresh']);
const PUBLIC_AUTH_PATHS = new Set([
  '/login', '/auth/login', '/auth/callback', '/auth/native/authorize', '/auth/native/token', '/auth/native/refresh',
  '/auth/password-login', '/auth/logout', '/api/auth/providers', '/favicon.ico', '/apple-touch-icon.png',
]);
const PUBLIC_AUTH_PREFIXES = [
  '/assets/', '/dashboard-plugins/', '/ds-assets/', '/fonts/', '/fonts-terminal/', '/api/mcp/oauth/callback/',
  '/webapp/gateway-connections/oauth/callback',
];

function isPublicAuthPath(path: string): boolean {
  return PUBLIC_AUTH_PATHS.has(path) || PUBLIC_AUTH_PREFIXES.some((prefix) => path.startsWith(prefix));
}

function sameSubjectHash(a: string, b: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(a) || !/^[a-f0-9]{64}$/.test(b)) return false;
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

function accessTokens(credential: MobileRouteCredential): string[] {
  const tokens: string[] = [];
  const bearer = /^Bearer\s+([A-Za-z0-9._~+/-]+=*)$/i.exec(credential.authorization?.trim() ?? '');
  if (bearer?.[1]) tokens.push(bearer[1]);
  for (const part of (credential.cookie ?? '').split(';')) {
    const pair = part.trim();
    const at = pair.indexOf('=');
    if (at <= 0) continue;
    const name = pair.slice(0, at).replace(/^__(?:Host|Secure)-/, '');
    if (name !== 'hermes_session_at' && !name.startsWith('hermes_session_at_')) continue;
    const value = pair.slice(at + 1).trim();
    if (value) tokens.push(value);
  }
  for (const value of new URLSearchParams(credential.query ?? '').getAll('token')) {
    if (value) tokens.push(value);
  }
  return [...new Set(tokens)];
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
  /** First-party owner verification transactions (production onboarding). */
  verifier?: MobileAccessVerifier;
  /** Loopback port of this backend, used as the verification upstream while an instance is unverified. */
  verifyPort?: number;
  /** Verifies a Nous Portal access token; tests inject a fake, production uses Portal JWKS. */
  verifyAccessToken?: NousTokenVerifier;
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
  private readonly verifyAccessToken: NousTokenVerifier;
  constructor(private readonly d: Deps) {
    this.now = d.now ?? (() => new Date());
    this.verifyAccessToken = d.verifyAccessToken ?? createNousTokenVerifier();
  }

  /** Optional rollout allowlist; empty allows every eligible owner. */
  allows(email: string): boolean {
    const allowed = this.d.cfg.allowedEmails;
    return allowed.length === 0 || allowed.includes(email.toLowerCase());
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
    await assertNoActiveImageUpgrade(this.d.prisma, instanceId);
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
            data: {
              status: 'PROVISIONING', statusReason: null, targetRevision: updated.configRevision, provisioningAt: this.now(), readyAt: null,
              verifiedSubjectHash: null, verifiedByUserId: null, verifiedAt: null, verifiedRevision: null,
            },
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
    await assertNoActiveImageUpgrade(this.d.prisma, instanceId);
    this.assertUsable(inst);
    const changed = await this.d.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Instance" WHERE id = ${instanceId}::uuid FOR UPDATE`;
      const row = await tx.mobileAccess.findUnique({ where: { instanceId, tenantId } });
      if (!row || row.status === 'DISABLED') throw new AppError('Enable mobile access first', 409, 'mobile_access_disabled');
      if (row.oauthClientId === id && row.status !== 'ERROR') return false;
      const updated = await tx.instance.update({ where: { id: instanceId }, data: { configRevision: { increment: 1 } }, select: { configRevision: true } });
      await tx.mobileAccess.update({
        where: { instanceId },
        data: {
          oauthClientId: id, status: 'PROVISIONING', statusReason: null, targetRevision: updated.configRevision, provisioningAt: this.now(), readyAt: null,
          verifiedSubjectHash: null, verifiedByUserId: null, verifiedAt: null, verifiedRevision: null,
        },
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
    await assertNoActiveImageUpgrade(this.d.prisma, instanceId);
    const changed = await this.d.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Instance" WHERE id = ${instanceId}::uuid FOR UPDATE`;
      const row = await tx.mobileAccess.findUnique({ where: { instanceId, tenantId } });
      if (!row || row.status === 'DISABLED') return false;
      await tx.mobileAccess.update({
        where: { instanceId },
        data: {
          status: 'DISABLED', oauthClientId: null, statusReason: null, readyAt: null, provisioningAt: null,
          verifiedSubjectHash: null, verifiedByUserId: null, verifiedAt: null, verifiedRevision: null,
        },
      });
      if (row.oauthClientId) await tx.instance.update({ where: { id: instanceId }, data: { configRevision: { increment: 1 } } });
      return row.oauthClientId !== null;
    });
    if (changed && running(inst.status)) await this.applyNow(tenantId, instanceId);
    this.d.logger.info({ instanceId }, 'mobile access disabled');
    return this.get(tenantId, instanceId);
  }

  /** Starts a first-party ownership transaction for the current OWNER session. */
  async beginVerification(tenantId: string, instanceId: string, userId: string, sessionId: string | undefined) {
    if (!sessionId || sessionId.length > 128) throw new AppError('A verified sign-in session is required', 409, 'session_required');
    if (!this.d.verifier) throw new AppError('Owner verification is not configured', 503, 'verification_unavailable');
    if (!(await this.isOwner(userId, tenantId))) throw new ConflictError('Owner verification required');
    this.assertUsable(await this.owned(tenantId, instanceId));
    const view = await this.get(tenantId, instanceId);
    if (view.status !== 'AUTH_REQUIRED' || view.statusReason !== 'owner_unverified' || !view.oauthClientId) {
      throw new ConflictError('Owner verification is not ready');
    }
    const inst = await this.owned(tenantId, instanceId);
    const row = await this.d.prisma.mobileAccess.findUnique({
      where: { instanceId, tenantId },
      select: { hostname: true, hostPort: true, oauthClientId: true, targetRevision: true },
    });
    if (!row?.oauthClientId || inst.appliedRevision !== inst.configRevision || inst.appliedRevision < row.targetRevision || !this.d.verifyPort) {
      throw new ConflictError('Owner verification is not ready');
    }
    const started = this.d.verifier.begin({
      userId, sessionId, tenantId, instanceId, revision: inst.configRevision,
      hostname: row.hostname, clientId: row.oauthClientId,
    }, row.hostPort);
    return {
      ticket: started.ticket,
      verifyUrl: `https://${row.hostname}/auth/login`,
      expiresAt: new Date(started.expiresAt).toISOString(),
    };
  }

  /** Confirms the verified Nous subject from the original dashboard session and publishes the URL. */
  async confirmVerification(tenantId: string, instanceId: string, userId: string, sessionId: string | undefined): Promise<MobileAccessView> {
    if (!sessionId || sessionId.length > 128) throw new AppError('A verified sign-in session is required', 409, 'session_required');
    if (!this.d.verifier) throw new AppError('Owner verification is not configured', 503, 'verification_unavailable');
    if (!(await this.isOwner(userId, tenantId))) throw new ConflictError('Owner verification required');
    this.assertUsable(await this.owned(tenantId, instanceId));
    const inst = await this.owned(tenantId, instanceId);
    const row = await this.d.prisma.mobileAccess.findUnique({
      where: { instanceId, tenantId },
      select: { hostname: true, oauthClientId: true, status: true },
    });
    if (!row?.oauthClientId || row.status !== 'AUTH_REQUIRED') throw new ConflictError('Owner verification required');
    const context = {
      userId, sessionId, tenantId, instanceId, revision: inst.configRevision,
      hostname: row.hostname, clientId: row.oauthClientId,
    };
    const subjectHash = this.d.verifier.confirm(context);
    if (!subjectHash) throw new ConflictError('Owner verification required');
    return this.bindVerifiedOwner({
      tenantId, instanceId, userId, revision: inst.configRevision,
      hostname: row.hostname, clientId: row.oauthClientId, subjectHash,
    });
  }

  private async loadRouteRow(hostname: string) {
    if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(hostname) || hostname.length > 253) return null;
    const row = await this.d.prisma.mobileAccess.findUnique({
      where: { hostname },
      select: {
        tenantId: true, hostPort: true, oauthClientId: true, status: true, targetRevision: true,
        verifiedSubjectHash: true, verifiedByUserId: true, verifiedRevision: true,
        instance: {
          select: {
            tenantId: true, status: true, deletedAt: true, image: true, configRevision: true, appliedRevision: true,
            node: { select: { agentManaged: true } },
            tenant: { select: { members: { where: { role: 'OWNER' }, select: { userId: true } } } },
          },
        },
      },
    });
    const inst = row?.instance;
    if (!row || !inst || inst.tenantId !== row.tenantId || inst.deletedAt || inst.node.agentManaged
      || !this.d.cfg.images.includes(inst.image) || inst.status !== 'ACTIVE'
      || inst.appliedRevision !== inst.configRevision || row.targetRevision > inst.appliedRevision) return null;
    return { row, inst };
  }

  /**
   * Hostname -> loopback upstream for the ingress proxy. Fail closed on unknown/disabled/error rows,
   * deleted or remote instances, stale bindings/revisions, removed owners and unverified paths.
   * A READY Webapp session is accepted only when its Nous access token (cookie, bearer or WS query)
   * carries the verified owner subject; refresh-only and anonymous requests still reach Hermes, which
   * either refreshes a session already issued to the verified owner or rejects the request.
   */
  async routeDecision(hostname: string, path: string, credential: MobileRouteCredential = {}): Promise<MobileRouteDecision> {
    if (!path.startsWith('/') || path.length > 2048) return { allow: false, status: 404 };
    const found = await this.loadRouteRow(hostname);
    if (!found) return { allow: false, status: 404 };
    const { row, inst } = found;
    if (row.status === 'READY') {
      if (!row.oauthClientId || !row.verifiedSubjectHash || !row.verifiedByUserId || row.verifiedRevision === null
        || row.verifiedRevision !== inst.configRevision || !inst.tenant.members.some((m) => m.userId === row.verifiedByUserId)) {
        return { allow: false, status: 404 };
      }
      if (AUTH_PROXY_PATHS.has(path)) {
        return this.d.verifyPort
          ? { allow: true, upstream: `127.0.0.1:${this.d.verifyPort}` }
          : { allow: false, status: 404 };
      }
      if (!isPublicAuthPath(path)) {
        const tokens = accessTokens(credential);
        if (tokens.length) {
          let matched = false;
          let mismatched = false;
          let unavailable = false;
          for (const token of tokens) {
            const result = await this.verifyAccessToken(token, row.oauthClientId);
            if (result.ok) {
              if (sameSubjectHash(nousSubjectHash(result.subject), row.verifiedSubjectHash)) matched = true;
              else mismatched = true;
            } else if (result.reason === 'unavailable') {
              unavailable = true;
            }
          }
          if (matched) return { allow: true, upstream: `127.0.0.1:${row.hostPort}` };
          if (mismatched) return { allow: false, status: 403 };
          if (unavailable) return { allow: false, status: 503 };
        }
      }
      return { allow: true, upstream: `127.0.0.1:${row.hostPort}` };
    }
    if (row.status === 'AUTH_REQUIRED' && row.oauthClientId && this.d.verifyPort
      && (path === '/auth/login' || path === '/auth/callback')) {
      return { allow: true, upstream: `127.0.0.1:${this.d.verifyPort}` };
    }
    // Keep the public origin reachable only for verification routes while unverified; all other paths 404.
    return { allow: false, status: 404 };
  }

  async route(hostname: string, path: string, credential: MobileRouteCredential = {}): Promise<string | null> {
    const decision = await this.routeDecision(hostname, path, credential);
    return decision.allow ? decision.upstream : null;
  }

  /** Routes credential-issuing Hermes auth endpoints through the backend for filtering on READY instances. */
  async authProxyTarget(hostname: string, path: string): Promise<AuthProxyTarget | null> {
    if (!path.startsWith('/') || path.length > 2048) return null;
    const found = await this.loadRouteRow(hostname);
    if (!found) return null;
    const { row, inst } = found;
    if (row.status === 'AUTH_REQUIRED' && row.oauthClientId && this.d.verifyPort
      && (path === '/auth/login' || path === '/auth/callback')) return { mode: 'verify' };
    if (row.status === 'READY' && AUTH_PROXY_PATHS.has(path) && row.oauthClientId && row.verifiedSubjectHash && row.verifiedByUserId
      && row.verifiedRevision === inst.configRevision && inst.tenant.members.some((m) => m.userId === row.verifiedByUserId)) {
      return { mode: 'ready', hostPort: row.hostPort, subjectHash: row.verifiedSubjectHash };
    }
    return null;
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
      if (probe.ok) {
        next = row.verifiedSubjectHash && row.verifiedRevision === inst.configRevision
          ? { status: 'READY', statusReason: null }
          : { status: 'AUTH_REQUIRED', statusReason: 'owner_unverified' };
      } else if (row.status !== 'PROVISIONING' || overdue) next = { status: 'ERROR', statusReason: probe.reason };
    }
    if (!next || (next.status === row.status && next.statusReason === row.statusReason)) return row;
    const data = next.status === 'READY'
      ? { ...next, readyAt: row.readyAt ?? this.now() }
      : { ...next, readyAt: null };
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

  /** Persists the owner binding only after the private handoff confirmed the Nous session in the original owner session. */
  async bindVerifiedOwner(input: {
    tenantId: string; instanceId: string; userId: string; revision: number;
    hostname: string; clientId: string; subjectHash: string;
  }): Promise<MobileAccessView> {
    if (!/^[a-f0-9]{64}$/.test(input.subjectHash)) throw new ValidationError('Invalid verified identity');
    if (!Number.isSafeInteger(input.revision) || input.revision < 0) throw new ValidationError('Invalid configuration revision');
    const bound = await this.d.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Instance" WHERE id = ${input.instanceId}::uuid FOR UPDATE`;
      const row = await tx.mobileAccess.findFirst({
        where: {
          instanceId: input.instanceId, tenantId: input.tenantId, hostname: input.hostname,
          oauthClientId: input.clientId, status: 'AUTH_REQUIRED', targetRevision: { lte: input.revision },
          instance: {
            tenantId: input.tenantId, status: 'ACTIVE', deletedAt: null, recoveryNodeId: null,
            configRevision: input.revision, appliedRevision: input.revision,
            tenant: { members: { some: { userId: input.userId, role: 'OWNER' } } },
          },
        },
        select: { instanceId: true },
      });
      if (!row) throw new ConflictError('Owner verification required');
      const now = this.now();
      await tx.mobileAccess.update({
        where: { instanceId: input.instanceId },
        data: {
          status: 'READY', statusReason: null, readyAt: now,
          verifiedSubjectHash: input.subjectHash, verifiedByUserId: input.userId, verifiedAt: now, verifiedRevision: input.revision,
        },
      });
      return true;
    });
    if (!bound) throw new ConflictError('Owner verification required');
    this.d.logger.info({ instanceId: input.instanceId }, 'mobile access owner bound');
    return this.get(input.tenantId, input.instanceId);
  }

  private view(inst: OwnedInstance, row: MobileAccess | null): MobileAccessView {
    const baseUrl = row ? `https://${row.hostname}` : null;
    const published = !!row && row.status === 'READY' && !!row.verifiedSubjectHash &&
      row.verifiedRevision === inst.configRevision && inst.appliedRevision === inst.configRevision &&
      running(inst.status) && !this.unavailable(inst) && row.targetRevision <= inst.appliedRevision;
    return {
      status: row?.status ?? 'DISABLED',
      url: published ? baseUrl : null,
      callbackUrl: baseUrl ? `${baseUrl}/auth/callback` : null,
      oauthClientId: row?.oauthClientId ?? null,
      statusReason: row?.statusReason ?? null,
      readyAt: published ? row!.readyAt : null,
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
