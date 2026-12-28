"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card"
import { getSupabase } from "@/lib/auth/supabase"
import { useT } from "@/lib/i18n"

/** Consumes `#ticket=` from the NibieRouter handoff fragment and signs into Supabase Auth. */
export function SsoView() {
  const router = useRouter()
  const t = useT()
  const supabase = getSupabase()
  const [exchangeError, setExchangeError] = useState<string | null>(null)
  const started = useRef(false)
  const error = supabase === null ? "Sign-in is not configured in this environment." : exchangeError

  useEffect(() => {
    if (started.current || !supabase) return
    started.current = true

    const rawHash = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : ""
    window.history.replaceState(null, "", window.location.pathname)
    const ticket = new URLSearchParams(rawHash).get("ticket")

    if (!ticket) {
      queueMicrotask(() => {
        setExchangeError("Missing sign-in ticket. Start again from NibieRouter or sign in directly.")
      })
      return
    }

    const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? ""
    fetch(`${basePath}/api/auth/nibie-sso/exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket }),
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean
          tokenHash?: string
          next?: string
          error?: { message?: string }
        } | null
        if (!res.ok || !data?.ok || !data.tokenHash) {
          throw new Error(data?.error?.message ?? "Single sign-on ticket could not be verified.")
        }
        const { error: otpError } = await supabase.auth.verifyOtp({
          token_hash: data.tokenHash,
          type: "magiclink",
        })
        if (otpError) {
          throw new Error("Could not finish sign-in. Ask for a new session from NibieRouter.")
        }
        const dest = typeof data.next === "string" && data.next.startsWith("/") ? data.next : "/instances"
        router.replace(dest)
      })
      .catch((err: unknown) => {
        setExchangeError(err instanceof Error ? err.message : "Single sign-on failed.")
      })
  }, [router, supabase])

  return (
    <Card>
      <CardHeader>
        <h1 className="type-h1">{error ? t("Sign-in paused") : t("Signing you in")}</h1>
        <CardDescription>
          {error ? t("Could not finish the NibieRouter handoff.") : t("Connecting your NibieRouter account.")}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {error ? (
          <>
            <Alert variant="destructive">
              <AlertDescription>{t(error)}</AlertDescription>
            </Alert>
            <Button asChild>
              <Link href="/sign-in">{t("Go to sign in")}</Link>
            </Button>
          </>
        ) : null}
      </CardContent>
    </Card>
  )
}
