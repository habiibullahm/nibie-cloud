import type { TicketsApi } from "./tickets"
import type {
  AccessInfo,
  Account,
  Backup,
  BackupMetadata,
  BillingSubscription,
  ByokModel,
  ChangePlanResult,
  CheckoutResult,
  CreateInstanceInput,
  FileEntry,
  Instance,
  InstanceEvent,
  InstanceMeta,
  InstanceStatusView,
  Invoice,
  LogLevel,
  LogLine,
  Plan,
  ProviderConfig,
  ProviderKind,
  Region,
  RouterModels,
  TelegramConfig,
  Usage,
  Wallet,
  WalletTopup,
  AiAccount,
  AiAlert,
  AiPurchase,
  AiKeys,
  AiModels,
  CreatedAiKey,
} from "./types"

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = "ApiError"
  }
}

/** Endpoints that exist on the backend today (src/http/server.ts). */
export interface InstancesApi {
  list(): Promise<Instance[]>
  get(id: string): Promise<Instance>
  status(id: string): Promise<InstanceStatusView>
  events(id: string): Promise<InstanceEvent[]>
  backupMetadata(id: string): Promise<BackupMetadata | null>
  create(input: CreateInstanceInput, idempotencyKey: string): Promise<Instance>
  start(id: string): Promise<Instance>
  stop(id: string): Promise<Instance>
  restart(id: string): Promise<Instance>
  remove(id: string): Promise<Instance>
}

/** SumoPod billing (backend milestone D). Real in customer mode, in-memory sample data in mock mode. */
export interface BillingApi {
  /** Every subscription of the tenant, including purchases that are still waiting for payment. */
  list(): Promise<BillingSubscription[]>
  /** Starts a purchase; the instance is created by the backend only after the first verified payment. */
  checkout(input: CreateInstanceInput, idempotencyKey: string): Promise<CheckoutResult>
  /** Moves a free instance to a paid plan (data kept); the plan changes once the payment is verified. */
  upgrade(input: { instanceId: string; planId: string }, idempotencyKey: string): Promise<CheckoutResult>
  /** Switches an active paid subscription to another paid plan; `payment` is null when immediate. */
  changePlan(input: { subscriptionId: string; planId: string }, idempotencyKey: string): Promise<ChangePlanResult>
  /** A new (or still open) renewal invoice for an existing subscription. */
  renew(subscriptionId: string): Promise<CheckoutResult>
  /** Stops auto-renewal only; the paid period keeps running. */
  cancel(subscriptionId: string): Promise<BillingSubscription>
  /** The Nibie Cloud wallet, or null when the backend has it switched off (WALLET_ENABLED). */
  wallet(): Promise<Wallet | null>
  /** Starts a QRIS top-up; the caller sends the customer to `paymentUrl`. */
  topup(amountIdr: number, idempotencyKey: string): Promise<WalletTopup>
  /** Pays an open hosting invoice from the wallet balance instead of QRIS; `captchaToken` is a solved Turnstile, when configured. */
  payWithWallet(paymentId: string, captchaToken?: string): Promise<CheckoutResult>
  /** Turns renewal from the wallet on or off for one subscription. */
  setAutoRenew(subscriptionId: string, enabled: boolean): Promise<BillingSubscription>
  /** The NibieRouter (AI) balance and usage, or null when the backend has no NibieRouter configured. */
  ai(): Promise<AiAccount | null>
  setAiAlert(alert: AiAlert): Promise<AiAlert>
  /** Buys AI credit with `amountIdr` from the wallet; `captchaToken` is a solved Turnstile, when configured. */
  buyAiCredit(amountIdr: number, idempotencyKey: string, captchaToken?: string): Promise<AiPurchase>
  /** The customer's own NibieRouter keys, or null when the backend has no NibieRouter configured. */
  aiKeys(): Promise<AiKeys | null>
  createAiKey(name: string): Promise<CreatedAiKey>
  revokeAiKey(id: string): Promise<void>
  /** The NibieRouter models this account may use, or null when the backend has no NibieRouter configured. */
  aiModels(planId?: string): Promise<AiModels | null>
  /** Invoices of paid hosting and top-ups, newest first. */
  invoices(): Promise<Invoice[]>
  invoice(id: string): Promise<Invoice>
}

/** PRD §15 endpoints with no backend yet. Always served by the mock. */
export interface PreviewApi {
  me(): Promise<Account>
  plans(instanceId?: string): Promise<Plan[]>
  regions(): Promise<Region[]>
  meta(instanceId: string): Promise<InstanceMeta | null>
  access(instanceId: string): Promise<AccessInfo>
  usage(instanceId: string, range: "1h" | "24h" | "7d"): Promise<Usage>
  logs(instanceId: string, filter: { level?: LogLevel | "all"; query?: string }): Promise<LogLine[]>
  provider(instanceId: string): Promise<ProviderConfig>
  saveProvider(
    instanceId: string,
    input: { kind: ProviderKind; providerName?: string; baseUrl?: string; model?: string; apiKey?: string }
  ): Promise<ProviderConfig>
  testProvider(instanceId: string): Promise<ProviderConfig>
  /** Lists models from a BYOK provider (`GET {baseUrl}/models`), using supplied credentials or the saved BYOK config. */
  byokModels(instanceId: string, input?: { baseUrl: string; apiKey: string }): Promise<ByokModel[]>
  /** NibieRouter models this instance may use (free models only on a free plan with no AI balance). */
  routerModels(instanceId: string): Promise<RouterModels>
  /** Changes the NibieRouter model; the key stays. Applies after a restart (`restartRequired`). */
  setRouterModel(instanceId: string, model: string): Promise<ProviderConfig>
  telegram(instanceId: string): Promise<TelegramConfig>
  saveTelegram(instanceId: string, input: { token: string; allowlist: string[] }): Promise<TelegramConfig>
  verifyTelegram(instanceId: string): Promise<TelegramConfig>
  removeTelegram(instanceId: string): Promise<TelegramConfig>
  files(instanceId: string, path: string): Promise<FileEntry[]>
  fileContent(instanceId: string, path: string): Promise<string>
  backups(instanceId: string): Promise<Backup[]>
  createBackup(instanceId: string): Promise<Backup>
}

/**
 * mock: in-browser sample data. live: operator API through the dev bridge (local development only).
 * customer: the customer API with the signed-in user's Supabase token.
 */
export type ApiMode = "mock" | "live" | "customer"

export interface MobileAccess {
  status: "DISABLED" | "AUTH_REQUIRED" | "PROVISIONING" | "READY" | "ERROR"
  url: string | null
  callbackUrl: string | null
  oauthClientId?: string | null
  statusReason: string | null
  readyAt?: string | null
  unavailableReason: "node_unsupported" | "image_unsupported" | null
  instanceRunning: boolean
}

export type MobileAction = "GET" | "POST" | "PUT" | "DELETE"

export interface MobileVerification {
  ticket: string
  verifyUrl: string
  expiresAt: string
}

/** The customer's own place on the Starter Free waiting list. */
export type WaitlistStatus = "none" | "waiting" | "invited"

export interface HermesApi {
  mobileAccess?: (id: string, method: MobileAction, clientId?: string) => Promise<MobileAccess>
  mobileAccessVerify?: (id: string) => Promise<MobileVerification>
  mobileAccessConfirm?: (id: string) => Promise<MobileAccess>
  /** One-click Starter Free waiting list; absent where the API has none (the dev bridge). */
  waitlist?: { status(): Promise<WaitlistStatus>; join(): Promise<WaitlistStatus> }
  /** Write-once first-party UTM attribution (POST /me); present in customer mode only. */
  recordAttribution?: (attr: { utmSource?: string; utmMedium?: string; utmCampaign?: string }) => Promise<void>
  mode: ApiMode
  instances: InstancesApi
  billing: BillingApi
  /** Support tickets: real in customer mode, in memory in mock mode. */
  tickets: TicketsApi
  preview: PreviewApi
}
