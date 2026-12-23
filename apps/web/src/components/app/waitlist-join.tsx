"use client"

import { Info } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { errorMessage, useJoinWaitlist, useWaitlist } from "@/hooks/use-hermes"
import { getApi } from "@/lib/api"

/** Shown when Starter Free is full: a signed-in customer joins the waiting list here, without a second form. */
export function WaitlistJoin() {
  const supported = getApi().waitlist !== undefined
  const waitlist = useWaitlist(supported)
  const join = useJoinWaitlist()
  const waiting = waitlist.data === "waiting"

  return (
    <Alert>
      <Info aria-hidden="true" />
      <AlertTitle>{waiting ? "Kamu sudah masuk daftar tunggu" : "Starter Free sedang penuh"}</AlertTitle>
      <AlertDescription aria-live="polite">
        {waiting ? (
          <p>Kami kirim undangan ke email akunmu saat giliranmu tiba. Undangan berlaku 48 jam.</p>
        ) : (
          <>
            <p>Masuk daftar tunggu dan kami kirim undangan ke email akunmu saat ada slot, atau pilih paket berbayar yang tersedia.</p>
            {supported ? (
              <Button type="button" variant="outline" size="sm" className="mt-2" disabled={join.isPending || waitlist.isPending} onClick={() => join.mutate()}>
                {join.isPending ? "Mendaftarkan…" : "Masuk daftar tunggu"}
              </Button>
            ) : (
              <a className="text-foreground underline underline-offset-4" href={`${process.env.NEXT_PUBLIC_LANDING_URL ?? ""}/#daftar-tunggu`}>
                Masuk daftar tunggu
              </a>
            )}
            {join.error ? <p role="alert" className="mt-2">{errorMessage(join.error)}</p> : null}
          </>
        )}
      </AlertDescription>
    </Alert>
  )
}
