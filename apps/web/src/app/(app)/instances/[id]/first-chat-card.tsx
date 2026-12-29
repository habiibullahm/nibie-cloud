"use client"

import Link from "next/link"
import { Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useMobileAccess, useProvider, useTelegram } from "@/hooks/use-hermes"
import type { Instance } from "@/lib/api/types"
import { useT } from "@/lib/i18n"
import { quickstartDone, telegramStep, webAccessReady } from "@/lib/quickstart"

/** The one next step towards a first reply. Hidden once the customer already chats through Web & Mobile only. */
export function FirstChatCard({ instance }: { instance: Instance }) {
  const t = useT()
  const provider = useProvider(instance.id)
  const telegram = useTelegram(instance.id)
  const mobile = useMobileAccess(instance.id)
  if (!quickstartDone(instance, provider.data, telegram.data).provider || !telegram.data) return null
  const step = telegramStep(telegram.data)
  if (step === "connect" && (mobile.isLoading || (mobile.data && !mobile.data.unavailableReason))) return null
  const settings = `/instances/${instance.id}/configuration?tab=telegram`

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>
          {step === "connect" ? t("Start chatting on Telegram") : step === "restart" ? t("One step left: restart Hermes") : telegram.data.verified ? t("Hermes is on Telegram") : t("Test your Telegram bot")}
        </CardTitle>
        <CardDescription>
          {step === "connect"
            ? t("Hermes is running. Create a bot in Telegram, paste its token, and send your first message.")
            : step === "restart"
              ? t("Your Telegram bot is saved. Hermes answers there after a restart.")
              : t("Say hi to @{bot} to get your first reply.", { bot: telegram.data.botUsername ?? "" })}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {step === "open" ? (
          <Button asChild variant={webAccessReady(mobile.data) ? "outline" : "default"}>
            <a href={`https://t.me/${telegram.data.botUsername}`} target="_blank" rel="noreferrer">
              <Send aria-hidden="true" />
              {t("Open the bot in Telegram")}
            </a>
          </Button>
        ) : (
          <Button asChild variant={webAccessReady(mobile.data) ? "outline" : "default"}>
            <Link href={settings}>
              <Send aria-hidden="true" />
              {step === "connect" ? t("Connect Telegram") : t("Restart to finish")}
            </Link>
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
