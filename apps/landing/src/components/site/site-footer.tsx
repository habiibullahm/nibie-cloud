import { SiteFooter as NibieFooter } from "@nibie/ui"
import { LEGAL_LINKS, SITE, contactEmail } from "@/lib/site"

/** Nibie Cloud on the shared Nibie footer: Cloud's own columns first, then the other Nibie products. */
export function SiteFooter() {
  const email = contactEmail()
  return (
    <NibieFooter
      locale="id"
      product="cloud"
      homeHref="/"
      blurb={`Hosting terkelola untuk agent AI Hermes, oleh Nibie (${SITE.operator}). Satu container terisolasi untuk setiap pelanggan.`}
      columns={[
        {
          title: "Produk",
          links: [
            { label: "Fitur", href: "/#fitur" },
            { label: "Harga", href: "/harga" },
            { label: "Dokumentasi", href: SITE.docsUrl },
            { label: "Changelog", href: `${SITE.docsUrl}/changelog` },
            { label: "Masuk", href: SITE.signInUrl },
          ],
        },
        { title: "Legal", links: LEGAL_LINKS.map((l) => ({ label: l.label, href: l.href })) },
        {
          title: "Kontak",
          links: [
            ...(email ? [{ label: email, href: `mailto:${email}` }] : []),
            { label: "Halaman kontak", href: "/kontak" },
          ],
        },
      ]}
      copyright={`© 2026 ${SITE.operator}. Seluruh harga dalam Rupiah (IDR).`}
    />
  )
}
