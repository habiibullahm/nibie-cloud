import { ThemeSwitch } from "@hermes-cloud/ui/theme-switch"
import { SiteFooter as NibieFooter } from "@nibie/ui"
import { LEGAL_LINKS, NAV_LINKS, SITE, contactEmail } from "@/lib/site"

export function SiteFooter() {
  const email = contactEmail()
  return (
    <NibieFooter
      locale="id"
      product="cloud"
      homeHref="/"
      className="border-t"
      blurb="Hosting Hermes terkelola"
      columns={[
        {
          title: "Produk",
          links: [...NAV_LINKS, { label: "Masuk", href: SITE.signInUrl }],
        },
        {
          title: "Bantuan",
          links: [
            { label: "Dokumentasi", href: SITE.docsUrl },
            { label: "Changelog", href: `${SITE.docsUrl}/changelog` },
            { label: "Halaman kontak", href: "/kontak" },
            ...(email ? [{ label: email, href: `mailto:${email}` }] : []),
          ],
        },
        { title: "Legal", links: LEGAL_LINKS.map(({ label, href }) => ({ label, href })) },
      ]}
      copyright={`© 2026 ${SITE.operator}. Seluruh harga dalam Rupiah (IDR).`}
      bottom={<ThemeSwitch />}
    />
  )
}
