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
  /** Hermes can be reached: a verified Telegram bot, or Web & Mobile ready. */
  channel: boolean
  telegram: boolean
}

/** What the customer does next to chat on Telegram. A saved bot answers only after the restart that applies it. */
export function telegramStep(telegram: TelegramConfig): "connect" | "restart" | "open" {
  if (!telegram.configured || !telegram.botUsername) return "connect"
  return telegram.restartRequired ? "restart" : "open"
}

export function webAccessReady(access?: MobileAccess): boolean {
  return access?.status === "READY" && !!access.url && access.instanceRunning && !access.unavailableReason
}

/** Access and applied configuration do not prove the model answered. */
export function quickstartDone(
  instance: Instance | null,
  provider: ProviderConfig | undefined,
  telegram: TelegramConfig | undefined,
  mobileAccess?: MobileAccess | undefined
): QuickstartDone {
  const telegramDone = instance !== null && telegram?.verified === true && telegramStep(telegram) === "open"
  const running = instance?.status === "ACTIVE" && !trialEnded(instance)
  const configured = running && provider?.configured === true && !provider.restartRequired && provider.status !== "error"
  const webMobileDone = configured && webAccessReady(mobileAccess)
  return {
    deploy: running,
    provider: configured,
    channel: webMobileDone || (configured && telegramDone),
    telegram: telegramDone,
  }
}
