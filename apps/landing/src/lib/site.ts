/** Public facts about the site. Nothing secret: the repository is public. */

/**
 * Where the dashboard lives. Production serves it on the same origin (`/dashboard`), so the default stays relative. The
 * build variable NEXT_PUBLIC_DASHBOARD_URL points it elsewhere for local development, e.g. `http://localhost:3500/dashboard`,
 * because the landing page then runs on another port. Anything that is not an http(s) URL is ignored.
 */
export function dashboardBase(raw: string | undefined = process.env.NEXT_PUBLIC_DASHBOARD_URL): string {
  const v = raw?.trim().replace(/\/+$/, "") ?? ""
  return /^https?:\/\/[^\s/]+(\/[^\s]*)?$/.test(v) ? v : "/dashboard"
}

const DASHBOARD = dashboardBase()

export const SITE = {
  /** Product name (Nash, 2026-11-15: renamed from "Hermes Cloud" to "Nibie Cloud"; Hermes is the agent the product hosts). */
  name: "Nibie Cloud",
  operator: "nibie.app",
  url: "https://cloud.nibie.app",
  dashboardUrl: DASHBOARD,
  signInUrl: `${DASHBOARD}/sign-in`,
  registerUrl: `${DASHBOARD}/register`,
  docsUrl: "/docs",
  /** Date shown on the legal pages. Update it whenever their text changes. */
  legalUpdated: "26 Desember 2026",
} as const

/**
 * Public contact address. It comes from the build variable NEXT_PUBLIC_CONTACT_EMAIL (set in Cloudflare
 * Workers Builds) so the address never sits in the public repository. Empty or malformed means
 * "not configured" and the site points to the Kontak page instead. Email is the landing page's only contact channel.
 */
export function contactEmail(raw: string | undefined = process.env.NEXT_PUBLIC_CONTACT_EMAIL): string | null {
  const value = raw?.trim() ?? ""
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : null
}

/**
 * Self-service sign-up switch. Open by default (owner decision 2026-11-15): the "Daftar" and "Pilih" buttons
 * link to the dashboard registration. The build variable NEXT_PUBLIC_SIGNUP_OPEN=false closes it again and
 * brings back the invite request by email. Changing it needs a rebuild.
 */
export function signupOpen(raw: string | undefined = process.env.NEXT_PUBLIC_SIGNUP_OPEN): boolean {
  return raw?.trim().toLowerCase() !== "false"
}

/**
 * Free beta preview mode: the main buttons send visitors to the dashboard registration and a counter shows how many free
 * slots are left. Build variable NEXT_PUBLIC_FREE_BETA_OPEN=true; needs NEXT_PUBLIC_API_URL for the counter.
 */
export function freeBetaOpen(raw: string | undefined = process.env.NEXT_PUBLIC_FREE_BETA_OPEN): boolean {
  return raw?.trim().toLowerCase() === "true"
}

/**
 * Free-first pricing switch. Build variable NEXT_PUBLIC_HIDE_PRO_PLANS=true hides the Pro plans from the public pricing
 * cards, FAQ and legal copy without changing prices in the database. Changing it needs a rebuild.
 */
export function hideProPlans(raw: string | undefined = process.env.NEXT_PUBLIC_HIDE_PRO_PLANS): boolean {
  return raw?.trim().toLowerCase() === "true"
}

/**
 * Free trial length shown on the page, in days. Build variable NEXT_PUBLIC_FREE_TRIAL_DAYS, set to the same value as the
 * backend's FREE_TRIAL_DAYS when that is switched on; unset or invalid is 0, which keeps the page as it was. Changing it
 * needs a rebuild.
 */
export function freeTrialDays(raw: string | undefined = process.env.NEXT_PUBLIC_FREE_TRIAL_DAYS): number {
  const v = raw?.trim() ?? ""
  if (!/^\d{1,3}$/.test(v)) return 0
  return Number(v)
}

/**
 * First moment at which no new Starter Free trial starts; the same value as the backend's FREE_TRIAL_CLOSES_AT. The pages
 * are static, so their text names the date and stays true afterwards; only the buttons and the notice switch in the browser.
 */
export const FREE_TRIAL_CLOSES_AT = Date.parse("2027-01-01T00:00:00+07:00")
export const FREE_TRIAL_LAST_DAY = "31 Desember 2026"
export const FREE_TRIAL_DEADLINE = `${FREE_TRIAL_LAST_DAY} pukul 23.59 WIB`

export function freeTrialClosed(now: number = Date.now()): boolean {
  return now >= FREE_TRIAL_CLOSES_AT
}

/** "Coba gratis 14 hari", or null when there is no trial. */
export function trialLabel(days: number): string | null {
  return days > 0 ? `Coba gratis ${days} hari` : null
}

/** Public counter endpoint, or null when the API address is not configured (the page then shows no number). */
export function betaSlotsUrl(raw: string | undefined = process.env.NEXT_PUBLIC_API_URL): string | null {
  const base = raw?.trim().replace(/\/+$/, "") ?? ""
  return /^https?:\/\/[^\s]+$/.test(base) ? `${base}/api/v1/public/beta-slots` : null
}

export interface BetaSlots {
  total: number
  remaining: number
}

/** Accepts only the exact shape the API sends; anything else is "unknown". */
export function parseBetaSlots(body: unknown): BetaSlots | null {
  if (typeof body !== "object" || body === null) return null
  const { total, remaining } = body as Record<string, unknown>
  if (typeof total !== "number" || typeof remaining !== "number") return null
  if (!Number.isInteger(total) || !Number.isInteger(remaining) || total < 0 || remaining < 0 || remaining > total) return null
  return { total, remaining }
}

/** True only when the public quote is known and exhausted. Unknown/loading keeps the normal CTA. */
export function isFreeTierFull(slots: BetaSlots | null): boolean {
  return slots !== null && slots.remaining === 0
}

export function freeTierCtaLabel(slots: BetaSlots | null, availableLabel: string): string {
  return isFreeTierFull(slots) ? "Masuk daftar tunggu" : availableLabel
}

export function freeTierCtaHref(slots: BetaSlots | null, availableHref: string, fullHref: string): string {
  return isFreeTierFull(slots) ? fullHref : availableHref
}

export function freeTierNote(slots: BetaSlots | null): string | null {
  if (!slots) return null
  if (slots.remaining === 0) {
    return "Starter Free sedang penuh. Masuk daftar tunggu; admin akan mengirim undangan lewat email saat slot tersedia. Ketersediaan paket berbayar juga mengikuti kapasitas server."
  }
  return `Sisa ${slots.remaining} slot Starter Free.`
}

export function freeTierBadgeText(trial: string | null, slots: BetaSlots | null, closed = false): string {
  if (closed) return "Webapp + Hermes Mobile"
  const base = trial ?? "Webapp + Hermes Mobile"
  if (!slots) return base
  return slots.remaining === 0 ? "Starter Free sedang penuh" : `${base} · sisa ${slots.remaining} slot`
}

/** Pre-filled email body for an access or onboarding question. */
export const ACCESS_REQUEST_BODY = [
  "Halo Nibie Cloud,",
  "",
  "Nama:",
  "Email akun:",
  "Agent Hermes mau dipakai untuk apa:",
].join("\n")

/** Where "Minta akses khusus" goes: a pre-filled email when configured, otherwise the Kontak page. */
export function betaAccessHref(subject: string, email: string | null = contactEmail()): string {
  if (!email) return "/kontak"
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(ACCESS_REQUEST_BODY)}`
}

/**
 * Target of the main call-to-action buttons: the dashboard registration when sign-up is open, the invite
 * request by email otherwise.
 */
export function ctaHref(
  subject: string,
  open: boolean = signupOpen(),
  email: string | null = contactEmail()
): string {
  return open ? SITE.registerUrl : betaAccessHref(subject, email)
}

export const NAV_LINKS = [
  { href: "/#fitur", label: "Fitur" },
  { href: "/#cara-kerja", label: "Cara kerja" },
  { href: "/harga", label: "Harga" },
  { href: "/#faq", label: "FAQ" },
] as const

export const EN_NAV_LINKS = [
  { href: "/en#fitur", label: "Features" },
  { href: "/en#how", label: "How it works" },
  { href: "/en#pricing", label: "Pricing" },
  { href: "/en#faq", label: "FAQ" },
] as const

export const LEGAL_LINKS = [
  { href: "/syarat-layanan", label: "Syarat Layanan" },
  { href: "/kebijakan-refund", label: "Kebijakan Refund" },
  { href: "/kebijakan-privasi", label: "Kebijakan Privasi" },
] as const

/** Nibie Console assisted AI implementation intake (link contract with habiibullahm/nibie-console#25). */
export const CONSOLE_URL = "https://console.nibie.app/"
export const CONSOLE_IMPLEMENTATION_URL = "https://console.nibie.app/#mulai"
