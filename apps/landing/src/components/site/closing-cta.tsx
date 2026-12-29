import { Button } from "@/components/ui/button"
import { FreeTierCta } from "@/components/site/free-tier-cta"
import { ctaHref, FREE_TRIAL_LAST_DAY, signupOpen, SITE } from "@/lib/site"

export function ClosingCta() {
  const open = signupOpen()
  return (
    <section className="border-t bg-card py-12">
      <div className="mx-auto grid max-w-[1120px] justify-items-start gap-4 sm:justify-items-center sm:text-center px-4 sm:px-6">
        <h2 className="type-h2 max-w-[24ch]">Mulai jalankan agent Hermes-mu hari ini</h2>
        <p className="max-w-[62ch] text-pretty text-muted-foreground">
          {open
            ? `${SITE.name} siap dipakai. Uji coba gratis 14 hari bisa dimulai sampai ${FREE_TRIAL_LAST_DAY}; paket berbayar tersedia kapan saja selama kapasitas ada. Buka Hermes di Webapp atau Hermes Mobile.`
            : `${SITE.name} siap dipakai. Hubungi kami untuk bantuan memulai instance.`}
        </p>
        {open ? (
          <FreeTierCta availableLabel="Mulai gratis" />
        ) : (
          <Button asChild>
            <a href={ctaHref("Mulai memakai Nibie Cloud", false)}>Hubungi kami</a>
          </Button>
        )}
      </div>
    </section>
  )
}
