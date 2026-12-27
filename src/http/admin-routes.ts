import { randomUUID } from 'node:crypto';
import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import type { Config } from '../config/env.js';
import type { AuthClaims } from '../modules/auth/token-verifier.js';
import { ADMIN_DENIED, type AuditService } from '../modules/admin/audit-service.js';
import type { JobQueue } from '../modules/jobs/types.js';
import type { Mailer } from '../modules/billing/mailer.js';
import { emailKind, listTemplates, saveTemplate } from '../modules/billing/managed-email.js';
import { renderBetaInvite } from '../modules/billing/email-templates.js';
import { addInvite, INVITE_SELECT, inviteCounts, isInviteExpired, listInvites, maskEmail, maskInvite, normalizeEmail } from '../modules/beta/invites.js';
import { createKey, findActiveKey, isAdminKey, KEY_EXPIRY_DAYS, KEY_SCOPES, listKeys, revokeKey, scopeAllows } from '../modules/admin/api-keys.js';
import { hasStock, totalLoad } from '../modules/instances/capacity.js';
import type { NodeScheduler } from '../modules/instances/node-scheduler.js';
import type { ImageUpgradeCommands } from '../modules/instances/image-upgrade-commands.js';
import type { ImageUpgradeService } from '../modules/instances/image-upgrade-service.js';
import { imageInfoConfigFrom, imageInfoFor, loadImageInfos, nodeUpgradeEligibilityFor } from '../modules/instances/image-info.js';
import { trialDataUntil } from '../modules/instances/free-trial.js';
import { inviteWaitlistEntry } from '../modules/waitlist/waitlist-inviter.js';
import { readHostUsage } from '../modules/admin/host-usage.js';
import { readSupportContact, supportContactBody, writeSupportContact } from '../modules/support/contact.js';
import { addTicketMessage, closeTicket, getTicket, listTickets, ticketMessageBody, ticketStatusQuery } from '../modules/support/tickets.js';
import { notifyCustomer } from './support-routes.js';
import { maskIp } from '../shared/ip.js';
import { AppError, AuthUnavailableError, ForbiddenError, NotFoundError, QueueUnavailableError, UnauthorizedError } from '../shared/errors.js';
import { registerAdminMcp } from './admin-mcp.js';
import { registerSecurityRoutes } from './admin-security-routes.js';
import { assertKeyWalletLimit } from '../modules/admin/key-wallet-limit.js';
import { listNotificationHistory } from '../modules/admin/notification-history.js';
import { ADJUST_MAX_IDR, assertUnderCap, lockWallet, moveWallet, readWallet } from '../modules/billing/wallet.js';
import { rateBody, type AiAccountService } from '../modules/nibierouter/ai-account.js';
import type { RuntimeFleet } from '../modules/runtime/fleet.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by the admin auth hook. Never taken from the request body, path or query. */
    admin?: AuthClaims;
    /** Set when the request was authenticated with an admin API key instead of a Supabase session. */
    adminKey?: { id: string; prefix: string };
  }
}

export interface AdminDeps {
  verify: (token: string) => Promise<AuthClaims>;
  prisma: PrismaClient;
  audit: AuditService;
  /** The job queue behind `commands`, for the failed-job view. Null: those routes answer 503. */
  queue?: JobQueue | null;
  /** Host snapshot for the Node page. Absent: the production path `HOST_USAGE_FILE`. */
  hostUsageFile?: string;
  fleet?: RuntimeFleet;
  /** Placement scheduler used to validate and reserve manual free-tier waitlist invitations. */
  placement?: NodeScheduler;
  /** Managed Hermes image upgrade status/history. */
  imageUpgrades?: ImageUpgradeService;
  /** Operator commands for individual/batch upgrade and rollback. */
  imageUpgradeCommands?: ImageUpgradeCommands;
}

const BEARER = /^Bearer ([^\s]+)$/;

/** Methods that change data. They need a second factor (`aal2`), not just a signed-in admin. */
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** True when this method changes data, so the admin hook demands `aal2`. */
export function mutating(method: string): boolean {
  return MUTATING.has(method.toUpperCase());
}

/**
 * The two authorization rules that are not "is this token valid": the email must be on the allowlist, and every admin
 * route, reads included, needs a second factor unless the isolated local QA profile is enabled. Pure so both can be
 * tested without a route.
 */
export function assertAdminAllowed(claims: AuthClaims, _method: string, allowed: Set<string>, localQaPasswordOnly = false): void {
  // One message for "not an admin": the caller learns nothing about who is.
  if (!allowed.has(claims.email.toLowerCase())) throw new ForbiddenError('Forbidden');
  // The panel shows every customer's data, so a stolen password alone must not open it. Only an admin on the allowlist
  // ever sees this code, which tells the dashboard to ask for the authenticator code.
  const localQa = localQaPasswordOnly && claims.email.toLowerCase() === 'admin@example.test';
  if (claims.aal !== 'aal2' && !localQa) {
    throw new ForbiddenError('Two-factor authentication is required for the admin panel', 'mfa_required');
  }
}

const uuid = z.string().uuid();
/** Every change an admin makes carries a reason, kept in the audit trail. */
const reason = z.string().trim().min(3).max(500);
const inviteBody = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  note: z.string().trim().max(200).optional(),
  expiresInDays: z.number().int().min(1).max(90).nullable().optional(),
  reason,
}).strict();
const revision = { reason, updatedAt: z.string().datetime().nullable() };
const templateBody = z.union([
  z.object({ ...revision, subject: z.string().min(1).max(200), html: z.string().min(1).max(20000) }).strict(),
  z.object({ ...revision, reset: z.literal(true) }).strict(),
]);
const revokeBody = z.object({ reason }).strict();
const stockBody = z.object({ stockLimit: z.number().int().min(0).max(100000).nullable(), reason }).strict();
const adjustBody = z.object({
  amountIdr: z.number().int().min(-ADJUST_MAX_IDR).max(ADJUST_MAX_IDR).refine((n) => n !== 0, 'must not be zero'),
  reason,
}).strict();
const keyBody = z.object({
  name: z.string().trim().min(1).max(100),
  scope: z.enum(KEY_SCOPES as [string, ...string[]]).transform((v) => v as (typeof KEY_SCOPES)[number]).default('FULL'),
  expiresInDays: z.union([z.literal(KEY_EXPIRY_DAYS[0]), z.literal(KEY_EXPIRY_DAYS[1])]),
  reason,
}).strict();

/** Audit detail that marks a request made with an admin key, so the trail tells a key from a person at the panel. */
function via(req: { adminKey?: { prefix: string } }): Record<string, string> {
  return req.adminKey ? { via: 'key', keyPrefix: req.adminKey.prefix } : {};
}

/** Keys are managed only from a signed-in panel session at `aal2`: a key must never mint or revoke keys. */
function assertSession(req: { adminKey?: unknown }): void {
  if (req.adminKey) throw new ForbiddenError('This operation requires an admin panel session', 'session_required');
}
const pageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().max(200).optional(),
});
const statusQuery = pageQuery.extend({
  status: z.enum(['PENDING', 'PROVISIONING', 'CONFIGURING', 'STARTING', 'ACTIVE', 'DEGRADED', 'STOPPING', 'STOPPED', 'UPGRADING', 'FAILED', 'DELETING', 'DELETED']).optional(),
});
const imageUpgradeBody = z.strictObject({ reason, targetImage: z.string().max(512).optional() });
const imageRollbackBody = z.strictObject({ reason, upgradeId: uuid.optional() });
const imageBatchBody = z.strictObject({ instanceIds: z.array(uuid).min(1).max(50), reason });

/**
 * Admin API (`/api/v1/admin/*`): a Supabase token whose email is on `ADMIN_EMAILS`, plus `aal2` for
 * anything that changes data. Registered in its own plugin so the customer and operator hooks never
 * apply here. The allowlist is the whole protection — the dashboard is a public Worker, so nothing on
 * the client side guards the data. Nothing under `src/http` may import the secret store; the admin
 * routes read only columns that carry no credentials (see `test/unit/secrets-boundary.test.ts`).
 */
export function registerAdminRoutes(app: FastifyInstance, deps: { admin: AdminDeps; config: Config; mailer?: Mailer | null; ai?: AiAccountService | null }): void {
  const { config } = deps;
  const ai = deps.ai ?? null;
  const mailer = deps.mailer ?? null;
  const { prisma, audit } = deps.admin;
  const queue = deps.admin.queue ?? null;
  // Empty list means nobody: a missing or misspelled variable must never open the panel.
  const allowed = new Set(config.adminEmails);
  const dataUntil = (end: Date | null): Date | null => (end ? trialDataUntil(end, config.freeRetentionDays) : null);
  const imageConfig = imageInfoConfigFrom(
    config,
    deps.admin.fleet
      ? (nodeId: string) => nodeUpgradeEligibilityFor((id) => deps.admin.fleet!.nodeStatus(id), nodeId)
      : undefined,
  );

  // Cache sign-ins to skip repeat database lookups. Throttle denial audits per account in this process.
  // shortcut: clearing a full denial cache can record another denial within the window; acceptable at current traffic.
  const signedIn = new Set<string>();
  const deniedAt = new Map<string, number>();
  const DENIED_EVERY_MS = 10 * 60_000;
  const noteSignIn = async (req: FastifyRequest, claims: AuthClaims): Promise<void> => {
    if (!claims.sessionId || signedIn.has(claims.sessionId)) return;
    try {
      if (await audit.recordSignIn(claims.email, claims.sessionId, { aal: claims.aal, network: maskIp(req.ip) ?? null })) {
        req.log.info({ sessionId: claims.sessionId }, 'admin signed in');
      }
      if (signedIn.size >= 1000) signedIn.clear();
      signedIn.add(claims.sessionId);
    } catch (e) {
      req.log.error({ errName: e instanceof Error ? e.name : 'unknown' }, 'admin sign-in audit write failed');
    }
  };
  const noteDenied = async (req: FastifyRequest, claims: AuthClaims): Promise<void> => {
    const now = Date.now();
    if (now - (deniedAt.get(claims.userId) ?? 0) < DENIED_EVERY_MS) return;
    if (deniedAt.size >= 1000) deniedAt.clear();
    deniedAt.set(claims.userId, now);
    req.log.warn({ userId: claims.userId }, 'admin API refused a signed-in account that is not an admin');
    await audit
      .record({
        actorEmail: claims.email, action: ADMIN_DENIED, targetType: null, targetId: null, reason: null,
        detail: { route: `${req.method} ${req.routeOptions.url ?? req.url}`, network: maskIp(req.ip) ?? null },
      })
      .catch((e: unknown) => req.log.error({ errName: e instanceof Error ? e.name : 'unknown' }, 'admin denial audit write failed'));
  };

  app.register(async (api) => {
    // Auth first so the rate limit below can key on the admin, not on the proxy's address.
    api.decorateRequest('admin', undefined);
    api.decorateRequest('adminKey', undefined);
    api.addHook('onRequest', async (req) => {
      const m = BEARER.exec(req.headers.authorization ?? '');
      if (!m) throw new UnauthorizedError();
      if (isAdminKey(m[1]!)) {
        const key = await findActiveKey(prisma, m[1]!);
        if (!key) {
          req.log.warn({ network: maskIp(req.ip) }, 'admin API refused an unknown, revoked or expired admin key');
          throw new UnauthorizedError();
        }
        // Creating the key needed aal2, so the key stands for that session. The allowlist is checked again on every
        // request, so removing the creator from ADMIN_EMAILS stops their keys too.
        const claims: AuthClaims = { userId: key.createdByUserId, email: key.createdByEmail, aal: 'aal2' };
        assertAdminAllowed(claims, req.method, allowed, config.localQaPasswordOnly);
        if (!scopeAllows(key.scope, req.method, req.routeOptions.url)) throw new ForbiddenError('This key may not call this route', 'key_scope');
        req.admin = claims;
        req.adminKey = { id: key.id, prefix: key.prefix };
        return;
      }
      let claims: AuthClaims;
      try {
        claims = await deps.admin.verify(m[1]!);
      } catch (e) {
        // An outage must be visible to the operator; a bad token is routine and stays quiet.
        if (e instanceof AuthUnavailableError) req.log.error('admin token verification unavailable: key set could not be loaded');
        throw e;
      }
      // Preserve the verified assurance level for the audit log and dashboard, including local QA.
      try {
        assertAdminAllowed(claims, req.method, allowed, config.localQaPasswordOnly);
      } catch (e) {
        // An allowlisted admin at aal1 is the normal MFA prompt. Anyone else signed in here is unusual: record it.
        if (e instanceof ForbiddenError && e.code !== 'mfa_required') await noteDenied(req, claims);
        throw e;
      }
      req.admin = claims;
      await noteSignIn(req, claims);
    });
    await api.register(rateLimit, {
      global: true,
      max: 120,
      timeWindow: '1 minute',
      keyGenerator: (req) => req.admin?.userId ?? req.ip,
      onExceeded: (req) => req.log.warn({ userId: req.admin?.userId, route: req.routeOptions.url }, 'admin rate limit hit'),
    });
    api.addHook('onSend', async (_req, reply, payload) => {
      reply.header('cache-control', 'no-store');
      return payload;
    });

    /** Who am I, as far as this API is concerned. The dashboard calls it to decide whether to render. */
    api.get('/me', async (req) => {
      const admin = req.admin!;
      return { id: admin.userId, email: admin.email, aal: admin.aal };
    });

    /**
     * Whether optional subsystems are on. Read from the same config the routes were built with, so the
     * panel never has to guess from a failing request.
     */
    api.get('/system', async () => ({
      billing: config.billing !== null,
      billingGateway: config.billing ? 'sumopod' : null,
      router: config.router !== null,
      mail: config.mail !== null,
      redis: config.redisUrl !== null,
      customerApi: config.supabaseUrl !== null,
      freeBetaSlots: config.freeBetaSlots,
      adminEmails: config.adminEmails.length,
      // The Pengaturan page. Booleans, counts, modes and names only: never a key, token, password, URL or email list.
      settings: {
        billing: {
          gateway: config.billing ? 'sumopod' : null,
          paidCheckoutOpen: config.paidCheckoutOpen,
          hideProPlans: config.hideProPlans === true,
          walletEnabled: config.walletEnabled === true,
          walletAutoRenew: config.walletEnabled === true && config.walletAutoRenew === true,
          sumopod: config.billing
            ? { env: config.billing.sumopod.env, webhookSigned: Boolean(config.billing.sumopod.webhookSecret) }
            : null,
        },
        email: { configured: config.mail !== null, from: config.mail?.from ?? null },
        signIn: {
          supabase: config.supabaseUrl !== null,
          adminEmails: config.adminEmails.length,
          betaAllowedEmails: config.betaAllowedEmails.length,
          freeBetaSlots: config.freeBetaSlots,
          freeTrialDays: config.freeTrialDays,
          freeRetentionDays: config.freeRetentionDays,
          turnstile: Boolean(config.turnstileSecret),
          maxInstancesPerTenant: config.maxInstancesPerTenant,
          maxTotalInstances: config.maxTotalInstances,
        },
        ai: {
          configured: config.router !== null,
          defaultModel: config.router?.defaultModel ?? null,
          userEmailDomain: config.router?.emailDomain ?? null,
          // Rupiah per US$1 for AI credit: the admin's override (null: none) and the router's own rate it falls back to.
          creditRate: ai
            ? {
                adminIdrPerUsd: (await prisma.billingSetting.findUnique({ where: { id: 1 } }))?.aiCreditIdrPerUsd ?? null,
                routerIdrPerUsd: await ai.routerIdrPerUsd(),
              }
            : null,
        },
        images: {
          approved: imageConfig.stableImage,
          approvedLabel: imageConfig.stableLabel,
          webMobileSupported: imageConfig.mobileAccessImages.includes(imageConfig.stableImage),
          candidate: imageConfig.candidateImage ?? null,
          candidateLabel: imageConfig.candidateLabel ?? null,
          candidateWebMobileSupported: imageConfig.candidateImage
            ? imageConfig.mobileAccessImages.includes(imageConfig.candidateImage)
            : false,
          canaryInstanceId: imageConfig.canaryInstanceId ?? null,
          maxActiveUpgrades: config.canaryInstanceId ? 1 : (config.imageUpgradeMaxActive ?? 1),
        },
        mcpPath: '/api/v1/admin/mcp',
      },
    }));

    api.get('/email-templates', async (req) => {
      assertSession(req);
      return { templates: await listTemplates(prisma) };
    });

    api.post<{ Params: { kind: string } }>('/email-templates/:kind', async (req) => {
      assertSession(req);
      const kind = emailKind.parse(req.params.kind);
      const body = templateBody.parse(req.body);
      const actorEmail = req.admin!.email;
      return prisma.$transaction(async (tx) => {
        const template = await saveTemplate(tx, kind, body);
        await audit.record({
          actorEmail, action: 'POST /email-templates/:kind', targetType: 'email_template', targetId: null,
          reason: body.reason, detail: { kind, reset: 'reset' in body },
        }, tx);
        return { template };
      });
    });

    api.get('/api-keys', async (req) => {
      assertSession(req);
      return { keys: await listKeys(prisma) };
    });

    /** The only response that ever carries the key itself. It is not stored, logged or audited. */
    api.post('/api-keys', async (req, reply) => {
      assertSession(req);
      const admin = req.admin!;
      const body = keyBody.parse(req.body);
      const created = await prisma.$transaction(async (tx) => {
        const c = await createKey(tx, { name: body.name, scope: body.scope, expiresInDays: body.expiresInDays, createdByUserId: admin.userId, createdByEmail: admin.email });
        await audit.record({
          actorEmail: admin.email, action: 'POST /api-keys', targetType: 'admin_api_key', targetId: c.key.id,
          reason: body.reason, detail: { name: c.key.name, prefix: c.key.prefix, scope: c.key.scope, expiresInDays: body.expiresInDays },
        }, tx);
        return c;
      });
      return reply.status(201).send({ key: created.key, plaintext: created.plaintext });
    });

    api.post<{ Params: { keyId: string } }>('/api-keys/:keyId/revoke', async (req) => {
      assertSession(req);
      const admin = req.admin!;
      const id = uuid.parse(req.params.keyId);
      const body = revokeBody.parse(req.body);
      const key = await prisma.$transaction(async (tx) => {
        const r = await revokeKey(tx, id);
        if (!r) throw new NotFoundError('Key not found');
        // Revoking an already revoked key changes nothing, so it is not recorded as a change.
        if (r.changed) {
          await audit.record({
            actorEmail: admin.email, action: 'POST /api-keys/:keyId/revoke', targetType: 'admin_api_key', targetId: id,
            reason: body.reason, detail: { name: r.key.name, prefix: r.key.prefix },
          }, tx);
        }
        return r.key;
      });
      return { key };
    });

    registerAdminMcp(api);
    registerSecurityRoutes(api, { prisma, audit });

    // Acquisition funnel (existing admin overview, lifetime rows, no third-party analytics):
    // - registrations: User rows (one per Supabase user id; beta has one user = one tenant).
    // - waitlistJoins: WaitlistEntry rows (email is unique and normalized, so re-joins do not duplicate).
    // - waitlistConfirmed: entries past UNCONFIRMED (WAITING, INVITED or REGISTERED).
    // - provisionedInstances: instances with at least one `instance.active` event (relational `some` dedupes events).
    // - activatedUsers: distinct tenantIds among those instances (beta: one account per tenant).
    // All counts are cumulative, not date-bounded.
    const overviewQuery = z.object({
      since: z.string().datetime().optional(),
      until: z.string().datetime().optional(),
    });
    api.get('/overview', async (req) => {
      const q = overviewQuery.parse(req.query ?? {});
      const since = q.since ? new Date(q.since) : undefined;
      const until = q.until ? new Date(q.until) : undefined;
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const createdRange = since || until ? { ...(since ? { gte: since } : {}), ...(until ? { lte: until } : {}) } : undefined;
      const paidRange = since || until ? { ...(since ? { gte: since } : {}), ...(until ? { lte: until } : {}) } : undefined;
      const sessionRange = since || until ? { ...(since ? { gte: since } : {}), ...(until ? { lte: until } : {}) } : undefined;

      const [
        customers,
        registrations,
        instances,
        subscriptions,
        pendingPayments,
        byStatus,
        openTickets,
        waitlistJoins,
        waitlistConfirmed,
        provisionedInstances,
        activatedTenants,
        instancesWithSessions,
        activeSessionInstances7d,
        usersForAttr,
        paidPayments,
      ] = await Promise.all([
        prisma.tenant.count(),
        prisma.user.count(),
        prisma.instance.count({ where: { deletedAt: null } }),
        prisma.subscription.count(),
        prisma.payment.count({ where: { status: 'PENDING' } }),
        prisma.instance.groupBy({ by: ['status'], where: { deletedAt: null }, _count: { _all: true } }),
        prisma.supportTicket.count({ where: { status: 'OPEN' } }),
        prisma.waitlistEntry.count(),
        prisma.waitlistEntry.count({ where: { status: { not: 'UNCONFIRMED' } } }),
        prisma.instance.count({ where: { events: { some: { type: 'instance.active' } } } }),
        prisma.instance.findMany({
          where: { events: { some: { type: 'instance.active' } } },
          select: { tenantId: true },
          distinct: ['tenantId'],
        }),
        prisma.instance.count({ where: { firstSessionAt: { not: null } } }),
        prisma.instance.count({ where: { lastSessionAt: { gte: sevenDaysAgo } } }),
        prisma.user.findMany({
          select: { utmSource: true, members: { select: { tenantId: true } } },
        }),
        prisma.payment.findMany({
          where: { status: 'PAID' },
          select: { paidAt: true, subscription: { select: { tenantId: true } } },
        }),
      ]);

      const activatedTenantIds = new Set(activatedTenants.map((r) => r.tenantId));
      const paidTenantIds = new Set(paidPayments.map((r) => r.subscription.tenantId));
      const bySource = new Map<string, { signups: number; activated: Set<string>; paid: Set<string> }>();
      for (const u of usersForAttr) {
        const key = u.utmSource ?? 'direct';
        let bucket = bySource.get(key);
        if (!bucket) {
          bucket = { signups: 0, activated: new Set(), paid: new Set() };
          bySource.set(key, bucket);
        }
        bucket.signups++;
        for (const m of u.members) {
          if (activatedTenantIds.has(m.tenantId)) bucket.activated.add(m.tenantId);
          if (paidTenantIds.has(m.tenantId)) bucket.paid.add(m.tenantId);
        }
      }
      const attribution = [...bySource.entries()]
        .map(([source, b]) => ({ source, signups: b.signups, activated: b.activated.size, paid: b.paid.size }))
        .sort((a, b) => b.signups - a.signups || a.source.localeCompare(b.source))
        .slice(0, 20);

      let window: {
        since: string | null;
        until: string | null;
        registrations: number;
        provisionedInstances: number;
        activatedUsers: number;
        instancesWithSessions: number;
        paidCustomers: number;
      } | undefined;
      if (createdRange || paidRange || sessionRange) {
        const [wRegs, wProv, wAct, wSess] = await Promise.all([
          prisma.user.count({ where: { createdAt: createdRange } }),
          prisma.instance.count({ where: { createdAt: createdRange, events: { some: { type: 'instance.active' } } } }),
          prisma.instance.findMany({
            where: { createdAt: createdRange, events: { some: { type: 'instance.active' } } },
            select: { tenantId: true },
            distinct: ['tenantId'],
          }),
          prisma.instance.count({ where: { firstSessionAt: sessionRange } }),
        ]);
        const wPaid = new Set(
          paidPayments
            .filter((p) => p.paidAt && (!since || p.paidAt >= since) && (!until || p.paidAt <= until))
            .map((p) => p.subscription.tenantId),
        );
        window = {
          since: since ? since.toISOString() : null,
          until: until ? until.toISOString() : null,
          registrations: wRegs,
          provisionedInstances: wProv,
          activatedUsers: wAct.length,
          instancesWithSessions: wSess,
          paidCustomers: wPaid.size,
        };
      }

      return {
        counts: {
          customers,
          registrations,
          instances,
          subscriptions,
          pendingPayments,
          openTickets,
          waitlistJoins,
          waitlistConfirmed,
          provisionedInstances,
          activatedUsers: activatedTenants.length,
          instancesWithSessions,
          activeSessionInstances7d,
          activeInstances: byStatus.find((r) => r.status === 'ACTIVE')?._count._all ?? 0,
          failedInstances: byStatus.find((r) => r.status === 'FAILED')?._count._all ?? 0,
        },
        attribution,
        ...(window ? { window } : {}),
        byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])),
        system: {
          billing: config.billing !== null,
          router: config.router !== null,
          redis: config.redisUrl !== null,
        },
      };
    });

    api.get<{ Querystring: { q?: string } }>('/customers', async (req) => {
      const { limit, cursor } = pageQuery.parse(req.query);
      const q = (req.query.q ?? '').trim();
      const rows = await prisma.tenant.findMany({
        where: q ? { members: { some: { user: { email: { contains: q, mode: 'insensitive' } } } } } : {},
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: uuid.parse(cursor) }, skip: 1 } : {}),
        select: {
          id: true, name: true, createdAt: true,
          members: { select: { role: true, user: { select: { id: true, email: true } } } },
          _count: { select: { instances: { where: { deletedAt: null } } } },
        },
      });
      const page = rows.slice(0, limit);
      return {
        customers: page.map((t) => ({
          tenantId: t.id,
          name: t.name,
          createdAt: t.createdAt,
          // Beta: one user = one tenant, so the owner is the customer.
          email: t.members[0]?.user.email ?? null,
          userId: t.members[0]?.user.id ?? null,
          instanceCount: t._count.instances,
        })),
        nextCursor: rows.length > limit ? page.at(-1)?.id ?? null : null,
      };
    });

    api.get<{ Params: { tenantId: string } }>('/customers/:tenantId', async (req) => {
      const tenantId = uuid.parse(req.params.tenantId);
      const tenant = await prisma.tenant.findUnique({
        where: { id: tenantId },
        select: {
          id: true, name: true, createdAt: true, routerUserId: true, freeTrialUsedAt: true,
          members: { select: { role: true, user: { select: { id: true, email: true, createdAt: true } } } },
        },
      });
      if (!tenant) throw new NotFoundError('Customer not found');
      const [instances, subscriptions, payments, wallet, notifications] = await Promise.all([
        prisma.instance.findMany({
          where: { tenantId, deletedAt: null },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true, name: true, status: true, statusReason: true, createdAt: true, diskUsedBytes: true, diskLevel: true,
            trialEndsAt: true,
            trialNotices: { orderBy: { sentAt: 'asc' }, select: { kind: true, sentAt: true } },
            plan: { select: { slug: true, name: true } },
            node: { select: { name: true } },
          },
        }),
        prisma.subscription.findMany({
          where: { tenantId },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true, status: true, instanceId: true, intendedName: true, currentPeriodEnd: true, graceEndsAt: true,
            autoRenew: true, cancelAtPeriodEnd: true, createdAt: true, plan: { select: { slug: true } },
          },
        }),
        prisma.payment.findMany({
          where: { subscription: { tenantId } },
          orderBy: { createdAt: 'desc' },
          take: 100,
          select: {
            id: true, merchantOrderId: true, amountIdr: true, purpose: true, status: true, paidAt: true, expiresAt: true, createdAt: true,
          },
        }),
        readWallet(prisma, tenantId),
        listNotificationHistory(prisma, { tenantId }, 100),
      ]);
      return {
        customer: {
          tenantId: tenant.id, name: tenant.name, createdAt: tenant.createdAt,
          freeTrialUsedAt: tenant.freeTrialUsedAt,
          email: tenant.members[0]?.user.email ?? null,
          user: tenant.members[0]?.user ?? null,
          // Whether a router user exists, never the router key.
          hasRouterUser: tenant.routerUserId !== null,
        },
        instances: instances.map((i) => ({ ...i, trialDataUntil: dataUntil(i.trialEndsAt) })),
        subscriptions,
        payments,
        wallet,
        notifications,
      };
    });

    /**
     * Adds to or takes from a customer's wallet (refund outside the platform, goodwill, correction). Positive credits,
     * negative debits; a debit never takes the balance below zero and a credit respects the wallet cap. The reason goes to
     * the audit trail in the same transaction; the customer sees only "Penyesuaian admin".
     */
    if (config.walletEnabled) {
      api.post<{ Params: { tenantId: string } }>('/customers/:tenantId/wallet/adjust', async (req) => {
        const admin = req.admin!;
        const tenantId = uuid.parse(req.params.tenantId);
        const body = adjustBody.parse(req.body);
        const balanceIdr = await prisma.$transaction(async (tx) => {
          if (!(await tx.tenant.findUnique({ where: { id: tenantId }, select: { id: true } }))) throw new NotFoundError('Customer not found');
          if (req.adminKey) await assertKeyWalletLimit(tx, req.adminKey, body.amountIdr);
          await lockWallet(tx, tenantId);
          if (body.amountIdr > 0) await assertUnderCap(tx, tenantId, body.amountIdr, new Date());
          const refId = randomUUID();
          const out = await moveWallet(tx, {
            tenantId, amountIdr: body.amountIdr, kind: body.amountIdr > 0 ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT', refId,
            note: 'Penyesuaian admin', actorEmail: admin.email,
          });
          await audit.record({
            actorEmail: admin.email, action: 'POST /customers/:tenantId/wallet/adjust', targetType: 'tenant', targetId: tenantId,
            reason: body.reason, detail: { amountIdr: body.amountIdr, balanceAfterIdr: out.balanceIdr, entryRef: refId, ...via(req) },
          }, tx);
          return out.balanceIdr;
        });
        return { wallet: { balanceIdr } };
      });
    }

    api.get<{ Querystring: { status?: string } }>('/instances', async (req) => {
      const { limit, cursor, status } = statusQuery.parse(req.query);
      const rows = await prisma.instance.findMany({
        where: { deletedAt: null, ...(status ? { status } : {}) },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: uuid.parse(cursor) }, skip: 1 } : {}),
        select: {
          id: true, name: true, status: true, statusReason: true, createdAt: true, updatedAt: true,
          image: true, nodeId: true, diskUsedBytes: true, diskLevel: true, recoveryAttempts: true, trialEndsAt: true,
          trialNotices: { orderBy: { sentAt: 'asc' }, select: { kind: true, sentAt: true } },
          tenant: { select: { id: true, members: { select: { user: { select: { email: true } } } } } },
          plan: { select: { slug: true } },
          node: { select: { name: true } },
        },
      });
      const page = rows.slice(0, limit);
      const infos = await loadImageInfos(
        prisma,
        page.map((i) => ({ id: i.id, image: i.image, nodeId: i.nodeId, ownerEmails: i.tenant.members.map((m) => m.user.email) })),
        imageConfig,
      );
      return {
        instances: page.map((i) => ({
          id: i.id, name: i.name, status: i.status, statusReason: i.statusReason,
          createdAt: i.createdAt, updatedAt: i.updatedAt, image: i.image, imageInfo: infos.get(i.id),
          diskUsedBytes: i.diskUsedBytes, diskLevel: i.diskLevel, recoveryAttempts: i.recoveryAttempts,
          trialEndsAt: i.trialEndsAt, trialDataUntil: dataUntil(i.trialEndsAt), trialNotices: i.trialNotices,
          tenantId: i.tenant.id, email: i.tenant.members[0]?.user.email ?? null,
          plan: i.plan.slug, node: i.node.name,
        })),
        nextCursor: rows.length > limit ? page.at(-1)?.id ?? null : null,
      };
    });

    api.get<{ Params: { instanceId: string } }>('/instances/:instanceId', async (req) => {
      const id = uuid.parse(req.params.instanceId);
      const instance = await prisma.instance.findFirst({
        where: { id, deletedAt: null },
        select: {
          id: true, name: true, status: true, statusReason: true, image: true, nodeId: true, hostPort: true,
          createdAt: true, updatedAt: true, lastHealthAt: true, diskUsedBytes: true, diskLevel: true,
          consecutiveFailures: true, recoveryAttempts: true, nextRecoveryAt: true,
          configRevision: true, appliedRevision: true, trialEndsAt: true,
          trialNotices: { orderBy: { sentAt: 'asc' }, select: { kind: true, sentAt: true } },
          tenant: { select: { id: true, members: { select: { user: { select: { email: true } } } } } },
          plan: { select: { slug: true, name: true, cpuMillis: true, memoryMb: true, storageMb: true, pids: true } },
          node: { select: { name: true, region: true } },
          // Whether a provider is attached and which kind, never the key or the secret id's contents.
          provider: { select: { kind: true, baseUrl: true, model: true, status: true, lastTestedAt: true, lastErrorCode: true } },
          telegram: { select: { botUsername: true, status: true, verifiedAt: true, lastErrorCode: true } },
        },
      });
      if (!instance) throw new NotFoundError('Instance not found');
      const [events, notifications, imageUpgrades] = await Promise.all([
        prisma.instanceEvent.findMany({
          where: { instanceId: id },
          orderBy: { createdAt: 'desc' },
          take: 100,
          select: { id: true, type: true, message: true, createdAt: true },
        }),
        listNotificationHistory(prisma, { instanceId: id }, 100),
        prisma.imageUpgrade.findMany({
          where: { instanceId: id },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 25,
          select: {
            id: true, fromImage: true, toImage: true, fromStatus: true, status: true, backupRef: true,
            backupVerifiedAt: true, requestedByEmail: true, reason: true, errorCode: true, errorMessage: true,
            createdAt: true, startedAt: true, completedAt: true, rolledBackAt: true,
          },
        }),
      ]);
      return {
        instance: {
          ...instance,
          trialDataUntil: dataUntil(instance.trialEndsAt),
          tenantId: instance.tenant.id,
          email: instance.tenant.members[0]?.user.email ?? null,
          tenant: undefined,
          imageInfo: imageInfoFor(
            { ...instance, ownerEmails: instance.tenant.members.map((m) => m.user.email) },
            imageUpgrades[0] ?? null,
            imageConfig,
          ),
        },
        events,
        notifications,
        imageUpgrades,
      };
    });

    api.post<{ Params: { instanceId: string } }>('/instances/:instanceId/image-upgrade', async (req, reply) => {
      if (!deps.admin.imageUpgradeCommands) throw new NotFoundError('Route not found');
      const admin = req.admin!;
      const id = uuid.parse(req.params.instanceId);
      const body = imageUpgradeBody.parse(req.body);
      const found = await prisma.instance.findFirst({ where: { id, deletedAt: null }, select: { id: true, tenantId: true } });
      if (!found) throw new NotFoundError('Instance not found');
      const out = await deps.admin.imageUpgradeCommands.request({
        instanceId: id, actorEmail: admin.email, reason: body.reason, ...(body.targetImage ? { targetImage: body.targetImage } : {}),
      });
      await audit.record({
        actorEmail: admin.email, action: 'POST /instances/:instanceId/image-upgrade', targetType: 'instance', targetId: id,
        reason: body.reason,
        detail: { upgradeId: out.upgrade.id, fromImage: out.upgrade.fromImage, toImage: out.upgrade.toImage, created: out.created, ...via(req) },
      });
      return reply.status(202).send(out);
    });

    api.post<{ Params: { instanceId: string } }>('/instances/:instanceId/image-upgrade/rollback', async (req, reply) => {
      if (!deps.admin.imageUpgradeCommands) throw new NotFoundError('Route not found');
      const admin = req.admin!;
      const id = uuid.parse(req.params.instanceId);
      const body = imageRollbackBody.parse(req.body);
      const found = await prisma.instance.findFirst({ where: { id, deletedAt: null }, select: { id: true, tenantId: true } });
      if (!found) throw new NotFoundError('Instance not found');
      const out = await deps.admin.imageUpgradeCommands.rollback({
        instanceId: id, actorEmail: admin.email, reason: body.reason, ...(body.upgradeId ? { upgradeId: body.upgradeId } : {}),
      });
      await audit.record({
        actorEmail: admin.email, action: 'POST /instances/:instanceId/image-upgrade/rollback', targetType: 'instance', targetId: id,
        reason: body.reason,
        detail: { upgradeId: out.upgrade.id, fromImage: out.upgrade.fromImage, toImage: out.upgrade.toImage, created: out.created, ...via(req) },
      });
      return reply.status(202).send(out);
    });

    api.post('/image-upgrades/batch', async (req, reply) => {
      if (!deps.admin.imageUpgradeCommands) throw new NotFoundError('Route not found');
      const admin = req.admin!;
      const body = imageBatchBody.parse(req.body);
      const results = await deps.admin.imageUpgradeCommands.batch({
        instanceIds: body.instanceIds, actorEmail: admin.email, reason: body.reason,
      });
      await audit.record({
        actorEmail: admin.email, action: 'POST /image-upgrades/batch', targetType: null, targetId: null, reason: body.reason,
        detail: {
          requested: body.instanceIds.length,
          started: results.filter((r) => r.created).length,
          failed: results.filter((r) => !r.created).length,
          results: results.map((r) => ({ instanceId: r.instanceId, upgradeId: r.upgradeId, errorCode: r.errorCode })),
          ...via(req),
        },
      });
      return reply.status(202).send({ results });
    });

    api.get('/plans', async () => {
      const plans = await prisma.plan.findMany({ orderBy: [{ active: 'desc' }, { slug: 'asc' }] });
      const now = new Date();
      // Counted the way checkout counts: instances, paid subscriptions waiting for theirs, and unexpired invoices.
      const used = await Promise.all(plans.map((p) => totalLoad(prisma, now, p.id)));
      return {
        plans: plans.map((p, i) => ({
          ...p,
          stockUsed: used[i]!,
          // Null: no limit, or the free plan (FREE_BETA_SLOTS limits that one).
          stockLeft: hasStock(p) ? Math.max(0, p.stockLimit - used[i]!) : null,
          // BigInt does not survive JSON, and the panel shows US$ anyway.
          includedCreditNano: p.includedCreditNano?.toString() ?? null,
          includedCreditUsd: p.includedCreditNano ? Number(p.includedCreditNano) / 1e9 : null,
        })),
      };
    });

    /**
     * Sets the stock of a priced plan (null: no limit). It applies to the next checkout, with no restart. Lowering it below
     * what is already in use never touches existing instances or paid customers; it only stops new purchases.
     */
    api.post<{ Params: { planId: string } }>('/plans/:planId/stock', async (req) => {
      const admin = req.admin!;
      const id = uuid.parse(req.params.planId);
      const body = stockBody.parse(req.body);
      const plan = await prisma.$transaction(async (tx) => {
        const existing = await tx.plan.findUnique({ where: { id } });
        if (!existing) throw new NotFoundError('Plan not found');
        if (existing.monthlyPriceIdr === null) {
          throw new AppError('The free plan is limited by FREE_BETA_SLOTS, not by stock', 409, 'free_plan_stock');
        }
        // Setting the same value changes nothing, so it is not recorded as a change.
        if (existing.stockLimit === body.stockLimit) return existing;
        const row = await tx.plan.update({ where: { id }, data: { stockLimit: body.stockLimit } });
        await audit.record({
          actorEmail: admin.email, action: 'POST /plans/:planId/stock', targetType: 'plan', targetId: id,
          reason: body.reason, detail: { slug: row.slug, from: existing.stockLimit, to: row.stockLimit, ...via(req) },
        }, tx);
        return row;
      });
      return { plan: { id: plan.id, slug: plan.slug, stockLimit: plan.stockLimit } };
    });

    /** Rupiah per US$1 for AI credit. Null clears the override, so the router's own rate is used again. */
    if (ai) {
      api.post('/settings/ai-credit-rate', async (req) => {
        const admin = req.admin!;
        const body = rateBody.parse(req.body);
        return prisma.$transaction(async (tx) => {
          const before = (await tx.billingSetting.findUnique({ where: { id: 1 } }))?.aiCreditIdrPerUsd ?? null;
          // Setting the same value changes nothing, so it is not recorded as a change.
          if (before !== body.idrPerUsd) {
            await tx.billingSetting.upsert({ where: { id: 1 }, create: { id: 1, aiCreditIdrPerUsd: body.idrPerUsd }, update: { aiCreditIdrPerUsd: body.idrPerUsd } });
            await audit.record({
              actorEmail: admin.email, action: 'POST /settings/ai-credit-rate', targetType: 'billing-setting', targetId: null,
              reason: body.reason, detail: { from: before, to: body.idrPerUsd, ...via(req) },
            }, tx);
          }
          return { adminIdrPerUsd: body.idrPerUsd };
        });
      });
    }

    /** Support contacts for the dashboard (WhatsApp and email). Empty clears one. Public data, so the audit keeps both values. */
    api.post('/support-contact', async (req) => {
      const admin = req.admin!;
      const { reason: why, groupUrl, ...rest } = supportContactBody.parse(req.body);
      return prisma.$transaction(async (tx) => {
        const before = await readSupportContact(tx);
        // A body without groupUrl (an older dashboard) keeps the stored link.
        const next = { ...rest, groupUrl: groupUrl === undefined ? before.groupUrl : groupUrl };
        // Saving the same values changes nothing, so it is not recorded as a change.
        if (before.whatsapp === next.whatsapp && before.email === next.email && before.groupUrl === next.groupUrl) return before;
        await writeSupportContact(tx, next);
        await audit.record({
          actorEmail: admin.email, action: 'POST /support-contact', targetType: 'support-contact', targetId: null,
          reason: why ?? null, detail: { from: { ...before }, to: { ...next }, ...via(req) },
        }, tx);
        return next;
      });
    });

    /** Support tickets from every tenant, newest activity first, with the customer's email. Optional `status` filter. */
    api.get('/tickets', async (req) => {
      const { status } = ticketStatusQuery.parse(req.query);
      return { tickets: await listTickets(prisma, { tenantId: null, status, take: 200 }) };
    });

    api.get<{ Params: { ticketId: string } }>('/tickets/:ticketId', async (req) => ({
      ticket: await getTicket(prisma, uuid.parse(req.params.ticketId), null),
    }));

    /** The team's reply: the ticket becomes ANSWERED and the customer gets an email with a link to it. */
    api.post<{ Params: { ticketId: string } }>('/tickets/:ticketId/messages', async (req) => {
      const admin = req.admin!;
      const id = uuid.parse(req.params.ticketId);
      const { message } = ticketMessageBody.parse(req.body);
      const ticket = await addTicketMessage(prisma, { id, tenantId: null, author: 'ADMIN', email: admin.email, message });
      // The message text stays in the ticket; the audit row records that a reply was sent, not what it said.
      await audit.record({ actorEmail: admin.email, action: 'POST /tickets/:ticketId/messages', targetType: 'ticket', targetId: id, reason: null, detail: { ...via(req) } });
      await notifyCustomer({ prisma, config, mailer }, req.log, ticket, message);
      return { ticket };
    });

    api.post<{ Params: { ticketId: string } }>('/tickets/:ticketId/close', async (req) => {
      const admin = req.admin!;
      const id = uuid.parse(req.params.ticketId);
      const ticket = await closeTicket(prisma, id, null);
      await audit.record({ actorEmail: admin.email, action: 'POST /tickets/:ticketId/close', targetType: 'ticket', targetId: id, reason: null, detail: { ...via(req) } });
      return { ticket };
    });

    /**
     * The free-trial waiting list, oldest first. `lapsed` means an INVITED claim window passed without registering.
     * `freeHeadroom` is the scheduler's live free capacity before the public quote subtracts the waiting queue.
     */
    api.get('/waitlist', async () => {
      const now = new Date();
      const [unconfirmed, waiting, invited, lapsed, registered, rows, freeHeadroom] = await Promise.all([
        prisma.waitlistEntry.count({ where: { status: 'UNCONFIRMED' } }),
        prisma.waitlistEntry.count({ where: { status: 'WAITING' } }),
        prisma.waitlistEntry.count({ where: { status: 'INVITED', inviteExpiresAt: { gt: now } } }),
        prisma.waitlistEntry.count({ where: { status: 'INVITED', inviteExpiresAt: { lte: now } } }),
        prisma.waitlistEntry.count({ where: { status: 'REGISTERED' } }),
        prisma.waitlistEntry.findMany({
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: 500,
          select: { id: true, name: true, email: true, useCase: true, status: true, createdAt: true, confirmedAt: true, invitedAt: true, inviteExpiresAt: true, inviteFailures: true, registeredAt: true },
        }),
        deps.admin.placement
          ? deps.admin.placement.freeHeadroom(prisma, now).then((n) => Math.max(0, n), () => null)
          : Promise.resolve(null),
      ]);
      const entries = rows.map((e) => ({ ...e, lapsed: e.status === 'INVITED' && e.inviteExpiresAt !== null && e.inviteExpiresAt <= now }));
      return {
        counts: { unconfirmed, waiting, invited, lapsed, registered },
        freeBetaSlots: config.freeBetaSlots,
        freeHeadroom,
        entries,
      };
    });

    /** Manual approval for one confirmed waitlist entry. Reserves a free slot and emails the invitation. */
    api.post<{ Params: { entryId: string } }>('/waitlist/:entryId/invite', async (req) => {
      const admin = req.admin!;
      const id = uuid.parse(req.params.entryId);
      const body = revokeBody.parse(req.body);
      const result = await inviteWaitlistEntry({
        prisma,
        placement: deps.admin.placement,
        mailer,
        logger: req.log,
        registerUrl: `${config.dashboardOrigin ?? 'https://cloud.nibie.app'}/dashboard/register`,
        deployUrl: `${config.dashboardOrigin ?? 'https://cloud.nibie.app'}/dashboard/deploy`,
        trialDays: config.freeTrialDays,
        retentionDays: config.freeRetentionDays,
      }, id);
      if (result.kind === 'not_found') throw new NotFoundError('Waitlist entry not found');
      if (result.kind === 'capacity_unavailable') {
        throw new AppError('Free slot capacity is unavailable right now', 503, 'waitlist_unavailable');
      }
      if (result.kind === 'capacity_full') {
        throw new AppError('No free slot is available right now', 409, 'capacity_full');
      }
      if (result.kind === 'not_invitable') {
        const code = result.status === 'UNCONFIRMED' ? 'waitlist_not_confirmed'
          : result.status === 'REGISTERED' ? 'waitlist_already_registered' : 'waitlist_already_invited';
        throw new AppError('This waiting-list entry cannot be invited right now', 409, code);
      }
      await audit.record({
        actorEmail: admin.email, action: 'POST /waitlist/:entryId/invite', targetType: 'waitlist_entry', targetId: id,
        reason: body.reason,
        detail: {
          email: result.entry.email, inviteExpiresAt: result.expiresAt.toISOString(),
          reservedNodeId: result.entry.reservedNodeId, emailSent: result.emailSent, ...via(req),
        },
      });
      return { entry: result.entry, emailSent: result.emailSent };
    });

    /**
     * Special access invites. The legacy env list is read only; database rows and the env list are kept for history and
     * invitation emails. Revoked rows stay for the history. A change applies to the next request, with no restart.
     */
    api.get('/beta-invites', async () => {
      const rows = await listInvites(prisma, { includeRevoked: true });
      const now = new Date();
      return {
        invites: rows.slice(0, 500).map((r) => ({ ...maskInvite(r), expired: isInviteExpired(r, now) })),
        counts: inviteCounts(rows, now),
        fromEnv: config.betaAllowedEmails.map(maskEmail),
        freeBetaSlots: config.freeBetaSlots,
      };
    });

    api.post('/beta-invites', async (req, reply) => {
      const admin = req.admin!;
      const body = inviteBody.parse(req.body);
      const invite = await prisma.$transaction(async (tx) => {
        const row = await addInvite(tx, {
          email: body.email, note: body.note ?? null, addedBy: admin.email,
          ...(body.expiresInDays !== undefined ? { expiresInDays: body.expiresInDays } : {}),
        });
        await audit.record({
          actorEmail: admin.email, action: 'POST /beta-invites', targetType: 'beta_invite', targetId: row.id,
          reason: body.reason, detail: { email: row.email, expiresAt: row.expiresAt?.toISOString() ?? null, ...via(req) },
        }, tx);
        return row;
      });
      // The invite is already saved and audited. The email is best effort: `emailSent` tells the panel whether it went out,
      // so a failed send never undoes the invite and an admin can tell the person by other means.
      let emailSent = false;
      if (mailer?.enabled) {
        try {
          // Reply-To is the panel's support contact only, never an admin's own address: it would reach every invitee.
          const replyTo = (await readSupportContact(prisma)).email ?? undefined;
          const registerUrl = `${config.dashboardOrigin ?? 'https://cloud.nibie.app'}/dashboard/register`;
          await mailer.send({ to: invite.email, replyTo, ...renderBetaInvite({ email: invite.email, registerUrl, canReply: !!replyTo, expiresAt: invite.expiresAt }) });
          emailSent = true;
        } catch { /* the mailer already logged the failure by class name */ }
      }
      return reply.status(201).send({ invite: maskInvite(invite), emailSent });
    });

    api.post<{ Params: { inviteId: string } }>('/beta-invites/:inviteId/revoke', async (req) => {
      const admin = req.admin!;
      const id = uuid.parse(req.params.inviteId);
      const body = revokeBody.parse(req.body);
      const invite = await prisma.$transaction(async (tx) => {
        const existing = await tx.betaInvite.findUnique({ where: { id }, select: INVITE_SELECT });
        if (!existing) throw new NotFoundError('Invite not found');
        // Revoking an already revoked invite changes nothing, so it is not recorded as a change.
        if (existing.revokedAt) return existing;
        const row = await tx.betaInvite.update({ where: { id }, data: { revokedAt: new Date() }, select: INVITE_SELECT });
        await audit.record({
          actorEmail: admin.email, action: 'POST /beta-invites/:inviteId/revoke', targetType: 'beta_invite', targetId: id,
          reason: body.reason, detail: { email: normalizeEmail(row.email), ...via(req) },
        }, tx);
        return row;
      });
      return { invite: maskInvite(invite) };
    });

    api.get('/nodes', async () => {
      const nodes = await prisma.runtimeNode.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true, region: true, schedulable: true, _count: { select: { instances: { where: { deletedAt: null } } } } },
      });
      const host = deps.admin.fleet ? null : await readHostUsage(deps.admin.hostUsageFile);
      return { nodes: nodes.map((n) => ({
        id: n.id, name: n.name, region: n.region, schedulable: n.schedulable, instanceCount: n._count.instances,
        ...deps.admin.fleet?.nodeStatus(n.id),
      })), host };
    });

    api.get('/subscriptions', async (req) => {
      const { limit, cursor } = pageQuery.parse(req.query);
      const rows = await prisma.subscription.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: uuid.parse(cursor) }, skip: 1 } : {}),
        select: {
          id: true, status: true, instanceId: true, intendedName: true, currentPeriodEnd: true, graceEndsAt: true,
          suspendedAt: true, retentionEndsAt: true, autoRenew: true, cancelAtPeriodEnd: true, restartPending: true, createdAt: true,
          plan: { select: { slug: true, monthlyPriceIdr: true } },
          tenant: { select: { id: true, members: { select: { user: { select: { email: true } } } } } },
        },
      });
      const page = rows.slice(0, limit);
      return {
        subscriptions: page.map((s) => ({
          ...s, tenantId: s.tenant.id, email: s.tenant.members[0]?.user.email ?? null, tenant: undefined,
        })),
        nextCursor: rows.length > limit ? page.at(-1)?.id ?? null : null,
      };
    });

    api.get('/payments', async (req) => {
      const { limit, cursor } = pageQuery.parse(req.query);
      const rows = await prisma.payment.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: uuid.parse(cursor) }, skip: 1 } : {}),
        select: {
          id: true, merchantOrderId: true, amountIdr: true, purpose: true, status: true, reference: true,
          resultCode: true, paidAt: true, expiresAt: true, createdAt: true,
          subscription: {
            select: {
              id: true, status: true,
              tenant: { select: { id: true, members: { select: { user: { select: { email: true } } } } } },
            },
          },
        },
      });
      const page = rows.slice(0, limit);
      return {
        payments: page.map((p) => ({
          id: p.id, merchantOrderId: p.merchantOrderId, amountIdr: p.amountIdr, purpose: p.purpose, status: p.status,
          reference: p.reference, resultCode: p.resultCode, paidAt: p.paidAt, expiresAt: p.expiresAt, createdAt: p.createdAt,
          subscriptionId: p.subscription.id, subscriptionStatus: p.subscription.status,
          tenantId: p.subscription.tenant.id, email: p.subscription.tenant.members[0]?.user.email ?? null,
        })),
        nextCursor: rows.length > limit ? page.at(-1)?.id ?? null : null,
      };
    });

    api.get('/jobs/failed', async () => {
      if (!queue) throw new QueueUnavailableError();
      return { jobs: await queue.listFailed() };
    });

    api.get('/audit', async (req) => {
      const { limit, cursor } = pageQuery.parse(req.query);
      return audit.list({ limit, ...(cursor ? { cursor } : {}) });
    });

    // Reads are recorded too: "who looked at customer X" is part of the trail (PRD 14).
    api.addHook('onResponse', async (req) => {
      if (!req.admin) return;
      // Only reads: a Fase B action records its own entry with a reason and a target.
      if (mutating(req.method)) return;
      const k = via(req);
      await audit
        .record({
          actorEmail: req.admin.email,
          action: `${req.method} ${req.routeOptions.url ?? req.url}`,
          targetType: null, targetId: null, reason: null, detail: Object.keys(k).length > 0 ? k : null,
        })
        // The response is already sent, so a failure cannot reach the admin; it must reach the operator instead.
        .catch((e: unknown) => req.log.error({ errName: e instanceof Error ? e.name : 'unknown' }, 'admin audit write failed'));
    });
  }, { prefix: '/api/v1/admin' });
}
