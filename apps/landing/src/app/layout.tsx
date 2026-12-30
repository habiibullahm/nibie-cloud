import { CLOUD_VIEWPORT } from "@hermes-cloud/ui/theme"
import type { Metadata, Viewport } from "next"
import { Bricolage_Grotesque, Onest } from "next/font/google"
import { SiteDocument } from "./site-document"
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, OG_IMAGE, SOCIAL_DESCRIPTION, SOCIAL_TITLE } from "@/lib/metadata"
import { SITE } from "@/lib/site"
import "./globals.css"

// Official wordmark and display type
const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  weight: ["600", "700"],
  display: "swap",
})

// Body, controls and interface headings
const onest = Onest({
  variable: "--font-onest",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
})

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: DEFAULT_TITLE, template: `%s · ${SITE.name}` },
  description: DEFAULT_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: SITE.name,
    title: SOCIAL_TITLE,
    description: SOCIAL_DESCRIPTION,
    url: "/",
    images: [OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: SOCIAL_TITLE,
    description: SOCIAL_DESCRIPTION,
    images: [{ url: OG_IMAGE.url, alt: OG_IMAGE.alt }],
  },
}

export const viewport: Viewport = CLOUD_VIEWPORT

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <SiteDocument className={`${bricolage.variable} ${onest.variable}`}>{children}</SiteDocument>
}
