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
      app_metadata: { router_user_id: "router-user-77", router_sso: { jti: "jti-cloud-1", iat: now } },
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

  describe("account linking", () => {
    const now = 1765630000
    const claims = (over = {}) => ({
      iss: NIBIE_SSO_ISSUER, aud: NIBIE_SSO_CLOUD_AUDIENCE, sub: "router-1", email: "eve@example.com", name: "", next: "/", jti: "jti-a", iat: now, exp: now + 60, ...over,
    })
    const setup = (user: Record<string, unknown>) => {
      const admin = {
        createUser: vi.fn().mockResolvedValue({ error: { message: "exists" } }),
        generateLink: vi.fn().mockResolvedValue({ data: { user: { id: "sb-1", ...user }, properties: { hashed_token: "h" } }, error: null }),
        updateUserById: vi.fn().mockResolvedValue({ error: null }),
      }
      const run = async (over = {}) =>
        exchangeCloudSsoTicket({
          ticket: await signNibieSsoTicket(claims(over), SECRET),
          enabled: true,
          secret: SECRET,
          adminClient: { auth: { admin } },
          replayGuard: new InMemoryReplayGuard(), // a fresh isolate each time
          nowSec: now + 5,
        })
      return { admin, run }
    }

    it("refuses an account that belongs to another Router user", async () => {
      const { admin, run } = setup({ app_metadata: { router_user_id: "router-2" } })
      expect(await run()).toMatchObject({ ok: false, status: 409, code: "identity_mismatch" })
      expect(admin.updateUserById).not.toHaveBeenCalled()
    })

    it("refuses a used or older ticket on another isolate and accepts a newer one", async () => {
      const { run } = setup({ app_metadata: { router_user_id: "router-1", router_sso: { jti: "jti-a", iat: now } } })
      expect(await run()).toMatchObject({ ok: false, code: "replay_detected" })
      expect(await run({ jti: "jti-old", iat: now - 1, exp: now + 59 })).toMatchObject({ ok: false, code: "replay_detected" })
      // Two tickets from one second: after the second was used, the first must stay dead too.
      expect(await run({ jti: "jti-same-second", iat: now })).toMatchObject({ ok: false, code: "replay_detected" })
      expect(await run({ jti: "jti-b", iat: now + 1, exp: now + 61 })).toMatchObject({ ok: true })
    })

    it("replaces the password of an account that never confirmed its email", async () => {
      const squatted = setup({ email_confirmed_at: null, app_metadata: {} })
      expect(await squatted.run()).toMatchObject({ ok: true })
      expect(squatted.admin.updateUserById.mock.calls[0]![1]).toMatchObject({ password: expect.stringMatching(/^[0-9a-f-]{72}$/) })
      expect(squatted.admin.generateLink).toHaveBeenCalledTimes(2)

      const confirmed = setup({ email_confirmed_at: "2026-12-01T00:00:00Z", app_metadata: {} })
      await confirmed.run()
      expect(confirmed.admin.updateUserById.mock.calls[0]![1]).not.toHaveProperty("password")
    })

    it("does not sign in when the link to the Router account cannot be stored", async () => {
      const { admin, run } = setup({ app_metadata: {} })
      admin.updateUserById.mockResolvedValue({ error: { message: "down" } })
      expect(await run()).toMatchObject({ ok: false, status: 502 })
    })
  })
})
