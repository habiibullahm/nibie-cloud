import { Section } from "./section"

const STEPS = [
  { title: "Buat agen", body: "Beri nama dan pilih paket. Paket berbayar dibayar lewat saldo atau QRIS. Starter Free bisa dipilih sampai 31 Desember 2026, selama kapasitas tersedia." },
  { title: "Gunakan model bawaan", body: "NibieRouter disiapkan otomatis. Kamu juga bisa memakai API key sendiri. Model berbayar memakai kredit AI atau ditagih oleh penyedia kuncimu." },
  { title: "Buka Hermes", body: "Hubungkan akun Nous pribadi lewat Web & Mobile Access. Minta draf balasan di Webapp dan periksa hasilnya. Telegram opsional." },
]

export function HowItWorks() {
  return (
    <Section id="cara-kerja" label="Cara kerja" title="Dari daftar sampai balasan pertama" intro="Kamu istirahat. Hermes tetap bekerja.">
      <ol className="grid gap-6 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.title} className="grid content-start gap-3 border-t pt-4">
            <span className="type-mono text-muted-foreground">
              {String(i + 1).padStart(2, "0")}
            </span>
            <h3 className="type-section">{s.title}</h3>
            <p className="text-muted-foreground">{s.body}</p>
          </li>
        ))}
      </ol>
    </Section>
  )
}
