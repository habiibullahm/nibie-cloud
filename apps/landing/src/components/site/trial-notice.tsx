"use client"

import { FIRST_MONTH_PLANS, firstMonthLine } from "@/lib/plans"
import { FREE_TRIAL_DEADLINE } from "@/lib/site"
import { useTrialClosed } from "@/lib/use-trial-closed"

/** Site-wide notice about the end of new free trials, with the way to the paid plans. */
export function TrialNotice() {
  const closed = useTrialClosed()
  const offer = FIRST_MONTH_PLANS.map((p) => `${p.name}: ${firstMonthLine(p)!.replace(/^B/, "b")}.`).join(" ")
  return (
    <aside aria-label="Pengumuman uji coba gratis" className="border-b bg-elevated">
      <p className="mx-auto max-w-[1120px] px-4 py-3 text-sm text-muted-foreground sm:px-6">
        <strong className="font-normal text-foreground">
          {closed ? "Pendaftaran uji coba gratis sudah ditutup." : `Uji coba gratis bisa dimulai sampai ${FREE_TRIAL_DEADLINE}.`}
        </strong>{" "}
        Uji coba yang sudah berjalan tetap penuh 14 hari. {offer}{" "}
        <a href="/harga#paket-berbayar" className="text-foreground underline underline-offset-4">
          Lihat paket berbayar
        </a>
      </p>
    </aside>
  )
}
