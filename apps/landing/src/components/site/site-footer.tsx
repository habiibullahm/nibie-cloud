import { SiteFooter as NibieFooter } from "@nibie/ui"
import { EN_NAV_LINKS, NAV_LINKS, SITE, contactEmail } from "@/lib/site"

export function SiteFooter({ en = false }: { en?: boolean } = {}) {
  const email = contactEmail()
  return (
    <NibieFooter
      locale={en ? "en" : "id"}
      product="cloud"
      homeHref={en ? "/en" : "/"}
      className="border-t"
      blurb={en ? "Managed Hermes hosting" : "Hosting Hermes terkelola"}
      columns={[
        {
          title: en ? "Product" : "Produk",
          links: [...(en ? EN_NAV_LINKS : NAV_LINKS), { label: en ? "Sign in" : "Masuk", href: SITE.signInUrl }],
        },
        {
          title: en ? "Support" : "Bantuan",
          links: [
            { label: en ? "Documentation (ID)" : "Dokumentasi", href: SITE.docsUrl },
            { label: "Changelog", href: `${SITE.docsUrl}/changelog` },
            { label: en ? "Contact (ID)" : "Halaman kontak", href: "/kontak" },
            { label: en ? "Refund policy (ID)" : "Kebijakan Refund", href: "/kebijakan-refund" },
            ...(email ? [{ label: email, href: `mailto:${email}` }] : []),
          ],
        },
      ]}
      legal={[
        { label: en ? "Terms (ID)" : "Ketentuan", href: "/syarat-layanan" },
        { label: en ? "Privacy (ID)" : "Privasi", href: "/kebijakan-privasi" },
      ]}
      bottom={en ? "Prices in Indonesian rupiah (IDR)." : "Seluruh harga dalam Rupiah (IDR)."}
    />
  )
}
