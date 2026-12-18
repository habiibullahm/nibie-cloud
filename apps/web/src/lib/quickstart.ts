import { trialEnded } from "./trial"
import type { MobileAccess } from "./api/client"
import type { Instance, ProviderConfig, TelegramConfig } from "./api/types"

/** The instance the Quickstart checklist follows: the first running one, else the first that is not being deleted. */
export function quickstartInstance(instances: Instance[]): Instance | null {
  const live = instances.filter((i) => i.status !== "DELETED" && i.status !== "DELETING")
  return live.find((i) => i.status === "ACTIVE" || i.status === "DEGRADED") ?? live[0] ?? null
}

export interface QuickstartDone {
  deploy: boolean
  provider: boolean
  /** Web & Mobile ready, or a legacy verified Telegram bot keeps existing customers complete. */
  channel: boolean
  telegram: boolean
}

/** Which onboarding steps are done. Web & Mobile is the primary channel; Telegram stays optional and backward compatible. */
export function quickstartDone(
  instance: Instance | null,
  provider: ProviderConfig | undefined,
  telegram: TelegramConfig | undefined,
  mobileAccess?: MobileAccess | undefined
): QuickstartDone {
  const telegramDone = instance !== null && telegram?.configured === true && telegram.verified
  const running = instance?.status === "ACTIVE" && !trialEnded(instance)
  const configured = running && provider?.configured === true && !provider.restartRequired && provider.status !== "error"
  const webMobileDone = configured && mobileAccess?.status === "READY" && !!mobileAccess.url &&
    mobileAccess.instanceRunning && !mobileAccess.unavailableReason
  return {
    deploy: running,
    provider: configured,
    channel: webMobileDone || (configured && telegramDone),
    telegram: telegramDone,
  }
}
