"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { getSupabase } from "@/lib/auth/supabase"
import { normalizePackageParam, withPackageQuery } from "@/lib/plan-choice"

/**
 * Sends visitors without a session to /sign-in, carrying a valid `?package=` choice if present.
 * When Supabase is not configured (the preview and local mock mode) it renders its children untouched.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const supabase = getSupabase()
  const [ready, setReady] = useState(supabase === null)

  useEffect(() => {
    if (!supabase) return
    let active = true
    const signInPath = () => {
      const picked =
        typeof window !== "undefined" ? normalizePackageParam(new URLSearchParams(window.location.search).get("package")) : ""
      return withPackageQuery("/sign-in", picked)
    }
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      if (data.session) setReady(true)
      else router.replace(signInPath())
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        // Sign-out or an ended session: drop every cached response, so the next account on this tab never sees this one's data.
        queryClient.clear()
        router.replace(signInPath())
      }
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [supabase, router, queryClient])

  if (ready) return <>{children}</>
  // Announced to screen readers and visible, so the check never looks like a blank, frozen page.
  return (
    <div role="status" className="flex min-h-dvh items-center justify-center gap-2 px-4 text-muted-foreground">
      <Loader2 className="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      Checking your session…
    </div>
  )
}
