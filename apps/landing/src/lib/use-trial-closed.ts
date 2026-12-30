"use client"

import { useEffect, useState } from "react"
import { FREE_TRIAL_CLOSES_AT, freeTrialClosed } from "@/lib/site"

/** setTimeout cannot wait longer than this; recheck distant deadlines in chunks. */
const MAX_TIMEOUT_MS = 2_147_483_647

/** Keep existing notices stable during hydration. */
export function useTrialClosed(): boolean {
  return useTrialClosure() ?? false
}

/** Static HTML cannot know when it will be viewed. Only show offers once the clock is checked. */
export function useTrialClosure(): boolean | null {
  const [closed, setClosed] = useState<boolean | null>(null)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const check = () => {
      clearTimeout(timer)
      const now = Date.now()
      const isClosed = freeTrialClosed(now)
      setClosed(isClosed)
      if (!isClosed) timer = setTimeout(check, Math.min(MAX_TIMEOUT_MS, FREE_TRIAL_CLOSES_AT - now))
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") check()
    }
    timer = setTimeout(check, 0)
    window.addEventListener("pageshow", check)
    window.addEventListener("focus", check)
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      clearTimeout(timer)
      window.removeEventListener("pageshow", check)
      window.removeEventListener("focus", check)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [])
  return closed
}
