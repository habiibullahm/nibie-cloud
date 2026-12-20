import cors from '@fastify/cors';
import Fastify, { type FastifyBaseLogger, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import type { Config } from '../config/env.js';
import { InstanceCommands } from '../modules/instances/instance-commands.js';
import type { JobQueue } from '../modules/jobs/types.js';
import type { InstanceService } from '../modules/instances/instance-service.js';
import type { ImageUpgradeService } from '../modules/instances/image-upgrade-service.js';
import type { ImageUpgradeCommands } from '../modules/instances/image-upgrade-commands.js';
import type { LogService } from '../modules/integrations/log-service.js';
import type { Integrations } from '../modules/integrations/types.js';
import { isDatabaseUnavailable } from '../db/errors.js';
import type { BillingService } from '../modules/billing/billing-service.js';
import type { AiAccountService } from '../modules/nibierouter/ai-account.js';
import type { RouterProvisioner } from '../modules/nibierouter/router-provisioner.js';
import type { Mailer } from '../modules/billing/mailer.js';
import type { CaptchaVerifier } from '../modules/waitlist/turnstile.js';
import { registerSumoPodWebhook } from './sumopod-callback.js';
import { registerLocalPaymentRoutes } from './local-payment-routes.js';
import { registerCustomerRoutes, type CustomerDeps } from './customer-routes.js';
import { registerOperatorRoutes, type NodeOperatorDeps } from './operator-routes.js';
import { registerAdminRoutes, type AdminDeps } from './admin-routes.js';
import { registerPublicRoutes } from './public-routes.js';
import { registerReadyz, type ReadinessCheck } from './readyz.js';
import type { MobileAccessService } from '../modules/mobile-access/mobile-access-service.js';
import type { MobileAccessVerifier } from '../modules/mobile-access/verifier.js';
import { registerMobileAccessIngressRoutes, registerMobileAccessPublicRoutes } from './mobile-access-public-routes.js';
import { AppError, NotFoundError } from '../shared/errors.js';
import type { Logger } from '../shared/logger.js';

/**
 * Two API surfaces in separate plugins so no hook crosses over: the operator API (bearer ADMIN_TOKEN,
 * loopback) and, when `customer` is given, the customer API (Supabase access tokens).
 */
export function buildServer(deps: {
  service: InstanceService;
  /** Defaults to running every operation inline (no queue). */
  commands?: InstanceCommands;
  /** The job queue behind `commands`, for the operator's failed-job routes. Null or absent: inline mode. */
  queue?: JobQueue | null;
  config: Config;
  logger: Logger;
  customer?: CustomerDeps;
  /** Admin dashboard API (Supabase token on `ADMIN_EMAILS`). Absent: the admin routes do not exist (404). */
  admin?: AdminDeps;
  /** Provider and Telegram services. Null or absent: those routes answer 503 `secrets_unavailable`. */
  integrations?: Integrations | null;
  /** Redacted container logs for the customer API. Absent: the logs route answers 404. */
  logs?: LogService | null;
  /** SumoPod billing. Null or absent: the billing routes and the webhook do not exist (404). */
  billing?: BillingService | null;
  /** Dependency checks for `/readyz` (database, Redis, Docker). Absent: `/readyz` answers 200 like `/healthz`. */
  readiness?: Record<string, ReadinessCheck>;
  /** Sends the waiting-list confirmation emails. Null, absent or disabled: `POST /public/waitlist` answers 503. */
  mailer?: Mailer | null;
  /** Turnstile check for the waiting-list form and for paying from the wallet. Null or absent: no captcha is asked. */
  captcha?: CaptchaVerifier | null;
  /** NibieRouter balance, usage and AI credit rate. Null or absent: `/ai` and the admin rate route do not exist (404). */
  ai?: AiAccountService | null;
  /** Gives an instance its NibieRouter key back. Null or absent: `POST .../providers/nibierouter` answers 404. */
  router?: Pick<RouterProvisioner, 'restore'> | null;
  nodes?: NodeOperatorDeps;
  /** Mobile & Web Access. Null or absent: its customer routes answer 404 and the proxy lookup does not exist. */
  mobileAccess?: MobileAccessService | null;
  /** First-party ownership verification transactions for Mobile & Web Access. */
  mobileVerifier?: MobileAccessVerifier | null;
  /** Managed Hermes image upgrades (status/history + operator commands). Absent: those routes answer 404. */
  imageUpgrades?: ImageUpgradeService | null;
  imageUpgradeCommands?: ImageUpgradeCommands | null;
}): FastifyInstance {
  const { service, config, logger, customer } = deps;
  const integrations = deps.integrations ?? null;
  const commands = deps.commands ?? new InstanceCommands({ service, queue: null, logger });
  // Only the loopback reverse proxy (Caddy) is trusted for X-Forwarded-For, so `req.ip` and the request log carry the real
  // client address. The operator API's proxy-header guard reads the raw headers and does not depend on this.
  const app = Fastify({ loggerInstance: logger as unknown as FastifyBaseLogger, trustProxy: ['127.0.0.1', '::1'] });

  // Bearer tokens only (no cookies). Production allows only the dashboard origin; CORS_EXTRA_ORIGINS adds local dev origins.
  const origins = [...(config.dashboardOrigin ? [config.dashboardOrigin] : []), ...(config.corsExtraOrigins ?? [])];
  if (origins.length > 0) {
    app.register(cors, {
      origin: origins,
      credentials: false,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['authorization', 'content-type', 'idempotency-key'],
      maxAge: 600,
    });
  }

  app.setErrorHandler((err: unknown, req: FastifyRequest, reply: FastifyReply) => {
    if (err instanceof AppError) {
      return reply.status(err.status).send({ error: { code: err.code, message: err.message } });
    }
    if (err instanceof ZodError) {
      return reply.status(400).send({ error: { code: 'validation_error', message: 'Invalid request' } });
    }
    const e = err as { name?: string; statusCode?: number };
    if (isDatabaseUnavailable(err)) {
      req.log.error({ errName: e.name }, 'database unavailable');
      return reply.status(503).send({ error: { code: 'database_unavailable', message: 'Database is temporarily unavailable' } });
    }
    if (e.statusCode === 429) {
      return reply.status(429).send({ error: { code: 'rate_limited', message: 'Too many requests' } });
    }
    if (e.statusCode && e.statusCode >= 400 && e.statusCode < 500) {
      return reply.status(e.statusCode).send({ error: { code: 'bad_request', message: 'Bad request' } });
    }
    // Free-text error messages can contain secrets, so only the error class is logged.
    req.log.error({ errName: e.name }, 'unhandled error');
    return reply.status(500).send({ error: { code: 'internal_error', message: 'Internal error' } });
  });

  app.get('/healthz', async () => ({ status: 'ok' }));
  registerReadyz(app, deps.readiness ?? {});

  registerOperatorRoutes(app, {
    service, commands, queue: deps.queue ?? null, config, integrations, nodes: deps.nodes,
    ...(deps.imageUpgrades ? { imageUpgrades: deps.imageUpgrades } : {}),
    ...(deps.imageUpgradeCommands ? { imageUpgradeCommands: deps.imageUpgradeCommands } : {}),
  });
  const billing = deps.billing ?? null;
  if (customer) registerPublicRoutes(app, { prisma: customer.prisma, config, mailer: deps.mailer ?? null, captcha: deps.captcha ?? null, ...(customer.fleet ? { fleet: customer.fleet } : {}) });
  if (customer) registerCustomerRoutes(app, { customer, service, commands, config, integrations, logs: deps.logs ?? null, billing, mailer: deps.mailer ?? null, captcha: deps.captcha ?? null, ai: deps.ai ?? null, router: deps.router ?? null, mobileAccess: deps.mobileAccess ?? null });
  if (deps.admin) registerAdminRoutes(app, { admin: deps.admin, config, mailer: deps.mailer ?? null, ai: deps.ai ?? null });
  if (billing) registerSumoPodWebhook(app, { billing, logger });
  if (billing && config.localPaymentSimulator && customer) registerLocalPaymentRoutes(app, { billing, prisma: customer.prisma, config });
  if (deps.mobileAccess) {
    registerMobileAccessIngressRoutes(app, { config, service: deps.mobileAccess });
    if (deps.mobileVerifier && config.dashboardOrigin) {
      registerMobileAccessPublicRoutes(app, { config, service: deps.mobileAccess, verifier: deps.mobileVerifier });
    }
  }

  app.setNotFoundHandler(async () => {
    throw new NotFoundError('Route not found');
  });

  return app;
}
