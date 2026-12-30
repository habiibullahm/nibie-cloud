import type { Metadata } from "next"
import { SITE } from "@/lib/site"

export const DEFAULT_TITLE = `${SITE.name} — Hosting Agent AI Hermes Tanpa VPS`
export const DEFAULT_DESCRIPTION =
  "Jalankan agent AI Hermes tanpa VPS. Webapp, Hermes Mobile, dan Telegram opsional. Hosting Rp 10.000 di bulan pertama, lalu Rp 25.000 per bulan."

export const SOCIAL_TITLE = `${SITE.name} — Hosting Hermes untuk Asisten AI Pribadi`
export const SOCIAL_DESCRIPTION =
  "Jalankan Hermes tanpa mengurus server. Akses asisten AI dari web, aplikasi seluler, atau Telegram. Pemakaian AI ditagih terpisah."

export const OG_IMAGE = {
  url: new URL("/og-image.png?v=2", SITE.url).href,
  width: 1200,
  height: 630,
  type: "image/png",
  alt: "Nibie Cloud — Asisten AI pribadi. Selalu aktif.",
} as const

export function pageMetadata(options: {
  title: string
  description: string
  path?: string
  index?: boolean
}): Metadata {
  const fullTitle = `${options.title} · ${SITE.name}`
  return {
    title: options.title,
    description: options.description,
    ...(options.path ? { alternates: { canonical: options.path } } : {}),
    ...(options.index === false ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      type: "website",
      locale: "id_ID",
      siteName: SITE.name,
      title: fullTitle,
      description: options.description,
      ...(options.path ? { url: options.path } : {}),
      images: [OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description: options.description,
      images: [{ url: OG_IMAGE.url, alt: OG_IMAGE.alt }],
    },
  }
}
