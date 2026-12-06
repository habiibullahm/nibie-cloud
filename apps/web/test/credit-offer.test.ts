import { describe, expect, it } from "vitest"
import type { AiAccount, Wallet } from "@/lib/api"
import { creditOffer } from "@/lib/credit-offer"

const WALLET = { balanceIdr: 0 } as Wallet
const AI = {
  rate: { idrPerUsd: 18_600, source: "router" },
  hasAccount: true,
  balanceUsd: 0,
  buy: { minIdr: 10_000, maxIdr: 2_000_000 },
} as AiAccount

describe("creditOffer", () => {
  it("offers AI credit from the server minimum when the AI balance card can sell it", () => {
    expect(creditOffer(WALLET, AI)).toEqual({ minIdr: 10_000 })
  })

  it("offers nothing without the wallet", () => {
    expect(creditOffer(null, AI)).toBeNull()
    expect(creditOffer(undefined, AI)).toBeNull()
  })

  it("offers nothing when NibieRouter is not set up or buying is off", () => {
    expect(creditOffer(WALLET, null)).toBeNull()
    expect(creditOffer(WALLET, { ...AI, buy: null })).toBeNull()
  })

  it("offers nothing without a router account, where the card has no buy button", () => {
    expect(creditOffer(WALLET, { ...AI, hasAccount: false })).toBeNull()
  })

  it("offers nothing without a known rate, where the card has no buy button", () => {
    expect(creditOffer(WALLET, { ...AI, rate: { idrPerUsd: null, source: null } })).toBeNull()
  })

  it("offers nothing once the customer has AI balance: paid models are already unlocked", () => {
    expect(creditOffer(WALLET, { ...AI, balanceUsd: 0.5 })).toBeNull()
  })
})
