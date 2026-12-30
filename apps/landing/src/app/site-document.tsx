"use client"

import { THEME_SCRIPT } from "@hermes-cloud/ui/theme"
import { usePathname } from "next/navigation"
import { SiteHeader } from "@/components/site/site-header"
import { SiteFooter } from "@/components/site/site-footer"
import { TrialNotice } from "@/components/site/trial-notice"

export function SiteDocument({ children, className }: { children: React.ReactNode; className: string }) {
  const en = usePathname() === "/en"
  return (
    <html lang={en ? "en" : "id"} suppressHydrationWarning className={className}>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body>
        <a
          href="#konten"
          className="sr-only rounded-sm bg-elevated px-4 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:ring-2 focus:ring-ring"
        >
          {en ? "Skip to content" : "Lewati ke konten"}
        </a>
        <SiteHeader en={en} />
        <TrialNotice en={en} />
        <main id="konten">{children}</main>
        <SiteFooter en={en} />
      </body>
    </html>
  )
}
