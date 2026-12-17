import type { Metadata } from "next"
import { PageShell } from "@/components/site/page-shell"
import { Pricing } from "@/components/site/pricing"
import { pageMetadata } from "@/lib/metadata"
import { PRICING_INTRO } from "@/lib/plans"

export const metadata: Metadata = pageMetadata({
  title: "Harga",
  description: "Hosting agen AI Hermes untuk Webapp dan Hermes Mobile, aktif 24 jam tanpa VPS. Telegram opsional. Paket Hosting dan Pro dengan harga dalam Rupiah.",
  path: "/harga",
})

export default function HargaPage() {
  return (
    <PageShell
      title="Harga"
      intro={`${PRICING_INTRO} Langganan bulanan dalam Rupiah.`}
    >
      <Pricing headingLevel="page" />
    </PageShell>
  )
}
