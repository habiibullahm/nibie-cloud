import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import type { AuditService } from '../modules/admin/audit-service.js';
import { acceptFinding, ingestReport, listFindings, reportBody, securityOverview } from '../modules/admin/security-center.js';
import { ForbiddenError } from '../shared/errors.js';

const findingsQuery = z.object({ state: z.enum(['open', 'accepted', 'resolved']).default('open') });
const acceptBody = z.object({ until: z.string().datetime().nullable(), reason: z.string().trim().min(3).max(500) }).strict();

/** What is wrong with our own systems is shown to a person with a second factor, never to a key: a leaked one must not list it. */
function person(req: FastifyRequest) {
  if (req.adminKey) throw new ForbiddenError('This operation requires an admin panel session', 'session_required');
  return req.admin!;
}

/**
 * The Security Center, inside the admin plugin: its allowlist, second factor, rate limit, `no-store` and audit trail
 * apply here too. It stores and shows reports. It starts no check and changes no system.
 */
export function registerSecurityRoutes(api: FastifyInstance, { prisma, audit }: { prisma: PrismaClient; audit: AuditService }): void {
  api.get('/security/overview', async (req) => {
    person(req);
    return securityOverview(prisma);
  });

  api.get('/security/findings', async (req) => {
    person(req);
    return { findings: await listFindings(prisma, findingsQuery.parse(req.query).state) };
  });

  api.get('/security/scans', async (req) => {
    person(req);
    const scans = await prisma.securityScan.findMany({ orderBy: [{ observedAt: 'desc' }, { id: 'desc' }], take: 100, omit: { digest: true } });
    return { scans };
  });

  api.post<{ Params: { id: string } }>('/security/findings/:id/accept', async (req) => {
    const admin = person(req);
    const id = z.string().uuid().parse(req.params.id);
    const body = acceptBody.parse(req.body);
    return prisma.$transaction(async (tx) => {
      const finding = await acceptFinding(tx, id, body.until ? new Date(body.until) : null, body.reason, admin.email);
      await audit.record({
        actorEmail: admin.email, action: 'POST /security/findings/:id/accept', targetType: 'security_finding', targetId: id,
        reason: body.reason, detail: { finding: finding.externalId, until: body.until },
      }, tx);
      return { finding };
    });
  });

  /** The one route a `SECURITY_INGEST` key may call. The answer carries counts, never findings. */
  api.post('/security/scans', async (req, reply) => {
    const body = reportBody.parse(req.body);
    const { scan, duplicate } = await prisma.$transaction(async (tx) => {
      const out = await ingestReport(tx, body);
      if (!out.duplicate) {
        await audit.record({
          actorEmail: req.admin!.email, action: 'POST /security/scans', targetType: 'security_scan', targetId: out.scan.id, reason: null,
          detail: { product: out.scan.product, source: out.scan.source, ...(req.adminKey ? { via: 'key', keyPrefix: req.adminKey.prefix } : {}) },
        }, tx);
      }
      return out;
    }, { timeout: 30_000 });
    return reply.status(duplicate ? 200 : 201).send({
      id: scan.id, duplicate, passed: scan.passed, complete: scan.complete,
      new: scan.newIds.length, regressed: scan.regressedIds.length, resolved: scan.resolvedIds.length,
    });
  });
}
