import { describe, expect, it } from 'vitest';
import { renderEmail, renderWaitlistInvite } from '../../src/modules/billing/email-templates.js';

const url = 'https://cloud.example.test/dashboard/instances/abc';

describe('first chat emails', () => {
  it('the ready email explains the Telegram steps before the trial dates', () => {
    const m = renderEmail('instance_ready', {
      instanceName: 'agent', periodEnd: null, dashboardUrl: url,
      trialEndsAt: new Date('2026-12-20T05:00:00.000Z'), dataUntil: new Date('2027-01-03T05:00:00.000Z'),
    });
    const steps = ['@BotFather', '@userinfobot', 'Halo'].map((s) => m.text.indexOf(s));
    expect(steps.every((i) => i > 0)).toBe(true);
    expect(Math.max(...steps)).toBeLessThan(m.text.indexOf('20 Desember 2026'));
    expect(m.text).toContain(`Hubungkan Telegram: ${url}`);
  });

  it('an invitation asks someone with an account to sign in instead of registering', () => {
    const m = renderWaitlistInvite({ name: 'Sari', claimUntil: new Date('2026-12-31T05:00:00.000Z'), registerUrl: 'https://cloud.example.test/dashboard/deploy', hasAccount: true });
    expect(m.text).toContain('Masuk dengan alamat email ini');
    expect(m.text).toContain('Buat Hermes sekarang: https://cloud.example.test/dashboard/deploy');
    expect(m.text).not.toContain('Daftar sekarang');
  });
});
