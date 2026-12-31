"use client"

import { X } from "lucide-react"
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties } from "react"
import {
  NEW_YEAR_2027_DISMISS_FADEOUT_MS,
  NEW_YEAR_2027_FADEOUT_MS,
  NEW_YEAR_2027_TOTAL_MS,
} from "@/lib/new-year-2027"
import { startCelebrationCanvas } from "./celebration-canvas"
import "./new-year-2027.css"

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "/dashboard"

function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia("(prefers-reduced-motion: reduce)")
      mql.addEventListener("change", onChange)
      return () => mql.removeEventListener("change", onChange)
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  )
}

interface BalloonDigitConfig {
  id: string
  src: string
  enterStyle: CSSProperties
  floatStyle: CSSProperties
}

const BALLOON_DIGITS: readonly BalloonDigitConfig[] = [
  {
    id: "2-first",
    src: `${BASE_PATH}/newyear/balloon-2.svg`,
    enterStyle: { "--enter-delay": "0ms", "--enter-rot": "-14deg" } as CSSProperties,
    floatStyle: {
      "--digit-y": "4px",
      "--rest-rot": "-5.5deg",
      "--rock-rot": "2.2deg",
      "--float-amp": "-10px",
      "--float-dur": "3.4s",
      "--float-delay": "720ms",
    } as CSSProperties,
  },
  {
    id: "0",
    src: `${BASE_PATH}/newyear/balloon-0.svg`,
    enterStyle: { "--enter-delay": "105ms", "--enter-rot": "10deg" } as CSSProperties,
    floatStyle: {
      "--digit-y": "-8px",
      "--rest-rot": "3deg",
      "--rock-rot": "-2deg",
      "--float-amp": "-13px",
      "--float-dur": "3.8s",
      "--float-delay": "840ms",
    } as CSSProperties,
  },
  {
    id: "2-second",
    src: `${BASE_PATH}/newyear/balloon-2.svg`,
    enterStyle: { "--enter-delay": "210ms", "--enter-rot": "-11deg" } as CSSProperties,
    floatStyle: {
      "--digit-y": "5px",
      "--rest-rot": "-3deg",
      "--rock-rot": "2.4deg",
      "--float-amp": "-11px",
      "--float-dur": "3.5s",
      "--float-delay": "960ms",
    } as CSSProperties,
  },
  {
    id: "7",
    src: `${BASE_PATH}/newyear/balloon-7.svg`,
    enterStyle: { "--enter-delay": "315ms", "--enter-rot": "13deg" } as CSSProperties,
    floatStyle: {
      "--digit-y": "-5px",
      "--rest-rot": "5.5deg",
      "--rock-rot": "-2.2deg",
      "--float-amp": "-9px",
      "--float-dur": "3.7s",
      "--float-delay": "1080ms",
    } as CSSProperties,
  },
]

export interface NewYear2027OverlayProps {
  onDismiss: () => void
}

export default function NewYear2027Overlay({ onDismiss }: NewYear2027OverlayProps) {
  const titleId = useId()
  const reducedMotion = useReducedMotion()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const closingRef = useRef(false)
  const closeTimerRef = useRef<number | null>(null)
  const onDismissRef = useRef(onDismiss)
  const [closing, setClosing] = useState<"auto" | "manual" | null>(null)

  useEffect(() => {
    onDismissRef.current = onDismiss
  }, [onDismiss])

  const beginDismiss = useCallback(
    (mode: "auto" | "manual") => {
      if (closingRef.current) return
      closingRef.current = true
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
      if (reducedMotion) {
        onDismissRef.current()
        return
      }
      setClosing(mode)
      const fadeMs = mode === "auto" ? NEW_YEAR_2027_FADEOUT_MS : NEW_YEAR_2027_DISMISS_FADEOUT_MS
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null
        onDismissRef.current()
      }, fadeMs)
    },
    [reducedMotion],
  )

  useEffect(() => {
    const startFadeDelay = reducedMotion
      ? NEW_YEAR_2027_TOTAL_MS
      : Math.max(0, NEW_YEAR_2027_TOTAL_MS - NEW_YEAR_2027_FADEOUT_MS)
    const timer = window.setTimeout(() => beginDismiss("auto"), startFadeDelay)
    return () => window.clearTimeout(timer)
  }, [beginDismiss, reducedMotion])

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeButtonRef.current?.focus({ preventScroll: true })

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        beginDismiss("manual")
        return
      }
      if (event.key === "Tab") {
        event.preventDefault()
        closeButtonRef.current?.focus({ preventScroll: true })
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      if (previousFocus && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true })
      }
    }
  }, [beginDismiss])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    return startCelebrationCanvas(canvas, {
      reducedMotion,
      durationMs: NEW_YEAR_2027_TOTAL_MS,
    })
  }, [reducedMotion])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-closing={closing ?? undefined}
      className="nb-ny27-overlay"
    >
      <canvas ref={canvasRef} aria-hidden="true" className="nb-ny27-canvas" />
      <button
        ref={closeButtonRef}
        type="button"
        onClick={() => beginDismiss("manual")}
        aria-label="Close"
        title="Close"
        className="nb-ny27-close"
      >
        <X className="size-5" strokeWidth={2.4} aria-hidden="true" />
      </button>
      <div className="nb-ny27-stage">
        <div className="nb-ny27-digits" aria-hidden="true">
          {BALLOON_DIGITS.map((digit) => (
            <div key={digit.id} className="nb-ny27-digit-enter" style={digit.enterStyle}>
              <div className="nb-ny27-digit-float" style={digit.floatStyle}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={digit.src}
                  width={180}
                  height={240}
                  alt=""
                  decoding="sync"
                  draggable={false}
                  className="nb-ny27-balloon"
                />
              </div>
            </div>
          ))}
        </div>
        <h2 id={titleId} className="nb-ny27-caption">
          <span className="sr-only">2027. </span>
          Happy New Year
        </h2>
      </div>
    </div>
  )
}
