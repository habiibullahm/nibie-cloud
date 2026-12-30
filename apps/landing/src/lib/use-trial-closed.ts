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
    let timer: ReturnType<typeof setTimeout>
    const check = () => {
      clearTimeout(timer)
      const now = Date.now()
      const closed = freeTrialClosed(now)
      setClosed(closed)
      if (!closed) timer = setTimeout(check, Math.min(MAX_TIMEOUT_MS, FREE_TRIAL_CLOSES_AT - now))
    }
    timer = setTimeout(check, 0)
    window.addEventListener("pageshow", check)
    return () => {
      clearTimeout(timer)
      window.removeEventListener("pageshow", check)
    }
  }, [])
  return closed
}
