"use client"

import { useEffect, useState } from "react"
import { FREE_TRIAL_CLOSES_AT, freeTrialClosed } from "@/lib/site"

/** setTimeout cannot wait longer than this; a later deadline is checked again on the next load. */
const MAX_TIMEOUT_MS = 2_147_483_647

/** Whether new free trials are closed. Starts as `false` to match the static HTML; also flips on a page left open past the deadline. */
export function useTrialClosed(): boolean {
  const [closed, setClosed] = useState(false)
  useEffect(() => {
    const check = () => setClosed(freeTrialClosed())
    const first = setTimeout(check, 0)
    const wait = FREE_TRIAL_CLOSES_AT - Date.now()
    const atDeadline = wait > 0 && wait < MAX_TIMEOUT_MS ? setTimeout(check, wait + 1000) : undefined
    return () => {
      clearTimeout(first)
      clearTimeout(atDeadline)
    }
  }, [])
  return closed
}
