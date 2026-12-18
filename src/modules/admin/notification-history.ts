import type { Prisma, PrismaClient } from '@prisma/client';

export interface AdminNotification {
  id: string;
  source: 'email' | 'trial' | 'billing';
  kind: string;
  /** SENT, PENDING, SENDING or FAILED (the two legacy notice tables only keep successful claims). */
  status: string;
  recipient: string | null;
  instanceId: string | null;
  instanceName: string | null;
  subscriptionId: string | null;
  sentAt: string | null;
  createdAt: string;
  attempts?: number;
  lastAttemptAt?: string | null;
  lastError?: string | null;
  messageId?: string | null;
}

type Filter = { tenantId?: string; instanceId?: string };

/**
 * Unified read-only notification history for the admin panel: the new durable outbox rows plus the existing trial
 * and billing notice claims. Legacy claims exist only after a successful send, so they read as SENT. Deleted
 * instances are included (their retention/deletion notices are exactly what an operator needs to inspect).
 */
export async function listNotificationHistory(prisma: PrismaClient, filter: Filter, limit = 100): Promise<AdminNotification[]> {
  const emailWhere: Prisma.CustomerNotificationWhereInput = {
    ...(filter.tenantId ? { tenantId: filter.tenantId } : {}),
    ...(filter.instanceId ? { instanceId: filter.instanceId } : {}),
  };
  const trialWhere: Prisma.TrialNoticeWhereInput = filter.instanceId
    ? { instanceId: filter.instanceId }
    : filter.tenantId ? { instance: { tenantId: filter.tenantId } } : {};
  const billingWhere: Prisma.BillingNoticeWhereInput = filter.instanceId
    ? { subscription: { instanceId: filter.instanceId } }
    : filter.tenantId ? { subscription: { tenantId: filter.tenantId } } : {};

  const [emails, trials, billings] = await Promise.all([
    prisma.customerNotification.findMany({
      where: emailWhere,
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true, kind: true, status: true, recipient: true, instanceId: true, subscriptionId: true, context: true,
        attempts: true, lastAttemptAt: true, sentAt: true, messageId: true, lastError: true, createdAt: true,
        instance: { select: { name: true } }, subscription: { select: { intendedName: true } },
      },
    }),
    prisma.trialNotice.findMany({
      where: trialWhere,
      orderBy: { sentAt: 'desc' },
      take: limit,
      select: { id: true, kind: true, sentAt: true, instance: { select: { id: true, name: true } } },
    }),
    prisma.billingNotice.findMany({
      where: billingWhere,
      orderBy: { sentAt: 'desc' },
      take: limit,
      select: { id: true, kind: true, sentAt: true, subscription: { select: { id: true, intendedName: true, instanceId: true } } },
    }),
  ]);

  const rows: AdminNotification[] = [
    ...emails.map((n) => {
      const ctx = n.context && typeof n.context === 'object' ? n.context as Record<string, unknown> : {};
      const contextName = typeof ctx.instanceName === 'string' ? ctx.instanceName : null;
      return {
        id: n.id, source: 'email' as const, kind: n.kind, status: n.status, recipient: n.recipient,
        instanceId: n.instanceId, instanceName: contextName ?? n.instance?.name ?? n.subscription?.intendedName ?? null,
        subscriptionId: n.subscriptionId,
        sentAt: n.sentAt?.toISOString() ?? null, createdAt: n.createdAt.toISOString(),
        attempts: n.attempts, lastAttemptAt: n.lastAttemptAt?.toISOString() ?? null,
        lastError: n.lastError, messageId: n.messageId,
      };
    }),
    ...trials.map((n) => ({
      id: n.id, source: 'trial' as const, kind: n.kind, status: 'SENT', recipient: null,
      instanceId: n.instance.id, instanceName: n.instance.name, subscriptionId: null,
      sentAt: n.sentAt.toISOString(), createdAt: n.sentAt.toISOString(),
    })),
    ...billings.map((n) => ({
      id: n.id, source: 'billing' as const, kind: n.kind, status: 'SENT', recipient: null,
      instanceId: n.subscription.instanceId, instanceName: n.subscription.intendedName, subscriptionId: n.subscription.id,
      sentAt: n.sentAt.toISOString(), createdAt: n.sentAt.toISOString(),
    })),
  ];
  return rows
    .sort((a, b) => Date.parse(b.sentAt ?? b.createdAt) - Date.parse(a.sentAt ?? a.createdAt))
    .slice(0, limit);
}
