import { Button } from "@/components/ui/button"
import { FreeTierCta } from "@/components/site/free-tier-cta"
import { ctaHref, signupOpen, SITE } from "@/lib/site"

export function ClosingCta() {
  const open = signupOpen()
  return (
    <section className="border-t border-border py-16">
      <div className="mx-auto grid max-w-[1120px] justify-items-start gap-4 px-4 sm:px-6">
        <h2 className="type-h2 max-w-[24ch]">Mulai jalankan agent Hermes-mu hari ini</h2>
        <p className="text-muted-foreground">
          {open
            ? `${SITE.name} siap dipakai. Daftar, pilih Starter Free atau paket berbayar, lalu buka Hermes di Webapp atau Hermes Mobile.`
            : `${SITE.name} siap dipakai. Hubungi kami untuk bantuan memilih paket atau memulai instance.`}
        </p>
        {open ? (
          <FreeTierCta availableLabel="Daftar sekarang" />
        ) : (
          <Button asChild>
            <a href={ctaHref("Mulai memakai Nibie Cloud", false)}>Hubungi kami</a>
          </Button>
        )}
      </div>
    </section>
  )
}
