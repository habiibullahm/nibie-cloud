import { FREE_TRIAL_DEADLINE } from "@/lib/site"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { formatUsd, visiblePlans } from "@/lib/plans"
import { Section } from "./section"

function pricingFaq() {
  const creditPlans = visiblePlans().filter((p) => p.creditUsd > 0)
  const creditLine = creditPlans.length > 0
    ? ` ${creditPlans.map((p) => `${p.name} memberi kredit NibieRouter $${formatUsd(p.creditUsd)}`).join(" dan ")} setiap periode yang dibayar.`
    : ""
  return {
    q: "Apakah pemakaian AI sudah termasuk di paket?",
    a: `Paket berbayar tanpa kredit tidak termasuk pemakaian AI.${creditLine} Kredit yang tidak terpakai tetap di saldo AI. Di luar kredit itu, pemakaian AI ditagih terpisah, lewat NibieRouter atau API key provider milikmu sendiri. Kami tidak menjanjikan pemakaian AI tanpa batas.`,
  }
}

export function Faq() {
  const items = [
    {
      q: "Apakah saya perlu punya VPS atau mengerti Docker?",
      a: "Tidak. Kami mengelola server, container, dan penyimpanan. Kamu mengatur agen di dashboard. Untuk memakai Hermes di web atau aplikasi seluler, verifikasi akun Nous pribadimu. Telegram opsional.",
    },
    {
      q: "Seberapa terisolasi instance saya dari pelanggan lain?",
      a: "Setiap pelanggan mendapat container dan volume sendiri dengan jaringan terpisah. Container tidak punya akses ke server host maupun ke data pelanggan lain.",
    },
    {
      q: "Apakah saya perlu bayar untuk mulai?",
      a: `Starter Free memberi satu kali uji coba gratis 14 hari per akun selama kapasitas tersedia. Buat agen paling lambat ${FREE_TRIAL_DEADLINE}. Uji coba yang sudah dimulai tetap berjalan penuh 14 hari. Setelah batas tersebut, agen baru memakai paket berbayar.`,
    },
    pricingFaq(),
    {
      q: "Bagaimana cara membayar dan kapan instance aktif?",
      a: "Selama kapasitas tersedia, kami memproses Starter Free tanpa pembayaran setelah kamu membuat agen. Untuk paket berbayar, gunakan saldo atau QRIS. Kami membuat agen setelah pembayaran terverifikasi.",
    },
    {
      q: "Bagaimana kebijakan refund?",
      a: "Kamu bisa meminta refund penuh dalam 7 hari setelah pembayaran pertama jika instance belum dipakai. Setelah itu, pembayaran langganan yang sudah berjalan tidak dikembalikan. Pemakaian AI lewat NibieRouter tidak bisa di-refund.",
      refund: true,
    },
  ]

  return (
    <Section split id="faq" label="FAQ" title="Pertanyaan yang sering muncul">
      <Accordion type="single" collapsible defaultValue="item-0" className="border-y">
        {items.map((item, index) => (
          <AccordionItem key={item.q} value={`item-${index}`}>
            <AccordionTrigger className="min-h-12 px-0 py-3 font-medium">{item.q}</AccordionTrigger>
            <AccordionContent className="max-w-3xl px-0">
              {item.a}
              {"refund" in item && (
                <a href="/kebijakan-refund" className="ml-1 font-medium text-foreground hover:underline">
                  Baca Kebijakan Refund
                </a>
              )}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </Section>
  )
}
