import { describe, expect, it, vi } from "vitest"
import { createAdminApi } from "../src/lib/api/admin"
import type { SecurityFinding } from "../src/lib/api/admin-types"
import { acceptProblem, checkLabel, filterFindings, postureText, scanLabel } from "../src/lib/admin-security"

const none = { critical: 0, high: 0, medium: 0, low: 0 }

describe("security labels", () => {
  it("never calls an unfinished check or scan a pass", () => {
    expect(checkLabel({ status: "pass", complete: true })).toBe("Lulus")
    expect(checkLabel({ status: "pass", complete: false })).toBe("Tidak lengkap")
    expect(checkLabel({ status: "not_run", complete: true })).toBe("Tidak lengkap")
    expect(checkLabel({ status: "fail", complete: false })).toBe("Gagal, tidak lengkap")
    expect(scanLabel({ source: "SCAN", passed: true, complete: false })).toBe("Tidak lengkap")
    expect(scanLabel({ source: "AUDIT", passed: true, complete: true })).toBe("Impor audit")
  })

  it("says the state is unknown without a scan, and names gaps", () => {
    expect(postureText({ products: [], live: none, gaps: [] })).toContain("tidak diketahui")
    const products = [{ product: "demo", observedAt: "2026-12-25T00:00:00Z", passed: false, complete: false }]
    const gaps = [{ product: "demo", id: "PLT-BACKUP-01", title: "Backups", status: "not_run" as const, summary: "" }]
    expect(postureText({ products, live: { ...none, high: 2 }, gaps })).toBe("0 temuan kritis dan 2 temuan tinggi masih terbuka. 1 pemeriksaan tidak lengkap, jadi hasilnya belum bisa dipercaya penuh.")
  })
})

describe("accepting a risk", () => {
  it("needs a reason and a review date within 180 days", () => {
    const now = new Date("2026-12-25T00:00:00Z")
    expect(acceptProblem("", "cukup jelas", 3, now)).toContain("Isi tanggal")
    expect(acceptProblem("2026-12-24", "cukup jelas", 3, now)).toContain("masa depan")
    expect(acceptProblem("2027-12-25", "cukup jelas", 3, now)).toContain("180")
    expect(acceptProblem("2027-01-25", " a ", 3, now)).toContain("Alasan")
    expect(acceptProblem("2027-01-25", "cukup jelas", 3, now)).toBeNull()
  })

  it("posts to the encoded finding id", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ finding: { id: "x" } }), { status: 200 }))
    await createAdminApi({ baseUrl: "https://api.test", getToken: async () => "tok", fetchImpl: f as unknown as typeof fetch }).acceptSecurityFinding("../x", null, "batal")
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://api.test/api/v1/admin/security/findings/..%2Fx/accept")
    expect(JSON.parse(init.body as string)).toEqual({ until: null, reason: "batal" })
  })
})

it("filters findings by severity, source and product", () => {
  const rows = [{ severity: "high", source: "SCAN", product: "a" }, { severity: "low", source: "AUDIT", product: "b" }] as SecurityFinding[]
  expect(filterFindings(rows, { severity: "all", source: "all", product: "all" })).toHaveLength(2)
  expect(filterFindings(rows, { severity: "low", source: "all", product: "b" })).toEqual([rows[1]])
  expect(filterFindings(rows, { severity: "low", source: "SCAN", product: "all" })).toEqual([])
})
