import type { AiAccount, Wallet } from "@/lib/api"

/**
 * The "buy AI credit" first purchase offered on a free instance, or null. It is offered only when the AI balance card on
 * `/billing` can actually sell credit (wallet on, buying on, a router account and a known rate: the same rule as its buy
 * button) and the customer has no AI balance yet (with a balance, paid models are already unlocked).
 */
export function creditOffer(wallet: Wallet | null | undefined, ai: AiAccount | null | undefined): { minIdr: number } | null {
  if (!wallet || !ai || !ai.buy || !ai.hasAccount || !ai.rate.idrPerUsd) return null
  if (ai.balanceUsd > 0) return null
  return { minIdr: ai.buy.minIdr }
}
