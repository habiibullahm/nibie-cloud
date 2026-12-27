import { Redis } from 'ioredis';
import 'dotenv/config';
import { loadConfig } from './config/env.js';
import { createPrisma } from './db/client.js';
import { buildServer } from './http/server.js';
import { IdentityService } from './modules/auth/identity-service.js';
import { createTokenVerifier } from './modules/auth/token-verifier.js';
import { AuditService } from './modules/admin/audit-service.js';
import { InstanceService } from './modules/instances/instance-service.js';
import { DiskMonitor } from './modules/instances/disk-monitor.js';
import { InstanceCommands } from './modules/instances/instance-commands.js';
import { ImageUpgradeService } from './modules/instances/image-upgrade-service.js';
import { ImageUpgradeCommands } from './modules/instances/image-upgrade-commands.js';
import { nodeUpgradeEligibilityFor } from './modules/instances/image-info.js';
import { readHostUsage } from './modules/admin/host-usage.js';
import { cheapestOffer, TrialTick } from './modules/instances/trial-tick.js';
import { LogService } from './modules/integrations/log-service.js';
import { NIBIEROUTER_BASE_URL, ProviderService } from './modules/integrations/provider-service.js';
import { purgeIntegrations } from './modules/integrations/purge.js';
import { createRuntimeConfigLoader, noRuntimeConfig } from './modules/integrations/runtime-env.js';
import { MobileAccessService } from './modules/mobile-access/mobile-access-service.js';
import { withMobileAccess } from './modules/mobile-access/runtime-config.js';
import { createWebappProber } from './modules/mobile-access/webapp-probe.js';
import { MobileAccessVerifier, mobileHostnamePattern } from './modules/mobile-access/verifier.js';
import { TelegramService } from './modules/integrations/telegram-service.js';
import type { Integrations } from './modules/integrations/types.js';
import { createModelCatalog } from './modules/nibierouter/model-catalog.js';
import { createNibieRouterClient } from './modules/nibierouter/nibierouter-client.js';
import { AiAccountService } from './modules/nibierouter/ai-account.js';
import { RouterProvisioner } from './modules/nibierouter/router-provisioner.js';
import { PrismaSecretStore } from './modules/secrets/secret-store.js';
import { createBullQueue } from './modules/jobs/bullmq-queue.js';
import { startScheduler } from './modules/jobs/scheduler.js';
import { sweepPending } from './modules/jobs/sweeper.js';
import { createInstanceWorker } from './modules/jobs/worker.js';
import { BillingService } from './modules/billing/billing-service.js';
import { BillingTick } from './modules/billing/billing-tick.js';
import { createSumoPodClient } from './modules/billing/sumopod-client.js';
import { PaymentProviderUnavailableError } from './shared/errors.js';
import { createMailer } from './modules/billing/mailer.js';
import { createTurnstileVerifier } from './modules/waitlist/turnstile.js';
import { Reconciler } from './modules/instances/reconciler.js';
import { AlertScanner } from './modules/ops/alert-scanner.js';
import { PrismaAlertStore } from './modules/ops/alert-store.js';
import { Alerter } from './modules/ops/alerter.js';
import { createTelegramSink } from './modules/ops/telegram-sink.js';
import { openHostRuntime } from './modules/runtime/host-runtime.js';
import { RuntimeFleet } from './modules/runtime/fleet.js';
import { NodeScheduler } from './modules/instances/node-scheduler.js';
import { NodeRecovery, retireDeletedCopies } from './modules/instances/node-recovery.js';
import { createLogger } from './shared/logger.js';

const config = loadConfig();
const logger = createLogger();
const prisma = createPrisma(config.databaseUrl);
const { docker, runtime: local } = await openHostRuntime(config, logger);
const fleet = process.env.HERMES_RUNTIME_FLEET_FILE?.trim()
  ? await RuntimeFleet.open({ file: process.env.HERMES_RUNTIME_FLEET_FILE, prisma, local, ping: () => docker.ping() })
  : undefined;
if (!fleet && await prisma.runtimeNode.findFirst({
  where: {
    agentManaged: true,
    OR: [{ schedulable: true }, { instances: { some: { status: { not: 'DELETED' } } } }, { recoveryCopies: { some: {} } }, { retiredCopies: { some: {} } }],
  },
  select: { id: true },
})) {
  throw new Error('Fleet configuration is required while remote nodes are enabled or host instances');
}
const runtime = fleet ?? local;
const placement = fleet ? new NodeScheduler(() => fleet.placementNodes()) : undefined;
// Credential storage exists only when a key-encryption key is configured; otherwise the provider and
// Telegram routes answer 503 and containers are created without customer configuration.
const secretStore = config.secrets
  ? new PrismaSecretStore({ prisma, current: config.secrets.current, previous: config.secrets.previous })
  : null;
// Mobile & Web Access rows are read on every recreate, even with the feature off, so a disabled Webapp stays off.
const baseRuntimeConfig = secretStore ? createRuntimeConfigLoader({ prisma, secrets: secretStore }) : noRuntimeConfig;
const runtimeConfig = config.mobileAccess ? withMobileAccess(baseRuntimeConfig, prisma) : baseRuntimeConfig;
// One copy of the router's public model list, shared by the instance model picker and the customer's AI models page.
const modelCatalog = createModelCatalog({ url: `${NIBIEROUTER_BASE_URL}/models` });
const routerClient = config.router ? createNibieRouterClient(config.router) : null;
// Balance, usage and the AI credit rate need only the admin key (no stored instance key).
// Buying AI credit takes Rupiah from the wallet, so it exists only with the wallet on.
const ai = routerClient ? new AiAccountService({ prisma, client: routerClient, logger, buy: config.walletEnabled === true, catalog: modelCatalog }) : null;
const integrations: Integrations | null = secretStore && config.secrets
  ? {
      secrets: secretStore,
      kekVersion: config.secrets.current.version,
      telegram: new TelegramService({ prisma, secrets: secretStore, logger }),
      providers: new ProviderService({ prisma, secrets: secretStore, logger, catalog: modelCatalog, ...(ai ? { hasAiBalance: (t: string) => ai.hasBalance(t) } : {}) }),
    }
  : null;
logger.info({ secretStore: secretStore !== null }, 'secret storage');
const purge = secretStore ? (tenantId: string, instanceId: string) => purgeIntegrations({ prisma, secrets: secretStore }, tenantId, instanceId) : undefined;
const retireCopies = fleet ? (instanceId: string) => retireDeletedCopies({ prisma, fleet, logger }, instanceId) : undefined;
const logService = new LogService({ prisma, runtime, loader: runtimeConfig, masterKey: config.masterKey });
const auditService = new AuditService({ prisma });
const approvedImage = config.stableImage ?? config.hermesImage;
const approvedImageLabel = config.stableImageLabel ?? config.hermesImage;
// Preflight capacity for the temporary pre-upgrade volume copy. Same plan storage is reserved; fresh host
// telemetry is required in fleet mode (fail closed). Local dev without a snapshot still verifies node reachability
// through the runtime during preflight.
const upgradeCapacityCheck = async (inst: { nodeId: string }, plan: { storageMb: number }, reservedMb: number) => {
  if (fleet) {
    const node = fleet.placementNodes().find((n) => n.id === inst.nodeId);
    if (!node || typeof node.volumesTotalMb !== 'number' || typeof node.volumesUsedMb !== 'number') return { ok: false as const, reason: 'node_unavailable' };
    const used = Math.max(node.volumesUsedMb, node.volumesPeakMb ?? 0);
    return node.volumesTotalMb - used - reservedMb >= plan.storageMb ? { ok: true as const } : { ok: false as const, reason: 'storage' };
  }
  const host = await readHostUsage().catch(() => null);
  if (host && typeof host.volumesTotalMb === 'number' && typeof host.volumesUsedMb === 'number') {
    const used = Math.max(host.volumesUsedMb, host.volumesPeakMb ?? 0);
    if (host.volumesTotalMb - used - reservedMb < plan.storageMb) return { ok: false as const, reason: 'storage' };
  }
  return { ok: true as const };
};
const imageUpgrades = new ImageUpgradeService({
  prisma, runtime, logger, approvedImage, approvedImageLabel, production: config.nodeEnv === 'production',
  ...(config.candidateImage ? {
    candidateImage: config.candidateImage,
    candidateImageLabel: config.candidateImageLabel ?? config.candidateImage,
  } : {}),
  ...(config.canaryInstanceId ? {
    canaryInstanceId: config.canaryInstanceId,
    canaryOwnerEmails: config.adminEmails,
  } : {}),
  masterKey: config.masterKey, containerRuntime: config.runtime, dnsResolvers: config.dnsResolvers, leanStartImages: config.leanStartImages,
  diskQuota: config.diskQuota, egressPolicy: config.egressPolicy, runtimeConfig,
  mobileAccessImages: config.mobileAccess?.images ?? [],
  nodeEligibility: (nodeId: string) => fleet
    ? nodeUpgradeEligibilityFor((id) => fleet.nodeStatus(id), nodeId)
    : { eligible: true, reason: null },
  maxActiveUpgrades: config.imageUpgradeMaxActive,
  backupRetentionDays: config.imageUpgradeBackupRetentionDays,
  capacityCheck: upgradeCapacityCheck, audit: auditService,
});
let billingService: BillingService | null = null;
const service = new InstanceService({
  prisma, runtime, image: approvedImage, production: config.nodeEnv === 'production', logger,
  masterKey: config.masterKey, containerRuntime: config.runtime, dnsResolvers: config.dnsResolvers, leanStartImages: config.leanStartImages, diskQuota: config.diskQuota, egressPolicy: config.egressPolicy, runtimeConfig, placement, localNodeId: fleet?.localNodeId(), paidNodeRegions: config.paidNodeRegions, freeRetentionDays: config.freeRetentionDays, ...(purge ? { purgeIntegrations: purge } : {}), ...(retireCopies ? { retireCopies } : {}),
  onInstanceActive: async (tx, info) => (billingService ? billingService.enqueueInstanceReady(tx, info) : null),
  deliverInstanceNotification: async (notificationId) => { await billingService?.deliverNotificationById(notificationId); },
  imageStatus: (instances) => imageUpgrades.infos(instances),
});
// With a job queue the sweeper owns PENDING rows; the reaper must not fail them first.
const reconciler = new Reconciler({ prisma, runtime, logger, masterKey: config.masterKey, containerRuntime: config.runtime, dnsResolvers: config.dnsResolvers, leanStartImages: config.leanStartImages, diskQuota: config.diskQuota, egressPolicy: config.egressPolicy, reapPending: config.redisUrl === null, runtimeConfig, ...(purge ? { purgeIntegrations: purge } : {}), ...(retireCopies ? { retireCopies } : {}), recoverImageUpgrade: (inst, owner) => imageUpgrades.recoverStale(inst, owner) });
// The customer API exists only when a Supabase project is configured.
const customer = config.supabaseUrl
  ? { verify: createTokenVerifier({ supabaseUrl: config.supabaseUrl }), identity: new IdentityService({ prisma }), prisma, fleet }
  : undefined;
logger.info({ customerApi: customer !== undefined }, 'customer API');
// With REDIS_URL, operations are jobs and the reconciler is a scheduled job; without it, everything runs inline.
const queue = config.redisUrl ? createBullQueue({ redisUrl: config.redisUrl, logger }) : null;
const commands = new InstanceCommands({ service, queue, logger });
const imageUpgradeCommands = new ImageUpgradeCommands({ service: imageUpgrades, queue, logger });
logger.info({ jobQueue: queue !== null }, 'job queue');
const mobileVerifier = config.mobileAccess && config.dashboardOrigin
  ? new MobileAccessVerifier({ hostnamePattern: mobileHostnamePattern(config.mobileAccess.domain) })
  : null;
const mobileAccess = config.mobileAccess
  ? new MobileAccessService({
      prisma, logger, cfg: config.mobileAccess, probe: createWebappProber(),
      restart: (tenantId, instanceId) => commands.restart(tenantId, instanceId),
      ...(mobileVerifier ? { verifier: mobileVerifier } : {}), verifyPort: config.port,
    })
  : null;
logger.info({ mobileAccess: mobileAccess !== null, domain: config.mobileAccess?.domain, images: config.mobileAccess?.images.length ?? 0 }, 'mobile access');
const mailer = createMailer(config.mail, logger);
// NibieRouter key and credit need the admin key and a place to keep the encrypted instance key (SECRETS_KEK).
const router = config.router && integrations
  ? new RouterProvisioner({ prisma, client: routerClient!, providers: integrations.providers, cfg: config.router, logger, applyConfig: (t, i) => commands.restart(t, i) })
  : null;
if (config.router && !integrations) logger.warn('NibieRouter is configured but SECRETS_KEK is not: instance keys cannot be stored, provisioning is off');
logger.info({ router: router !== null }, 'nibierouter');
// Billing (SumoPod) exists only when it is configured; otherwise checkout and the webhook are 404.
// Local QA can display seeded billing history without a payment gateway or a billing scheduler.
const billing = (config.billing || config.localPreviewBilling) && config.dashboardOrigin
  ? new BillingService({
      prisma,
      paymentClient: config.billing ? createSumoPodClient(config.billing.sumopod)
        : config.localPaymentSimulator
          ? { async createInvoice(input) {
              return {
                reference: `LOCAL-${input.merchantOrderId}`,
                paymentUrl: `http://127.0.0.1:${config.port}/api/v1/local-payments/${encodeURIComponent(input.merchantOrderId)}`,
              };
            } }
          : { async createInvoice() { throw new PaymentProviderUnavailableError(); } },
      sumopodAuth: config.billing ? { webhookToken: config.billing.sumopod.webhookToken, webhookSecret: config.billing.sumopod.webhookSecret ?? null }
        : config.localPaymentSimulator ? { webhookToken: config.adminToken } : null,
      commands, mailer, placement,
      dashboardOrigin: config.dashboardOrigin, maxInstancesPerTenant: config.maxInstancesPerTenant, maxTotalInstances: config.maxTotalInstances,
      paidNodeRegions: config.paidNodeRegions, hideProPlans: config.hideProPlans, logger,
      ...(router ? { router } : {}),
      walletEnabled: config.walletEnabled === true,
      walletAutoRenew: config.walletEnabled === true && config.walletAutoRenew === true,
      invoiceExpiryMinutes: config.invoiceExpiryMinutes,
    })
  : null;
billingService = billing;
// Free trial enforcement (reminders, stop, deletion) rides on the billing tick. FREE_TRIAL_DAYS 0 leaves it off.
if (config.freeTrialDays > 0 && !billing) logger.warn('FREE_TRIAL_DAYS is set but billing is not configured: trials are never stopped');
const trialTick = billing && !config.localPreviewBilling && config.freeTrialDays > 0
  ? new TrialTick({
      prisma, commands, billing, mailerEnabled: mailer.enabled, retentionDays: config.freeRetentionDays, logger,
      offer: (tenantId) => cheapestOffer(prisma, new Date(), tenantId, { hideProPlans: config.hideProPlans }),
    })
  : null;
logger.info({ freeTrialDays: config.freeTrialDays, freeRetentionDays: config.freeRetentionDays, enforced: trialTick !== null }, 'free trial');
const billingTick = billing && !config.localPreviewBilling
  ? new BillingTick({
      prisma, billing, commands, mailer, logger, ...(router ? { router } : {}), ...(ai ? { ai } : {}),
      ...(trialTick ? { trial: trialTick } : {}),
      autoRenew: config.walletEnabled === true && config.walletAutoRenew === true,
    })
  : null;
// Public waitlist invitations are retired for the official launch. Existing WaitlistEntry rows stay in the
// database for history, but the inviter no longer runs and onboarding no longer waits for an invitation.
// Captcha on public forms (the same Turnstile widget as the dashboard sign-up).
const captcha = config.turnstileSecret ? createTurnstileVerifier({ secret: config.turnstileSecret }) : null;
logger.info({ mail: mailer.enabled, captcha: captcha !== null }, 'public forms');
logger.info({ billing: billing !== null, mail: mailer.enabled, walletAutoRenew: config.walletEnabled === true && config.walletAutoRenew === true, invoiceExpiryMinutes: config.invoiceExpiryMinutes }, 'billing');
// The admin API exists only when a Supabase project is configured: it authenticates the same tokens
// the customer API does. An empty ADMIN_EMAILS opens it to nobody (fail closed).
const admin = customer
  ? { verify: customer.verify, prisma, audit: auditService, queue, fleet, ...(placement ? { placement } : {}), imageUpgrades, imageUpgradeCommands }
  : undefined;
logger.info({ adminApi: admin !== undefined, adminEmails: config.adminEmails.length }, 'admin API');
// Operator alerts: derived from state the platform already records, delivered to the owner's Telegram.
const alertStore = new PrismaAlertStore(prisma);
const alerter = new Alerter({ store: alertStore, logger, sink: config.ops?.telegram ? createTelegramSink(config.ops.telegram) : null });
const alertScanner = new AlertScanner({ prisma, alerter, store: alertStore, logger, ...(queue ? { failedJobs: () => queue.listFailed() } : {}) });
logger.info({ alertChannel: alerter.enabled }, 'operator alerts');
// Dependency checks behind the loopback-only /readyz that the host watchdog polls.
const readyRedis = config.redisUrl ? new Redis(config.redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1, enableOfflineQueue: false }) : null;
const readiness = {
  database: async () => { await prisma.$queryRaw`select 1`; },
  docker: async () => { await docker.ping(); },
  ...(readyRedis ? { redis: async () => { if (readyRedis.status === 'wait') await readyRedis.connect(); await readyRedis.ping(); } } : {}),
};
const nodes = fleet && placement ? {
  prisma, fleet, placement, recovery: new NodeRecovery({
    prisma, fleet, placement, loadConfig: runtimeConfig,
    config: { masterKey: config.masterKey, diskQuota: config.diskQuota, egressPolicy: config.egressPolicy, containerRuntime: config.runtime, dnsResolvers: config.dnsResolvers, leanStartImages: config.leanStartImages },
  }),
} : undefined;
const app = buildServer({ service, commands, queue, config, logger, integrations, logs: logService, billing, readiness, mailer, captcha, ai, router, nodes, mobileAccess, mobileVerifier, imageUpgrades, imageUpgradeCommands, ...(customer ? { customer } : {}), ...(admin ? { admin } : {}) });

let stopReconciler: () => void | Promise<void> = () => undefined;
let stopWorker: (() => Promise<void>) | undefined;
if (config.redisUrl && queue) {
  const redisUrl = config.redisUrl;
  stopWorker = createInstanceWorker({ redisUrl, service, imageUpgrades, logger }).close;
  // Returns at once: if Redis is down at boot the API still starts, the schedule registers when Redis
  // returns, and until then this process reconciles on its own timer.
  // The billing tick rides on the same locked maintenance run (it throttles itself to once per 5 minutes).
  // New free instances get their NibieRouter key on every run, so they do not wait for the billing tick.
  const maintenance = {
    reconcileAll: async () => {
      await reconciler.reconcileAll();
      await imageUpgradeCommands.resumePending();
      await imageUpgrades.pruneExpiredBackups();
      await router?.runNewFree();
      await billingTick?.run();
      await alertScanner.run();
    },
  };
  const scheduler = startScheduler({
    redisUrl, reconciler: maintenance, intervalMs: 15_000, logger,
    sweep: () => sweepPending({ prisma, queue, olderThanMs: 30_000 }),
  });
  stopReconciler = () => scheduler.stop();
} else {
  const stopRec = reconciler.start(15_000);
  const billingTimer = billingTick ? setInterval(() => void billingTick.run(), 60_000) : null;
  billingTimer?.unref();
  const alertTimer = setInterval(() => void alertScanner.run(), 60_000);
  alertTimer.unref();
  const routerTimer = router ? setInterval(() => void router.runNewFree(), 15_000) : null;
  routerTimer?.unref();
  const upgradeTimer = setInterval(() => {
    void imageUpgradeCommands.resumePending();
    void imageUpgrades.pruneExpiredBackups();
  }, 15_000);
  upgradeTimer.unref();
  stopReconciler = () => {
    clearInterval(upgradeTimer);
    if (routerTimer) clearInterval(routerTimer);
    if (billingTimer) clearInterval(billingTimer);
    clearInterval(alertTimer);
    return stopRec();
  };
}
const stopDiskMonitor = new DiskMonitor({ prisma, runtime, logger }).start(config.diskCheckIntervalMs);
// Loopback only: this operator API must not be reachable from the network.
await app.listen({ host: '127.0.0.1', port: config.port });

async function shutdown() {
  // Whatever hangs (a dead Redis, a stuck Docker call), the process still exits.
  setTimeout(() => process.exit(1), 30_000).unref();
  await app.close().catch(() => undefined); // stop taking requests first
  await Promise.allSettled([Promise.resolve(stopReconciler()), stopWorker?.(), queue?.close(), readyRedis?.quit()]);
  stopDiskMonitor();
  fleet?.close();
  await prisma.$disconnect().catch(() => undefined);
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
