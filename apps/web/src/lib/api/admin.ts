import type { ApiError } from "./client"
import type {
  AdminApiKey,
  AdminApiKeyCreated,
  AdminAuditEntry,
  AdminBetaInvite,
  AdminBetaInvites,
  AdminCustomer,
  AdminCustomerDetail,
  AdminCustomerInstance,
  AdminHostUsage,
  AdminImageUpgrade,
  AdminKeyScope,
  AdminImageUpgradeResult,
  AdminBatchImageUpgradeResult,
  AdminInstance,
  AdminInstanceDetail,
  AdminMe,
  AdminNode,
  AdminNotification,
  AdminOverview,
  AdminPage,
  AdminPayment,
  AdminPlan,
  AdminSubscription,
  AdminSystem,
  AdminWaitlist,
  AdminWaitlistInvite,
  AdminWallet,
  SecurityFinding,
  SecurityFindingState,
  SecurityOverview,
  SecurityScan,
} from "./admin-types"
import type { TicketDetail, TicketStatus, TicketSummary } from "./tickets"

export interface AdminFailedJob {
  id: string
  reason?: string
}

export interface EmailTemplate {
  kind: string
  label: string
  description: string
  subject: string
  html: string
  defaultSubject: string
  defaultHtml: string
  contentHtml: string
  variables: Record<string, string>
  updatedAt: string | null
}

type TemplateChange = { reason: string; updatedAt: string | null } &
  ({ reset: true } | { subject: string; html: string })

/**
 * Browser client for the admin API (`/api/v1/admin/*`). Every call carries the signed-in user's
 * Supabase access token; the backend checks `ADMIN_EMAILS` and answers 403 for everyone else. The UI
 * must render nothing until `/me` has answered 200 — the guard is server-side, not here.
 */
export interface AdminApi {
  emailTemplates(): Promise<EmailTemplate[]>
  updateEmailTemplate(kind: string, change: TemplateChange): Promise<EmailTemplate>
  me(): Promise<AdminMe>
  system(): Promise<AdminSystem>
  overview(): Promise<AdminOverview>
  customers(q: string, cursor?: string): Promise<AdminPage<AdminCustomer>>
  customer(tenantId: string): Promise<{
    customer: AdminCustomerDetail
    instances: AdminCustomerInstance[]
    subscriptions: AdminSubscription[]
    payments: AdminPayment[]
    /** Absent on an older backend. */
    wallet?: AdminWallet
    /** Recent customer notification history; absent on an older backend. */
    notifications?: AdminNotification[]
  }>
  /** Changes data: adds (positive) or takes (negative) whole rupiah from a customer's wallet. 409 `insufficient_balance` / `wallet_limit`. */
  adjustWallet(tenantId: string, amountIdr: number, reason: string): Promise<{ balanceIdr: number }>
  instances(status: string | undefined, cursor?: string): Promise<AdminPage<AdminInstance>>
  instance(id: string): Promise<{
    instance: AdminInstanceDetail
    events: { id: string; type: string; message: string; createdAt: string }[]
    /** Recent notification history; absent on an older backend. */
    notifications?: AdminNotification[]
    /** Managed Hermes image upgrade history; absent on an older backend. */
    imageUpgrades?: AdminImageUpgrade[]
  }>
  /** Changes data: starts a managed Hermes image upgrade to the approved digest. Operator session only. */
  upgradeInstanceImage(id: string, reason: string): Promise<AdminImageUpgradeResult>
  /** Changes data: rolls back a completed image upgrade using its verified pre-upgrade backup. */
  rollbackInstanceImage(id: string, reason: string, upgradeId?: string): Promise<AdminImageUpgradeResult>
  /** Changes data: controlled batch rollout for explicit instance ids (up to 50). */
  batchUpgradeImages(instanceIds: string[], reason: string): Promise<{ results: AdminBatchImageUpgradeResult[] }>
  plans(): Promise<AdminPlan[]>
  /** Changes data: sets a priced plan's stock (null: no limit). Answers 409 `free_plan_stock` for the free plan. */
  setPlanStock(id: string, stockLimit: number | null, reason: string): Promise<Pick<AdminPlan, "id" | "slug" | "stockLimit">>
  /** Changes data: Rupiah per US$1 for AI credit (5.000 to 50.000); null goes back to the router's own rate. */
  setAiCreditRate(idrPerUsd: number | null, reason: string): Promise<{ adminIdrPerUsd: number | null }>
  /** Changes data: the support contacts on the dashboard's Support page. An empty string clears one. */
  setSupportContact(input: { whatsapp: string; email: string; groupUrl: string }): Promise<{ whatsapp: string | null; email: string | null; groupUrl: string | null }>
  /** Support tickets of every tenant; `status` filters. */
  tickets(status?: TicketStatus): Promise<TicketSummary[]>
  ticket(id: string): Promise<TicketDetail>
  /** Changes data: the team's reply (ticket becomes ANSWERED, the customer is emailed). */
  replyTicket(id: string, message: string): Promise<TicketSummary>
  closeTicket(id: string): Promise<TicketSummary>
  /** `host` is null when the VPS has no snapshot yet (or on an older backend). */
  nodes(): Promise<{ nodes: AdminNode[]; host: AdminHostUsage | null }>
  subscriptions(cursor?: string): Promise<AdminPage<AdminSubscription>>
  payments(cursor?: string): Promise<AdminPage<AdminPayment>>
  audit(cursor?: string): Promise<AdminPage<AdminAuditEntry>>
  /** Queue status and conversion timestamps. */
  waitlist(): Promise<AdminWaitlist>
  /** Changes data: manually approves one entry, reserves a free slot and emails the invitation. */
  inviteWaitlistEntry(id: string, reason: string): Promise<AdminWaitlistInvite>
  /** Answers 503 `queue_unavailable` when the backend runs without Redis. */
  jobsFailed(): Promise<{ jobs: AdminFailedJob[] }>
  betaInvites(): Promise<AdminBetaInvites>
  /** Changes data: the backend needs a second factor and keeps `reason` in the audit trail. */
  /** `emailSent` is false when the backend has no mail settings or the send failed; the invite is saved either way. */
  addBetaInvite(input: { email: string; note?: string; expiresInDays?: number | null; reason: string }): Promise<AdminBetaInvite & { emailSent: boolean }>
  revokeBetaInvite(id: string, reason: string): Promise<AdminBetaInvite>
  /** Admin keys for scripts and the admin MCP. Only a panel session can manage them, never a key. */
  apiKeys(): Promise<AdminApiKey[]>
  createApiKey(input: { name: string; scope: AdminKeyScope; expiresInDays: number; reason: string }): Promise<AdminApiKeyCreated>
  revokeApiKey(id: string, reason: string): Promise<AdminApiKey>
  /** The Security Center. The backend refuses these to every key: only a panel session reads them. */
  securityOverview(): Promise<SecurityOverview>
  securityFindings(state: SecurityFindingState): Promise<SecurityFinding[]>
  securityScans(): Promise<SecurityScan[]>
  /** Changes data: accepts the risk until `until` (at most 180 days), or withdraws that with null. */
  acceptSecurityFinding(id: string, until: string | null, reason: string): Promise<SecurityFinding>
}

/** Shape of every paged admin response: one named array plus a cursor. */
type Paged<K extends string, T> = { [P in K]: T[] } & { nextCursor: string | null }

/** Pulls the named array out of a paged body and renames the cursor, so the UI sees one shape. */
export function toPage<K extends string, T>(body: Paged<K, T>, key: K): AdminPage<T> {
  return { items: body[key], nextCursor: body.nextCursor }
}

export function createAdminApi(opts: {
  baseUrl: string
  getToken: () => Promise<string | null>
  /** Injected so tests and the browser share one code path. Defaults to global `fetch`. */
  fetchImpl?: typeof fetch
}): AdminApi {
  const base = opts.baseUrl.replace(/\/+$/, "") + "/api/v1/admin"
  const doFetch = opts.fetchImpl ?? fetch

  async function call<T>(path: string, post?: unknown): Promise<T> {
    const token = await opts.getToken()
    if (!token) throw adminError(401, "unauthorized", "Sign in to continue.")
    const res = await doFetch(base + path, {
      ...(post === undefined ? {} : { method: "POST", body: JSON.stringify(post) }),
      headers: {
        accept: "application/json",
        authorization: `Bearer ${token}`,
        ...(post === undefined ? {} : { "content-type": "application/json" }),
      },
      cache: "no-store",
    })
    const data = (await res.json().catch(() => null)) as (T & { error?: { code: string; message: string } }) | null
    if (!res.ok) throw adminError(res.status, data?.error?.code ?? "http_error", data?.error?.message ?? `Request failed (${res.status})`)
    return data as T
  }

  const qs = (params: Record<string, string | undefined>) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) if (v) p.set(k, v)
    const s = p.toString()
    return s ? `?${s}` : ""
  }

  return {
    me: () => call<AdminMe>("/me"),
    system: () => call<AdminSystem>("/system"),
    overview: () => call<AdminOverview>("/overview"),
    customers: async (q, cursor) => toPage(await call<Paged<"customers", AdminCustomer>>(`/customers${qs({ q, cursor })}`), "customers"),
    customer: (tenantId) => call(`/customers/${encodeURIComponent(tenantId)}`),
    adjustWallet: async (tenantId, amountIdr, reason) =>
      (await call<{ wallet: { balanceIdr: number } }>(`/customers/${encodeURIComponent(tenantId)}/wallet/adjust`, { amountIdr, reason })).wallet,
    instances: async (status, cursor) => toPage(await call<Paged<"instances", AdminInstance>>(`/instances${qs({ status, cursor })}`), "instances"),
    instance: (id) => call(`/instances/${encodeURIComponent(id)}`),
    upgradeInstanceImage: async (id, reason) =>
      call<AdminImageUpgradeResult>(`/instances/${encodeURIComponent(id)}/image-upgrade`, { reason }),
    rollbackInstanceImage: async (id, reason, upgradeId) =>
      call<AdminImageUpgradeResult>(`/instances/${encodeURIComponent(id)}/image-upgrade/rollback`, { reason, ...(upgradeId ? { upgradeId } : {}) }),
    batchUpgradeImages: (instanceIds, reason) =>
      call<{ results: AdminBatchImageUpgradeResult[] }>("/image-upgrades/batch", { instanceIds, reason }),
    plans: async () => (await call<{ plans: AdminPlan[] }>("/plans")).plans,
    setPlanStock: async (id, stockLimit, reason) =>
      (await call<{ plan: Pick<AdminPlan, "id" | "slug" | "stockLimit"> }>(`/plans/${encodeURIComponent(id)}/stock`, { stockLimit, reason })).plan,
    setAiCreditRate: (idrPerUsd, reason) => call("/settings/ai-credit-rate", { idrPerUsd, reason }),
    setSupportContact: (input) => call("/support-contact", input),
    tickets: async (status) => (await call<{ tickets: TicketSummary[] }>(`/tickets${qs({ status })}`)).tickets,
    ticket: async (id) => (await call<{ ticket: TicketDetail }>(`/tickets/${encodeURIComponent(id)}`)).ticket,
    replyTicket: async (id, message) => (await call<{ ticket: TicketSummary }>(`/tickets/${encodeURIComponent(id)}/messages`, { message })).ticket,
    closeTicket: async (id) => (await call<{ ticket: TicketSummary }>(`/tickets/${encodeURIComponent(id)}/close`, {})).ticket,
    nodes: async () => {
      const r = await call<{ nodes: AdminNode[]; host?: AdminHostUsage | null }>("/nodes")
      return { nodes: r.nodes, host: r.host ?? null }
    },
    subscriptions: async (cursor) => toPage(await call<Paged<"subscriptions", AdminSubscription>>(`/subscriptions${qs({ cursor })}`), "subscriptions"),
    payments: async (cursor) => toPage(await call<Paged<"payments", AdminPayment>>(`/payments${qs({ cursor })}`), "payments"),
    audit: async (cursor) => toPage(await call<Paged<"entries", AdminAuditEntry>>(`/audit${qs({ cursor })}`), "entries"),
    waitlist: () => call<AdminWaitlist>("/waitlist"),
    inviteWaitlistEntry: (id, reason) => call<AdminWaitlistInvite>(`/waitlist/${encodeURIComponent(id)}/invite`, { reason }),
    jobsFailed: () => call<{ jobs: AdminFailedJob[] }>("/jobs/failed"),
    betaInvites: () => call<AdminBetaInvites>("/beta-invites"),
    addBetaInvite: async (input) => {
      const out = await call<{ invite: AdminBetaInvite; emailSent?: boolean }>("/beta-invites", input)
      return { ...out.invite, emailSent: out.emailSent === true }
    },
    revokeBetaInvite: async (id, reason) =>
      (await call<{ invite: AdminBetaInvite }>(`/beta-invites/${encodeURIComponent(id)}/revoke`, { reason })).invite,
    emailTemplates: async () => (await call<{ templates: EmailTemplate[] }>("/email-templates")).templates,
    updateEmailTemplate: async (kind, change) =>
      (await call<{ template: EmailTemplate }>(`/email-templates/${encodeURIComponent(kind)}`, change)).template,
    apiKeys: async () => (await call<{ keys: AdminApiKey[] }>("/api-keys")).keys,
    createApiKey: (input) => call<AdminApiKeyCreated>("/api-keys", input),
    securityOverview: () => call<SecurityOverview>("/security/overview"),
    securityFindings: async (state) => (await call<{ findings: SecurityFinding[] }>(`/security/findings${qs({ state })}`)).findings,
    securityScans: async () => (await call<{ scans: SecurityScan[] }>("/security/scans")).scans,
    acceptSecurityFinding: async (id, until, reason) =>
      (await call<{ finding: SecurityFinding }>(`/security/findings/${encodeURIComponent(id)}/accept`, { until, reason })).finding,
    revokeApiKey: async (id, reason) =>
      (await call<{ key: AdminApiKey }>(`/api-keys/${encodeURIComponent(id)}/revoke`, { reason })).key,
  }
}

/** Mirrors the dashboard's ApiError without importing it, so this module stays dependency-free. */
function adminError(status: number, code: string, message: string): ApiError {
  const e = new Error(message) as ApiError
  e.name = "ApiError"
  Object.assign(e, { status, code })
  return e
}

let singleton: AdminApi | null = null

/**
 * The admin client for the browser, built once. The base URL is the same public origin the customer
 * API uses; `ADMIN_EMAILS` on the backend is what decides who gets data back.
 */
export function getAdminApi(): AdminApi {
  singleton ??= createAdminApi({
    baseUrl: process.env.NEXT_PUBLIC_HERMES_API_URL ?? "",
    getToken: async () => {
      const { getSupabase } = await import("@/lib/auth/supabase")
      const { data } = (await getSupabase()?.auth.getSession()) ?? { data: null }
      return data?.session?.access_token ?? null
    },
  })
  return singleton
}
