"use client"

import { FIRST_MONTH_PLANS, firstMonthLine, formatIdr } from "@/lib/plans"
import { FREE_TRIAL_DEADLINE } from "@/lib/site"
import { useTrialClosed } from "@/lib/use-trial-closed"

/** Site-wide notice about the end of new free trials, with the way to the paid plans. */
export function TrialNotice({ en = false }: { en?: boolean } = {}) {
  const closed = useTrialClosed()
  if (en) return (
    <aside aria-label="Hosting prices" className="border-b bg-elevated">
      <p className="cloud-container py-2 text-label leading-5">
        {FIRST_MONTH_PLANS.map(p => p.firstMonthPriceIdr !== undefined && (
          <span key={p.id}>{p.name} costs {formatIdr(p.firstMonthPriceIdr)} for the first month, then {formatIdr(p.priceIdr)} per month. </span>
        ))}
        <a href="#pricing" className="ui-link">See plans</a>
      </p>
    </aside>
  )
  const offer = FIRST_MONTH_PLANS.map((p) => `${p.name}: ${firstMonthLine(p)!.replace(/^B/, "b")}.`).join(" ")
  return (
    <aside aria-label="Pengumuman uji coba gratis" className="border-b bg-elevated">
      <p className="cloud-container min-h-24 py-2 text-label leading-5 text-muted-foreground sm:min-h-[4.75rem] md:min-h-14 lg:min-h-10">
        <strong className="font-normal text-foreground">
          {closed ? "Pendaftaran uji coba gratis sudah ditutup." : `Uji coba gratis bisa dimulai sampai ${FREE_TRIAL_DEADLINE}.`}
        </strong>{" "}
        Uji coba yang sudah berjalan tetap penuh 14 hari. {offer}{" "}
        <a href="/harga#paket-berbayar" className="font-medium text-foreground hover:underline">
          Lihat paket berbayar
        </a>
      </p>
    </aside>
  )
}
