"use client"

import { Check, CircleX, Clock, Loader2, RefreshCw, TriangleAlert } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { InstanceImageInfo } from "@/lib/api/types"
import { useT } from "@/lib/i18n"

/** Customer-facing managed Hermes image status. Customers never run upgrades themselves. */
export function ImageVersionCard({ info }: { info?: InstanceImageInfo }) {
  const t = useT()
  if (!info) return null
  const Icon =
    info.status === "up_to_date" ? Check
      : info.status === "updating" ? Loader2
        : info.status === "update_failed" ? CircleX
          : info.status === "update_available" ? RefreshCw
            : Clock
  const label =
    info.status === "up_to_date" ? t("Up to date")
      : info.status === "updating" ? t("Updating...")
        : info.status === "update_failed" ? t("Update failed")
          : t("Update available")
  const tone = info.status === "up_to_date" ? "text-foreground" : info.status === "update_failed" ? "text-destructive" : "text-foreground"
  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>{t("Hermes version")}</CardTitle>
        <CardDescription>{t("Managed by Nibie Cloud. No SSH, Docker, or manual package updates are needed.")}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1 rounded-sm border px-4 py-3">
            <span className="type-label text-muted-foreground">{t("Current version")}</span>
            <span className="type-mono break-all">{info.currentLabel}</span>
          </div>
          <div className="grid gap-1 rounded-sm border px-4 py-3">
            <span className="type-label text-muted-foreground">{t("Available stable version")}</span>
            <span className="type-mono break-all">{info.stableLabel}</span>
          </div>
        </div>

        <p className={`flex items-center gap-2 ${tone}`}>
          <Icon className={info.status === "updating" ? "size-4 shrink-0 animate-spin" : "size-4 shrink-0"} aria-hidden="true" />
          <span className="type-label">{label}</span>
          {info.status === "update_failed" && info.errorCode ? (
            <span className="type-mono text-muted-foreground">({info.errorCode})</span>
          ) : null}
        </p>

        {info.status === "update_available" ? (
          <p className="text-muted-foreground">
            {t("The Nibie Cloud team can update this instance to the approved version. You do not need to do anything technical.")}
          </p>
        ) : null}
        {info.status === "updating" ? (
          <p className="flex items-start gap-2 rounded-sm border px-4 py-3 text-muted-foreground">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              {t("Your instance may be briefly unavailable while the update runs (usually a few minutes). Data, configuration, conversations, memories, skills, and connected channels are kept and reconnect automatically.")}
            </span>
          </p>
        ) : null}
        {info.status === "update_failed" ? (
          <p className="text-muted-foreground">
            {t("The previous version was restored automatically. The Nibie Cloud team will review the failure before trying again.")}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3 border-t pt-4 text-muted-foreground">
          <span className="type-label text-foreground">Web &amp; Mobile Access</span>
          {info.webMobileSupported ? (
            <span className="inline-flex items-center gap-2">
              <Check className="size-4 shrink-0" aria-hidden="true" />
              {t("Supported on this version")}
            </span>
          ) : (
            <span className="inline-flex items-center gap-2">
              <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
              {t("Not supported on this version")}
            </span>
          )}
          {!info.webMobileSupported && info.stableWebMobileSupported ? (
            <span className="text-muted-foreground">{t("The available stable version supports Web & Mobile Access.")}</span>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}
