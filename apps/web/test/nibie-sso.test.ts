import { describe, expect, it, vi } from "vitest"
import {
  exchangeCloudSsoTicket,
  InMemoryReplayGuard,
  isServiceRoleMaterial,
  NIBIE_SSO_CLOUD_AUDIENCE,
  NIBIE_SSO_ISSUER,
  sanitizeCloudNext,
  signNibieSsoTicket,
  verifyNibieSsoTicket,
} from "../src/lib/auth/nibie-sso"

const SECRET = "cloud-unit-test-shared-secret-32"

describe("nibie-cloud SSO ticket exchange", () => {
  it("strips /dashboard basePath prefix and sanitizes open redirects", () => {
    expect(sanitizeCloudNext(undefined)).toBe("/instances")
    expect(sanitizeCloudNext("/")).toBe("/instances")
    expect(sanitizeCloudNext("/dashboard")).toBe("/instances")
    expect(sanitizeCloudNext("/dashboard?utm_source=router_dashboard")).toBe("/instances?utm_source=router_dashboard")
    expect(sanitizeCloudNext("/dashboard/deploy?provider=nibierouter")).toBe("/deploy?provider=nibierouter")
    expect(sanitizeCloudNext("/deploy?provider=nibierouter")).toBe("/deploy?provider=nibierouter")
    expect(sanitizeCloudNext("https://evil.com")).toBe("/instances")
    expect(sanitizeCloudNext("//evil.com")).toBe("/instances")
  })

  it("distinguishes service-role secrets from publishable keys", () => {
    const srJwt = `hdr.${Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url")}.sig`
    const anonJwt = `hdr.${Buffer.from(JSON.stringify({ role: "anon" })).toString("base64url")}.sig`
    expect(isServiceRoleMaterial("sb_secret_abc")).toBe(true)
    expect(isServiceRoleMaterial(srJwt)).toBe(true)
    expect(isServiceRoleMaterial(anonJwt)).toBe(false)
  })

  it("exchanges ticket once, stamps app_metadata.router_user_id, and rejects jti replay", async () => {
    const now = 1765630000
    const token = await signNibieSsoTicket(
      {
        iss: NIBIE_SSO_ISSUER,
        aud: NIBIE_SSO_CLOUD_AUDIENCE,
        sub: "router-user-77",
        email: "bob@example.com",
        name: "Bob",
        next: "/dashboard?utm_source=router_dashboard",
        jti: "jti-cloud-1",
        iat: now,
        exp: now + 60,
      },
      SECRET,
    )

    const createUser = vi.fn().mockResolvedValue({ error: null })
    const generateLink = vi.fn().mockResolvedValue({
      data: {
        user: { id: "sb-user-77", app_metadata: {} },
        properties: { hashed_token: "cloud-hash-77" },
      },
      error: null,
    })
    const updateUserById = vi.fn().mockResolvedValue({ error: null })
    const replayGuard = new InMemoryReplayGuard()

    const ok = await exchangeCloudSsoTicket({
      ticket: token,
      enabled: true,
      secret: SECRET,
      adminClient: { auth: { admin: { createUser, generateLink, updateUserById } } },
      replayGuard,
      nowSec: now + 5,
    })

    expect(ok).toEqual({
      ok: true,
      status: 200,
      tokenHash: "cloud-hash-77",
      next: "/instances?utm_source=router_dashboard",
    })
    expect(updateUserById).toHaveBeenCalledWith("sb-user-77", {
      app_metadata: { router_user_id: "router-user-77" },
    })

    const replay = await exchangeCloudSsoTicket({
      ticket: token,
      enabled: true,
      secret: SECRET,
      adminClient: { auth: { admin: { createUser, generateLink, updateUserById } } },
      replayGuard,
      nowSec: now + 6,
    })
    expect(replay).toMatchObject({ ok: false, status: 409, code: "replay_detected" })
  })

  it("returns 503 when disabled and rejects wrong-audience tickets", async () => {
    const now = 1765630000
    const chatToken = await signNibieSsoTicket(
      {
        iss: NIBIE_SSO_ISSUER,
        aud: "chat.nibie.app",
        sub: "router-user-77",
        email: "bob@example.com",
        name: "Bob",
        next: "/",
        jti: "jti-wrong-aud",
        iat: now,
        exp: now + 60,
      },
      SECRET,
    )

    expect(await verifyNibieSsoTicket(chatToken, SECRET, NIBIE_SSO_CLOUD_AUDIENCE, now + 5)).toBeNull()

    const adminClient = {
      auth: { admin: { createUser: vi.fn(), generateLink: vi.fn(), updateUserById: vi.fn() } },
    }
    const disabled = await exchangeCloudSsoTicket({
      ticket: chatToken,
      enabled: false,
      secret: SECRET,
      adminClient,
    })
    expect(disabled).toMatchObject({ ok: false, status: 503 })
  })
})
