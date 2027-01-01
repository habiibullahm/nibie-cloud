import type { Metadata } from "next"
import { JsonLd } from "@/components/site/json-ld"
import { PageShell } from "@/components/site/page-shell"
import { Pricing } from "@/components/site/pricing"
import { softwareApplicationJsonLd } from "@/lib/json-ld"
import { pageMetadata } from "@/lib/metadata"
import { PRICING_INTRO } from "@/lib/plans"
import { SITE } from "@/lib/site"

const DESCRIPTION = "Paket Hosting dan Hosting + Kredit AI dengan harga dalam Rupiah."

export const metadata: Metadata = pageMetadata({
  title: "Harga",
  description: DESCRIPTION,
  path: "/harga",
})

export default function HargaPage() {
  return (
    <PageShell
      title="Harga"
      intro={`${PRICING_INTRO} Langganan bulanan dalam Rupiah.`}
    >
      <JsonLd data={softwareApplicationJsonLd({ url: `${SITE.url}/harga`, description: DESCRIPTION, inLanguage: "id" })} />
      <Pricing headingLevel="page" />
    </PageShell>
  )
}
