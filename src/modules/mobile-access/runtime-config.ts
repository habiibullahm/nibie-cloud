import type { PrismaClient } from '@prisma/client';
import type { RuntimeConfigLoader } from '../integrations/runtime-env.js';

/** Env var Hermes's Nous sign-in reads for the Webapp's OAuth client (`agent:{instance_id}`), upstream name. */
export const NOUS_CLIENT_ENV = 'HERMES_DASHBOARD_OAUTH_CLIENT_ID';

/**
 * Adds the Mobile & Web Access state to every container the platform creates. With a client id and the feature on,
 * the Webapp block is written and the client id passed in; otherwise a block the platform wrote is switched off, so a
 * recreate after a disable never leaves the Webapp public. Instances that never used the feature are left alone.
 */
export function withMobileAccess(base: RuntimeConfigLoader, prisma: PrismaClient): RuntimeConfigLoader {
  return async (tenantId, instanceId) => {
    const cfg = await base(tenantId, instanceId);
    const row = await prisma.mobileAccess.findUnique({ where: { instanceId, tenantId, instance: { node: { agentManaged: false } } }, select: { instance: { select: { configRevision: true } }, hostname: true, hostPort: true, status: true, oauthClientId: true } });
    if (!row) return cfg;
    const publicUrl = `https://${row.hostname}`;
    const enabled = row.status !== 'DISABLED' && row.oauthClientId !== null;
    return {
      ...cfg,
      revision: cfg.model === undefined ? row.instance.configRevision : cfg.revision,
      env: enabled ? { ...cfg.env, [NOUS_CLIENT_ENV]: row.oauthClientId! } : cfg.env,
      webapp: { enabled, publicUrl, hostPort: row.hostPort },
    };
  };
}
