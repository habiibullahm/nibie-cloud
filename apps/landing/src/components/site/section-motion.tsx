"use client"

import { useEffect } from "react"

/**
 * One-shot scroll reveal for below-the-fold sections.
 * Uses a Cloud-specific attribute (`data-cloud-reveal`) so it never collides with `@nibie/ui`'s
 * `data-reveal` rules. Keeps SSR HTML immediately visible, hides only sections strictly below the
 * initial viewport, reveals each once, and syncs on passive scroll/hash changes.
 */
export function SectionMotion() {
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return
    }

    const targets = Array.from(document.querySelectorAll<HTMLElement>("[data-cloud-reveal]"))
    if (targets.length === 0) return

    const pending = new Set<HTMLElement>()

    const reveal = (el: HTMLElement) => {
      if (!pending.has(el)) return
      el.dataset.cloudReveal = "visible"
      pending.delete(el)
      observer.unobserve(el)
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight) {
            reveal(entry.target as HTMLElement)
          }
        }
      },
      { rootMargin: "0px 0px -24px 0px", threshold: 0 }
    )

    const cutoff = window.innerHeight * 0.96
    for (const el of targets) {
      if (el.getBoundingClientRect().top >= cutoff) {
        el.dataset.cloudReveal = "pending"
        pending.add(el)
        observer.observe(el)
      }
    }

    const syncVisible = () => {
      const limit = window.innerHeight - 16
      for (const el of pending) {
        if (el.getBoundingClientRect().top < limit) reveal(el)
      }
      if (pending.size === 0) {
        window.removeEventListener("scroll", syncVisible)
        window.removeEventListener("hashchange", syncVisible)
      }
    }

    window.addEventListener("scroll", syncVisible, { passive: true })
    window.addEventListener("hashchange", syncVisible)

    return () => {
      observer.disconnect()
      window.removeEventListener("scroll", syncVisible)
      window.removeEventListener("hashchange", syncVisible)
      for (const el of pending) el.dataset.cloudReveal = ""
      pending.clear()
    }
  }, [])

  return null
}
