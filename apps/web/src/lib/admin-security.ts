import type { SecurityCheck, SecurityFinding, SecurityOverview, SecurityScan, SecuritySeverity, SecuritySource } from "@/lib/api/admin-types"

export const SEVERITY_LABEL: Record<SecuritySeverity, string> = { critical: "Kritis", high: "Tinggi", medium: "Sedang", low: "Rendah" }
export const SOURCE_LABEL: Record<SecuritySource, string> = { SCAN: "Pemeriksaan", AUDIT: "Audit (riwayat)" }

export const CATEGORY_LABEL: Record<string, string> = {
  governance: "Tata kelola repositori",
  deployment: "Keamanan deploy",
  credentials: "Kredensial dan data pribadi",
  dependencies: "Dependensi",
  backup: "Cadangan dan pemulihan",
  infrastructure: "Infrastruktur",
  public: "Endpoint publik",
}

export const CATEGORY_STATE: Record<SecurityOverview["categories"][number]["state"], string> = {
  pass: "Lulus",
  fail: "Ada temuan",
  incomplete: "Tidak lengkap",
  none: "Belum diperiksa",
}

/** An unfinished check is never called a pass, whatever its status says. */
export function checkLabel(c: Pick<SecurityCheck, "status" | "complete">): string {
  if (c.status === "fail") return c.complete ? "Gagal" : "Gagal, tidak lengkap"
  if (c.status === "not_configured") return "Belum disiapkan"
  if (c.status === "not_run" || !c.complete) return "Tidak lengkap"
  return c.status === "exception" ? "Risiko diterima" : "Lulus"
}

export function scanLabel(s: Pick<SecurityScan, "source" | "passed" | "complete">): string {
  if (s.source === "AUDIT") return "Impor audit"
  if (!s.complete) return "Tidak lengkap"
  return s.passed ? "Lulus" : "Ada temuan"
}

/** One plain sentence about the live state. No score: a number would claim more than the checks cover. */
export function postureText(o: Pick<SecurityOverview, "products" | "live" | "gaps">): string {
  if (o.products.length === 0) return "Belum ada pemeriksaan yang melapor. Keadaan saat ini tidak diketahui."
  const parts = [
    o.live.critical + o.live.high > 0 ? `${o.live.critical} temuan kritis dan ${o.live.high} temuan tinggi masih terbuka.` : "Tidak ada temuan kritis atau tinggi yang terbuka.",
    o.gaps.length > 0 ? `${o.gaps.length} pemeriksaan tidak lengkap, jadi hasilnya belum bisa dipercaya penuh.` : "Semua pemeriksaan memberi jawaban lengkap.",
  ]
  return parts.join(" ")
}

const DAY = 86_400_000
export const ACCEPT_MAX_DAYS = 180

/** Why an acceptance cannot be sent yet, or null when it can. `date` is `yyyy-mm-dd`. */
export function acceptProblem(date: string, reason: string, minReason: number, now: Date = new Date()): string | null {
  const until = Date.parse(`${date}T23:59:59Z`)
  if (Number.isNaN(until)) return "Isi tanggal tinjauan."
  if (until <= now.getTime()) return "Tanggal tinjauan harus di masa depan."
  if (until > now.getTime() + ACCEPT_MAX_DAYS * DAY) return `Tanggal tinjauan paling lama ${ACCEPT_MAX_DAYS} hari dari sekarang.`
  if (reason.trim().length < minReason) return `Alasan minimal ${minReason} karakter.`
  return null
}

export function filterFindings(rows: SecurityFinding[], f: { severity: string; source: string; product: string }): SecurityFinding[] {
  return rows.filter((r) => (f.severity === "all" || r.severity === f.severity) && (f.source === "all" || r.source === f.source) && (f.product === "all" || r.product === f.product))
}
