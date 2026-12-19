import type { Metadata } from "next"
import { PageShell } from "@/components/site/page-shell"
import { Pricing } from "@/components/site/pricing"
import { pageMetadata } from "@/lib/metadata"
import { PRICING_INTRO } from "@/lib/plans"

export const metadata: Metadata = pageMetadata({
  title: "Harga",
  description: "Coba Starter Free 14 hari saat kapasitas server tersedia, lalu pilih paket berbayar Hosting atau Hosting + Kredit AI dengan harga dalam Rupiah.",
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
