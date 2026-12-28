"use client"
import { useRouter, useSearchParams } from "next/navigation"
import { useMemo, useRef, useState } from "react"
import { Info, Rocket, TriangleAlert } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { QueryFallback } from "@/components/app/query-fallback"
import { useActionConfirmation } from "@/components/app/action-confirmation"
import { RouterModelList } from "@/components/app/router-model-list"
import { PageHeader, SectionTitle } from "@/components/app/page-header"
import { PreviewNote } from "@/components/app/preview-note"
import { PayButton, usePay } from "@/components/app/pay-button"
import { WaitlistJoin } from "@/components/app/waitlist-join"
import { errorMessage, useAiModels, useApiMode, useCheckout, useCreateInstance, useInstances, usePlans, useRegions, useSubscriptions } from "@/hooks/use-hermes"
import type { CheckoutResult } from "@/lib/api"
import { firstChargeIdr, firstMonthText, isPendingPurchase, payableUrl } from "@/lib/billing"
import { cn } from "@/lib/utils"
import { formatCpu, formatMb, formatPriceIdr, formatUsdAmount } from "@/lib/format"
import { visiblePlans } from "@/lib/plan-visibility"
import { FREE_TRIAL_DEADLINE } from "@/lib/trial-cutoff"
import { useT } from "@/lib/i18n"
import { useLang } from "@/lib/prefs"
import { AccountLimit } from "./account-limit"
import { keyForBody, type KeySlot } from "./idempotency-key"
import { initialPlan } from "./initial-plan"
import { keepModel } from "./model-choice"
import { validateInstanceName } from "./validate-name"
export function DeployForm() {
  const t = useT()
  const lang = useLang()
  const router = useRouter()
  const plans = usePlans()
  const instances = useInstances()
  const regions = useRegions()
  const create = useCreateInstance()
  const checkout = useCheckout()
  // One key per request body: a double submit or retry cannot provision twice (PRD §15.8), but a changed name, plan or model starts a new order.
  const keySlot = useRef<KeySlot | null>(null)
  // "Deploy again" on an expired order links here with its name and plan (lib/billing deployAgainHref).
  const search = useSearchParams()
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
  const availablePlans = useMemo(() => visiblePlans(plans.data ?? []), [plans.data])
  const openPlans = availablePlans.filter((p) => p.available)
  const freePlan = availablePlans.find((p) => p.monthlyPriceIdr === null)
  const freeFull = freePlan !== undefined && !freePlan.available && freePlan.availability === "infrastructure_full"
  const freeClosed = freePlan?.availability === "trial_closed"
  const [expanded, setExpanded] = useState(false)
  const initial = initialPlan(availablePlans, search.get("package"))
  const selected = availablePlans.find(p => p.id === (planId || initial?.id))
  const plan = selected?.available && !plans.isError ? selected : undefined
  // A paid start nobody picked: keep the other plans in sight.
  const fallback = !planId && !search.get("package") && initial?.monthlyPriceIdr != null
  const visible = expanded || fallback || !plan ? availablePlans : [plan]
  const reasons = {
    account_limit: "Kamu sudah punya agen",
    trial_used: "Uji coba sudah digunakan",
    trial_closed: "Pendaftaran ditutup",
    slots_full: "Slot gratis penuh",
    infrastructure_full: "Kapasitas penuh",
    sold_out: "Paket belum tersedia",
    unknown: "Belum dapat diperiksa",
    available: "Tersedia",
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
  const failure = create.error ?? checkout.error
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (busy || plans.isFetching || nameError || !plan || !regionReady) return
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
    confirmAction({
      title: t("Deploy instance?"),
      description: t("Deploy {name} on {plan}", { name: name.trim(), plan: plan.name }),
      label: t("Deploy instance"),
      run: () => create.mutate(
        { input: { name: name.trim(), planId: plan.id, ...(chosenModel ? { model: chosenModel } : {}) }, idempotencyKey },
        { onSuccess: (instance) => router.push(`/instances/${instance.id}`) }
      ),
    })
  }
  // Not while an order is running or just made its instance: the form then still shows the payment or opens that instance.
  if (!busy && !create.isSuccess && !checkout.isSuccess && plans.data?.some((p) => p.availability === "account_limit")) {
    return (
      <div className="grid min-w-0 gap-4">
        <PageHeader title={t("Deploy a Hermes instance")} className="pb-3" />
        <AccountLimit instances={instances.data} />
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
                onChange={(e) => setName(e.target.value)}
                onBlur={() => setTouched(true)}
              />
              <p id="instance-name-hint" className={cn("text-muted-foreground", touched && nameError && "text-foreground")}>
                {touched && nameError ? t(nameError) : "Maksimal 63 karakter."}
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
                <Alert>
                  <Info aria-hidden="true" />
                  <AlertTitle>{t("No plan is open for your account")}</AlertTitle>
                  <AlertDescription>
                    {t("Every plan is out of stock for your account right now. Try again later or contact support.")}
                  </AlertDescription>
                </Alert>
              ) : null}
              {freeFull ? <WaitlistJoin /> : null}
              {freeClosed ? (
                <Alert>
                  <Info aria-hidden="true" />
                  <AlertTitle>Pendaftaran uji coba gratis sudah ditutup</AlertTitle>
                  <AlertDescription>Uji coba baru ditutup {FREE_TRIAL_DEADLINE}. Pilih paket berbayar untuk membuat agen. Uji coba yang sudah berjalan tetap penuh 14 hari.</AlertDescription>
                </Alert>
              ) : null}
              <RadioGroup value={plan?.id ?? ""} onValueChange={(id) => { setPlanId(id); setModel("") }} aria-label={t("Plan")} className="grid gap-3">
                {visible?.map((p) => (
                  <OptionCard key={p.id} id={`plan-${p.id}`} value={p.id} selected={plan?.id === p.id} disabled={!p.available}>
                    <span className="flex flex-wrap items-start justify-between gap-2">
                      <span className="type-label text-foreground">{p.name}</span>
                      {p.available ? null : <Badge variant="outline" className="max-w-full whitespace-normal">{p.monthlyPriceIdr === null && p.availability === "infrastructure_full" ? "Starter Free penuh" : reasons[p.availability ?? "unknown"]}</Badge>}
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
                    {p.includedCreditUsd !== null ? (
                      <span className="text-muted-foreground">
                        {t("Includes US${amount} AI credit every month, in NibieRouter", { amount: formatUsdAmount(p.includedCreditUsd, lang) })}
                      </span>
                    ) : null}
                  </OptionCard>
                ))}
              </RadioGroup>
              <div className="flex flex-wrap gap-2">
                {plan && !fallback && <Button type="button" variant="outline" size="sm" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>{expanded ? "Tutup pilihan" : "Ganti paket"}</Button>}
                <Button type="button" variant="ghost" size="sm" disabled={plans.isFetching} onClick={() => void plans.refetch()}>{plans.isFetching ? "Memeriksa…" : "Cek ketersediaan"}</Button>
              </div>
              {plans.isError && <p role="alert">Ketersediaan belum diketahui. Periksa lagi sebelum melanjutkan.</p>}
              </>
            )}
          </section>
          <div className="grid min-w-0 gap-2">
            <h2 className="type-label">AI · NibieRouter</h2>
            <p className="text-sm">Model {chosen?.name ?? "bawaan"} dipasang otomatis. Model gratis tanpa biaya AI. Pemakaian berbayar terpisah dari hosting.</p>
            <details className="min-w-0 text-sm">
              <summary className="cursor-pointer py-2 font-medium underline underline-offset-4">Model, API key sendiri &amp; spesifikasi</summary>
              {plan && <p>{formatCpu(plan.cpuMillis)} · RAM {formatMb(plan.memoryMb)} · Penyimpanan {formatMb(plan.storageMb)}</p>}
              <p className="my-3 text-muted-foreground">Setelah agen aktif, buka Konfigurasi → AI provider untuk memakai kunci sendiri (BYOK). Biaya mengikuti penyedia pilihanmu.</p>
              {aiModels.data && !aiModels.isError ? <>
                <p>Harga dalam US$ per satu juta token masukan dan keluaran.</p>
                <RouterModelList models={aiModels.data.models} locked={[]} value={chosenModel} onChange={setModel} idPrefix="deploy-model" defaultOption={{ label: t("Default model") }} />
              </> : <p>{aiModels.isLoading ? "Memuat model…" : "Pilihan model belum tersedia. Gunakan model bawaan atau coba lagi nanti."}</p>}
            </details>
          </div>
        </div>
        <aside className="grid min-w-0 gap-3 rounded-md border bg-card p-3 lg:sticky lg:top-10" aria-labelledby="sum-title">
          <h2 id="sum-title" className="sr-only">
            {t("Summary")}
          </h2>
          {plan && <p className="font-medium">{plan.name} · {firstMonthText(plan, t, lang) ?? formatPriceIdr(plan.monthlyPriceIdr, lang)}{priced && !firstMonthText(plan, t, lang) ? " / bulan" : ""}</p>}
          {plan ? (
            <Alert>
              <Info aria-hidden="true" />
              <AlertTitle>{!priced ? t("Free plan") : fromBalance ? t("Pay from your balance") : t("Pay with QRIS")}</AlertTitle>
              <AlertDescription>
                {!priced
                  ? `Gratis 14 hari, satu kali per akun. Uji coba baru bisa dimulai sampai ${FREE_TRIAL_DEADLINE}. Setelah itu agen berhenti. Upgrade dalam 14 hari berikutnya untuk mempertahankan data sebelum dihapus permanen.`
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
              <AlertTitle>{priced ? t("Could not start the payment") : t("Deployment failed")}</AlertTitle>
              <AlertDescription>{errorMessage(failure)}</AlertDescription>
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
        "flex items-start gap-3 rounded-md border bg-card p-4 transition-colors",
        disabled ? "cursor-not-allowed" : "cursor-pointer hover:border-muted-foreground",
        selected && "border-foreground bg-elevated"
      )}
    >
      <RadioGroupItem id={id} value={value} disabled={disabled} className="mt-1" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">{children}</span>
    </Label>
  )
}
