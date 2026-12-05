import { describe, expect, it } from 'vitest';
import { escapeHtml, renderBetaInvite, renderEmail, renderWaitlistConfirm, renderWaitlistInvite, type EmailKind } from '../../src/modules/billing/email-templates.js';

const ctx = {
  instanceName: 'Bot <script>alert(1)</script> "x"',
  periodEnd: new Date('2026-12-31T05:00:00.000Z'),
  graceEndsAt: new Date('2027-01-03T05:00:00.000Z'),
  retentionEndsAt: new Date('2027-02-02T05:00:00.000Z'),
  amountIdr: 50_000,
  dashboardUrl: 'https://cloud.example.test/dashboard/instances',
};

const KINDS: EmailKind[] = ['payment_received', 'renewal_7d', 'renewal_3d', 'renewal_1d', 'grace_started', 'suspension_warning', 'suspended', 'deletion_warning', 'deleted'];

describe('renderEmail', () => {
  it.each(KINDS)('%s: Indonesian, escaped, no raw HTML from the instance name', (kind) => {
    const m = renderEmail(kind, ctx);
    expect(m.html).not.toContain('<script>');
    expect(m.html).toContain('&lt;script&gt;');
    expect(m.subject).not.toContain('Bot');
    expect(m.subject).toMatch(/Nibie Cloud$/);
    expect(m.text.length).toBeGreaterThan(20);
    expect(m.html).toContain('Nibie Cloud');
  });

  it('ai_low_balance names the balance and the threshold in Rupiah and points to Billing', () => {
    const m = renderEmail('ai_low_balance', { instanceName: '', periodEnd: null, amountIdr: 10_000, balanceIdr: 4_650, dashboardUrl: 'https://cloud.example.test/dashboard/billing' });
    expect(m.subject).toBe('Saldo AI hampir habis - Nibie Cloud');
    expect(m.text).toContain('Rp 4.650');
    expect(m.text).toContain('Rp 10.000');
    expect(m.text).toContain('https://cloud.example.test/dashboard/billing');
  });

  it('formats dates in Jakarta time', () => {
    const m = renderEmail('renewal_7d', ctx);
    expect(m.text).toContain('WIB');
    expect(m.text).toMatch(/31 Desember 2026/);
    expect(m.text).toContain('12.00'); // 05:00 UTC is 12:00 WIB
  });

  it('payment_received shows the amount in rupiah', () => {
    expect(renderEmail('payment_received', ctx).text).toContain('Rp 50.000');
  });

  it('links to the dashboard only where an action is expected', () => {
    expect(renderEmail('renewal_1d', ctx).html).toContain('href="https://cloud.example.test/dashboard/instances"');
    expect(renderEmail('deleted', ctx).html).not.toContain('href=');
  });

  it('escapes the dashboard URL attribute', () => {
    expect(renderEmail('renewal_1d', { ...ctx, dashboardUrl: 'https://x.test/"onmouseover="a' }).html).not.toContain('"onmouseover');
  });

  it('never contains payment internals', () => {
    for (const k of KINDS) expect(JSON.stringify(renderEmail(k, ctx))).not.toMatch(/reference|merchant|signature|apiKey/i);
  });
});

describe('renderEmail: free trial', () => {
  const TRIAL_KINDS: EmailKind[] = ['trial_7d', 'trial_1d', 'trial_ended', 'trial_deletion_warning', 'trial_deleted'];
  const WITH_OFFER: EmailKind[] = ['trial_7d', 'trial_1d', 'trial_ended'];
  const tctx = {
    instanceName: 'Bot <script>alert(1)</script> "x"',
    periodEnd: null,
    trialEndsAt: new Date('2026-12-20T05:00:00.000Z'),
    dataUntil: new Date('2027-01-03T05:00:00.000Z'),
    dashboardUrl: 'https://cloud.example.test/dashboard/instances/abc/billing',
  };
  const promo = { planName: 'Starter', firstIdr: 29_000, monthlyIdr: 59_000 };
  const plain = { planName: 'Starter', firstIdr: 59_000, monthlyIdr: 59_000 };

  it.each(TRIAL_KINDS)('%s: Indonesian, escaped, names the instance, no em or en dash', (kind) => {
    for (const offer of [undefined, null, plain, promo]) {
      const m = renderEmail(kind, { ...tctx, offer });
      expect(m.html).not.toContain('<script>');
      expect(m.html).toContain('&lt;script&gt;');
      expect(m.text).toContain('Bot <script>');
      expect(m.subject).toMatch(/ - Nibie Cloud$/);
      expect(m.subject).not.toContain('Bot');
      expect(`${m.subject}${m.text}${m.html}`).not.toMatch(/[–—]/);
    }
  });

  it.each(TRIAL_KINDS)('%s: has a button to the billing page', (kind) => {
    const m = renderEmail(kind, tctx);
    expect(m.html).toContain('href="https://cloud.example.test/dashboard/instances/abc/billing"');
  });

  it.each(WITH_OFFER)('%s: names the cheapest offer, the promo price first when there is one', (kind) => {
    expect(renderEmail(kind, { ...tctx, offer: plain }).text).toMatch(/Starter.*Rp 59\.000 per bulan/);
    const withPromo = renderEmail(kind, { ...tctx, offer: promo }).text;
    expect(withPromo).toContain('Rp 29.000');
    expect(withPromo).toContain('Rp 59.000');
    expect(withPromo).toContain('bulan pertama');
  });

  it.each(WITH_OFFER)('%s: reads the same without an offer, with no price', (kind) => {
    for (const offer of [undefined, null]) expect(renderEmail(kind, { ...tctx, offer }).text).not.toContain('Rp ');
  });

  it.each(['trial_deletion_warning', 'trial_deleted'] as EmailKind[])('%s: never shows a price', (kind) => {
    expect(renderEmail(kind, { ...tctx, offer: promo }).text).not.toContain('Rp ');
  });

  it('gives the dates in Jakarta time', () => {
    expect(renderEmail('trial_7d', tctx).text).toContain('20 Desember 2026');
    expect(renderEmail('trial_ended', tctx).text).toContain('3 Januari 2027');
    expect(renderEmail('trial_deletion_warning', tctx).text).toContain('3 Januari 2027');
  });

  it('trial_ended says the instance is stopped and the data kept, and that paying brings back the same instance', () => {
    const t = renderEmail('trial_ended', tctx).text;
    expect(t).toContain('dihentikan');
    expect(t).toContain('3 Januari 2027');
    expect(t).toContain('instance yang sama');
  });
});

describe('renderWaitlistConfirm', () => {
  it('links to the confirmation page and carries no text typed on the form', () => {
    const m = renderWaitlistConfirm({ confirmUrl: 'https://cloud.example.test/daftar-tunggu/konfirmasi#t=abc', validUntil: ctx.periodEnd });
    expect(m.html).toContain('href="https://cloud.example.test/daftar-tunggu/konfirmasi#t=abc"');
    expect(m.text).toMatch(/^Konfirmasi email Anda\n\nHalo,\n/);
    expect(m.text).toContain('WIB');
  });
});

describe('renderWaitlistInvite', () => {
  const base = { name: 'Sari', claimUntil: new Date('2026-12-31T05:00:00.000Z'), registerUrl: 'https://cloud.example.test/dashboard/register' };

  it('is unchanged without a trial', () => {
    expect(renderWaitlistInvite(base).text).not.toContain('uji coba');
  });

  it('says how long the free instance runs and what happens after, when there is a trial', () => {
    const m = renderWaitlistInvite({ ...base, trialDays: 14, retentionDays: 14 });
    expect(m.text).toContain('14 hari');
    expect(m.text).toContain('dihentikan');
    expect(m.text).toContain('disimpan 14 hari lagi');
    expect(`${m.subject}${m.text}${m.html}`).not.toMatch(/[–—]/);
  });
});

describe('renderBetaInvite', () => {
  const base = { email: 'friend@example.test', registerUrl: 'https://cloud.example.test/dashboard/register' };

  it('is plain text addressed to one person, with the register link', () => {
    const m = renderBetaInvite({ ...base, canReply: false });
    expect(m).not.toHaveProperty('html');
    expect(m.subject).toBe('Akses beta Nibie Cloud untuk friend@example.test');
    expect(m.text).toContain('friend@example.test');
    expect(m.text).toContain(base.registerUrl);
    expect(m.text).not.toContain('Balas email ini');
  });

  it('asks for a reply only when a Reply-To is set', () => {
    expect(renderBetaInvite({ ...base, canReply: true }).text).toContain('Balas email ini');
  });
});

describe('escapeHtml', () => {
  it('escapes the five dangerous characters', () => {
    expect(escapeHtml(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&#39;');
  });
});
