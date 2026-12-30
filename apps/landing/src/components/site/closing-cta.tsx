import { UpdraftEdge } from "@/components/site/hero-contours"
import { Button } from "@/components/ui/button"
import { FreeTierCta } from "@/components/site/free-tier-cta"
import { ctaHref, signupOpen } from "@/lib/site"

export function ClosingCta() {
  return (
    <section aria-labelledby="closing-cta-title" className="finale relative isolate bg-card py-8">
      <UpdraftEdge />
      <div data-cloud-reveal="" className="cloud-container">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-8">
          <div className="grid gap-2">
            <h2 id="closing-cta-title" className="type-h2">
              Siap menjalankan AI agent-mu?
            </h2>
            <p className="type-lead max-w-[46ch] text-pretty text-muted-foreground">
              Fokus pada pekerjaanmu. Kami yang mengurus server Hermes.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center lg:max-w-md lg:justify-end lg:text-right">
            {signupOpen() ? (
              <FreeTierCta availableLabel="Buat AI Agent">
                <Button asChild size="lg" variant="outline">
                  <a href="/kontak">Hubungi kami</a>
                </Button>
              </FreeTierCta>
            ) : (
              <Button asChild size="lg">
                <a href={ctaHref("Mulai memakai Nibie Cloud", false)}>Hubungi kami</a>
              </Button>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
