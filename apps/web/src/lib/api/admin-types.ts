/**
 * Wire types for the admin API (`src/http/admin-routes.ts`).
 *
 * Read-only in Fase A: every endpoint here is a GET. The panel never sees a credential — the backend
 * never selects a `Secret` column for an admin read (see `test/unit/secrets-boundary.test.ts`).
 */

export interface AdminMe {
  id: string
  email: string
  aal: "aal1" | "aal2"
}

export interface AdminSystem {
  billing: boolean
  /** The payment gateway (`sumopod`), or null when billing is off. */
  billingGateway: "sumopod" | null
  router: boolean
  mail: boolean
  redis: boolean
  customerApi: boolean
  /** `FREE_BETA_SLOTS`: 0 means the free beta (and its waiting list) is off. */
  freeBetaSlots: number
  adminEmails: number
  /** The Pengaturan page: read from the server env. Modes, counts and names only, never a secret. */
  settings: AdminSettings
}

export interface AdminSettings {
  billing: {
    gateway: "sumopod" | null
    paidCheckoutOpen: boolean
    /** HIDE_PRO_PLANS: Pro plans hidden from new selection and refused for new purchases. */
    hideProPlans?: boolean
    /** WALLET_ENABLED: customer top-ups and the admin wallet adjustment. Absent on an older backend. */
    walletEnabled?: boolean
    walletAutoRenew?: boolean
    sumopod: { env: "sandbox" | "production"; webhookSigned: boolean } | null
  }
  email: { configured: boolean; from: string | null }
  signIn: {
    supabase: boolean
    adminEmails: number
    betaAllowedEmails: number
    freeBetaSlots: number
    freeTrialDays?: number
    freeRetentionDays?: number
    turnstile: boolean
    maxInstancesPerTenant: number
    maxTotalInstances: number | null
  }
  ai: {
    configured: boolean
    defaultModel: string | null
    userEmailDomain: string | null
    /** Rupiah per US$1 for AI credit: the admin override (null: none) and the router's own rate. Null without NibieRouter. */
    creditRate?: { adminIdrPerUsd: number | null; routerIdrPerUsd: number | null } | null
  }
  /** Approved Hermes image and Web & Mobile allowlist compatibility. */
  images?: {
    approved: string
    approvedLabel: string
    webMobileSupported: boolean
    candidate?: string | null
    candidateLabel?: string | null
    candidateWebMobileSupported?: boolean
    canaryInstanceId?: string | null
    maxActiveUpgrades?: number
  }
  /** Path of the admin MCP endpoint on the API origin. */
  mcpPath: string
}

export interface AdminImageInfo {
  currentImage: string
  currentLabel: string
  stableImage: string
  stableLabel: string
  status: "up_to_date" | "update_available" | "updating" | "update_failed"
  upgradeId: string | null
  upgradeStatus: string | null
  errorCode: string | null
  webMobileSupported: boolean
  stableWebMobileSupported: boolean
  /** Whether an operator can request an upgrade now; absent on an older backend. */
  upgradeEligible?: boolean
  /** Machine-readable reason when upgradeEligible is false; absent on an older backend. */
  upgradeBlockedReason?: string | null
  /** Present only for the designated founder-owned canary instance when candidate mode is configured. */
  candidateImage?: string | null
  candidateLabel?: string | null
  canary?: boolean
  candidateWebMobileSupported?: boolean
}

export interface AdminImageUpgrade {
  id: string
  fromImage: string
  toImage: string
  fromStatus: string
  status: string
  backupRef: string | null
  backupVerifiedAt: string | null
  requestedByEmail: string
  reason: string
  errorCode: string | null
  errorMessage: string | null
  createdAt: string
  startedAt: string | null
  completedAt: string | null
  rolledBackAt: string | null
}

export interface AdminImageUpgradeResult {
  upgrade: {
    id: string
    instanceId: string
    fromImage: string
    toImage: string
    status: string
  }
  jobId: string | null
}

export interface AdminBatchImageUpgradeResult {
  instanceId: string
  upgradeId: string | null
  jobId: string | null
  created: boolean
  errorCode: string | null
}

export type AdminKeyScope = "FULL" | "READ" | "SECURITY_INGEST"

/** An admin API key as the list shows it. The key itself is only ever in `AdminApiKeyCreated`. */
export interface AdminApiKey {
  id: string
  name: string
  /** Absent on an older backend, where every key is full. */
  scope?: AdminKeyScope
  /** First characters of the key, to recognise it. */
  prefix: string
  createdByEmail: string
  createdAt: string
  /** Null: no expiry. */
  expiresAt: string | null
  revokedAt: string | null
  lastUsedAt: string | null
}

export interface AdminApiKeyCreated {
  key: AdminApiKey
  /** Shown once; the backend keeps only a hash. */
  plaintext: string
}

export interface AdminOverview {
  counts: {
    customers: number
    /** Registered user rows (`User`); landing conversion uses registrations relative to landing visits. */
    registrations?: number
    instances: number
    subscriptions: number
    pendingPayments: number
    activeInstances: number
    failedInstances: number
    /** Tickets waiting for the team (status OPEN). */
    openTickets: number
    /** Waiting-list joins (all statuses) and ones that confirmed the email. */
    waitlistJoins?: number
    waitlistConfirmed?: number
    /** Instances that ever reached ACTIVE (`instance.active` event). */
    provisionedInstances?: number
    /** Distinct accounts with at least one instance that reached ACTIVE. */
    activatedUsers?: number
    /** Instances with at least one metadata-only session observed (`firstSessionAt` non-null). */
    instancesWithSessions?: number
    /** Instances whose latest metadata-only session timestamp fell within the last 7 days. */
    activeSessionInstances7d?: number
  }
  attribution?: { source: string; signups: number; activated: number; paid: number }[]
  window?: {
    since: string | null
    until: string | null
    registrations: number
    provisionedInstances: number
    activatedUsers: number
    instancesWithSessions: number
    paidCustomers: number
  }
  byStatus: Record<string, number>
  system: { billing: boolean; router: boolean; redis: boolean }
}

export interface AdminCustomer {
  tenantId: string
  name: string
  createdAt: string
  email: string | null
  userId: string | null
  instanceCount: number
}

export interface AdminTrialNotice {
  kind: string
  sentAt: string
}

/** One row of the admin notification history (new outbox rows plus legacy trial/billing notice claims). */
export interface AdminNotification {
  id: string
  source: "email" | "trial" | "billing"
  kind: string
  status: string
  recipient: string | null
  instanceId: string | null
  instanceName: string | null
  subscriptionId: string | null
  sentAt: string | null
  createdAt: string
  attempts?: number
  lastAttemptAt?: string | null
  lastError?: string | null
  messageId?: string | null
}

/** The detail route adds the account row and whether a router user exists — never the router key. */
export interface AdminCustomerDetail {
  tenantId: string
  name: string
  createdAt: string
  freeTrialUsedAt?: string | null
  email: string | null
  user: { id: string; email: string; createdAt: string } | null
  hasRouterUser: boolean
}

/** A customer's wallet (saldo, IDR) and its latest 50 entries, as the customer detail returns it. */
export interface AdminWallet {
  balanceIdr: number
  entries: { id: string; amountIdr: number; kind: string; balanceAfterIdr: number; note: string | null; createdAt: string }[]
}

/** Instance row as the customer detail returns it: plan and node are nested. */
export interface AdminCustomerInstance {
  id: string
  name: string
  status: string
  statusReason: string | null
  createdAt: string
  diskUsedBytes: string | number | null
  diskLevel: string
  trialEndsAt?: string | null
  trialDataUntil?: string | null
  trialNotices?: AdminTrialNotice[]
  plan: { slug: string; name: string }
  node: { name: string }
}

export interface AdminInstance {
  id: string
  name: string
  status: string
  statusReason: string | null
  createdAt: string
  updatedAt: string
  diskUsedBytes: string | number | null
  diskLevel: string
  recoveryAttempts: number
  trialEndsAt?: string | null
  trialDataUntil?: string | null
  trialNotices?: AdminTrialNotice[]
  tenantId: string
  email: string | null
  plan: string
  node: string
  image?: string
  imageInfo?: AdminImageInfo
}

export interface AdminInstanceDetail {
  id: string
  name: string
  status: string
  statusReason: string | null
  image: string
  imageInfo?: AdminImageInfo
  hostPort: number | null
  createdAt: string
  updatedAt: string
  lastHealthAt: string | null
  diskUsedBytes: string | number | null
  diskLevel: string
  consecutiveFailures: number
  recoveryAttempts: number
  nextRecoveryAt: string | null
  configRevision: number
  appliedRevision: number
  trialEndsAt?: string | null
  trialDataUntil?: string | null
  trialNotices?: AdminTrialNotice[]
  notifications?: AdminNotification[]
  tenantId: string
  email: string | null
  plan: { slug: string; name: string; cpuMillis: number; memoryMb: number; storageMb: number; pids: number }
  node: { name: string; region: string }
  /** Whether a provider is attached and which kind — never the key. */
  provider: { kind: string; baseUrl: string; model: string; status: string; lastTestedAt: string | null; lastErrorCode: string | null } | null
  telegram: { botUsername: string; status: string; verifiedAt: string | null; lastErrorCode: string | null } | null
}

export interface AdminEvent {
  id: string
  type: string
  message: string
  createdAt: string
}

export interface AdminPlan {
  id: string
  slug: string
  name: string
  active: boolean
  cpuMillis: number
  memoryMb: number
  pids: number
  storageMb: number
  monthlyPriceIdr: number | null
  includedCreditNano: string | null
  includedCreditUsd: number | null
  /** Stock of a priced plan; null: no limit. The free plan is limited by FREE_BETA_SLOTS instead. */
  stockLimit: number | null
  /** Instances, paid subscriptions waiting for theirs, and unexpired invoices on this plan. */
  stockUsed: number
  /** Null when the stock does not apply (no limit, or the free plan). */
  stockLeft: number | null
}

export interface AdminNode {
  id: string
  name: string
  region: string
  schedulable: boolean
  instanceCount: number
  online?: boolean
  host?: AdminHostUsage | null
}

/** Host snapshot written every 5 minutes by the hermes-usage timer on the VPS. Sizes in MB. */
export interface AdminHostUsage {
  ts: string
  cpus: number
  load1: number
  memTotalMb: number
  memUsedMb: number
  memAvailableMb: number
  diskTotalMb: number
  diskUsedMb: number
  volumesTotalMb: number
  volumesUsedMb: number
  tenants: number
  tenantMemMb: number
}

export interface AdminSubscription {
  id: string
  status: string
  instanceId: string | null
  intendedName: string
  currentPeriodEnd: string | null
  graceEndsAt: string | null
  suspendedAt: string | null
  retentionEndsAt: string | null
  autoRenew?: boolean
  cancelAtPeriodEnd: boolean
  restartPending: boolean
  createdAt: string
  plan: { slug: string; monthlyPriceIdr: number | null }
  tenantId: string
  email: string | null
}

export interface AdminPayment {
  id: string
  merchantOrderId: string
  amountIdr: number
  purpose: string
  status: string
  reference: string | null
  resultCode: string | null
  paidAt: string | null
  expiresAt: string
  createdAt: string
  subscriptionId: string
  subscriptionStatus: string
  tenantId: string
  email: string | null
}

export interface AdminAuditEntry {
  id: string
  actorEmail: string
  action: string
  targetType: string | null
  targetId: string | null
  reason: string | null
  detail: unknown
  createdAt: string
}

export interface AdminPage<T> {
  items: T[]
  nextCursor: string | null
}

/** A page of one of the paged collections, normalized to the same shape. */
export type AdminPageKey = "customers" | "instances" | "subscriptions" | "payments"

export interface AdminWaitlistEntry {
  id: string
  name: string
  email: string
  useCase: string
  /** UNCONFIRMED: joined, email not confirmed yet; not in the queue and deleted after 24 hours. */
  status: "UNCONFIRMED" | "WAITING" | "INVITED" | "REGISTERED"
  createdAt: string
  confirmedAt: string | null
  invitedAt: string | null
  inviteExpiresAt: string | null
  inviteFailures: number
  registeredAt: string | null
  /** INVITED and the claim window has passed without a registration. */
  lapsed: boolean
}

export interface AdminBetaInvite {
  id: string
  email: string
  note: string | null
  /** Admin who added it; null for a row made by hand. */
  addedBy: string | null
  createdAt: string
  /** Null: never expires. Defaults to 14 days from creation. */
  expiresAt: string | null
  /** Set once revoked; the row stays for the history. */
  revokedAt: string | null
  /** True when unrevoked and past `expiresAt`. */
  expired?: boolean
}

export interface AdminBetaInvites {
  /** Newest first, revoked ones included. */
  invites: AdminBetaInvite[]
  counts?: { active: number; expired: number; revoked: number }
  /** Set in `BETA_ALLOWED_EMAILS` on the host; read only here. */
  fromEnv: string[]
  freeBetaSlots: number
}

export interface AdminWaitlist {
  counts: { unconfirmed: number; waiting: number; invited: number; lapsed: number; registered: number }
  freeBetaSlots: number
  /** Live scheduler free-plan headroom before the public quote subtracts the waiting queue; null when unavailable. */
  freeHeadroom?: number | null
  /** Oldest first: the order in which free slots are offered. */
  entries: AdminWaitlistEntry[]
}

export interface AdminWaitlistInvite {
  entry: AdminWaitlistEntry
  emailSent: boolean
}

export type SecuritySeverity = "critical" | "high" | "medium" | "low"
/** `SCAN`: reported by a check that ran. `AUDIT`: imported from a written audit. */
export type SecuritySource = "SCAN" | "AUDIT"
export type SecurityFindingState = "open" | "accepted" | "resolved"
type SeverityCounts = Record<SecuritySeverity, number>

export interface SecurityCheck {
  id: string
  title: string
  status: "pass" | "fail" | "exception" | "not_run" | "not_configured"
  complete: boolean
  summary: string
  findings: number
}

export interface SecurityOverview {
  products: { product: string; observedAt: string; passed: boolean; complete: boolean }[]
  live: SeverityCounts
  historical: SeverityCounts
  accepted: number
  resolved: number
  lastCompleteScan: { product: string; observedAt: string } | null
  lastAudit: { product: string; observedAt: string } | null
  /** `none`: no check covers this category yet. */
  categories: { category: string; state: "pass" | "fail" | "incomplete" | "none"; checks: (SecurityCheck & { product: string; observedAt: string })[] }[]
  gaps: { product: string; id: string; title: string; status: SecurityCheck["status"]; summary: string }[]
}

export interface SecurityFinding {
  id: string
  source: SecuritySource
  product: string
  externalId: string
  control: string
  title: string
  severity: SecuritySeverity
  confidence: string | null
  location: string | null
  evidence: string
  remediation: string | null
  firstSeenAt: string
  lastSeenAt: string
  resolvedAt: string | null
  regressedAt: string | null
  acceptedUntil: string | null
  acceptedReason: string | null
  acceptedBy: string | null
}

export interface SecurityScan {
  id: string
  source: SecuritySource
  product: string
  observedAt: string
  durationMs: number | null
  passed: boolean
  complete: boolean
  controls: SecurityCheck[]
  newIds: string[]
  regressedIds: string[]
  resolvedIds: string[]
}
