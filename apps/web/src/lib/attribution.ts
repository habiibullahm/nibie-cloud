export interface PendingAttribution {
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
}

const STORAGE_KEY = "nibie.utm"
const SAFE_TAG = /^[a-z0-9][a-z0-9._-]{0,63}$/

function cleanTag(raw: string | null): string | undefined {
  if (!raw) return undefined
  const v = raw.trim().toLowerCase()
  return SAFE_TAG.test(v) ? v : undefined
}

/** Extracts safe first-party UTM tokens from a query string; rejects emails, URLs, spaces, and oversized values. */
export function extractUtm(search: string): PendingAttribution | null {
  const params = new URLSearchParams(search)
  const utmSource = cleanTag(params.get("utm_source"))
  const utmMedium = cleanTag(params.get("utm_medium"))
  const utmCampaign = cleanTag(params.get("utm_campaign"))
  if (!utmSource && !utmMedium && !utmCampaign) return null
  return {
    ...(utmSource ? { utmSource } : {}),
    ...(utmMedium ? { utmMedium } : {}),
    ...(utmCampaign ? { utmCampaign } : {}),
  }
}

export function savePendingUtm(search: string): void {
  const attr = extractUtm(search)
  if (!attr) return
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(attr))
  } catch {
    /* Storage is optional; never block navigation or sign-up. */
  }
}

export function readPendingUtm(): PendingAttribution | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const utmSource = typeof parsed.utmSource === "string" ? cleanTag(parsed.utmSource) : undefined
    const utmMedium = typeof parsed.utmMedium === "string" ? cleanTag(parsed.utmMedium) : undefined
    const utmCampaign = typeof parsed.utmCampaign === "string" ? cleanTag(parsed.utmCampaign) : undefined
    if (!utmSource && !utmMedium && !utmCampaign) return null
    return {
      ...(utmSource ? { utmSource } : {}),
      ...(utmMedium ? { utmMedium } : {}),
      ...(utmCampaign ? { utmCampaign } : {}),
    }
  } catch {
    return null
  }
}

export function clearPendingUtm(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    /* Storage is optional. */
  }
}
