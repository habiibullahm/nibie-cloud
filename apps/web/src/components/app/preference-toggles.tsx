"use client"

import { ThemeSwitch } from "@hermes-cloud/ui/theme-switch"
import { useT } from "@/lib/i18n"
import { setLang, useLang, type Lang } from "@/lib/prefs"
import { cn } from "@/lib/utils"

const LANGS: { value: Lang; short: string; name: string }[] = [
  { value: "id", short: "ID", name: "Bahasa Indonesia" },
  { value: "en", short: "EN", name: "English" },
]

/** Theme and language switches. Used in the navigation rail and on the Account page. */
export function PreferenceToggles({ className, showTheme = true }: { className?: string; showTheme?: boolean }) {
  const t = useT()
  const lang = useLang()
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div role="group" aria-label={t("Language")} className="flex rounded-sm border border-input p-0.5">
        {LANGS.map((l) => (
          <button
            key={l.value}
            type="button"
            lang={l.value}
            aria-label={`${l.short}, ${l.name}`}
            aria-pressed={lang === l.value}
            onClick={() => setLang(l.value)}
            className={cn(
              "hit-area relative rounded-xs px-2 py-1 type-label text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
              lang === l.value && "bg-secondary text-foreground"
            )}
          >
            {l.short}
          </button>
        ))}
      </div>
      {showTheme && <ThemeSwitch lang={lang} />}
    </div>
  )
}
