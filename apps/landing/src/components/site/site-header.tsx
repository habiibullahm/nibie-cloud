import { SiteHeader as NibieHeader } from "@nibie/ui"
import { ThemeSwitch } from "@hermes-cloud/ui/theme-switch"
import { Button } from "@/components/ui/button"
import { NAV_LINKS, SITE } from "@/lib/site"

/**
 * Nibie Cloud on the shared Nibie header from @nibie/ui: lockup, Products panel and phone menu (native popovers).
 * Colors come from this app's DESIGN.md tokens through the mapping in globals.css.
 */
export function SiteHeader() {
  return (
    <NibieHeader
      locale="id"
      product="cloud"
      homeHref="/"
      sticky={false}
      navLabel="Utama"
      // /docs is a separate app; every link is a plain anchor in the shared header.
      nav={[...NAV_LINKS.map((l) => ({ label: l.label, href: l.href })), { label: "Dokumentasi", href: SITE.docsUrl }]}
      actions={
        <>
          <div className="hidden lg:flex"><ThemeSwitch /></div>
          <Button asChild variant="secondary" className="hidden sm:inline-flex">
            <a href={SITE.signInUrl}>Masuk</a>
          </Button>
        </>
      }
      menuExtra={
        <Button asChild variant="secondary" className="w-full sm:hidden">
          <a href={SITE.signInUrl}>Masuk</a>
        </Button>
      }
    />
  )
}
