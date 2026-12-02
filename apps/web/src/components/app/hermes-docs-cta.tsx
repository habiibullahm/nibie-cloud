"use client"

import { BookOpen } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { useT } from "@/lib/i18n"

/** Points new customers to the hosted quickstart docs (served outside the dashboard basePath). */
export function HermesDocsCta() {
  const t = useT()

  return (
    <Card className="gap-0 py-4">
      <div className="flex flex-col gap-4 px-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 gap-3">
          <BookOpen className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="grid min-w-0 gap-1">
            <p className="type-label text-foreground">{t("New to Hermes?")}</p>
            <p className="text-sm text-muted-foreground">
              {t(
                "A step-by-step guide from deploying an instance and connecting an AI provider to getting your Telegram bot live."
              )}
            </p>
          </div>
        </div>
        <Button asChild variant="outline" size="sm" className="w-full shrink-0 sm:w-auto">
          <a href="/docs/quickstart">{t("Read the setup guide")}</a>
        </Button>
      </div>
    </Card>
  )
}