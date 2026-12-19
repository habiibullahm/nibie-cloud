import { describe, expect, it } from 'vitest';
import { renderEmail } from '../../src/modules/billing/email-templates.js';

const base = {
  instanceName: 'Agent <script>alert(1)</script> "x"',
  periodEnd: new Date('2026-12-31T05:00:00.000Z'),
  dashboardUrl: 'https://cloud.example.test/dashboard/instances/abc/billing',
};

describe('renderEmail: activation and upgrade', () => {
  it('instance_ready names the instance, trial and deletion deadlines, offer and instance link', () => {
    const m = renderEmail('instance_ready', {
      ...base,
      dashboardUrl: 'https://cloud.example.test/dashboard/instances/abc',
      periodEnd: null,
      trialEndsAt: new Date('2026-12-20T05:00:00.000Z'),
      dataUntil: new Date('2027-01-03T05:00:00.000Z'),
      offer: { planName: 'Hosting', firstIdr: 10_000, monthlyIdr: 25_000 },
    });
    expect(m.subject).toBe('Instance Hermes Anda sudah aktif - Nibie Cloud');
    expect(m.html).not.toContain('<script>');
    expect(m.html).toContain('&lt;script&gt;');
    expect(m.html).toContain('href="https://cloud.example.test/dashboard/instances/abc"');
    expect(m.text).toContain('Agent <script>');
    expect(m.text).toContain('20 Desember 2026');
    expect(m.text).toContain('3 Januari 2027');
    expect(m.text).toContain('dihentikan');
    expect(m.text).toContain('dihapus permanen');
    expect(m.text).toContain('Rp 10.000');
    expect(m.text).toContain('Rp 25.000');
    expect(`${m.subject}${m.text}${m.html}`).not.toMatch(/[\u2013\u2014]/);
  });

  it('instance_ready without a trial does not invent a deadline or price', () => {
    const m = renderEmail('instance_ready', { ...base, periodEnd: null, dashboardUrl: 'https://cloud.example.test/dashboard/instances/abc' });
    expect(m.subject).toBe('Instance Hermes Anda sudah aktif - Nibie Cloud');
    expect(m.text).not.toContain('Rp ');
    expect(m.text).not.toContain('dihapus permanen');
    expect(m.text).toContain('sudah aktif dan siap dipakai');
  });

  it('upgrade_completed names the new plan, amount, period end and billing link in Indonesian', () => {
    const m = renderEmail('upgrade_completed', {
      ...base,
      planName: 'Hosting',
      amountIdr: 25_000,
    });
    expect(m.subject).toBe('Upgrade paket berhasil - Nibie Cloud');
    expect(m.html).not.toContain('<script>');
    expect(m.html).toContain('href="https://cloud.example.test/dashboard/instances/abc/billing"');
    expect(m.text).toContain('paket Hosting');
    expect(m.text).toContain('Rp 25.000');
    expect(m.text).toContain('31 Desember 2026');
    expect(m.text).toContain('Perubahan sumber daya diterapkan otomatis.');
    expect(m.text).toContain('Jika instance sedang berhenti');
    expect(`${m.subject}${m.text}${m.html}`).not.toMatch(/[\u2013\u2014]/);
  });

  it('payment_received names the plan when known', () => {
    const m = renderEmail('payment_received', { ...base, planName: 'Hosting', amountIdr: 50_000 });
    expect(m.text).toContain('paket Hosting');
    expect(m.text).toContain('Rp 50.000');
  });
});
