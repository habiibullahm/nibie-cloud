import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { RouterModelList } from "@/components/app/router-model-list"
import { MOCK_ROUTER_MODELS } from "@/lib/api/mock"
import type { RouterModel } from "@/lib/api/types"
import { FixedLang } from "@/lib/i18n"

const FREE = MOCK_ROUTER_MODELS.filter((m) => m.free)
const PAID = MOCK_ROUTER_MODELS.filter((m) => !m.free)

const render = (locked: RouterModel[] | undefined, lang: "en" | "id" = "en") =>
  renderToStaticMarkup(
    createElement(
      FixedLang,
      { value: lang },
      createElement(RouterModelList, { models: FREE, locked, value: FREE[0]!.id, onChange: () => {}, idPrefix: "t" })
    )
  )

const paidModel = (n: number): RouterModel => ({
  id: `locked-${n}`,
  name: `Locked ${n}`,
  contextLength: 1000,
  promptUsdPerM: n,
  completionUsdPerM: n,
  free: false,
})

describe("RouterModelList locked models", () => {
  it("renders locked models without a radio", () => {
    const html = render(PAID)
    expect(html).toContain("Sample Pro")
    expect(html).toContain("Locked")
    expect(html).not.toContain('value="sample-pro"')
    expect(html).not.toContain('id="t-sample-pro"')
  })

  it("shows the 5 cheapest locked models and a count of the rest", () => {
    const eight = [8, 3, 6, 1, 7, 2, 5, 4].map(paidModel)
    const html = render(eight)
    for (const n of [1, 2, 3, 4, 5]) expect(html).toContain(`Locked ${n}<`)
    for (const n of [6, 7, 8]) expect(html).not.toContain(`Locked ${n}<`)
    expect(html).toContain("and 3 more paid models")
  })

  it("renders exactly as before without locked", () => {
    expect(render(undefined)).toBe(render([]))
    expect(render(undefined)).not.toContain("Locked")
  })

  it("does not say no model matches while locked models are listed", () => {
    const html = renderToStaticMarkup(
      createElement(FixedLang, { value: "en" }, createElement(RouterModelList, { models: [], locked: PAID, value: "", onChange: () => {}, idPrefix: "t" }))
    )
    expect(html).not.toContain("No model matches")
    expect(html).toContain("Sample Pro")
    const none = renderToStaticMarkup(
      createElement(FixedLang, { value: "en" }, createElement(RouterModelList, { models: [], value: "", onChange: () => {}, idPrefix: "t" }))
    )
    expect(none).toContain("No model matches")
  })

  it("renders Indonesian labels", () => {
    const html = render(PAID, "id")
    expect(html).toContain("Terkunci")
    expect(html).toContain("Model berbayar terkunci")
    const none = renderToStaticMarkup(
      createElement(FixedLang, { value: "id" }, createElement(RouterModelList, { models: [], value: "", onChange: () => {}, idPrefix: "t" }))
    )
    expect(none).toContain("Tidak ada model yang cocok")
  })
})
