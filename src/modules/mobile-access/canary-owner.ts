import type { PrismaClient } from '@prisma/client';
import type { CanaryContext } from './canary-transaction.js';
import { CLIENT_ID } from './client-id.js';

type Assignment = Omit<CanaryContext, 'sessionId'>;

/** The pin comes from operator configuration. Never select a tenant by email or create an assignment on login. */
export function canaryOwnerResolver(prisma: PrismaClient, pin: Readonly<Assignment>, expiresAt: number) {
  const expected = { ...pin };
  return async (userId: string): Promise<Assignment | null> => {
    if (userId !== expected.userId || !Number.isFinite(expiresAt) || Date.now() >= expiresAt ||
        !CLIENT_ID.test(expected.clientId) || !/^agent-verify-[a-f0-9]{16}\.nibie\.app$/.test(expected.hostname)) return null;
    const row = await prisma.mobileAccess.findFirst({
      where: {
        tenantId: expected.tenantId, instanceId: expected.instanceId, hostname: expected.hostname,
        oauthClientId: expected.clientId, targetRevision: { lte: expected.revision },
        status: 'AUTH_REQUIRED', statusReason: 'owner_unverified',
        instance: {
          tenantId: expected.tenantId, status: 'ACTIVE', deletedAt: null, recoveryNodeId: null,
          configRevision: expected.revision, appliedRevision: expected.revision,
          tenant: { members: { some: { userId, role: 'OWNER' } } },
        },
      },
      select: { instanceId: true },
    });
    return row && Date.now() < expiresAt ? { ...expected } : null;
  };
}
