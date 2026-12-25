import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient, SecurityScan } from '@prisma/client';
import { z } from 'zod';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors.js';

const DAY = 86_400_000;
const KEEP_SCANS_MS = 365 * DAY;
/** The longest a risk may be accepted before someone looks at it again. */
export const ACCEPT_MAX_DAYS = 180;

const EMAIL = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){0,5}\.[A-Za-z]{2,24}/g;
const SECRETS = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_.-]{8,}/g,
  /\b(?:sk|ghp|gho|ghs|github_pat|xoxb|xoxp|nca|whsec|AKIA)[-_A-Za-z0-9]{12,}/g,
  /:\/\/[^\s/:@]+:[^\s@]+@/g,
  /\b[0-9a-f]{40,}\b/gi,
  // A long run with lower case, upper case and digits is a token; a long file name rarely is.
  /\b(?=[A-Za-z0-9_-]*[a-z])(?=[A-Za-z0-9_-]*[A-Z])(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{32,}\b/g,
];

/** The reporter already redacts. This is the second pass, so a faulty one cannot put an address or a token in the table. */
export function scrub(text: string): string {
  return SECRETS.reduce((t, re) => t.replace(re, '[disamarkan]'), text.replace(EMAIL, '[email]'));
}

const text = (max: number) => z.string().max(max * 4).transform((v) => scrub(v).slice(0, max));
const severity = z.enum(['critical', 'high', 'medium', 'low']);
const product = z.string().regex(/^[a-z0-9][a-z0-9._-]{1,62}$/);
const optional = text(200).nullish();

const evidenceBody = z.object({
  schema: z.literal('nibie.harness.evidence/v1'),
  product,
  profile: z.string().max(40).nullish(),
  commit: z.string().regex(/^[0-9a-f]{7,40}$/).nullish(),
  generatedAt: z.string().datetime(),
  durationMs: z.number().int().min(0).max(DAY).nullish(),
  policyVersion: z.string().max(40).nullish(),
  controls: z.array(z.object({
    id: z.string().regex(/^[A-Z]{3}-[A-Z0-9-]{2,32}$/),
    title: text(120),
    status: z.enum(['pass', 'fail', 'exception', 'not_run', 'not_configured']),
    complete: z.boolean(),
    summary: text(400),
    remediation: text(400).nullish(),
    findings: z.array(z.object({
      id: z.string().regex(/^NF-[0-9a-f]{12}$/),
      severity,
      rule: optional, path: optional, package: optional, advisory: optional,
      detail: text(400).nullish(),
      exception: z.object({ id: z.string().max(60), expiresAt: z.string().date() }).nullish(),
    })).max(200),
  })).min(1).max(60).refine((c) => new Set(c.map((x) => x.id)).size === c.length, 'duplicate control'),
});

/** A written audit. It keeps its own dates and is stored apart from scan results. */
const auditBody = z.object({
  schema: z.literal('nibie.security.audit/v1'),
  product,
  auditedAt: z.string().datetime(),
  findings: z.array(z.object({
    id: z.string().regex(/^[A-Z][A-Z0-9-]{3,39}$/),
    title: text(300),
    severity,
    confidence: z.string().max(40).nullish(),
    location: optional,
    evidence: text(1500),
    remediation: text(1500).nullish(),
    firstSeenAt: z.string().datetime(),
    resolvedAt: z.string().datetime().nullish(),
  })).min(1).max(500).refine((f) => new Set(f.map((x) => x.id)).size === f.length, 'duplicate finding'),
});

export const reportBody = z.discriminatedUnion('schema', [evidenceBody, auditBody]);
type Report = z.infer<typeof reportBody>;
type Evidence = z.infer<typeof evidenceBody>;
type Tx = Prisma.TransactionClient;

export interface StoredControl { id: string; title: string; status: string; complete: boolean; summary: string; findings: number }

/** A finding that still needs work: not fixed, and not covered by an acceptance that is still running. */
export const openFinding = (now: Date) => ({ resolvedAt: null, OR: [{ acceptedUntil: null }, { acceptedUntil: { lte: now } }] });

/** Complete only when the check itself says so and its status agrees. A failure without a finding is a check that broke. */
function trulyComplete(c: Evidence['controls'][number]): boolean {
  return c.complete && c.status !== 'not_run' && c.status !== 'not_configured' && (c.status !== 'fail' || c.findings.length > 0);
}

/**
 * Stores one report and updates the findings it speaks for. A finding is closed only by a complete run of its own
 * control that no longer reports it. Sending the same report again changes nothing.
 */
export async function ingestReport(tx: Tx, report: Report, now = new Date()): Promise<{ scan: SecurityScan; duplicate: boolean }> {
  const digest = createHash('sha256').update(JSON.stringify(report)).digest('hex');
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`security-scan:${report.product}`}))`;
  const seen = await tx.securityScan.findUnique({ where: { digest } });
  if (seen) return { scan: seen, duplicate: true };

  const isScan = report.schema === 'nibie.harness.evidence/v1';
  const observedAt = new Date(isScan ? report.generatedAt : report.auditedAt);
  if (observedAt.getTime() > now.getTime() + 10 * 60_000) throw new ValidationError('The report is dated in the future');
  const source = isScan ? 'SCAN' : 'AUDIT';
  const newer = await tx.securityScan.findFirst({ where: { product: report.product, source, observedAt: { gt: observedAt } }, select: { id: true } });
  if (newer) throw new ConflictError('A newer report of this product is already stored', 'stale_report');

  const known = new Map((await tx.securityFinding.findMany({ where: { product: report.product, source } })).map((f) => [f.externalId, f]));
  const newIds: string[] = [];
  const regressedIds: string[] = [];
  const resolvedIds: string[] = [];
  let controls: StoredControl[] = [];
  let passed = false;

  if (isScan) {
    const reported = new Set<string>();
    for (const c of report.controls) {
      for (const f of c.findings) {
        if (reported.has(f.id)) continue;
        reported.add(f.id);
        const before = known.get(f.id);
        const regressed = before !== undefined && before.resolvedAt !== null;
        if (!before) newIds.push(f.id);
        if (regressed) regressedIds.push(f.id);
        const accepted = f.exception
          ? { acceptedUntil: new Date(`${f.exception.expiresAt}T23:59:59Z`), acceptedReason: scrub(f.exception.id), acceptedBy: 'repository' }
          : regressed || before?.acceptedBy === 'repository' ? { acceptedUntil: null, acceptedReason: null, acceptedBy: null } : {};
        const data = {
          control: c.id, title: c.title, severity: f.severity, remediation: c.remediation ?? null, lastSeenAt: observedAt,
          location: [f.package, f.advisory, f.rule, f.path].filter(Boolean).join(' ') || null, evidence: f.detail ?? c.summary, ...accepted,
        };
        await tx.securityFinding.upsert({
          where: { product_externalId: { product: report.product, externalId: f.id } },
          create: { source, product: report.product, externalId: f.id, firstSeenAt: observedAt, ...data },
          update: { ...data, resolvedAt: null, ...(regressed ? { regressedAt: observedAt } : {}) },
        });
      }
    }
    const complete = new Set(report.controls.filter(trulyComplete).map((c) => c.id));
    for (const f of known.values()) if (!f.resolvedAt && !reported.has(f.externalId) && complete.has(f.control)) resolvedIds.push(f.externalId);
    await tx.securityFinding.updateMany({ where: { product: report.product, source, externalId: { in: resolvedIds } }, data: { resolvedAt: observedAt } });
    controls = report.controls.map((c) => ({ id: c.id, title: c.title, status: c.status, complete: complete.has(c.id), summary: c.summary, findings: c.findings.length }));
    passed = report.controls.every((c) => complete.has(c.id) && (c.status === 'pass' || c.status === 'exception'));
  } else {
    for (const f of report.findings) {
      const before = known.get(f.id);
      if (!before) newIds.push(f.id);
      if (before && !before.resolvedAt && f.resolvedAt) resolvedIds.push(f.id);
      const data = {
        control: 'AUDIT', title: f.title, severity: f.severity, confidence: f.confidence ?? null, location: f.location ?? null, evidence: f.evidence,
        remediation: f.remediation ?? null, firstSeenAt: new Date(f.firstSeenAt), lastSeenAt: observedAt, resolvedAt: f.resolvedAt ? new Date(f.resolvedAt) : null,
      };
      await tx.securityFinding.upsert({
        where: { product_externalId: { product: report.product, externalId: f.id } },
        create: { source, product: report.product, externalId: f.id, ...data }, update: data,
      });
    }
  }

  const scan = await tx.securityScan.create({
    data: {
      digest, source, product: report.product, observedAt, passed, complete: controls.length > 0 && controls.every((c) => c.complete),
      controls: controls as unknown as Prisma.InputJsonValue, newIds, regressedIds, resolvedIds,
      ...(isScan ? { profile: report.profile ?? null, durationMs: report.durationMs ?? null, policyVersion: report.policyVersion ?? null, commit: report.commit ?? null } : {}),
    },
  });
  await tx.securityScan.deleteMany({ where: { source: 'SCAN', observedAt: { lt: new Date(now.getTime() - KEEP_SCANS_MS) } } });
  return { scan, duplicate: false };
}

/** The newest scan of every product. */
export async function latestScans(db: PrismaClient): Promise<SecurityScan[]> {
  return db.securityScan.findMany({ where: { source: 'SCAN' }, distinct: ['product'], orderBy: [{ product: 'asc' }, { observedAt: 'desc' }] });
}

export function controlGaps(scan: SecurityScan): StoredControl[] {
  return (scan.controls as unknown as StoredControl[]).filter((c) => !c.complete);
}

export const CATEGORIES = ['governance', 'deployment', 'credentials', 'dependencies', 'backup', 'infrastructure', 'public'] as const;
export type Category = (typeof CATEGORIES)[number];
const CATEGORY_OF: [RegExp, Category][] = [
  [/^PLT-(BRANCH|REPO)-|^SEC-EXCEPTION-/, 'governance'],
  [/^PLT-DEPLOY-|^SEC-(WORKFLOW|DEPLOY|INTEGRATION)-/, 'deployment'],
  [/^SEC-(SECRET|PII)-/, 'credentials'],
  [/^SEC-SUPPLY-/, 'dependencies'],
  [/^PLT-BACKUP-/, 'backup'],
  [/^PLT-(PUBLIC|MAIL)-|^SEC-DAST-/, 'public'],
];
/** Anything unknown is shown under infrastructure rather than left out. */
export const categoryOf = (control: string): Category => CATEGORY_OF.find(([re]) => re.test(control))?.[1] ?? 'infrastructure';

export async function securityOverview(db: PrismaClient, now = new Date()) {
  const [latest, lastComplete, lastAudit, grouped, accepted, resolved] = await Promise.all([
    latestScans(db),
    db.securityScan.findFirst({ where: { source: 'SCAN', complete: true }, orderBy: { observedAt: 'desc' }, select: { product: true, observedAt: true } }),
    db.securityScan.findFirst({ where: { source: 'AUDIT' }, orderBy: { observedAt: 'desc' }, select: { product: true, observedAt: true } }),
    db.securityFinding.groupBy({ by: ['source', 'severity'], where: openFinding(now), _count: { _all: true } }),
    db.securityFinding.count({ where: { resolvedAt: null, acceptedUntil: { gt: now } } }),
    db.securityFinding.count({ where: { resolvedAt: { not: null } } }),
  ]);
  const bySeverity = (source: string) =>
    Object.fromEntries(['critical', 'high', 'medium', 'low'].map((s) => [s, grouped.find((g) => g.source === source && g.severity === s)?._count._all ?? 0]));
  const checks = latest.flatMap((scan) =>
    (scan.controls as unknown as StoredControl[]).map((c) => ({ ...c, product: scan.product, observedAt: scan.observedAt, category: categoryOf(c.id) })));
  return {
    products: latest.map((s) => ({ product: s.product, observedAt: s.observedAt, passed: s.passed, complete: s.complete })),
    live: bySeverity('SCAN'),
    historical: bySeverity('AUDIT'),
    accepted,
    resolved,
    lastCompleteScan: lastComplete,
    lastAudit,
    categories: CATEGORIES.map((category) => {
      const mine = checks.filter((c) => c.category === category);
      // No check at all is its own answer: it must not look like a pass.
      const state = mine.length === 0 ? 'none' : mine.some((c) => c.status === 'fail') ? 'fail' : mine.some((c) => !c.complete) ? 'incomplete' : 'pass';
      return { category, state, checks: mine };
    }),
    gaps: checks.filter((c) => !c.complete).map((c) => ({ product: c.product, id: c.id, title: c.title, status: c.status, summary: c.summary })),
  };
}

export async function listFindings(db: PrismaClient, state: 'open' | 'accepted' | 'resolved', now = new Date()) {
  const where = state === 'open' ? openFinding(now) : state === 'accepted' ? { resolvedAt: null, acceptedUntil: { gt: now } } : { resolvedAt: { not: null } };
  // shortcut: one page of 500 and no cursor, add paging when open findings come near that.
  const rows = await db.securityFinding.findMany({ where, orderBy: [{ firstSeenAt: 'desc' }, { externalId: 'asc' }], take: 500 });
  const rank = ['critical', 'high', 'medium', 'low'];
  return rows.sort((a, b) => rank.indexOf(a.severity) - rank.indexOf(b.severity));
}

/** Accepts the risk of one open finding until a date, or withdraws that with null. */
export async function acceptFinding(tx: Tx, id: string, until: Date | null, reason: string, actor: string, now = new Date()) {
  if (until && (until <= now || until.getTime() > now.getTime() + ACCEPT_MAX_DAYS * DAY)) {
    throw new ValidationError(`The review date must be within ${ACCEPT_MAX_DAYS} days`);
  }
  const { count } = await tx.securityFinding.updateMany({
    where: { id, resolvedAt: null },
    data: until ? { acceptedUntil: until, acceptedReason: scrub(reason), acceptedBy: actor } : { acceptedUntil: null, acceptedReason: null, acceptedBy: null },
  });
  if (count === 0) throw new NotFoundError('No open finding with this id');
  return tx.securityFinding.findUniqueOrThrow({ where: { id } });
}
