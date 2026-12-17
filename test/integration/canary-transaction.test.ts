import { expect, it } from 'vitest';
import { CanaryTransaction } from '../../src/modules/mobile-access/canary-transaction.js';

const owner = {
  userId: 'owner', sessionId: 'session', tenantId: 'tenant', instanceId: 'empty',
  hostname: 'agent-verify-0123456789abcdef.nibie.app', clientId: 'agent:fixture', revision: 2,
};
const redirect = 'https://portal.nousresearch.com/oauth/authorize?' + new URLSearchParams({
  client_id: owner.clientId, state: 'fixture', redirect_uri: 'https://' + owner.hostname + '/auth/callback',
  code_challenge_method: 'S256', code_challenge: 'a'.repeat(43),
});

it('binds every trusted field and rejects replay or premature confirmation', () => {
  const t = new CanaryTransaction(owner);
  const cookie = t.start(owner, redirect);
  expect(t.confirm(owner)).toBe(false);
  expect(t.consume(owner, 'wrong', 'fixture')).toBe(false);
  expect(t.consume(owner, cookie, 'wrong')).toBe(false);
  for (const key of Object.keys(owner)) {
    expect(t.consume({ ...owner, [key]: 'changed' }, cookie, 'fixture')).toBe(false);
  }
  expect(t.consume(owner, cookie, 'fixture')).toBe(true);
  expect(t.consume(owner, cookie, 'fixture')).toBe(false);
  expect(t.confirm({ ...owner, sessionId: 'new-session' })).toBe(false);
  expect(t.confirm(owner)).toBe(true);
  expect(t.confirm(owner)).toBe(false);
  expect(() => t.start(owner, redirect)).toThrow();
});

it('expires at five minutes and rejects substituted OAuth parameters', () => {
  let now = 0;
  const t = new CanaryTransaction(owner, () => now);
  for (const url of [redirect + '&state=duplicate', redirect.replace('portal.', 'other.'),
    redirect.replace('callback', 'wrong'), redirect.replace('S256', 'plain'), redirect.replace('agent%3Afixture', 'other')]) {
    expect(() => t.start(owner, url)).toThrow();
  }
  const cookie = t.start(owner, redirect);
  now = 300_000;
  expect(t.consume(owner, cookie, 'fixture')).toBe(false);
  expect(() => new CanaryTransaction({ ...owner, sessionId: '' })).toThrow();
});

it('rejects nested, foreign and unrelated sibling hostnames', () => {
  for (const hostname of ['verify-0123456789abcdef.agent.nibie.app', 'agent-verify-0123456789abcdef.nibie.app.invalid', 'cloud.nibie.app']) {
    expect(() => new CanaryTransaction({ ...owner, hostname })).toThrow();
  }
});
