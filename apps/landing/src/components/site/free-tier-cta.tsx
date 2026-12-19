"use client"

import { Button } from "@/components/ui/button"
import {
  betaAccessHref,
  freeTierBadgeText,
  freeTierCtaHref,
  freeTierCtaLabel,
  freeTierNote,
  freeTrialDays,
  SITE,
  trialLabel,
} from "@/lib/site"
import { useBetaSlots } from "@/lib/use-beta-slots"
import { waitlistUrl } from "@/lib/waitlist"

/** Hero badge: adds the live Starter Free slot status once the public quote loads. */
export function FreeTierBadge({ trialDays = freeTrialDays() }: { trialDays?: number }) {
  const slots = useBetaSlots()
  return <>{freeTierBadgeText(trialLabel(trialDays), slots)}</>
}

/**
 * Primary free-tier CTA. While the public quote is unavailable it behaves like the normal register button;
 * when the quote is zero it points to the waitlist form instead. Paid plan buttons never use this component.
 */
export function FreeTierCta({
  children,
  availableLabel = "Daftar sekarang",
}: {
  children?: React.ReactNode
  availableLabel?: string
}) {
  const slots = useBetaSlots()
  const waitlistHref = waitlistUrl() ? "/#daftar-tunggu" : betaAccessHref("Daftar tunggu Starter Free")
  const label = freeTierCtaLabel(slots, availableLabel)
  const href = freeTierCtaHref(slots, SITE.registerUrl, waitlistHref)
  const note = freeTierNote(slots)
  return (
    <>
      <Button asChild>
        <a href={href}>{label}</a>
      </Button>
      {children}
      {note ? (
        <p className="basis-full text-[0.8125rem] text-muted-foreground" aria-live="polite">
          {note}
        </p>
      ) : null}
    </>
  )
}
