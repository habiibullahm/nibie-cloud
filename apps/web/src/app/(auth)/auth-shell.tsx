"use client"

import { Box, Layers, Smartphone } from "lucide-react"
import { usePathname } from "next/navigation"
import type { ReactNode } from "react"
import { Brand } from "@/components/app/brand"
import { PreferenceToggles } from "@/components/app/preference-toggles"
import { useLang } from "@/lib/prefs"

const SPLIT_PATHS = new Set(["/sign-in", "/register", "/dashboard/sign-in", "/dashboard/register"])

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

  const brandRow = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Brand href="/sign-in" />
      <PreferenceToggles showTheme={false} />
    </div>
  )

  if (!split) {
    return (
      <div className="flex min-h-dvh flex-col">
        <div className="mx-auto w-full max-w-sm px-4 pt-4">{brandRow}</div>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-4">
          <main className="w-full max-w-sm">{children}</main>
          <p className="max-w-sm text-center text-muted-foreground">
            {copy.mobileNote}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-dvh flex-col min-[860px]:grid min-[860px]:grid-cols-[minmax(0,1.08fr)_minmax(26rem,0.92fr)] min-[860px]:grid-rows-[auto_1fr]">
      <div className="px-4 pt-3 min-[860px]:border-r min-[860px]:bg-card min-[860px]:px-6 min-[860px]:pt-4 lg:px-8 xl:px-10">
        {brandRow}
      </div>
      <aside className="hidden flex-col justify-center border-r bg-card px-6 pb-4 min-[860px]:flex lg:px-8 xl:px-10">

        <div className="my-auto max-w-[34rem] py-3">
          <h2 className="type-h2">
            {copy.headline}
          </h2>
          <p className="type-lead mt-3 max-w-[30rem] text-muted-foreground">
            {copy.lead}
          </p>

          <ul className="mt-4 grid list-none gap-3 p-0">
            {copy.points.map(({ Icon, title, body }) => (
              <li key={title} className="grid grid-cols-[2rem_1fr] items-start gap-3">
                <span className="grid size-8 place-items-center rounded-md border border-border bg-background text-foreground">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="type-section">
                    {title}
                  </h3>
                  <p className="mt-1 text-sm leading-[1.5] text-muted-foreground">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <a
          href="https://cloud.nibie.app"
          className="inline-flex min-h-11 w-fit items-center text-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {copy.backHome}
        </a>
      </aside>

      <main className="flex min-w-0 flex-1 items-center justify-center px-4 py-3 min-[860px]:col-start-2 min-[860px]:row-span-2 min-[860px]:row-start-1">
        <div className="w-full max-w-sm min-w-0">{children}</div>
      </main>
    </div>
  )
}
