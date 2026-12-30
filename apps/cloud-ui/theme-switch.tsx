"use client"

import { Monitor, Moon, Sun } from "lucide-react"
import { useSyncExternalStore } from "react"
import { Button } from "./button"

export function subscribeTheme(update: () => void) {
  document.addEventListener("cloud-theme", update)
  return () => document.removeEventListener("cloud-theme", update)
}

const modes = [
  ["system", Monitor, "System", "Sistem"],
  ["light", Sun, "Light", "Terang"],
  ["dark", Moon, "Dark", "Gelap"],
] as const

function chooseTheme(value: typeof modes[number][0]) {
  try { localStorage.setItem("nibie.theme", value) } catch { /* Session only. */ }
  document.dispatchEvent(new CustomEvent("cloud-preference", { detail: value }))
}

export function HeaderTheme({ lang, compact = false }: { lang: "en" | "id"; compact?: boolean }) {
  const current = useSyncExternalStore(subscribeTheme, () => document.documentElement.dataset.theme, () => "dark")
  const label = lang === "en" ? "Theme" : "Tema"
  if (compact) {
    const [, Icon, en, id] = current === "dark" ? modes[1] : modes[2]
    return (
      <button type="button" aria-label={lang === "en" ? en : id} className="inline-flex size-11 items-center justify-center rounded-lg border hover:bg-secondary"
        onClick={() => chooseTheme(current === "dark" ? "light" : "dark")}>
        <Icon aria-hidden size={18} />
      </button>
    )
  }
  return (
    <div className="flex items-center gap-3 text-sm text-muted-foreground">
      {label}
      <div role="group" aria-label={label} className="inline-flex gap-0.5 rounded-full border bg-secondary p-0.5">
        {modes.slice(1).map(([value, Icon, en, id]) => (
          <button key={value} type="button" aria-label={lang === "en" ? en : id} aria-pressed={current === value}
            className="inline-flex size-11 items-center justify-center rounded-full hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground"
            onClick={() => chooseTheme(value)}>
            <Icon aria-hidden size={18} />
          </button>
        ))}
      </div>
    </div>
  )
}

export function ThemeSwitch({ lang = "id", showLabels = false }: { lang?: "en" | "id"; showLabels?: boolean }) {
  const mode = useSyncExternalStore(subscribeTheme, () => document.documentElement.dataset.preference, () => "system")
  return (
    <div role="group" aria-label={lang === "en" ? "Theme" : "Tema"} className="inline-flex shrink-0 rounded-md border bg-background p-0.5">
      {modes.map(([value, Icon, en, id]) => (
        <Button key={value} size={showLabels ? "sm" : "icon-xs"} variant="ghost" type="button" data-mode={value}
          aria-label={lang === "en" ? en : id} title={lang === "en" ? en : id}
          aria-pressed={mode === value}
          className={`rounded-sm text-muted-foreground aria-pressed:bg-secondary aria-pressed:text-foreground ${showLabels ? "min-h-11 sm:min-h-8 pointer-coarse:min-h-11" : "pointer-coarse:size-11"}`}
          onClick={() => chooseTheme(value)}>
          <Icon aria-hidden className={showLabels ? "hidden sm:block" : undefined} />
          {showLabels && (lang === "en" ? en : id)}
        </Button>
      ))}
    </div>
  )
}
