import { Button } from "@/components/ui/button"
import { FreeTierCta } from "@/components/site/free-tier-cta"
import { ctaHref, signupOpen } from "@/lib/site"

export function ClosingCta() {
  return (
    <section className="border-t bg-elevated py-12">
      <div className="cloud-container grid justify-items-center gap-4 text-center">
        <h2 className="type-h2">Mulai gunakan Hermes</h2>
        {signupOpen() ? (
          <FreeTierCta />
        ) : (
          <Button asChild size="lg">
            <a href={ctaHref("Mulai memakai Nibie Cloud", false)}>Hubungi kami</a>
          </Button>
        )}
      </div>
    </section>
  )
}
