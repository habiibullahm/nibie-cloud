import Link from "next/link"
import { Button } from "@/components/ui/button"
import { copyWithToast } from "@/lib/copy"
import { useT } from "@/lib/i18n"

export function ReplyExample({ id }: { id: string }) {
  const t = useT()
  const message = t("Write a short customer reply. The order ships tomorrow morning. The tracking number will follow.")
  return (
    <details className="min-w-0 border-t text-sm">
      <summary className="cursor-pointer py-3 font-medium">{t("Try a message and check the reply")}</summary>
      <div className="grid gap-3 pb-3">
        <blockquote className="border-l pl-3">{message}</blockquote>
        <Button type="button" variant="outline" size="sm" className="justify-self-start"
          onClick={() => void copyWithToast(message, t("Sample message"), t)}>
          {t("Copy message")}
        </Button>
        <p>{t("Paste it in the chat. Check both details before using the draft. Paid models may use credit.")}</p>
        <p className="text-muted-foreground">
          {t("No reply?")}{" "}
          <Link className="text-foreground underline underline-offset-4" href={`/instances/${id}/configuration?tab=provider`}>{t("Check AI settings")}</Link>
          {" · "}<Link className="text-foreground underline underline-offset-4" href={`/support/tickets/new?agent=${encodeURIComponent(id)}`}>{t("Contact support")}</Link>
        </p>
      </div>
    </details>
  )
}
