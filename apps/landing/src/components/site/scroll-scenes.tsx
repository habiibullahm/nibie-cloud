"use client"

import { useEffect } from "react"

export function ScrollScenes() {
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: no-preference)")
    let dispose: (() => void) | undefined
    function syncMotion() {
      dispose?.()
      dispose = undefined
      if (!motion.matches) return

      // Leave the first paint and hydration to the page. Native links and
      // scrolling work even if the optional animation chunk never arrives.
      let cancelled = false
      const load = () => {
        void import("./mount-scenes").then(({ mountScenes }) => {
          if (!cancelled) dispose = mountScenes()
        }, () => {
          // Keep the static page usable on a failed chunk request.
        })
      }
      if (typeof window.requestIdleCallback === "function") {
        const idle = window.requestIdleCallback(load, { timeout: 750 })
        dispose = () => {
          cancelled = true
          window.cancelIdleCallback(idle)
        }
      } else {
        const timer = window.setTimeout(load, 0)
        dispose = () => {
          cancelled = true
          window.clearTimeout(timer)
        }
      }
    }
    syncMotion()
    motion.addEventListener("change", syncMotion)
    return () => {
      motion.removeEventListener("change", syncMotion)
      dispose?.()
    }
  }, [])
  return null
}
