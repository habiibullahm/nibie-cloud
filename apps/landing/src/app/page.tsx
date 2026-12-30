import "./scenes.css"
import { ScrollScenes } from "@/components/site/scroll-scenes"
import { ClosingCta } from "@/components/site/closing-cta"
import { Faq } from "@/components/site/faq"
import { Features } from "@/components/site/features"
import { Hero } from "@/components/site/hero"
import { HowItWorks } from "@/components/site/how-it-works"
import { Pricing } from "@/components/site/pricing"
import { SectionMotion } from "@/components/site/section-motion"
import { WaitlistSection } from "@/components/site/waitlist-form"

export const metadata = { alternates: { canonical: "/", languages: { id: "/", en: "/en" } } }

export default function HomePage() {
  return (
    <>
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
