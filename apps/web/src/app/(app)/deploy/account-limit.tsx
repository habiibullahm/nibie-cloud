import Link from "next/link"
import { Info } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import type { Instance } from "@/lib/api"
import { useT } from "@/lib/i18n"

/** Shown instead of the form when the account already has its instance: a paid plan is bought on that instance. */
export function AccountLimit({ instances }: { instances: Instance[] | undefined }) {
  const t = useT()
  const instance = instances?.find((i) => i.status !== "DELETING")
  return (
    <Alert className="max-w-2xl">
      <Info aria-hidden="true" />
      <AlertTitle>{t("You already have an agent")}</AlertTitle>
      <AlertDescription>
        <p>{t("Your account has reached its number of agents. To get a paid plan, upgrade the agent you have. Its data stays.")}</p>
        <div className="pt-2">
          <Button asChild size="sm">
            {instance ? (
              <Link href={`/instances/${instance.id}/billing`}>{t("Upgrade this agent")}</Link>
            ) : (
              <Link href="/instances">{t("All instances")}</Link>
            )}
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  )
}
