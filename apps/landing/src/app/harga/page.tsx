import type { Metadata } from "next"
import { PageShell } from "@/components/site/page-shell"
import { Pricing } from "@/components/site/pricing"
import { pageMetadata } from "@/lib/metadata"
import { PRICING_INTRO } from "@/lib/plans"

export const metadata: Metadata = pageMetadata({
  title: "Harga",
  description: "Paket Hosting dan Hosting + Kredit AI dengan harga dalam Rupiah. Uji coba Starter Free 14 hari bisa dimulai sampai 31 Desember 2026.",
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
