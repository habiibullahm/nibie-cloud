import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { HermesDocsCta } from "@/components/app/hermes-docs-cta"
import { FixedLang } from "@/lib/i18n"

describe("HermesDocsCta", () => {
  it("renders the title and links to the quickstart docs", () => {
    const html = renderToStaticMarkup(
      createElement(
        FixedLang,
        { value: "en" },
        createElement(HermesDocsCta)
      )
    )
    expect(html).toContain("New to Hermes?")
    expect(html).toContain('href="/docs/quickstart"')
    expect(html).toContain("Read the setup guide")
  })
})