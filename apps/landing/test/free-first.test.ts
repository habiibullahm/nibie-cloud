import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it } from "vitest"
import { Pricing } from "@/components/site/pricing"
import { creditAmountsText, visiblePlans } from "@/lib/plans"
import { hideProPlans } from "@/lib/site"

const previous = process.env.NEXT_PUBLIC_HIDE_PRO_PLANS

afterEach(() => {
  if (previous === undefined) delete process.env.NEXT_PUBLIC_HIDE_PRO_PLANS
  else process.env.NEXT_PUBLIC_HIDE_PRO_PLANS = previous
})

describe("free-first pricing switch", () => {
  it("is on only for the exact value true", () => {
    expect(hideProPlans("true")).toBe(true)
    expect(hideProPlans(" TRUE ")).toBe(true)
    for (const v of ["", "false", "1", "yes"]) expect(hideProPlans(v)).toBe(false)
  })

  it("is off by default when the build variable is unset", () => {
    delete process.env.NEXT_PUBLIC_HIDE_PRO_PLANS
    expect(hideProPlans()).toBe(false)
  })

  it("hides both Pro plans while keeping Hosting, Hosting + Kredit AI and the Free-first intro", () => {
    expect(visiblePlans(false).map((p) => p.id)).toEqual(["hosting", "hosting-kredit", "pro", "pro-kredit"])
    expect(visiblePlans(true).map((p) => p.id)).toEqual(["hosting", "hosting-kredit"])
    expect(visiblePlans(true).map((p) => p.name)).not.toEqual(expect.arrayContaining(["Pro", "Pro + Kredit AI"]))
    expect(creditAmountsText(visiblePlans(true))).toBe("$1,5")
    expect(creditAmountsText(visiblePlans(false))).toBe("$1,5 atau $2")
  })

  it("renders Starter Free first and omits Pro from the pricing page when the flag is on", () => {
    process.env.NEXT_PUBLIC_HIDE_PRO_PLANS = "true"
    const html = renderToStaticMarkup(createElement(Pricing, { headingLevel: "page" }))
    expect(html).toContain("Starter Free")
    expect(html).toContain("Mulai gratis")
    expect(html).toContain("Hosting + Kredit AI")
    expect(html).toContain("Ketersediaan paket mengikuti kapasitas server")
    expect(html).not.toMatch(/>Pro</)
    expect(html).not.toContain("Pro + Kredit AI")
    expect(html.indexOf("Starter Free")).toBeLessThan(html.indexOf("Paket berbayar"))
  })

  it("restores the Pro cards when the flag is off (rollback)", () => {
    process.env.NEXT_PUBLIC_HIDE_PRO_PLANS = "false"
    const html = renderToStaticMarkup(createElement(Pricing, { headingLevel: "page" }))
    expect(html).toContain("Pro")
    expect(html).toContain("Pro + Kredit AI")
  })
})
