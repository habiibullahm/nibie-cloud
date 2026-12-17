import { describe, expect, it } from "vitest"
import { formatPriceIdr, formatUsdAmount } from "@/lib/format"
import {
  formatBytesId,
  formatDateTimeId,
  formatUsd,
  instanceStatusId,
  paymentPurposeId,
  paymentStatusId,
  subscriptionStatusId,
} from "@/lib/admin-format"

describe("customer price", () => {
  it("shows a plan without a price as free", () => {
    expect(formatPriceIdr(null)).toBe("Free")
    expect(formatPriceIdr(null, "id")).toBe("Gratis")
  })
})

describe("USD amounts", () => {
  it("uses a decimal comma in Indonesian and a point in English", () => {
    expect(formatUsdAmount(1.5, "id")).toBe("1,5")
    expect(formatUsdAmount(1.5, "en")).toBe("1.5")
  })

  it("drops trailing zeros and keeps at most 2 decimals", () => {
    expect(formatUsdAmount(2, "id")).toBe("2")
    expect(formatUsdAmount(2, "en")).toBe("2")
    expect(formatUsdAmount(1.256, "en")).toBe("1.26")
  })

  it("shows a fractional admin plan credit without trailing zeros", () => {
    expect(formatUsd(1.5)).toBe("US$1,5")
    expect(formatUsd(2)).toBe("US$2")
  })
})

describe("admin empty values", () => {
  it("never uses an em dash", () => {
    for (const v of [formatDateTimeId(null), formatBytesId(null), formatBytesId("x"), formatUsd(null)]) {
      expect(v).not.toContain("—")
    }
  })
})

describe("admin enum labels", () => {
  it("translates known backend values to Indonesian", () => {
    expect(instanceStatusId("ACTIVE")).toBe("Aktif")
    expect(subscriptionStatusId("GRACE")).toBe("Masa tenggang")
    expect(paymentStatusId("PAID")).toBe("Dibayar")
    expect(paymentPurposeId("RENEWAL")).toBe("Perpanjangan")
    expect(paymentPurposeId("PLAN_CHANGE")).toBe("Ganti paket")
  })

  it("shows an unknown value raw instead of hiding it", () => {
    expect(subscriptionStatusId("SOMETHING_NEW")).toBe("SOMETHING_NEW")
  })
})
