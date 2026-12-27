"use client"

import { Box, Layers, Smartphone } from "lucide-react"
import { usePathname } from "next/navigation"
import type { CSSProperties, ReactNode } from "react"
import { Brand } from "@/components/app/brand"
import { PreferenceToggles } from "@/components/app/preference-toggles"
import { useLang } from "@/lib/prefs"

const SPLIT_PATHS = new Set(["/sign-in", "/register", "/dashboard/sign-in", "/dashboard/register"])

// Keeps the shared Brand lockup legible on the fixed dark left panel in both light and dark themes.
const DARK_PANEL_VARS = {
  "--foreground": "#f3f4f6",
  "--hc-identity-cloud": "#4ca5de",
  colorScheme: "dark",
} as CSSProperties

const COPY = {
  id: {
    headline: "Agent AI Hermes kamu di cloud, tanpa urus server.",
    lead: "Setiap akun mendapat container dan volume khusus yang siap dipakai di Web dan Mobile.",
    points: [
      {
        Icon: Box,
        title: "Container dan volume terisolasi",
        body: "Satu container khusus dan satu volume penyimpanan per instance.",
      },
      {
        Icon: Smartphone,
        title: "Akses Web, Mobile, dan Telegram",
        body: "Lanjutkan percakapan dari browser atau aplikasi mobile. Telegram bersifat opsional.",
      },
      {
        Icon: Layers,
        title: "Model siap pakai lewat Nibie",
        body: "Kelola akses model, pemakaian, dan tagihan langsung dari satu dasbor.",
      },
    ],
    mobileNote: "Container Hermes khusus, siap di Web dan Mobile.",
    backHome: "Kembali ke cloud.nibie.app",
  },
  en: {
    headline: "Your own Hermes AI agent in the cloud, without managing a server.",
    lead: "Each instance runs in its own isolated container with a dedicated volume, ready on Web and Mobile.",
    points: [
      {
        Icon: Box,
        title: "Isolated container and volume",
        body: "One dedicated container and storage volume per instance.",
      },
      {
        Icon: Smartphone,
        title: "Web, Mobile, and optional Telegram",
        body: "Continue conversations from the browser or mobile app. Telegram is optional.",
      },
      {
        Icon: Layers,
        title: "Models ready through Nibie",
        body: "Manage model access, usage, and billing from one dashboard.",
      },
    ],
    mobileNote: "Your own AI agent in the cloud, ready on Web and Mobile.",
    backHome: "Back to cloud.nibie.app",
  },
} as const

export function AuthShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const lang = useLang()
  const normalized = pathname.replace(/\/+$/, "") || "/"
  const split = SPLIT_PATHS.has(normalized)
  const copy = COPY[lang === "en" ? "en" : "id"]

  if (!split) {
    return (
      <div className="flex min-h-dvh flex-col">
        <header className="flex justify-center px-4 pt-12">
          <Brand href="/sign-in" />
        </header>
        <div className="flex flex-1 flex-col items-center justify-center gap-8 px-4 py-8">
          <main className="w-full max-w-sm">{children}</main>
          <p className="max-w-sm text-center text-muted-foreground">
            Your own AI agent in the cloud, ready on Web and Mobile. Telegram is optional.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-dvh flex-col min-[860px]:grid min-[860px]:grid-cols-[minmax(0,1.08fr)_minmax(26rem,0.92fr)] min-[860px]:grid-rows-[auto_1fr]">
      <div
        className="border-b border-[#2a2f34] bg-[#0b0d0f] px-4 py-3.5 text-[#f3f4f6] min-[860px]:hidden"
        style={DARK_PANEL_VARS}
      >
        <Brand href="/sign-in" />
        <p className="mt-2 max-w-[26rem] text-[0.8125rem] leading-[1.45] text-[#9ca3aa]">
          {copy.mobileNote}
        </p>
      </div>

      <aside
        className="hidden min-h-dvh flex-col justify-between border-r border-[#2a2f34] bg-[#0b0d0f] px-10 py-10 text-[#f3f4f6] min-[860px]:col-start-1 min-[860px]:row-span-2 min-[860px]:row-start-1 min-[860px]:flex xl:px-14"
        style={DARK_PANEL_VARS}
      >
        <Brand href="/sign-in" />

        <div className="max-w-[34rem] py-8">
          <span className="mb-5 block h-[2px] w-8 bg-[#4ca5de]" aria-hidden="true" />
          <h2 className="font-heading text-[clamp(1.875rem,2.4vw+0.6rem,2.75rem)] leading-[1.08] font-semibold tracking-[-0.02em] text-balance text-[#f3f4f6]">
            {copy.headline}
          </h2>
          <p className="mt-4 max-w-[30rem] text-base leading-[1.55] text-[#9ca3aa]">
            {copy.lead}
          </p>

          <ul className="mt-9 grid list-none gap-5 p-0">
            {copy.points.map(({ Icon, title, body }) => (
              <li key={title} className="grid grid-cols-[2rem_1fr] items-start gap-3">
                <span className="grid size-8 place-items-center rounded-md border border-[#2a2f34] bg-[#14171a] text-[#4ca5de]">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-sans text-[0.9375rem] leading-[1.3] font-semibold text-[#f3f4f6]">
                    {title}
                  </h3>
                  <p className="mt-1 text-sm leading-[1.5] text-[#9ca3aa]">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <a
          href="https://cloud.nibie.app"
          className="inline-flex min-h-11 w-fit items-center text-sm text-[#9ca3aa] underline-offset-4 transition-colors hover:text-[#f3f4f6] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f3f4f6]"
        >
          {copy.backHome}
        </a>
      </aside>

      <header className="flex h-14 min-w-0 items-center justify-end px-4 sm:px-6 min-[860px]:col-start-2 min-[860px]:row-start-1">
        <PreferenceToggles />
      </header>

      <main className="flex w-full min-w-0 flex-1 items-start justify-center px-4 pt-4 pb-12 sm:items-center sm:py-8 min-[860px]:col-start-2 min-[860px]:row-start-2 min-[860px]:min-h-0 min-[860px]:overflow-y-auto">
        <div className="w-full max-w-sm min-w-0">{children}</div>
      </main>
    </div>
  )
}
