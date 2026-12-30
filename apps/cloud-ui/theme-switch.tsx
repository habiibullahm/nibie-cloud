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

export function ThemeSwitch({ lang = "id", showLabels = false }: { lang?: "en" | "id"; showLabels?: boolean }) {
  const mode = useSyncExternalStore(subscribeTheme, () => document.documentElement.dataset.preference, () => "system")
  return (
    <div role="group" aria-label={lang === "en" ? "Theme" : "Tema"} className="inline-flex shrink-0 rounded-md border bg-background p-0.5">
      {modes.map(([value, Icon, en, id]) => (
        <Button key={value} size={showLabels ? "sm" : "icon-xs"} variant="ghost" type="button" data-mode={value}
          aria-label={lang === "en" ? en : id} title={lang === "en" ? en : id}
          aria-pressed={mode === value}
          className={`rounded-sm text-muted-foreground aria-pressed:bg-secondary aria-pressed:text-foreground ${showLabels ? "min-h-11 sm:min-h-8 pointer-coarse:min-h-11" : "pointer-coarse:size-11"}`}
          onClick={() => {
            try { localStorage.setItem("nibie.theme", value) } catch { /* Session only. */ }
            document.dispatchEvent(new CustomEvent("cloud-preference", { detail: value }))
          }}>
          <Icon aria-hidden className={showLabels ? "hidden sm:block" : undefined} />
          {showLabels && (lang === "en" ? en : id)}
        </Button>
      ))}
    </div>
  )
}
