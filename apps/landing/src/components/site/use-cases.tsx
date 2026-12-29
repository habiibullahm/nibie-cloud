import { ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CONSOLE_IMPLEMENTATION_URL } from "@/lib/site"

export function UseCases() {
  return (
    <aside
      id="cocok-untuk"
      aria-label="Bantuan implementasi"
      className="mt-6 flex flex-col gap-2 border-t pt-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
    >
      <p className="text-sm text-muted-foreground">
        <strong className="font-medium text-foreground">Butuh bantuan implementasi?</strong>{" "}
        Nibie Console menyediakan layanan setup opsional terpisah dari hosting.
      </p>
      <Button asChild variant="link" className="self-start sm:self-auto">
        <a href={CONSOLE_IMPLEMENTATION_URL}>Buka Nibie Console <ArrowRight aria-hidden /></a>
      </Button>
    </aside>
  )
}
