"use client"

import { Button } from "@/components/ui/button"
import {
  betaAccessHref,
  freeTierBadgeText,
  freeTierCtaHref,
  freeTierCtaLabel,
  freeTierNote,
  FREE_TRIAL_DEADLINE,
  freeTrialDays,
  SITE,
  trialLabel,
} from "@/lib/site"
import { useBetaSlots } from "@/lib/use-beta-slots"
import { useTrialClosed } from "@/lib/use-trial-closed"
import { waitlistUrl } from "@/lib/waitlist"

/** Hero badge: adds the live Starter Free slot status once the public quote loads. */
export function FreeTierBadge({ trialDays = freeTrialDays() }: { trialDays?: number }) {
  const slots = useBetaSlots()
  const closed = useTrialClosed()
  return <>{freeTierBadgeText(trialLabel(trialDays), slots, closed)}</>
}

/**
 * Primary free-tier CTA. While the public quote is unavailable it behaves like the normal register button;
 * when the quote is zero it points to the waitlist form instead. Once new trials are closed it leads to the paid plans. Paid plan buttons never use this component.
 */
export function FreeTierCta({
  children,
  availableLabel = "Mulai gratis",
}: {
  children?: React.ReactNode
  availableLabel?: string
}) {
  const slots = useBetaSlots()
  const closed = useTrialClosed()
  const waitlistHref = waitlistUrl() ? "/#daftar-tunggu" : betaAccessHref("Daftar tunggu Starter Free")
  const label = closed ? "Lihat paket berbayar" : freeTierCtaLabel(slots, availableLabel)
  const href = closed ? "/harga#paket-berbayar" : freeTierCtaHref(slots, SITE.registerUrl, waitlistHref)
  const note = closed
    ? `Pendaftaran uji coba gratis ditutup ${FREE_TRIAL_DEADLINE}.`
    : [freeTierNote(slots), `Mulai paling lambat ${FREE_TRIAL_DEADLINE}.`].filter(Boolean).join(" ")
  return (
    <>
      <Button asChild>
        <a href={href}>{label}</a>
      </Button>
      {children}
      <p className="basis-full text-[0.8125rem] text-muted-foreground" aria-live="polite">
        {note}
      </p>
    </>
  )
}
