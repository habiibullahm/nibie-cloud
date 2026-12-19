import { parseFragment, type DefaultTreeAdapterTypes } from 'parse5';
import type { EmailTemplate, Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { ConflictError, ValidationError } from '../../shared/errors.js';
import { copyFor, escapeHtml, fmtDate, fmtIdr, protectedContent, renderEmail, type EmailContext, type EmailKind, type RenderedEmail } from './email-templates.js';

export const emailKind = z.enum([
  'payment_received', 'upgrade_completed', 'instance_ready', 'topup_received', 'ai_low_balance',
  'trial_7d', 'trial_1d', 'trial_ended', 'trial_deletion_warning', 'trial_deleted',
  'renewal_7d', 'renewal_3d', 'renewal_1d', 'grace_started', 'suspension_warning',
  'suspended', 'deletion_warning', 'deleted',
] satisfies EmailKind[]);

const sample: EmailContext = {
  instanceName: 'Asisten Demo', planName: 'Paket Demo', dashboardUrl: 'https://example.com/dashboard',
  amountIdr: 25000, balanceIdr: 50000, periodEnd: new Date('2030-03-01T00:00Z'),
  trialEndsAt: new Date('2030-02-01T00:00Z'), dataUntil: new Date('2030-02-08T00:00Z'),
  graceEndsAt: new Date('2030-03-04T00:00Z'), retentionEndsAt: new Date('2030-04-03T00:00Z'),
};

function variables(c: EmailContext, recipient: string): Record<string, string> {
  return {
    SiteName: 'Nibie Cloud', Email: recipient, InstanceName: c.instanceName || '-', PlanName: c.planName ?? '-',
    PeriodEnd: fmtDate(c.periodEnd), TrialEndsAt: fmtDate(c.trialEndsAt), DataUntil: fmtDate(c.dataUntil),
    GraceEndsAt: fmtDate(c.graceEndsAt), RetentionEndsAt: fmtDate(c.retentionEndsAt),
    AmountIdr: c.amountIdr === undefined ? '-' : fmtIdr(c.amountIdr),
    BalanceIdr: c.balanceIdr === undefined ? '-' : fmtIdr(c.balanceIdr), DashboardUrl: c.dashboardUrl,
  };
}

const examples = variables(sample, 'demo@example.com');

function describeTemplate(kind: EmailKind, row?: EmailTemplate | null) {
  const copy = copyFor(kind, sample);
  const defaultHtml = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6">
  <tr><td style="padding:24px">
    <div style="background:#111827;color:#ffffff;padding:16px">{{ .SiteName }} - ${escapeHtml(copy.tag)}</div>
    <div style="background:#ffffff;padding:16px">
      <h1 style="font-size:22px;color:#111827">${escapeHtml(copy.heading)}</h1>
      {{ .Content }}
      <p style="font-size:12px;color:#4b5563">{{ .SiteName }}</p>
    </div>
  </td></tr>
</table>`;
  return {
    kind, label: copy.heading, description: copy.tag + ' - Rincian dan tombol bawaan tetap disertakan.',
    defaultSubject: copy.subject, defaultHtml, variables: examples, contentHtml: protectedContent(kind, sample).html,
    subject: row?.subject ?? copy.subject, html: row?.html ?? defaultHtml,
    updatedAt: row?.updatedAt.toISOString() ?? null,
  };
}

export async function listTemplates(prisma: PrismaClient) {
  const rows = await prisma.emailTemplate.findMany();
  return emailKind.options.map(kind => describeTemplate(kind, rows.find(row => row.kind === kind)));
}

const allowedTags = new Set('table thead tbody tfoot tr td th div section header footer main h1 h2 h3 h4 p br hr strong b i em u span small ul ol li blockquote'.split(' '));
const invalid = () => new ValidationError('Format atau variabel template tidak valid. Sertakan {{ .Content }} tepat sekali.');
const styles = new Map<string, RegExp>([
  ['color', /^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i],
  ['background', /^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i],
  ['background-color', /^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i],
  ['font-size', /^(?:1[2-9]|2\d|3[0-6])px$/],
  ['font-weight', /^(?:normal|bold|[4-8]00)$/],
  ['font-family', /^(?:Arial|Helvetica|sans-serif|Verdana)(?:, *(?:Arial|Helvetica|sans-serif|Verdana))*$/i],
  ['text-align', /^(?:left|center|right)$/],
  ['line-height', /^(?:1(?:\.\d)?|2)$/],
  ['border-collapse', /^(?:collapse|separate)$/],
  ['border-radius', /^\d{1,2}px$/],
  ['padding', /^(?:0|\d{1,2}px)(?: +(?:0|\d{1,2}px)){0,3}$/],
  ['margin', /^(?:0|auto|\d{1,2}px)(?: +(?:0|auto|\d{1,2}px)){0,3}$/],
]);

function attribute(name: string, value: string) {
  if (name === 'style') {
    for (const declaration of value.split(';')) {
      if (!declaration.trim()) continue;
      const [property, argument, extra] = declaration.split(':').map(part => part.trim());
      if (!property || !argument || extra !== undefined || !styles.get(property)?.test(argument)) throw invalid();
    }
  } else if (!(name === 'role' && value === 'presentation') &&
             !(name === 'width' && value === '100%') &&
             !(['cellpadding', 'cellspacing', 'border'].includes(name) && value === '0') &&
             !(name === 'align' && /^(left|center|right)$/.test(value))) throw invalid();
  return ` ${name}="${escapeHtml(value)}"`;
}

// Parse first, then emit only approved elements and attributes. Never reparse interpolated values.
function compile(subject: string, html: string, values: Record<string, string>, content: { html: string; text: string }) {
  const token = /{{ *\.([A-Z][A-Za-z0-9]*) *}}/g;
  let count = 0;
  let text = '';
  function interpolate(source: string, body: boolean, parent?: string) {
    if (/[{}]/.test(source.replace(token, ''))) throw invalid();
    let offset = 0;
    let result = '';
    for (const match of source.matchAll(token)) {
      const key = match[1]!;
      const index = match.index;
      const literal = source.slice(offset, index);
      result += body ? escapeHtml(literal) : literal;
      if (body) text += source.slice(offset, index);
      offset = index + match[0].length;
      if (body && key === 'Content') {
        if (parent && !/^(div|section|main|td|li)$/.test(parent)) throw invalid();
        count++;
        text += '\n' + content.text + '\n';
        result += content.html;
        continue;
      }
      if (!Object.hasOwn(values, key)) throw invalid();
      if (body) text += values[key]!;
      result += body ? escapeHtml(values[key]!) : values[key]!;
    }
    if (body) text += source.slice(offset);
    return result + (body ? escapeHtml(source.slice(offset)) : source.slice(offset));
  }
  if (/[<>\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(subject)) throw invalid();
  const title = interpolate(subject, false).replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, ' ');
  if (!title.trim()) throw invalid();
  const root = parseFragment(html, { onParseError: () => { throw invalid(); } });
  function emit(node: DefaultTreeAdapterTypes.ChildNode, depth: number, parent?: string): string {
    if (depth > 16) throw invalid();
    if ('value' in node) {
      return interpolate(node.value, true, parent);
    }
    if (!('tagName' in node) || !allowedTags.has(node.tagName)) throw invalid();
    const tag = node.tagName;
    const attrs = node.attrs.map(a => attribute(a.name, a.value)).join('');
    const start = `<${tag}${attrs}>`;
    if (tag === 'br' || tag === 'hr') {
      text += '\n';
      return start;
    }
    const children = node.childNodes.map(child => emit(child, depth + 1, tag)).join('');
    if (/^(p|h[1-4]|div|td|li|tr)$/.test(tag)) text += '\n';
    return start + children + `</${tag}>`;
  }
  const markup = root.childNodes.map(node => emit(node, 0)).join('');
  if (count !== 1) throw invalid();
  return { subject: title, html: markup, text: text.trim() };
}

type Edit = { updatedAt: string | null } & ({ reset: true } | { subject: string; html: string });

export async function saveTemplate(tx: Prisma.TransactionClient, kind: EmailKind, edit: Edit) {
  const stale = () => new ConflictError('Template sudah berubah. Muat ulang sebelum menyimpan.');
  const previous = edit.updatedAt === null ? null : new Date(edit.updatedAt);
  if ('reset' in edit) {
    if (previous) {
      if (!(await tx.emailTemplate.deleteMany({ where: { kind, updatedAt: previous } })).count) throw stale();
    } else if (await tx.emailTemplate.findUnique({ where: { kind } })) throw stale();
    return describeTemplate(kind);
  }
  compile(edit.subject, edit.html, examples, protectedContent(kind, sample));
  const data = { subject: edit.subject, html: edit.html, updatedAt: new Date(Math.max(Date.now(), (previous?.getTime() ?? 0) + 1)) };
  const result = previous
    ? await tx.emailTemplate.updateMany({ where: { kind, updatedAt: previous }, data })
    : await tx.emailTemplate.createMany({ data: [{ kind, ...data }], skipDuplicates: true });
  if (!result.count) throw stale();
  return describeTemplate(kind, { kind, ...data });
}

export async function renderManagedEmail(prisma: PrismaClient, kind: EmailKind, ctx: EmailContext, recipient: string): Promise<RenderedEmail> {
  const row = await prisma.emailTemplate.findUnique({ where: { kind } });
  if (!row) return renderEmail(kind, ctx);
  return compile(row.subject, row.html, variables(ctx, recipient), protectedContent(kind, ctx));
}
