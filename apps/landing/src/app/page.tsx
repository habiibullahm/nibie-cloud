import "./scenes.css"
import { ScrollScenes } from "@/components/site/scroll-scenes"
import { ClosingCta } from "@/components/site/closing-cta"
import { Faq, getFaqItems } from "@/components/site/faq"
import { Features } from "@/components/site/features"
import { Hero } from "@/components/site/hero"
import { HowItWorks } from "@/components/site/how-it-works"
import { JsonLd } from "@/components/site/json-ld"
import { Pricing } from "@/components/site/pricing"
import { SectionMotion } from "@/components/site/section-motion"
import { WaitlistSection } from "@/components/site/waitlist-form"
import { faqPageJsonLd, softwareApplicationJsonLd } from "@/lib/json-ld"
import { DEFAULT_DESCRIPTION } from "@/lib/metadata"
import { SITE } from "@/lib/site"

export const metadata = { alternates: { canonical: "/", languages: { id: "/", en: "/en" } } }

export default function HomePage() {
  const faqItems = getFaqItems()
  return (
    <>
      <JsonLd data={softwareApplicationJsonLd({ url: SITE.url, description: DEFAULT_DESCRIPTION, inLanguage: "id" })} />
      <JsonLd data={faqPageJsonLd(faqItems, { inLanguage: "id" })} />
      <SectionMotion />
      <ScrollScenes />
      <Hero />
      <Features />
      <HowItWorks />
      <Pricing />
      <Faq />
      <WaitlistSection />
      <ClosingCta />
    </>
  )
}
