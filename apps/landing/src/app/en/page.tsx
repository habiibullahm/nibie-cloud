import { UpdraftEdge } from "@/components/site/hero-contours"
import "../scenes.css"
import { Features } from "@/components/site/features"
import { Hero } from "@/components/site/hero"
import { HowItWorks } from "@/components/site/how-it-works"
import { JsonLd } from "@/components/site/json-ld"
import { ScrollScenes } from "@/components/site/scroll-scenes"
import { Section } from "@/components/site/section"
import { SectionMotion } from "@/components/site/section-motion"
import { Button } from "@/components/ui/button"
import { faqPageJsonLd, softwareApplicationJsonLd } from "@/lib/json-ld"
import { formatIdr, visiblePlans } from "@/lib/plans"
import { ctaHref, signupOpen, SITE } from "@/lib/site"
import { OG_IMAGE } from "@/lib/metadata"

const title = "Managed Hermes AI hosting"
const description = "Run a personal Hermes agent on Nibie Cloud. Manage it from your dashboard and chat on the web, on mobile or through Telegram."
const images = [{ ...OG_IMAGE, alt: "Nibie Cloud personal AI hosting" }]

export const metadata = {
  title, description,
  alternates: { canonical: "/en", languages: { id: "/", en: "/en" } },
  openGraph: { title, description, images, locale: "en_US", url: "/en", type: "website" },
  twitter: { title, description, images, card: "summary_large_image" },
}

const questions = [
  ["Do I need a server?", "No. We manage the server, container and storage. You control your agent from the dashboard."],
  ["How does AI billing work?", "Hosting pays for the server. Plans with AI credit add funds to your NibieRouter balance each paid month. Unused credit carries over. You pay for usage beyond that credit or use your own provider key."],
  ["Can I use Hermes without Telegram?", "Yes. Verify your personal Nous account and use the web app or Hermes Mobile."],
  ["How do I restore a backup?", "Check the backup history on the agent page. Open a support ticket with the agent name and the backup date."],
] as const

export default function EnglishHome() {
  return (
    <>
      <JsonLd data={softwareApplicationJsonLd({ url: `${SITE.url}/en`, description, inLanguage: "en" })} />
      <JsonLd data={faqPageJsonLd(questions.map(([q, a]) => ({ q, a })), { inLanguage: "en" })} />
      <SectionMotion />
      <ScrollScenes />
      <Hero en />
      <Features en />
      <HowItWorks en />
      <Section id="pricing" label="Pricing" title="Choose a hosting plan" intro="Monthly prices in Indonesian rupiah. Pay by wallet or QRIS. Availability depends on server capacity.">
        <div className="divide-y border-y">
          {visiblePlans().map(plan => (
            <article key={plan.id} className="grid items-center gap-3 py-4 md:grid-cols-2">
              <div>
                <h3 className="type-section">{plan.name}</h3>
                <p>{plan.cpu} CPU · {plan.ramGb} GB RAM · {plan.storageGb} GB storage</p>
                <p className="text-muted-foreground">{plan.creditUsd ? `Includes $${plan.creditUsd} in AI credit each month` : "AI usage billed separately"}</p>
              </div>
              <div>
                <p className="type-h2">{formatIdr(plan.priceIdr)} / month</p>
                {plan.firstMonthPriceIdr !== undefined && <p>{formatIdr(plan.firstMonthPriceIdr)} for the first month, once per eligible account.</p>}
              </div>
            </article>
          ))}
        </div>
        <a className="ui-link hit-area relative mt-4 inline-flex min-h-11 items-center" href="/harga">View availability and choose a plan (Indonesian)</a>
      </Section>
      <Section split id="faq" label="FAQ" title="Common questions">
        <div className="divide-y border-y">
          {questions.map(([question, answer]) => (
            <details key={question} className="py-2">
              <summary className="min-h-11 cursor-pointer py-3 font-semibold">{question}</summary>
              <p className="pb-4 text-muted-foreground">{answer}</p>
            </details>
          ))}
        </div>
      </Section>
      <section className="finale relative isolate bg-card py-8" aria-labelledby="closing-cta-title">
        <UpdraftEdge />
        <div className="cloud-container flex flex-wrap items-center justify-between gap-4">
          <h2 id="closing-cta-title" className="type-h2">Ready to run your own Hermes agent?</h2>
          <Button asChild size="lg"><a href={ctaHref("Hermes hosting")}>{signupOpen() ? "Create an agent" : "Contact us"}</a></Button>
        </div>
      </section>
    </>
  )
}
