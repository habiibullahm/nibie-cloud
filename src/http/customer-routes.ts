import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { PrismaClient } from '@prisma/client';
import type { Config } from '../config/env.js';
import type { InstanceCommands } from '../modules/instances/instance-commands.js';
import type { InstanceService } from '../modules/instances/instance-service.js';
import { readBackupMetadata } from '../modules/instances/backup-metadata.js';
import { CapacityFullError, ForbiddenError, FreeTrialEndedError, FreeTrialUsedError, InstanceLimitError, ValidationError } from '../shared/errors.js';
import { NodeScheduler } from '../modules/instances/node-scheduler.js';
import { availability } from '../modules/instances/availability.js';
import { heldCapacity, isEndedTrial } from '../modules/instances/free-trial.js';
import type { LogService } from '../modules/integrations/log-service.js';
import type { Integrations } from '../modules/integrations/types.js';
import { registerCustomerIntegrationRoutes } from './integration-routes.js';
import { idempotencyKey } from './operator-routes.js';
import { stockLeft, totalLoad } from '../modules/instances/capacity.js';
import { hasActiveInvite, waitingQueueCount } from '../modules/instances/free-beta.js';
import { joinWaitlistSignedIn, markWaitlistRegistered, ownWaitlistStatus, WaitlistUnavailableError } from '../modules/waitlist/waitlist.js';
import { registerBillingRoutes } from './billing-routes.js';
import { registerAiRoutes } from './ai-routes.js';
import type { AiAccountService } from '../modules/nibierouter/ai-account.js';
import type { RouterProvisioner } from '../modules/nibierouter/router-provisioner.js';
import type { BillingService } from '../modules/billing/billing-service.js';
import { firstMonthEligible, priceFor } from '../modules/billing/first-month.js';
import { isHiddenProPlan } from '../modules/billing/plan-visibility.js';
import { AppError } from '../shared/errors.js';
import { isUuid } from '../shared/uuid.js';
import { principalOf, registerCustomerAuth, type CustomerAuthDeps } from './customer-auth.js';
import { attributionBody, hasAttribution, parseAttribution } from '../modules/auth/attribution.js';
import type { Mailer } from '../modules/billing/mailer.js';
import type { CaptchaVerifier } from '../modules/waitlist/turnstile.js';
import { registerCustomerTicketRoutes } from './support-routes.js';
import { registerCustomerMobileAccessRoutes } from './mobile-access-routes.js';
import type { MobileAccessService } from '../modules/mobile-access/mobile-access-service.js';
import type { RuntimeFleet } from '../modules/runtime/fleet.js';

const customerCreateBody = z.object({ name: z.string(), planId: z.string().uuid(), model: z.string().max(100).optional() }).strict();

export interface CustomerDeps extends CustomerAuthDeps {
  prisma: PrismaClient;
  /** Defaults to the host metadata mount. Tests can supply a temporary directory. */
  backupMetadataDir?: string;
  fleet?: Pick<RuntimeFleet, 'placementNodes' | 'backup'>;
}

/**
 * Customer API: Supabase access token required, tenant taken from the verified user's membership.
 * Registered in its own plugin so the operator API's bearer hook never applies here, and vice versa.
 */
export function registerCustomerRoutes(app: FastifyInstance, deps: { customer: CustomerDeps; service: InstanceService; commands: InstanceCommands; config: Config; integrations: Integrations | null; logs: LogService | null; billing: BillingService | null; mailer?: Mailer | null; captcha?: CaptchaVerifier | null; ai?: AiAccountService | null; router?: Pick<RouterProvisioner, 'restore'> | null; mobileAccess?: MobileAccessService | null }): void {
  const { service, commands, config } = deps;
  const { prisma } = deps.customer;
  const admins = new Set(config.adminEmails);
  app.register(async (api) => {
    // Auth first so the rate limit below can key on the user. Token verification is local and cheap;
    // brute-forcing credentials is Supabase's job to limit, not ours.
    registerCustomerAuth(api, deps.customer);
    await api.register(rateLimit, {
      global: true,
      max: 120,
      timeWindow: '1 minute',
      keyGenerator: (req) => req.principal?.userId ?? req.ip,
      onExceeded: (req) => req.log.warn({ userId: req.principal?.userId, route: req.routeOptions.url }, 'customer rate limit hit'),
    });
    api.addHook('onSend', async (_req, reply, payload) => {
      reply.header('cache-control', 'no-store');
      return payload;
    });

    api.get('/me', async (req) => {
      const p = principalOf(req);
      // `admin` tells the dashboard whether to ask the admin API at all, so a customer never calls it. It says nothing
      // about anyone else, and the admin API still checks the allowlist and aal2 itself.
      return { id: p.userId, email: p.email, tenantId: p.tenantId, admin: admins.has(p.email.toLowerCase()) };
    });

    // Write-once first-party campaign attribution (UTM tags only; never overwrites earlier values).
    api.post('/me', async (req) => {
      const p = principalOf(req);
      const attr = parseAttribution(attributionBody.parse(req.body ?? {}));
      if (!hasAttribution(attr)) return { recorded: false };
      const res = await prisma.user.updateMany({
        where: { id: p.userId, utmSource: null, utmMedium: null, utmCampaign: null },
        data: attr,
      });
      return { recorded: res.count > 0 };
    });

    // Resource limits, plus the monthly price once the operator has set one (null: not for sale, PRD 5.2).
    api.get('/plans', async (req) => {
      // Every active plan is listed for everyone; `available` says whether this account can take it now (the dashboard
      // shows the others as out of stock). Starter Free has no fixed slot cap: it is subject to trial eligibility,
      // scheduler headroom and the manual waitlist queue. Priced plans are available when checkout is open, their stock
      // is not used up and the scheduler can place them. POST /instances and checkout enforce the same rules.
      const paidOpen = config.paidCheckoutOpen || config.localPaymentSimulator === true;
      const activePlans = await prisma.plan.findMany({
        where: { active: true },
        orderBy: [{ cpuMillis: 'asc' }, { slug: 'asc' }],
      });
      const now = new Date();
      const principal = principalOf(req);
      const { tenantId } = principal;
      const { instanceId } = z.object({ instanceId: z.string().uuid().optional() }).parse(req.query);
      // Hiding a plan removes it from new-customer selection, but a tenant that already holds an instance keeps its
      // current plan in the list so billing, renewal and price details stay intact.
      const ownPlanIds = config.hideProPlans
        ? new Set((await prisma.instance.findMany({
            where: { tenantId, status: { notIn: ['DELETED', 'DELETING'] } },
            select: { planId: true },
            distinct: ['planId'],
          })).map((row) => row.planId))
        : null;
      const rows = ownPlanIds
        ? activePlans.filter((p) => !isHiddenProPlan(p, true) || ownPlanIds.has(p.id))
        : activePlans;
      const current = instanceId ? await prisma.instance.findFirst({
        where: { id: instanceId, tenantId, status: { notIn: ['DELETED', 'DELETING'] } },
        select: { id: true, nodeId: true, status: true, plan: true, trialEndsAt: true },
      }) : null;
      const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { freeTrialUsedAt: true } });
      const fleet = deps.customer.fleet;
      const scheduler = fleet && new NodeScheduler(() => fleet.placementNodes());
      const atLimit = !current && (
        (config.maxTotalInstances !== null && await totalLoad(prisma, now) >= config.maxTotalInstances) ||
        await prisma.instance.count({ where: { tenantId, status: { not: 'DELETED' } } }) >= config.maxInstancesPerTenant
      );
      const reservation = current ? await prisma.subscription.findUnique({ where: { instanceId }, select: { id: true } }) : null;
      const invite = !current && await hasActiveInvite(prisma, principal.email, now);
      const queueBlocked = !current && !invite && Boolean(deps.mailer?.enabled) && (await waitingQueueCount(prisma)) > 0;
      const preview = async (paid: boolean, extra: { waitlistEmail?: string } = {}) => {
        if (instanceId && !current) return () => null;
        if (atLimit) return () => false;
        if (!scheduler) return () => true;
        try {
          const fits = await scheduler.preview(prisma, now, {
            ...extra,
            ...(paid ? { regions: config.paidNodeRegions } : {}),
            ...(current ? { fixedNodeId: current.nodeId, currentInstanceId: current.id, currentPlan: heldCapacity(current.plan, current, now),
              subscriptionId: reservation?.id } : {}),
          });
          return (plan: typeof rows[number]) => Boolean(fits(plan));
        } catch {
          req.log.warn('Placement preview unavailable');
          return () => null;
        }
      };
      const freeFits = await preview(false, invite ? { waitlistEmail: principal.email.trim().toLowerCase() } : {});
      const paidFits = await preview(true);
      const left = await Promise.all(rows.map((p) => stockLeft(prisma, p, now)));
      // The first month price is shown only to a tenant it still applies to; checkout decides the amount again on its own.
      const promoOpen = rows.some((p) => p.firstMonthPriceIdr !== null) && (await firstMonthEligible(prisma, principal.tenantId, now));
      return {
        plans: rows.map((p, i) => {
          const free = p.monthlyPriceIdr === null;
          const hidden = isHiddenProPlan(p, config.hideProPlans);
          const fits = free ? (queueBlocked ? false : freeFits(p)) : paidFits(p);
          const state = hidden ? 'sold_out' : availability({ free, trialUsed: config.freeTrialDays > 0 && !!tenant.freeTrialUsedAt,
            stock: paidOpen && left[i] !== 0, fits });
          return {
            id: p.id, slug: p.slug, name: p.name, cpuMillis: p.cpuMillis, memoryMb: p.memoryMb,
            storageMb: p.storageMb, pids: p.pids, monthlyPriceIdr: p.monthlyPriceIdr,
            firstMonthPriceIdr: p.monthlyPriceIdr !== null && priceFor({ monthlyPriceIdr: p.monthlyPriceIdr, firstMonthPriceIdr: p.firstMonthPriceIdr }, promoOpen).firstMonth
              ? p.firstMonthPriceIdr : null,
            // AI credit per paid period in US$ (null: none).
            includedCreditUsd: p.includedCreditNano ? Number(p.includedCreditNano) / 1e9 : null,
            available: state === 'available', availability: state,
          };
        }),
      };
    });

    // One-click waiting list for a signed-in customer who finds Starter Free full.
    api.get('/waitlist', async (req) => ({ status: await ownWaitlistStatus(prisma, principalOf(req).email) }));
    api.post('/waitlist', { config: { rateLimit: { max: 5, timeWindow: '10 minutes' } } }, async (req) => {
      const p = principalOf(req);
      // Without email the invitation could never reach them.
      if (!deps.mailer?.enabled) throw new WaitlistUnavailableError();
      const now = new Date();
      const status = await ownWaitlistStatus(prisma, p.email, now);
      if (status !== 'none') return { status };
      // Only someone who could take the slot may queue: a waiting entry closes Starter Free for everybody else.
      const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: p.tenantId }, select: { freeTrialUsedAt: true } });
      if (config.freeTrialDays > 0 && tenant.freeTrialUsedAt) throw new FreeTrialUsedError();
      if (await prisma.instance.count({ where: { tenantId: p.tenantId, status: { not: 'DELETED' } } }) >= config.maxInstancesPerTenant) {
        throw new InstanceLimitError();
      }
      if (await freeSlotOpen(now)) throw new AppError('A free slot is open. Create your instance now.', 409, 'free_slot_available');
      return { status: await joinWaitlistSignedIn(prisma, p.email, now) };
    });

    /** True when a stranger could create a Starter Free instance right now; unknown capacity counts as full. */
    const freeSlotOpen = async (now: Date): Promise<boolean> => {
      const fleet = deps.customer.fleet;
      if (!fleet || (await waitingQueueCount(prisma)) > 0) return false;
      if (config.maxTotalInstances !== null && await totalLoad(prisma, now) >= config.maxTotalInstances) return false;
      try {
        return (await new NodeScheduler(() => fleet.placementNodes()).freeHeadroom(prisma, now, 1)) > 0;
      } catch {
        return false;
      }
    };

    type Params = { instanceId: string };

    api.post('/instances', { config: { rateLimit: { max: 5, timeWindow: '10 minutes' } } }, async (req, reply) => {
      const p = principalOf(req);
      const key = idempotencyKey.parse(req.headers['idempotency-key']);
      const body = customerCreateBody.parse(req.body);
      // Paid instances are created by the billing flow after a verified payment. Only an admin (ADMIN_EMAILS) may create one
      // here directly, for testing; a customer may not, or they would get a paid plan without paying.
      const plan = isUuid(body.planId) ? await prisma.plan.findUnique({ where: { id: body.planId } }) : null;
      if (plan && plan.monthlyPriceIdr !== null && !admins.has(p.email.toLowerCase())) {
        throw new ForbiddenError('Paid plans are created through checkout', 'provisioning_not_enabled');
      }
      const freePlan = plan?.monthlyPriceIdr === null;
      // Starter Free has no fixed slot counter: scheduler placement and trial eligibility decide admission.
      // Whole-server cap. A replay of a creation that already exists is not a new instance and is never refused.
      // Fleet mode checks this atomically inside `createPlaced` under the placement lock.
      if (config.maxTotalInstances !== null && !deps.customer.fleet) {
        const replay = await prisma.instance.findFirst({ where: { tenantId: p.tenantId, idempotencyKey: key }, select: { id: true } });
        if (!replay && (await totalLoad(prisma, new Date())) >= config.maxTotalInstances) throw new CapacityFullError();
      }
      let model: string | undefined;
      const replay = body.model !== undefined && await prisma.instance.findFirst({ where: { tenantId: p.tenantId, idempotencyKey: key }, select: { id: true } });
      if (body.model !== undefined && !replay) {
        if (!deps.ai) throw new ValidationError('NibieRouter is not available');
        model = await deps.ai.checkModel(p.tenantId, body.planId, body.model);
      }
      const { instance, jobId } = await commands.provision({
        tenantId: p.tenantId, name: body.name, planId: body.planId, idempotencyKey: key,
        maxInstances: config.maxInstancesPerTenant, activePlanOnly: true,
        ...(model ? { model } : {}),
        ...(config.freeTrialDays > 0 ? { trialDays: config.freeTrialDays } : {}),
        ...(deps.customer.fleet && freePlan ? { waitlistEmail: p.email } : {}),
        ...(deps.customer.fleet && freePlan && deps.mailer?.enabled ? { waitlistQueueFirst: true } : {}),
        ...(deps.customer.fleet && config.maxTotalInstances !== null ? { maxTotalInstances: config.maxTotalInstances } : {}),
      });
      // Registration is not gated by capacity; a waiting-list entry becomes REGISTERED once the person holds an instance.
      await markWaitlistRegistered(prisma, p.email);
      return reply.status(202).send({ instance, jobId });
    });

    api.get('/instances', async (req) => ({ instances: await service.list(principalOf(req).tenantId) }));
    api.get<{ Params: Params }>('/instances/:instanceId', async (req) => ({
      instance: await service.get(principalOf(req).tenantId, req.params.instanceId),
    }));
    api.get<{ Params: Params }>('/instances/:instanceId/status', async (req) => {
      const i = await service.get(principalOf(req).tenantId, req.params.instanceId);
      return { status: i.status, statusReason: i.statusReason, accessUrl: i.accessUrl };
    });
    api.get<{ Params: Params }>('/instances/:instanceId/events', async (req) => ({
      events: await service.events(principalOf(req).tenantId, req.params.instanceId),
    }));
    api.get<{ Params: Params }>('/instances/:instanceId/backups', async (req) => {
      const instance = await service.get(principalOf(req).tenantId, req.params.instanceId);
      if (deps.customer.fleet) return deps.customer.fleet.backup(instance.id, deps.customer.backupMetadataDir);
      return readBackupMetadata(instance.id, deps.customer.backupMetadataDir);
    });
    for (const action of ['start', 'stop', 'restart'] as const) {
      // Each one stops or recreates a container: limited per user like the other expensive actions.
      api.post<{ Params: Params }>(`/instances/:instanceId/${action}`, { config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } }, async (req, reply) => {
        const tenantId = principalOf(req).tenantId;
        if (deps.billing && action !== 'stop') {
          // Ownership first (404 for another tenant's id), then the suspension guard: a suspended instance
          // comes back only through a verified renewal, never through this button.
          await service.get(tenantId, req.params.instanceId);
          if ((await deps.billing.subscriptionOfInstance(req.params.instanceId))?.status === 'SUSPENDED') {
            throw new AppError('This instance is suspended until the subscription is renewed', 409, 'subscription_suspended');
          }
        }
        // An ended free trial comes back only through a paid plan (the upgrade starts the instance itself).
        if (config.freeTrialDays > 0 && action !== 'stop') {
          const view = await service.get(tenantId, req.params.instanceId);
          if (isEndedTrial(view, new Date()) && (await prisma.plan.findUnique({ where: { id: view.planId }, select: { monthlyPriceIdr: true } }))?.monthlyPriceIdr === null) {
            throw new FreeTrialEndedError();
          }
        }
        const { instance, jobId } = await commands[action](tenantId, req.params.instanceId);
        return reply.status(202).send({ instance, jobId });
      });
    }
    api.delete<{ Params: Params }>('/instances/:instanceId', { config: { rateLimit: { max: 5, timeWindow: '10 minutes' } } }, async (req, reply) => {
      const tenantId = principalOf(req).tenantId;
      const { instance, jobId } = await commands.delete(tenantId, req.params.instanceId);
      // Deleting by hand ends the paid subscription with it, so no reminder or suspension follows.
      await deps.billing?.endForInstance(tenantId, req.params.instanceId);
      return reply.status(202).send({ instance, jobId });
    });

    // A production deployment on the SumoPod sandbox takes no real money, so a sandbox "payment" would hand out a
    // free instance. Until SUMOPOD_ENV is production, checkout stays closed except for admins testing the flow.
    const sandboxOnly = config.nodeEnv === 'production' && config.billing?.sumopod.env === 'sandbox';
    const payGate = async (email: string): Promise<void> => {
      if (config.localPaymentSimulator) return;
      if (config.localPreviewBilling) throw new ForbiddenError('Local billing preview only', 'billing_not_open');
      if ((sandboxOnly || !config.paidCheckoutOpen) && !admins.has(email.toLowerCase())) throw new ForbiddenError('Payments are not open yet', 'billing_not_open');
    };
    if (deps.billing) {
      registerBillingRoutes(api, deps.billing, payGate, deps.captcha ?? null, deps.ai ?? null);
    }
    registerCustomerIntegrationRoutes(api, deps.integrations, deps.logs, deps.router ?? null);
    registerCustomerMobileAccessRoutes(api, deps.mobileAccess ?? null);
    if (deps.ai) registerAiRoutes(api, deps.ai, { gate: payGate, captcha: deps.captcha ?? null });
    registerCustomerTicketRoutes(api, { prisma, config, mailer: deps.mailer ?? null });
  }, { prefix: '/api/v1' });
}
