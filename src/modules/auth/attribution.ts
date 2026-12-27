import { z } from 'zod';

export interface Attribution {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
}

const SAFE_TAG = /^[a-z0-9][a-z0-9._-]{0,63}$/;

export const attributionBody = z
  .object({
    utmSource: z.string().max(100).optional(),
    utmMedium: z.string().max(100).optional(),
    utmCampaign: z.string().max(100).optional(),
  })
  .strict();

/** Keeps only simple lowercase campaign tokens; rejects emails, URLs, whitespace, and oversized strings. */
export function cleanTag(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim().toLowerCase();
  if (!value || !SAFE_TAG.test(value)) return null;
  return value;
}

export function parseAttribution(input: z.infer<typeof attributionBody>): Attribution {
  return {
    utmSource: cleanTag(input.utmSource),
    utmMedium: cleanTag(input.utmMedium),
    utmCampaign: cleanTag(input.utmCampaign),
  };
}

export function hasAttribution(attr: Attribution): boolean {
  return attr.utmSource !== null || attr.utmMedium !== null || attr.utmCampaign !== null;
}
