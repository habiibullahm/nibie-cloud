import { ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CONSOLE_IMPLEMENTATION_URL } from "@/lib/site"

export function UseCases() {
  return (
    <aside
      id="cocok-untuk"
      aria-label="Hosting dan implementasi"
      className="mt-6 grid gap-6 border-t pt-6 md:grid-cols-2 md:gap-12"
    >
      <div className="grid justify-items-start gap-2">
        <h3 className="type-section">Hosting AI Agent Mandiri</h3>
        <p className="text-muted-foreground">
          Individu dan bisnis memakai paket yang sama. Jalankan agen di container dan volume terisolasi
          dengan NibieRouter atau kunci API sendiri (BYOK).
        </p>
        <Button asChild variant="link">
          <a href="#paket-berbayar">Lihat paket hosting <ArrowRight aria-hidden /></a>
        </Button>
      </div>
      <div className="grid justify-items-start gap-2">
        <h3 className="type-section">Butuh bantuan implementasi?</h3>
        <p className="text-muted-foreground">
          Nibie Console membantu dari konsultasi dan penentuan ruang lingkup hingga penyiapan dan serah
          terima asisten AI. Layanan ini opsional dan ditagih terpisah dari hosting.
        </p>
        <Button asChild variant="link">
          <a href={CONSOLE_IMPLEMENTATION_URL}>Buka Nibie Console <ArrowRight aria-hidden /></a>
        </Button>
      </div>
    </aside>
  )
}
