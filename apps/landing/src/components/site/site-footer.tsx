import { ThemeSwitch } from "@hermes-cloud/ui/theme-switch"
import { SiteFooter as NibieFooter } from "@nibie/ui"
import { LEGAL_LINKS, EN_NAV_LINKS, NAV_LINKS, SITE, contactEmail } from "@/lib/site"

export function SiteFooter({ en = false }: { en?: boolean } = {}) {
  const email = contactEmail()
  return (
    <NibieFooter
      locale={en ? "en" : "id"}
      product="cloud"
      homeHref={en ? "/en" : "/"}
      className="border-t"
      blurb={en ? "Managed Hermes hosting" : "Hosting Hermes terkelola"}
      brandControls={
        <div className="mt-4">
          <ThemeSwitch showLabels lang={en ? "en" : "id"} />
        </div>
      }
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
            ...(email ? [{ label: email, href: `mailto:${email}` }] : []),
          ],
        },
        { title: "Legal", links: LEGAL_LINKS.map(({ label, href }, i) => ({ label: en ? ["Terms (ID)", "Refund policy (ID)", "Privacy (ID)"][i] ?? label : label, href })) },
      ]}
      copyright={`© 2026 ${SITE.operator}. ${en ? "Prices in Indonesian rupiah (IDR)." : "Seluruh harga dalam Rupiah (IDR)."}`}
      bottom={
        <a className="ui-link hit-area relative" href={en ? "/" : "/en"} lang={en ? "id" : "en"}>
          {en ? "Bahasa Indonesia" : "English"}
        </a>
      }
    />
  )
}
