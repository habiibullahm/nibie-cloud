import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import sitemap from "@/app/sitemap"
import { getFaqItems } from "@/components/site/faq"
import { HeroPreview } from "@/components/site/hero-preview"
import { HowItWorks } from "@/components/site/how-it-works"
import { SiteSearch } from "@/components/site/site-search"
import { faqPageJsonLd, serializeJsonLd, softwareApplicationJsonLd } from "@/lib/json-ld"
import { visiblePlans } from "@/lib/plans"
import { SITE } from "@/lib/site"

describe("SEO recovery phase 3", () => {
  it("generates dynamic docs URLs in sitemap without meta.json or route groups", () => {
    const entries = sitemap()
    const urls = entries.map((e) => e.url)
    expect(urls).toContain(SITE.url)
    expect(urls).toContain(`${SITE.url}/docs`)
    expect(urls).toContain(`${SITE.url}/docs/quickstart`)
    expect(urls).toContain(`${SITE.url}/docs/api-reference`)
    expect(urls).toContain(`${SITE.url}/docs/changelog`)
    expect(urls.some((u) => u.includes("(panduan)"))).toBe(false)
    expect(urls.some((u) => u.includes("meta.json"))).toBe(false)
    expect(urls.some((u) => u.endsWith("/index"))).toBe(false)
    expect(new Set(urls).size).toBe(urls.length)
  })

  it("builds valid SoftwareApplication and FAQPage JSON-LD matching visible plans and FAQ copy", () => {
    const plans = visiblePlans()
    const app = softwareApplicationJsonLd({
      url: SITE.url,
      description: "Test description",
      inLanguage: "id",
      plans,
    })
    const parsedApp = JSON.parse(serializeJsonLd(app))
    expect(parsedApp["@type"]).toBe("SoftwareApplication")
    expect(parsedApp.offers).toHaveLength(plans.length)
    for (const [i, offer] of parsedApp.offers.entries()) {
      const plan = plans[i]!
      expect(offer.priceCurrency).toBe("IDR")
      expect(offer.price).toBe(String(plan.priceIdr))
      expect(offer.name).toBe(plan.name)
    }

    const items = getFaqItems()
    const faq = faqPageJsonLd(items, { inLanguage: "id" })
    const parsedFaq = JSON.parse(serializeJsonLd(faq))
    expect(parsedFaq["@type"]).toBe("FAQPage")
    expect(parsedFaq.mainEntity).toHaveLength(items.length)
    expect(parsedFaq.mainEntity[0].name).toBe(items[0]!.q)
    expect(parsedFaq.mainEntity[0].acceptedAnswer.text).toBe(items[0]!.a)
  })

  it("links NibieRouter to the models catalog in HowItWorks", () => {
    const idHtml = renderToStaticMarkup(createElement(HowItWorks))
    const enHtml = renderToStaticMarkup(HowItWorks({ en: true }))
    expect(idHtml).toContain('href="https://router.nibie.app/models"')
    expect(enHtml).toContain('href="https://router.nibie.app/models"')
  })

  it("renders nav group labels as non-heading elements in SiteSearch and HeroPreview", () => {
    const searchHtml = renderToStaticMarkup(
      createElement(SiteSearch, {
        links: [{ label: "Harga", href: "/harga" }],
        pages: "Halaman",
        products: "Produk",
        empty: "Tidak ada hasil",
      }),
    )
    expect(searchHtml).not.toMatch(/<h[1-6]\b/)
    expect(searchHtml).toContain(">Halaman<")
    expect(searchHtml).toContain(">Produk<")

    const previewHtml = renderToStaticMarkup(createElement(HeroPreview))
    expect(previewHtml).not.toMatch(/<h2\b/)
    expect(previewHtml).toContain('<p class="type-h1">Agen saya</p>')
  })
})
