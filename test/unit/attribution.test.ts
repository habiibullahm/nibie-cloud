import { describe, expect, it } from 'vitest';
import { attributionBody, cleanTag, hasAttribution, parseAttribution } from '../../src/modules/auth/attribution.js';

describe('first-party attribution sanitization', () => {
  it('accepts simple lowercase campaign tokens', () => {
    expect(cleanTag('  Instagram  ')).toBe('instagram');
    expect(cleanTag('month3_pilot-v1.0')).toBe('month3_pilot-v1.0');
  });

  it('rejects emails, URLs, spaces, punctuation, and oversized strings', () => {
    for (const bad of ['', '   ', 'user@example.com', 'https://example.com', 'two words', '-dash', 'a'.repeat(65), null, 42]) {
      expect(cleanTag(bad)).toBeNull();
    }
  });

  it('parses strict body and checks whether any tag survived', () => {
    const body = attributionBody.parse({ utmSource: 'IG', utmMedium: 'user@example.com', utmCampaign: 'pilot_1' });
    const parsed = parseAttribution(body);
    expect(parsed).toEqual({ utmSource: 'ig', utmMedium: null, utmCampaign: 'pilot_1' });
    expect(hasAttribution(parsed)).toBe(true);
    expect(hasAttribution({ utmSource: null, utmMedium: null, utmCampaign: null })).toBe(false);
  });

  it('rejects unexpected fields', () => {
    expect(() => attributionBody.parse({ utmSource: 'ig', email: 'a@b.com' })).toThrow();
  });
});
