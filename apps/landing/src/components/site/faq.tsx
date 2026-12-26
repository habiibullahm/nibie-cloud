import { FREE_TRIAL_DEADLINE } from "@/lib/site"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { formatUsd, visiblePlans } from "@/lib/plans"
import { Section } from "./section"

function pricingFaq() {
  const creditPlans = visiblePlans().filter((p) => p.creditUsd > 0)
  const creditLine = creditPlans.length > 0
    ? ` ${creditPlans.map((p) => `${p.name} memberi kredit NibieRouter $${formatUsd(p.creditUsd)}`).join("; ")} setiap periode yang dibayar.`
    : ""
  return {
    q: "Apakah pemakaian AI sudah termasuk di paket?",
    a: `Paket berbayar tanpa kredit tidak termasuk pemakaian AI.${creditLine} Kredit yang tidak terpakai tetap di saldo AI. Di luar kredit itu, pemakaian AI ditagih terpisah, lewat NibieRouter atau API key provider milikmu sendiri. Kami tidak menjanjikan pemakaian AI tanpa batas.`,
  }
}

const FAQ = [
  {
    q: "Apakah saya perlu punya VPS atau mengerti Docker?",
    a: "Tidak. Kami menyediakan container dan penyimpanan untuk instance Hermes-mu, dan mengurus operasinya. Kamu bekerja lewat dashboard, Hermes Webapp, atau aplikasi resmi Hermes Mobile; Telegram tersedia sebagai integrasi opsional.",
  },
  {
    q: "Apakah saya perlu bayar untuk mulai?",
    a: `Agen yang dibuat paling lambat ${FREE_TRIAL_DEADLINE} bisa memakai Starter Free: gratis 14 hari, satu kali per akun selama kapasitas server tersedia. Uji coba yang sudah dimulai tetap berjalan penuh 14 hari. Setelah tanggal itu, agen baru memakai paket berbayar.`,
  },
  {
    q: "Seberapa terisolasi instance saya dari pelanggan lain?",
    a: "Setiap pelanggan mendapat container dan volume sendiri, dengan jaringan terpisah. Container tidak punya akses ke server host maupun ke data pelanggan lain.",
  },
  {
    q: "Bagaimana cara membayar dan kapan instance aktif?",
    a: "Starter Free tidak memerlukan pembayaran. Saat kapasitas server tersedia, instance diproses setelah kamu deploy; pendaftarannya ditutup 31 Desember 2026 pukul 23.59 WIB. Paket berbayar dibayar lewat payment gateway dengan metode yang umum di Indonesia, termasuk QRIS, atau saldo; instance dibuat setelah server memverifikasi pembayaran selama kapasitas server tersedia.",
  },
  {
    q: "Bagaimana kebijakan refund?",
    a: "Refund penuh bila diminta dalam 7 hari setelah pembayaran pertama dan instance belum dipakai. Setelah itu pembayaran langganan yang sudah berjalan tidak dikembalikan, dan pemakaian AI lewat NibieRouter tidak bisa di-refund. Syarat lengkap ada di Kebijakan Refund.",
  },
]

export function Faq() {
  const items = [...FAQ.slice(0, 1), pricingFaq(), ...FAQ.slice(1)]
  return (
    <Section id="faq" label="FAQ" title="Pertanyaan yang sering muncul">
      <Accordion type="single" collapsible defaultValue="item-0" className="rounded-md border bg-card">
        {items.map((f, i) => (
          <AccordionItem key={f.q} value={`item-${i}`}>
            <AccordionTrigger>{f.q}</AccordionTrigger>
            <AccordionContent>
              {f.a}
              {i === items.length - 1 ? (
                <>
                  {" "}
                  <a href="/kebijakan-refund" className="text-foreground underline underline-offset-4">
                    Baca selengkapnya
                  </a>
                  .
                </>
              ) : null}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </Section>
  )
}
