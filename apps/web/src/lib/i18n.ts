import { createContext, useContext } from "react"
import { ID } from "./i18n-id"
import { useLang, type Lang } from "./prefs"

export type Vars = Record<string, string | number>

/**
 * English is the source text and the key; ID maps it to Bahasa Indonesia. A missing entry falls back to English
 * (test/i18n.test.ts fails on any literal passed to t() without one). `{name}` placeholders are filled from `vars`.
 */
export function translate(lang: Lang, text: string, vars?: Vars): string {
  const s = lang === "id" ? (ID[text] ?? text) : text
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s
}

export type T = (text: string, vars?: Vars) => string

/** Pins a subtree to one language whatever the viewer's switch says: the admin panel is Bahasa only (AdminGate). */
const FixedLangContext = createContext<Lang | null>(null)
export const FixedLang = FixedLangContext.Provider

/** The language text is shown in: the pinned one (`FixedLang`) when there is one, else the viewer's switch. */
export function useLocale(): Lang {
  const chosen = useLang()
  return useContext(FixedLangContext) ?? chosen
}

export function useT(): T {
  const lang = useLocale()
  return (text, vars) => translate(lang, text, vars)
}
