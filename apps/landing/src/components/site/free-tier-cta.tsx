"use client"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  betaAccessHref,
  freeTierBadgeText,
  freeTierCtaHref,
  freeTierCtaLabel,
  freeTierNote,
  FREE_TRIAL_DEADLINE,
  freeTrialDays,
  isFreeTierFull,
  SITE,
  trialLabel,
} from "@/lib/site"
import { useBetaSlots } from "@/lib/use-beta-slots"
import { useTrialClosed, useTrialClosure } from "@/lib/use-trial-closed"
import { waitlistUrl } from "@/lib/waitlist"

export function TrialOffer({ children }: { children: React.ReactNode }) {
  const closed = useTrialClosure()
  if (closed) return null
  return <div hidden={closed === null}>{children}</div>
}

/** Clear status indicator for the Starter Free card once client clock or live slots resolve. */
export function StarterFreeStatus() {
  const slots = useBetaSlots()
  const closed = useTrialClosed()
  if (closed) return <Badge variant="outline">Ditutup untuk agen baru</Badge>
  if (!slots) return null
  if (isFreeTierFull(slots)) return <Badge variant="outline">Slot penuh</Badge>
  return <Badge variant="outline">Sisa {slots.remaining} slot</Badge>
}

/** The benefit strip already lists Web & Mobile. Only show trial or capacity news here. */
export function FreeTierBadge({ trialDays = freeTrialDays() }: { trialDays?: number }) {
  const slots = useBetaSlots()
  const closed = useTrialClosed()
  const trial = trialLabel(trialDays)
  if (closed || (!trial && !slots)) return null
  return <p>{freeTierBadgeText(trial, slots)}</p>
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
    : freeTierNote(slots)
  return (
    <>
      <Button asChild size="lg">
        <a href={href}>{label}</a>
      </Button>
      {children}
      <p className="type-label basis-full font-normal text-muted-foreground empty:hidden" aria-live="polite">
        {note}
      </p>
    </>
  )
}
