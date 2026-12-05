import { describe, expect, it } from "vitest"
import { creditValueIdr, hostingShareIdr } from "@/lib/credit-value"

describe("creditValueIdr", () => {
  it("multiplies the credit by the rate, rounded to whole rupiah", () => {
    expect(creditValueIdr(2, 18_600)).toBe(37_200)
    expect(creditValueIdr(1.5, 18_601)).toBe(27_902)
  })

  it("is null without a rate, a credit or a positive credit", () => {
    expect(creditValueIdr(2, null)).toBeNull()
    expect(creditValueIdr(null, 18_600)).toBeNull()
    expect(creditValueIdr(0, 18_600)).toBeNull()
  })
})

describe("hostingShareIdr", () => {
  it("is the price minus the credit value", () => {
    expect(hostingShareIdr(50_000, 37_200)).toBe(12_800)
  })

  it("is null when the credit is worth at least the price or either side is unknown", () => {
    expect(hostingShareIdr(25_000, 37_200)).toBeNull()
    expect(hostingShareIdr(37_200, 37_200)).toBeNull()
    expect(hostingShareIdr(50_000, null)).toBeNull()
    expect(hostingShareIdr(null, 37_200)).toBeNull()
  })
})
