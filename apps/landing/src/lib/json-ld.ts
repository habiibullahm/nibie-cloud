import { formatIdr, formatUsd, visiblePlans, type Plan } from "./plans"
import { SITE } from "./site"

export type FaqItem = {
  q: string
  a: string
}

function offerFromPlan(plan: Plan, url: string, inLanguage: "id" | "en") {
  const specs = `${plan.cpu} CPU, ${plan.ramGb} GB RAM, ${plan.storageGb} GB`
  const credit =
    inLanguage === "en"
      ? plan.creditUsd > 0
        ? `, includes $${plan.creditUsd} AI credit`
        : ", AI usage billed separately"
      : plan.creditUsd > 0
        ? `, termasuk kredit AI $${formatUsd(plan.creditUsd)} setiap bulan`
        : ", pemakaian AI ditagih terpisah"
  const promo =
    plan.firstMonthPriceIdr !== undefined
      ? inLanguage === "en"
        ? `; first month ${formatIdr(plan.firstMonthPriceIdr)}`
        : `; bulan pertama ${formatIdr(plan.firstMonthPriceIdr)}`
      : ""
  return {
    "@type": "Offer",
    name: plan.name,
    description: `${specs}${credit}${promo}`,
    price: String(plan.priceIdr),
    priceCurrency: "IDR",
    availability: "https://schema.org/InStock",
    url,
  }
}

export function softwareApplicationJsonLd(options: {
  url: string
  description: string
  inLanguage: "id" | "en"
  plans?: readonly Plan[]
}) {
  const plans = options.plans ?? visiblePlans()
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: SITE.name,
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Web, iOS, Android",
    inLanguage: options.inLanguage,
    url: options.url,
    description: options.description,
    provider: {
      "@type": "Organization",
      name: SITE.operator,
      url: "https://nibie.app",
    },
    offers: plans.map((plan) => offerFromPlan(plan, options.url, options.inLanguage)),
  }
}

export function faqPageJsonLd(items: readonly FaqItem[], options: { inLanguage: "id" | "en" }) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    inLanguage: options.inLanguage,
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  }
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replaceAll("<", "\\u003c")
}
