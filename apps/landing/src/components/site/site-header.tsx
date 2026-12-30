"use client"

import { useEffect } from "react"
import { SiteHeader as NibieHeader } from "@nibie/ui"
import { ThemeSwitch } from "@hermes-cloud/ui/theme-switch"
import { Button } from "@/components/ui/button"
import { EN_NAV_LINKS, NAV_LINKS, SITE } from "@/lib/site"

/**
 * Nibie Cloud on the shared Nibie header from @nibie/ui: lockup, Products panel and phone menu (native popovers).
 * Colors come from this app's DESIGN.md tokens through the mapping in globals.css.
 */
export function SiteHeader({ en = false }: { en?: boolean } = {}) {
  // Dismiss native phone menu on same-page anchor clicks and mark header scrolled state.
  useEffect(() => {
    const menu = document.getElementById("nibie-menu")
    function dismiss(event: MouseEvent) {
      if (event.target instanceof Element && event.target.closest("a[href]")) menu?.hidePopover()
    }
    menu?.addEventListener("click", dismiss)

    const header = document.querySelector<HTMLElement>('header[data-product="cloud"]')
    function syncScroll() {
      if (!header) return
      if (window.scrollY > 12) header.dataset.scrolled = "true"
      else delete header.dataset.scrolled
    }
    syncScroll()
    window.addEventListener("scroll", syncScroll, { passive: true })

    return () => {
      menu?.removeEventListener("click", dismiss)
      window.removeEventListener("scroll", syncScroll)
    }
  }, [])

  return (
    <NibieHeader
      locale={en ? "en" : "id"}
      product="cloud"
      homeHref={en ? "/en" : "/"}
      sticky
      navLabel={en ? "Main" : "Utama"}
      // /docs is a separate app; every link is a plain anchor in the shared header.
      nav={[...(en ? EN_NAV_LINKS : NAV_LINKS).map((l) => ({ label: l.label, href: l.href })), { label: en ? "Docs" : "Dokumentasi", href: SITE.docsUrl }]}
      actions={
        <>
          <div className="hidden lg:flex"><ThemeSwitch lang={en ? "en" : "id"} /></div>
          <Button asChild variant="secondary" className="hidden sm:inline-flex">
            <a href={SITE.signInUrl}>{en ? "Sign in" : "Masuk"}</a>
          </Button>
        </>
      }
      menuExtra={
        <Button asChild variant="secondary" className="w-full sm:hidden">
          <a href={SITE.signInUrl}>{en ? "Sign in" : "Masuk"}</a>
        </Button>
      }
    />
  )
}
