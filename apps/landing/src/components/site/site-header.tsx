"use client"

import { SiteSearch } from "./site-search";
import { useEffect } from "react"
import { SiteHeader as NibieHeader } from "@nibie/ui"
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

  const links = [...(en ? EN_NAV_LINKS : NAV_LINKS).map((l) => ({ label: l.label, href: l.href })), { label: en ? "Docs" : "Dokumentasi", href: SITE.docsUrl }]
  return (
    <NibieHeader
      productsButton="icon"
      search={{
        label: en ? "Search" : "Cari",
        shortcut: "⌘ K",
        content: <SiteSearch links={links} pages={en ? "Pages" : "Halaman"} products={en ? "Products" : "Produk"} empty={en ? "No results" : "Tidak ada hasil"} />,
      }}
      locale={en ? "en" : "id"}
      product="cloud"
      homeHref={en ? "/en" : "/"}
      sticky
      navLabel={en ? "Main" : "Utama"}
      // /docs is a separate app; every link is a plain anchor in the shared header.
      nav={links}
      languages={[
        { locale: "id", code: "ID", href: "/" },
        { locale: "en", code: "EN", href: "/en" },
      ]}
      actions={
        <>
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
