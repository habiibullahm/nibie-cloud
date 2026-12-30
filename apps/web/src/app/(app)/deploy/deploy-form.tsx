"use client"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"
import { Info, Rocket, TriangleAlert } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { KeyValue } from "@/components/app/key-value"
import { ModelUpsell } from "@/components/app/model-upsell"
import { CreditValueLine } from "@/components/app/plan-offer"
import { QueryFallback } from "@/components/app/query-fallback"
import { useActionConfirmation } from "@/components/app/action-confirmation"
import { RouterModelList } from "@/components/app/router-model-list"
import { PageHeader, SectionTitle } from "@/components/app/page-header"
import { PreviewNote } from "@/components/app/preview-note"
import { PayButton, usePay } from "@/components/app/pay-button"
import { WaitlistJoin } from "@/components/app/waitlist-join"
import { errorMessage, useAiAccount, useAiModels, useApiMode, useCheckout, useCreateInstance, useInstances, usePlans, useRegions, useSubscriptions } from "@/hooks/use-hermes"
import { ApiError, type CheckoutResult } from "@/lib/api"
import { firstChargeIdr, firstMonthText, isPendingPurchase, payableUrl } from "@/lib/billing"
import { creditValueIdr } from "@/lib/credit-value"
import { cn } from "@/lib/utils"
import { formatCpu, formatMb, formatPriceIdr, formatUsdAmount } from "@/lib/format"
import { alternativePaidPlan, matchPlan, normalizePackageParam } from "@/lib/plan-choice"
import { visiblePlans } from "@/lib/plan-visibility"
import { FREE_TRIAL_CLOSES_AT, FREE_TRIAL_DEADLINE, freeTrialClosed, useTrialClosed } from "@/lib/trial-cutoff"
import { useT } from "@/lib/i18n"
import { useLang } from "@/lib/prefs"
import { AccountLimit } from "./account-limit"
import { keyForBody, type KeySlot } from "./idempotency-key"
import { resolveDeployPlans } from "./initial-plan"
import { keepModel } from "./model-choice"
import { validateInstanceName } from "./validate-name"
const ALT_FAILURE_CODES = new Set(["free_trial_closed", "free_trial_used", "capacity_full", "plan_sold_out"])
export function DeployForm() {
  const t = useT()
  const lang = useLang()
  const router = useRouter()
  const plans = usePlans()
  const instances = useInstances()
  const regions = useRegions()
  const create = useCreateInstance()
  const checkout = useCheckout()
  const idrPerUsd = useAiAccount().data?.rate.idrPerUsd ?? null
  // One key per request body: a double submit or retry cannot provision twice (PRD §15.8), but a changed name, plan or model starts a new order.
  const keySlot = useRef<KeySlot | null>(null)
  // "Deploy again" on an expired order links here with its name and plan (lib/billing deployAgainHref).
  const search = useSearchParams()
  const pickedQuery = search.get("package") ?? search.get("plan")
  const [name, setName] = useState(() => search.get("name") ?? "")
  const [touched, setTouched] = useState(false)
  const [regionId, setRegionId] = useState<string>("")
  const [planId, setPlanId] = useState<string>(() => search.get("plan") ?? "")
  // A new checkout expires every other unpaid invoice (backend BillingService.checkout), so say so before it happens.
  const subs = useSubscriptions()
  const openOrder = subs.data?.find((s) => isPendingPurchase(s) && payableUrl(s.latestPayment) !== null)
  const openOrderUrl = openOrder ? payableUrl(openOrder.latestPayment) : null
  // Regions are sample data and the create call never sends one, so customers do not see the choice.
  const showRegion = useApiMode() === "live"
  // PRD §4.2: only advertise regions the scheduler can place an instance in.
  const placeable = useMemo(() => regions.data?.filter((r) => r.hasCapacity) ?? [], [regions.data])
  const region = placeable.find((r) => r.id === (regionId || placeable[0]?.id))
  const regionReady = !showRegion || region !== undefined
  // Pro plans are hidden while HIDE_PRO_PLANS is on (the backend already omits them; this also covers mock previews).
  const clockClosed = useTrialClosed()
  const [hadFreeSelection, setHadFreeSelection] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const catalog = useMemo(() => visiblePlans(plans.data ?? []), [plans.data])
  const { availablePlans, openPlans, freePlan, hasPaidPlans, freeFull, freeClosed, pickedFreeQuery, selected, plan, fallback } = resolveDeployPlans(catalog, {
    clockClosed,
    pickedQuery,
    planId,
    hadFreeSelection,
    plansError: plans.isError,
  })
  if (!freeClosed && selected?.monthlyPriceIdr === null && !hadFreeSelection) {
    setHadFreeSelection(true)
  }
  const pickedPlanObj = matchPlan(availablePlans, pickedQuery)
  const pickedPlanLabel = pickedFreeQuery && freeClosed ? undefined : (pickedPlanObj?.name ?? (normalizePackageParam(pickedQuery) || undefined))
  const selectedAlt = selected && !selected.available && !plans.isError ? alternativePaidPlan(availablePlans, selected.id) : null
  const visible = expanded || fallback || !plan ? availablePlans : [plan]
  const reasons = {
    account_limit: "You already have an agent",
    trial_used: "Trial already used",
    trial_closed: "Registration closed",
    slots_full: "Free slots full",
    infrastructure_full: "Capacity full",
    sold_out: "Sold out right now",
    unknown: "Could not check yet",
    available: "Available",
  }
  const aiModels = useAiModels(plan?.id)
  const [model, setModel] = useState("")
  const chosenModel = keepModel(model, aiModels.isError ? undefined : aiModels.data?.models)
  const chosen = aiModels.data?.models.find((m) => m.id === chosenModel)
  const nameError = validateInstanceName(name)
  const priced = plan !== undefined && plan.monthlyPriceIdr !== null
  // No choice to make: the balance pays when it covers the price, otherwise QRIS (owner decision 2026-11-20).
  const { pay, covers, paying, confirm } = usePay()
  const confirmAction = useActionConfirmation()
  // After a balance payment the backend has already created the instance: open its overview.
  const openPaid = (r: CheckoutResult) => router.push(r.subscription.instanceId ? `/instances/${r.subscription.instanceId}` : "/instances")
  const fromBalance = priced && covers(plan ? firstChargeIdr(plan) : null)
  const busy = create.isPending || checkout.isPending || paying
  const dismissFreeConfirm = useRef<(() => void) | null>(null)
  const { refetch: refetchPlans, dataUpdatedAt: plansUpdatedAt } = plans
  const failure = create.error ?? checkout.error
  const failureCode = failure instanceof ApiError ? failure.code : null
  const failureAlt = failureCode && ALT_FAILURE_CODES.has(failureCode) ? alternativePaidPlan(availablePlans, plan?.id) : null
  useEffect(() => {
    if (freeClosed) {
      dismissFreeConfirm.current?.()
      dismissFreeConfirm.current = null
    }
  }, [freeClosed])
  useEffect(() => {
    if (hasPaidPlans && clockClosed && !busy && plansUpdatedAt > 0 && plansUpdatedAt < FREE_TRIAL_CLOSES_AT) {
      void refetchPlans({ cancelRefetch: false })
    }
  }, [hasPaidPlans, clockClosed, busy, plansUpdatedAt, refetchPlans])
  useEffect(() => {
    const onResume = () => {
      if (busy) return
      const now = Date.now()
      const stale = now - plansUpdatedAt >= 15_000
      const crossedCutoff = hasPaidPlans && freeTrialClosed(now) && plansUpdatedAt > 0 && plansUpdatedAt < FREE_TRIAL_CLOSES_AT
      if (stale || crossedCutoff) void refetchPlans({ cancelRefetch: false })
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") onResume()
    }
    window.addEventListener("pageshow", onResume)
    window.addEventListener("focus", onResume)
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      window.removeEventListener("pageshow", onResume)
      window.removeEventListener("focus", onResume)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [busy, hasPaidPlans, plansUpdatedAt, refetchPlans])
  const resetErrors = () => {
    if (create.error) create.reset()
    if (checkout.error) checkout.reset()
  }
  const choosePlan = (id: string) => {
    resetErrors()
    setHadFreeSelection(freePlan?.id === id)
    setPlanId(id)
    setModel("")
  }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (busy || plans.isFetching || nameError || !plan || !regionReady) return
    if (!priced && hasPaidPlans && freeTrialClosed()) {
      void refetchPlans({ cancelRefetch: false })
      return
    }
    keySlot.current = keyForBody(keySlot.current, { name: name.trim(), planId: plan.id, model: chosenModel })
    const idempotencyKey = keySlot.current.key
    if (priced) {
      // A paid plan: the backend creates the instance only after the first payment (QRIS confirmed, or the balance).
      // The same Idempotency-Key makes a retried confirmation reuse the order instead of starting another.
      pay({
        amountIdr: firstChargeIdr(plan),
        purpose: t("Deploy {name} on {plan}", { name: name.trim(), plan: plan.name }),
        warning: openOrder ? t("This replaces the open invoice for {name}.", { name: openOrder.name }) : undefined,
        create: async () => (await checkout.mutateAsync({ input: { name: name.trim(), planId: plan.id, ...(chosenModel ? { model: chosenModel } : {}) }, idempotencyKey })).payment,
        onPaid: openPaid,
      })
      return
    }
    dismissFreeConfirm.current = confirmAction({
      title: t("Deploy instance?"),
      description: t("Deploy {name} on {plan}", { name: name.trim(), plan: plan.name }),
      label: t("Deploy instance"),
      run: () => {
        dismissFreeConfirm.current = null
        if (hasPaidPlans && freeTrialClosed()) {
          void refetchPlans({ cancelRefetch: false })
          return
        }
        create.mutate(
          { input: { name: name.trim(), planId: plan.id, ...(chosenModel ? { model: chosenModel } : {}) }, idempotencyKey },
          { onSuccess: (instance) => router.push(`/instances/${instance.id}`) }
        )
      },
    })
  }
  // Not while an order is running or just made its instance: the form then still shows the payment or opens that instance.
  if (!busy && !create.isSuccess && !checkout.isSuccess && plans.data?.some((p) => p.availability === "account_limit")) {
    return (
      <div className="grid min-w-0 gap-4">
        <PageHeader title={t("Deploy a Hermes instance")} className="pb-3" />
        <AccountLimit instances={instances.data} pickedPlan={pickedPlanLabel} subscriptions={subs.data} />
      </div>
    )
  }
  return (
    <form onSubmit={submit} noValidate className="grid min-w-0 gap-4">
      <PageHeader
        actions={showRegion ? <PreviewNote what="Plans, regions and pricing" /> : null}
        title={t("Deploy a Hermes instance")}
        className="pb-3"
      />
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid min-w-0 gap-4">
          <section className="grid gap-2">
            <div className="grid max-w-md gap-2">
              <Label htmlFor="instance-name">{t("Instance name")}</Label>
              <Input
                id="instance-name"
                value={name}
                placeholder={t("e.g. my-assistant")}
                autoComplete="off"
                spellCheck={false}
                maxLength={63}
                aria-invalid={touched && nameError ? true : undefined}
                aria-describedby="instance-name-hint"
                onChange={(e) => {
                  resetErrors()
                  setName(e.target.value)
                }}
                onBlur={() => setTouched(true)}
              />
              <p id="instance-name-hint" className={cn("text-muted-foreground", touched && nameError && "text-foreground")}>
                {touched && nameError ? t(nameError) : t("At most 63 characters.")}
              </p>
            </div>
          </section>
          {showRegion ? (
          <section className="grid gap-3" aria-labelledby="sec-region">
            <SectionTitle>
              <span id="sec-region">
                {t("Region")}
              </span>
            </SectionTitle>
            {!regions.data ? (
              <QueryFallback what="regions" queries={[regions]} className="h-16 max-w-md" />
            ) : placeable.length === 0 ? (
              <Alert>
                <Info aria-hidden="true" />
                <AlertTitle>{t("No capacity right now")}</AlertTitle>
                <AlertDescription>{t("All regions are full right now. Try again later.")}</AlertDescription>
              </Alert>
            ) : (
              <RadioGroup
                value={region?.id}
                onValueChange={setRegionId}
                aria-label={t("Region")}
                className="grid gap-3 sm:grid-cols-2"
              >
                {placeable.map((r) => (
                  <OptionCard key={r.id} id={`region-${r.id}`} value={r.id} selected={region?.id === r.id}>
                    <span className="text-foreground">{r.name}</span>
                    <span className="type-mono text-muted-foreground">{r.code}</span>
                  </OptionCard>
                ))}
              </RadioGroup>
            )}
          </section>
          ) : null}
          <section className="grid gap-3" aria-labelledby="sec-plan">
            <SectionTitle>
              <span id="sec-plan">
                {t("Plan")}
              </span>
            </SectionTitle>
            {!plans.data ? (
              <QueryFallback what="plans" queries={[plans]} className="h-40" />
            ) : (
              <>
              {openPlans.length === 0 ? (
                <Alert role="status">
                  <Info aria-hidden="true" />
                  <AlertTitle>{t("No plan is open for your account")}</AlertTitle>
                  <AlertDescription className="grid gap-2">
                    <p>{t("Every plan is out of stock for your account right now. Try again later or contact support.")}</p>
                    <div className="flex flex-wrap gap-2">
                      <Button asChild size="sm" variant="outline">
                        <Link href="/support/tickets/new">{t("Contact support")}</Link>
                      </Button>
                    </div>
                  </AlertDescription>
                </Alert>
              ) : null}
              {freeFull ? <WaitlistJoin /> : null}
              {freeClosed ? (
                <Alert role="status">
                  <Info aria-hidden="true" />
                  <AlertTitle>{t("Free trial registration is closed")}</AlertTitle>
                  <AlertDescription>{t("New trials closed {deadline}. Choose a paid plan to create an agent. Existing trials still run for their full 14 days.", { deadline: FREE_TRIAL_DEADLINE })}</AlertDescription>
                </Alert>
              ) : null}
              {openPlans.length > 0 && selected && !selected.available && !plans.isError ? (
                <Alert role="status">
                  <Info aria-hidden="true" />
                  <AlertTitle>{t("{plan} is not available right now", { plan: selected.name })}</AlertTitle>
                  <AlertDescription className="grid gap-2">
                    <p>{t(reasons[selected.availability ?? "unknown"])}.</p>
                    {selectedAlt ? (
                      <Button type="button" size="sm" variant="outline" onClick={() => choosePlan(selectedAlt.id)}>
                        {t("Choose {plan}", { plan: selectedAlt.name })}
                      </Button>
                    ) : null}
                  </AlertDescription>
                </Alert>
              ) : null}
              <RadioGroup value={plan?.id ?? ""} onValueChange={choosePlan} aria-label={t("Plan")} className="grid gap-3">
                {visible?.map((p) => (
                  <OptionCard key={p.id} id={`plan-${p.id}`} value={p.id} selected={plan?.id === p.id} disabled={!p.available}>
                    <span className="flex flex-wrap items-start justify-between gap-2">
                      <span className="type-section text-foreground">{p.name}</span>
                      {p.available ? null : <Badge variant="outline" className="max-w-full whitespace-normal">{p.monthlyPriceIdr === null && p.availability === "infrastructure_full" ? t("Starter Free full") : t(reasons[p.availability ?? "unknown"])}</Badge>}
                    </span>
                    <span className="type-mono text-muted-foreground">
                      {formatCpu(p.cpuMillis)} · RAM {formatMb(p.memoryMb)} · {t("Storage")} {formatMb(p.storageMb)}
                    </span>
                    {/* What sets the plans apart comes first: price and included credit. */}
                    <span className="text-foreground">
                      {firstMonthText(p, t, lang) ?? (
                        <>
                          {formatPriceIdr(p.monthlyPriceIdr, lang)}
                          {p.monthlyPriceIdr !== null ? <span className="text-muted-foreground"> {t("per month")}</span> : null}
                        </>
                      )}
                    </span>
                    {p.monthlyPriceIdr === null ? (
                      <span className="text-muted-foreground">
                        {t("Free models included. Paid AI models require a paid plan or AI balance.")}
                      </span>
                    ) : p.includedCreditUsd !== null ? (
                      <>
                        <span className="text-muted-foreground">
                          {t("Includes US${amount} AI credit every month, in NibieRouter", { amount: formatUsdAmount(p.includedCreditUsd, lang) })}
                        </span>
                        <CreditValueLine plan={p} creditIdr={creditValueIdr(p.includedCreditUsd, idrPerUsd)} />
                      </>
                    ) : (
                      <span className="text-muted-foreground">
                        {t("Hosting only. Free models have no AI cost; paid models use AI balance or your own key.")}
                      </span>
                    )}
                  </OptionCard>
                ))}
              </RadioGroup>
              <div className="flex flex-wrap gap-2">
                {plan && !fallback && <Button type="button" variant="outline" size="sm" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>{expanded ? t("Hide options") : t("Change plan")}</Button>}
                <Button type="button" variant="ghost" size="sm" disabled={plans.isFetching} onClick={() => void plans.refetch()}>{plans.isFetching ? t("Checking…") : t("Check availability")}</Button>
              </div>
              {plans.isError && <p role="alert">{t("Availability is unknown. Check again before continuing.")}</p>}
              </>
            )}
          </section>
          <div className="grid min-w-0 gap-2 border-t pt-6">
            <h2 className="type-section">AI · NibieRouter</h2>
            <p className="text-sm">{t("Model {name} is set up automatically. Free models have no AI cost. Paid usage is billed separately from hosting.", { name: chosen?.name ?? t("default") })}</p>
            <details className="min-w-0 text-sm">
              <summary className="ui-link py-2">{t("Models, own API key & specs")}</summary>
              {plan && <p>{formatCpu(plan.cpuMillis)} · RAM {formatMb(plan.memoryMb)} · {t("Storage")} {formatMb(plan.storageMb)}</p>}
              <p className="my-3 text-muted-foreground">{t("After your agent is active, open Configuration → AI provider to use your own key (BYOK). Charges follow your chosen provider.")}</p>
              {aiModels.data && !aiModels.isError ? (
                <div className="grid gap-3">
                  <p>{t("Prices are in US$ per one million input and output tokens.")}</p>
                  <RouterModelList models={aiModels.data.models} locked={aiModels.data.locked ?? []} value={chosenModel} onChange={setModel} idPrefix="deploy-model" defaultOption={{ label: t("Default model") }} />
                  <ModelUpsell lockedCount={aiModels.data.locked?.length ?? 0} plans={availablePlans} walletOn={false} planAction={{ onChoose: choosePlan }} />
                </div>
              ) : <p>{aiModels.isLoading ? t("Loading models…") : t("Model selection is not available yet. Use the default model or try again later.")}</p>}
            </details>
          </div>
        </div>
        <aside className="grid min-w-0 gap-3 rounded-md border bg-card p-4 lg:sticky lg:top-24" aria-labelledby="sum-title">
          <h2 id="sum-title" className="type-section">
            {t("Order summary")}
          </h2>
          {plan ? (
            <>
              <KeyValue
                items={[
                  { k: t("Instance name"), v: name.trim() || <span className="text-muted-foreground">{t("Not set")}</span> },
                  {
                    k: t("Plan"),
                    v: (
                      <span>
                        <span className="text-foreground">{plan.name}</span>
                        <span className="type-mono block text-muted-foreground">
                          {formatCpu(plan.cpuMillis)} · RAM {formatMb(plan.memoryMb)} · {formatMb(plan.storageMb)}
                        </span>
                      </span>
                    ),
                  },
                  {
                    k: t("Hosting"),
                    v: priced
                      ? (firstMonthText(plan, t, lang) ?? `${formatPriceIdr(plan.monthlyPriceIdr, lang)} / ${t("month")}`)
                      : t("Free for 14 days"),
                  },
                  {
                    k: t("AI credit"),
                    v: plan.includedCreditUsd !== null
                      ? t("US${amount} per month (NibieRouter)", { amount: formatUsdAmount(plan.includedCreditUsd, lang) })
                      : t("Not included (billed separately)"),
                  },
                  { k: t("AI model"), v: chosen?.name ?? t("Default model") },
                ]}
              />
              <div className="flex items-baseline justify-between gap-2 border-t pt-3">
                <span className="type-label text-muted-foreground">{t("Due now")}</span>
                <span className="type-section tabular-nums">{priced ? formatPriceIdr(firstChargeIdr(plan), lang) : formatPriceIdr(null, lang)}</span>
              </div>
            </>
          ) : (
            <p className="text-muted-foreground">{t("Choose an available plan to see your order summary.")}</p>
          )}
          {plan ? (
            <Alert>
              <Info aria-hidden="true" />
              <AlertTitle>{!priced ? t("Free plan") : fromBalance ? t("Pay from your balance") : t("Pay with QRIS")}</AlertTitle>
              <AlertDescription>
                {!priced
                  ? t("Free for 14 days, once per account. New trials can be started until {deadline}. After that the agent stops. Upgrade within the next 14 days to keep its data before permanent deletion.", { deadline: FREE_TRIAL_DEADLINE })
                  : fromBalance
                    ? t("The price is taken from your Nibie Cloud balance and your instance is created right away.")
                    : t("You pay by QRIS on the SumoPod payment page. Your instance is created after the payment is confirmed, usually within a minute.")}
              </AlertDescription>
            </Alert>
          ) : null}
          {priced && openOrder && openOrderUrl ? (
            <Alert>
              <TriangleAlert aria-hidden="true" />
              <AlertTitle>{t("You have an unpaid order for {name}", { name: openOrder.name })}</AlertTitle>
              <AlertDescription>
                <p>{t("Starting a new payment cancels its payment link.")}</p>
                {openOrder.latestPayment ? (
                  <PayButton
                    payment={openOrder.latestPayment}
                    purpose={openOrder.name}
                    label={t("Pay for {name} instead", { name: openOrder.name })}
                    walletLabel={t("Pay for {name} from balance", { name: openOrder.name })}
                    onPaid={openPaid}
                  />
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}
          {failure ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{checkout.error ? t("Could not start the payment") : t("Deployment failed")}</AlertTitle>
              <AlertDescription className="grid gap-2">
                <p>{errorMessage(failure, t)}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button type="button" size="sm" variant="outline" disabled={plans.isFetching} onClick={() => void plans.refetch()}>
                    {plans.isFetching ? t("Checking…") : t("Check availability")}
                  </Button>
                  {failureAlt ? (
                    <Button type="button" size="sm" variant="outline" onClick={() => choosePlan(failureAlt.id)}>
                      {t("Choose {plan}", { plan: failureAlt.name })}
                    </Button>
                  ) : null}
                  <Button asChild size="sm" variant="ghost">
                    <Link href="/support/tickets/new">{t("Contact support")}</Link>
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          ) : null}
          <Button type="submit" disabled={busy || plans.isFetching || !plan || !regionReady} className="w-full">
            <Rocket aria-hidden="true" />
            {busy
              ? priced
                ? fromBalance
                  ? t("Paying…")
                  : t("Preparing payment…")
                : t("Deploying…")
              : priced
                ? t("Pay {amount} and deploy", { amount: formatPriceIdr(plan ? firstChargeIdr(plan) : null, lang) })
                : !plan
                  ? t("Choose a plan")
                  : t("Get Started for Free")}
          </Button>
        </aside>
      </div>
      {confirm}
    </form>
  )
}
function OptionCard({
  id,
  value,
  selected,
  disabled = false,
  children,
}: {
  id: string
  value: string
  selected: boolean
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <Label
      htmlFor={id}
      className={cn(
        "flex items-start gap-3 rounded-md border bg-card p-3 transition-colors",
        disabled ? "cursor-not-allowed" : "cursor-pointer hover:border-muted-foreground",
        selected && "border-foreground bg-elevated ring-1 ring-foreground"
      )}
    >
      <RadioGroupItem id={id} value={value} disabled={disabled} className="mt-1" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">{children}</span>
    </Label>
  )
}
