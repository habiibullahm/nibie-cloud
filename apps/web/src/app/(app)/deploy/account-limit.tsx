import Link from "next/link"
import { Info } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import type { BillingSubscription, Instance } from "@/lib/api"
import { subscriptionOfInstance } from "@/lib/billing"
import { useT } from "@/lib/i18n"
import { withPackageQuery } from "@/lib/plan-choice"
import { useLang } from "@/lib/prefs"
import { trialInfo, trialText } from "@/lib/trial"

/** Shown instead of the form when the account already has its instance: a paid plan is bought on that instance. */
export function AccountLimit({
  instances,
  pickedPlan,
  subscriptions,
}: {
  instances: Instance[] | undefined
  pickedPlan?: string
  subscriptions?: BillingSubscription[]
}) {
  const t = useT()
  const lang = useLang()
  const instance = instances?.find((i) => i.status !== "DELETING")
  const paid = instance ? subscriptionOfInstance(subscriptions, instance.id) : null
  const trial = instance && !paid ? trialInfo(instance) : null
  const billingHref = instance ? withPackageQuery(`/instances/${instance.id}/billing`, pickedPlan) : "/instances"
  return (
    <Alert className="max-w-2xl">
      <Info aria-hidden="true" />
      <AlertTitle>{t("You already have an agent")}</AlertTitle>
      <AlertDescription className="grid gap-2">
        <p>
          {paid && instance
            ? t("Your account has reached its number of agents. Manage or change the plan of {name} on its billing page. Its data stays.", { name: instance.name })
            : t("Your account has reached its number of agents. To get a paid plan, upgrade the agent you have. Its data stays.")}
        </p>
        {trial ? <p className="text-foreground">{trialText(trial, t, lang)}</p> : null}
        {pickedPlan && instance ? (
          <p className="text-foreground">
            {t("Your chosen plan ({plan}) is carried to your agent's billing page.", { plan: pickedPlan })}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2 pt-1">
          <Button asChild size="sm">
            {instance ? (
              <Link href={billingHref}>{paid ? t("Manage plan for this agent") : t("Upgrade this agent")}</Link>
            ) : (
              <Link href="/instances">{t("All instances")}</Link>
            )}
          </Button>
          {instance ? (
            <Button asChild size="sm" variant="outline">
              <Link href={`/instances/${instance.id}`}>{t("Open {name}", { name: instance.name })}</Link>
            </Button>
          ) : null}
        </div>
      </AlertDescription>
    </Alert>
  )
}
