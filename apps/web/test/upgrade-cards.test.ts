import { describe, expect, it } from "vitest"
import { firstChargeIdr, firstMonthText } from "../src/lib/billing"
import { translate, type T } from "../src/lib/i18n"
import type { Plan } from "../src/lib/api/types"

const plan = (over: Partial<Plan> = {}): Plan => ({
  id: "p-host",
  slug: "hosting",
  name: "Hosting",
  cpuMillis: 1000,
  memoryMb: 1024,
  storageMb: 10240,
  pids: 128,
  backupRetentionDays: null,
  customDomain: null,
  monthlyPriceIdr: 25_000,
  firstMonthPriceIdr: 10_000,
  includedCreditUsd: null,
  available: true,
  ...over,
})
const en: T = (key, vars) => translate("en", key, vars)
const id: T = (key, vars) => translate("id", key, vars)
const plain = (s: string | null) => s?.replace(/\s/g, " ")

describe("first month price on plan cards", () => {
  it("charges the first month price when the plan carries one", () => {
    expect(firstChargeIdr(plan())).toBe(10_000)
  })

  it("charges the monthly price without a promo, or when the promo is not lower", () => {
    expect(firstChargeIdr(plan({ firstMonthPriceIdr: null }))).toBe(25_000)
    expect(firstChargeIdr(plan({ firstMonthPriceIdr: 25_000 }))).toBe(25_000)
    expect(firstChargeIdr(plan({ monthlyPriceIdr: null, firstMonthPriceIdr: 10_000 }))).toBeNull()
  })

  it("states both amounts from data, in English and Indonesian", () => {
    expect(plain(firstMonthText(plan(), en, "en"))).toBe("First month Rp 10.000, then Rp 25.000 per month")
    expect(plain(firstMonthText(plan(), id, "id"))).toBe("Bulan pertama Rp 10.000, lalu Rp 25.000 per bulan")
    expect(plain(firstMonthText(plan({ firstMonthPriceIdr: 5_000, monthlyPriceIdr: 49_000 }), id, "id"))).toBe("Bulan pertama Rp 5.000, lalu Rp 49.000 per bulan")
  })

  it("shows no promo line when there is none", () => {
    expect(firstMonthText(plan({ firstMonthPriceIdr: null }), en, "en")).toBeNull()
    expect(firstMonthText(plan({ monthlyPriceIdr: null }), en, "en")).toBeNull()
  })

  it("translates the BYOK audience hint in Indonesian", () => {
    expect(en("Best when you use your own AI provider key.")).toBe("Best when you use your own AI provider key.")
    expect(id("Best when you use your own AI provider key.")).toBe("Cocok bila memakai API key provider sendiri.")
  })
})
