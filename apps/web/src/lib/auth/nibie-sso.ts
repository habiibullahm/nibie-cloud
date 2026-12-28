export const NIBIE_SSO_ISSUER = "router.nibie.app"
export const NIBIE_SSO_CLOUD_AUDIENCE = "cloud.nibie.app"
export const NIBIE_SSO_REPLAY_TTL_MS = 120_000

export interface NibieSsoClaims {
  iss: string
  aud: string
  sub: string
  email: string
  name: string
  next: string
  jti: string
  iat: number
  exp: number
}

export interface ReplayGuard {
  consume(jti: string, nowMs?: number): Promise<boolean> | boolean
}

export class InMemoryReplayGuard implements ReplayGuard {
  private readonly seen = new Map<string, number>()

  consume(jti: string, nowMs: number = Date.now()): boolean {
    if (this.seen.size >= 10_000) {
      for (const [key, expiresAt] of this.seen) {
        if (expiresAt <= nowMs) this.seen.delete(key)
      }
      if (this.seen.size >= 10_000) this.seen.clear()
    }
    const existing = this.seen.get(jti)
    if (existing !== undefined && existing > nowMs) return false
    this.seen.set(jti, nowMs + NIBIE_SSO_REPLAY_TTL_MS)
    return true
  }
}

export const defaultCloudReplayGuard = new InMemoryReplayGuard()

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = ""
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!)
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}

function decodeBase64Url(encoded: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) return null
  const padLen = (4 - (encoded.length % 4)) % 4
  const b64 = encoded.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(padLen)
  try {
    const binary = atob(b64)
    const out = new Uint8Array(new ArrayBuffer(binary.length))
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i)
    }
    return out
  } catch {
    return null
  }
}

async function importHmacKey(secret: string, usage: "sign" | "verify"): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  )
}

/** Rejects anon/publishable keys in the privileged service-role slot. */
export function isServiceRoleMaterial(key: string): boolean {
  if (key.startsWith("sb_secret_")) return true
  const payload = key.split(".")[1]
  if (!payload) return false
  const bytes = decodeBase64Url(payload)
  if (!bytes) return false
  try {
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as { role?: unknown }
    return claims.role === "service_role"
  } catch {
    return false
  }
}

/** Sanitizes `next` and strips a leading `/dashboard` basePath for Next.js router navigation. */
export function sanitizeCloudNext(raw: unknown): string {
  if (typeof raw !== "string" || !raw) return "/instances"
  if (raw.length > 512 || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return "/instances"
  }
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) return "/instances"
  }
  try {
    const parsed = new URL(raw, "https://example.invalid")
    if (parsed.origin !== "https://example.invalid") return "/instances"
    let pathname = parsed.pathname
    if (pathname === "/" || pathname === "/dashboard") {
      pathname = "/instances"
    } else if (pathname.startsWith("/dashboard/")) {
      pathname = pathname.slice("/dashboard".length)
    }
    return `${pathname}${parsed.search}${parsed.hash}`
  } catch {
    return "/instances"
  }
}

/** Signs an HS256 SSO ticket (primarily for unit tests). */
export async function signNibieSsoTicket(claims: NibieSsoClaims, secret: string): Promise<string> {
  const enc = new TextEncoder()
  const headerPart = encodeBase64Url(enc.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })))
  const payloadPart = encodeBase64Url(enc.encode(JSON.stringify(claims)))
  const signingInput = `${headerPart}.${payloadPart}`
  const key = await importHmacKey(secret, "sign")
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(signingInput))
  return `${signingInput}.${encodeBase64Url(new Uint8Array(sigBuf))}`
}

/** Verifies HS256 SSO JWT signature, issuer, audience, expiry, and user claims. */
export async function verifyNibieSsoTicket(
  ticket: string,
  secret: string,
  expectedAud: string = NIBIE_SSO_CLOUD_AUDIENCE,
  nowSec: number = Math.floor(Date.now() / 1000),
): Promise<NibieSsoClaims | null> {
  const parts = ticket.split(".")
  if (parts.length !== 3) return null
  const [headerPart, payloadPart, sigPart] = parts as [string, string, string]
  const headerBytes = decodeBase64Url(headerPart)
  const payloadBytes = decodeBase64Url(payloadPart)
  const sigBytes = decodeBase64Url(sigPart)
  if (!headerBytes || !payloadBytes || !sigBytes) return null

  let header: { alg?: unknown; typ?: unknown }
  let payload: Partial<NibieSsoClaims>
  try {
    const dec = new TextDecoder()
    header = JSON.parse(dec.decode(headerBytes)) as { alg?: unknown; typ?: unknown }
    payload = JSON.parse(dec.decode(payloadBytes)) as Partial<NibieSsoClaims>
  } catch {
    return null
  }

  if (header.alg !== "HS256" || header.typ !== "JWT") return null

  const key = await importHmacKey(secret, "verify")
  const validSig = await crypto.subtle.verify(
    "HMAC",
    key,
    sigBytes,
    new TextEncoder().encode(`${headerPart}.${payloadPart}`),
  )
  if (!validSig) return null

  if (payload.iss !== NIBIE_SSO_ISSUER || payload.aud !== expectedAud) return null
  if (typeof payload.iat !== "number" || typeof payload.exp !== "number") return null
  if (!Number.isFinite(payload.iat) || !Number.isFinite(payload.exp)) return null
  if (payload.exp <= nowSec || payload.iat > nowSec + 5 || payload.exp - payload.iat > 120) return null
  if (typeof payload.sub !== "string" || payload.sub.trim().length === 0) return null
  if (typeof payload.email !== "string" || !payload.email.includes("@")) return null
  if (typeof payload.jti !== "string" || payload.jti.trim().length === 0) return null

  return {
    iss: payload.iss,
    aud: payload.aud,
    sub: payload.sub.trim(),
    email: payload.email.trim().toLowerCase(),
    name: typeof payload.name === "string" ? payload.name.trim() : "",
    next: sanitizeCloudNext(payload.next),
    jti: payload.jti.trim(),
    iat: payload.iat,
    exp: payload.exp,
  }
}

export interface CloudSupabaseAdminLike {
  auth: {
    admin: {
      createUser(params: {
        email: string
        email_confirm: boolean
        user_metadata?: Record<string, unknown>
        app_metadata?: Record<string, unknown>
      }): Promise<{ error: { message: string; status?: number } | null }>
      generateLink(params: { type: "magiclink"; email: string }): Promise<{
        data: {
          user?: { id: string; email_confirmed_at?: string | null; app_metadata?: Record<string, unknown> } | null
          properties?: { hashed_token?: string } | null
        } | null
        error: { message: string } | null
      }>
      updateUserById(
        id: string,
        attributes: { password?: string; app_metadata?: Record<string, unknown> },
      ): Promise<{ error: { message: string } | null }>
    }
  }
}

export type CloudExchangeResult =
  | { ok: true; status: 200; tokenHash: string; next: string }
  | { ok: false; status: 400 | 401 | 409 | 502 | 503; code: string; message: string }

/** Validates a NibieRouter ticket, stamps `app_metadata.router_user_id`, and returns a one-time magiclink hash. */
export async function exchangeCloudSsoTicket(params: {
  ticket: unknown
  enabled: boolean
  secret: string | undefined
  adminClient: CloudSupabaseAdminLike | null
  replayGuard?: ReplayGuard
  nowSec?: number
}): Promise<CloudExchangeResult> {
  const secret = params.secret?.trim() ?? ""
  if (!params.enabled || secret.length < 16 || !params.adminClient) {
    return { ok: false, status: 503, code: "sso_disabled", message: "SSO exchange is not enabled" }
  }

  if (typeof params.ticket !== "string" || params.ticket.trim().length === 0) {
    return { ok: false, status: 400, code: "invalid_request", message: "Missing SSO ticket" }
  }

  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000)
  const claims = await verifyNibieSsoTicket(params.ticket.trim(), secret, NIBIE_SSO_CLOUD_AUDIENCE, nowSec)
  if (!claims) {
    return { ok: false, status: 401, code: "invalid_ticket", message: "Invalid or expired SSO ticket" }
  }

  const replayGuard = params.replayGuard ?? defaultCloudReplayGuard
  const fresh = await replayGuard.consume(claims.jti, nowSec * 1000)
  if (!fresh) {
    return { ok: false, status: 409, code: "replay_detected", message: "SSO ticket already used" }
  }

  await params.adminClient.auth.admin.createUser({
    email: claims.email,
    email_confirm: true,
    user_metadata: claims.name ? { full_name: claims.name } : undefined,
    app_metadata: { router_user_id: claims.sub },
  })

  const link = () => params.adminClient!.auth.admin.generateLink({ type: "magiclink", email: claims.email })
  let { data: linkData, error: linkError } = await link()
  const user = linkData?.user
  if (linkError || !user?.id) {
    return { ok: false, status: 502, code: "session_link_failed", message: "Could not issue SSO session link" }
  }

  // The Router account id is the identity; the email only finds the account the first time.
  const meta = user.app_metadata ?? {}
  if (meta.router_user_id && meta.router_user_id !== claims.sub) {
    return { ok: false, status: 409, code: "identity_mismatch", message: "This email belongs to another NibieRouter account" }
  }
  // The in-memory guard covers one isolate only. The account remembers its newest ticket for all of them.
  const last = meta.router_sso as { jti?: string; iat?: number } | undefined
  if (last && (last.jti === claims.jti || (last.iat ?? 0) >= claims.iat)) {
    return { ok: false, status: 409, code: "replay_detected", message: "SSO ticket already used" }
  }

  // Someone may have signed up with this email before its owner did. Their password must not survive the confirmation.
  const unconfirmed = user.email_confirmed_at === null || user.email_confirmed_at === ""
  const { error: updateError } = await params.adminClient.auth.admin.updateUserById(user.id, {
    ...(unconfirmed ? { password: `${crypto.randomUUID()}${crypto.randomUUID()}` } : {}),
    app_metadata: { ...meta, router_user_id: claims.sub, router_sso: { jti: claims.jti, iat: claims.iat } },
  })
  if (updateError) {
    return { ok: false, status: 502, code: "session_link_failed", message: "Could not issue SSO session link" }
  }
  // A password change can void the link that was issued before it.
  if (unconfirmed) ({ data: linkData, error: linkError } = await link())

  const tokenHash = linkData?.properties?.hashed_token
  if (linkError || !tokenHash) {
    return { ok: false, status: 502, code: "session_link_failed", message: "Could not issue SSO session link" }
  }

  return { ok: true, status: 200, tokenHash, next: claims.next }
}
