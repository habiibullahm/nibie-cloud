// Native browser chrome follows the same preference as the page.
export const CLOUD_VIEWPORT = { themeColor: "#0A0A0A", colorScheme: "light dark" } as const

// Runs in the head before CSS paints. The browser preference and resolved palette are distinct.
export const THEME_SCRIPT = `(() => {
  const root = document.documentElement
  const media = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null
  function syncChrome() {
    const meta = document.querySelector?.('meta[name="theme-color"]')
    if (meta) meta.content = getComputedStyle(root).getPropertyValue("--background").trim()
  }
  function apply(value) {
    const mode = value === "light" || value === "dark" ? value : "system"
    root.dataset.preference = mode
    root.dataset.theme = mode === "system" ? (media && !media.matches ? "light" : "dark") : mode
    if (document.readyState !== "loading") syncChrome()
    document.dispatchEvent?.(new Event("cloud-theme"))
  }
  function load() {
    let value
    try { value = localStorage.getItem("nibie.theme") } catch {}
    apply(value)
  }
  document.addEventListener?.("DOMContentLoaded", syncChrome)
  load()
  media?.addEventListener("change", () => apply(root.dataset.preference))
  document.addEventListener?.("cloud-preference", event => apply(event.detail))
  if (typeof window !== "undefined") {
    window.addEventListener("storage", load)
    window.addEventListener("pageshow", event => { if (event.persisted) load() })
  }
})()`
