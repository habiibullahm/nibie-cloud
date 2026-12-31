"use client"

import dynamic from "next/dynamic"
import { usePathname } from "next/navigation"
import { useCallback, useEffect, useState } from "react"
import {
  isCustomerDashboardPath,
  markNewYear2027Seen,
  resolveNewYear2027Trigger,
} from "@/lib/new-year-2027"

const NewYear2027Overlay = dynamic(() => import("./new-year-2027-overlay"), { ssr: false })

const IS_DEV = process.env.NODE_ENV === "development"

declare global {
  interface Window {
    __nibieReplayNewYear2027?: () => void
  }
}

/**
 * Lightweight gate mounted in the authenticated app shell. Evaluates the Asia/Jakarta
 * campaign window, non-admin path, and localStorage flag before loading the lazy chunk.
 */
export function NewYear2027Gate() {
  const pathname = usePathname() ?? "/"
  const [runId, setRunId] = useState(0)

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const trigger = resolveNewYear2027Trigger({
        pathname,
        search: window.location.search,
        isDev: IS_DEV,
      })
      if (!trigger) return
      if (trigger === "campaign") markNewYear2027Seen()
      setRunId((n) => n + 1)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [pathname])

  useEffect(() => {
    if (!IS_DEV || !isCustomerDashboardPath(pathname)) return
    const replay = () => setRunId((n) => n + 1)
    window.__nibieReplayNewYear2027 = replay
    return () => {
      if (window.__nibieReplayNewYear2027 === replay) {
        delete window.__nibieReplayNewYear2027
      }
    }
  }, [pathname])

  const dismiss = useCallback(() => setRunId(0), [])

  if (runId <= 0 || !isCustomerDashboardPath(pathname)) return null
  return <NewYear2027Overlay key={runId} onDismiss={dismiss} />
}
