"use client"

import { Suspense, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { Check, CircleX, PlugZap, RotateCw, Send, TriangleAlert } from "lucide-react"
import { toast } from "sonner"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { ModelUpsell } from "@/components/app/model-upsell"
import { RouterModelList } from "@/components/app/router-model-list"
import { KeyValue } from "@/components/app/key-value"
import { useActionConfirmation } from "@/components/app/action-confirmation"
import { PreviewNote } from "@/components/app/preview-note"
import { QueryFallback } from "@/components/app/query-fallback"
import {
  errorMessage,
  keys,
  useApiMode,
  useInstance,
  useInstanceAction,
  usePlans,
  useProvider,
  useRouterModels,
  useSubscriptions,
  useTelegram,
  useAiAccount,
  useWallet,
} from "@/hooks/use-hermes"
import { subscriptionOfInstance } from "@/lib/billing"
import { getApi, type ByokModel, type ProviderConfig, type ProviderKind, type TelegramConfig } from "@/lib/api"
import { BYOK_PROVIDERS, MAX_TELEGRAM_USERS, type ByokProviderName } from "@/lib/api/providers"
import { allowedActions, isTransitional } from "@/lib/api/status"
import { formatCpu, formatMb, formatRelative } from "@/lib/format"
import { formatAiAmount } from "@/lib/ai-credit"
import { useT } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { useInstanceId } from "../instance-frame"

export default function ConfigurationPage() {
  return (
    <Suspense fallback={null}>
      <ConfigurationTabs />
    </Suspense>
  )
}

/** AI provider comes first; Telegram keeps its `?tab=telegram` deep link, used by the overview and Quickstart. */
function ConfigurationTabs() {
  const id = useInstanceId()
  const tab = useSearchParams().get("tab")
  return (
    <Tabs defaultValue={tab === "telegram" || tab === "runtime" ? tab : "provider"}>
      <TabsList aria-label="Configuration">
        <TabsTrigger value="provider">AI provider</TabsTrigger>
        <TabsTrigger value="telegram">Telegram</TabsTrigger>
        <TabsTrigger value="runtime">Runtime</TabsTrigger>
      </TabsList>
      <TabsContent value="provider">
        <ProviderSection id={id} />
      </TabsContent>
      <TabsContent value="telegram">
        <TelegramSection id={id} />
      </TabsContent>
      <TabsContent value="runtime">
        <RuntimeSection id={id} />
      </TabsContent>
    </Tabs>
  )
}

// ── Restart notice ───────────────────────────────────────────────────────────

/**
 * Saved provider and Telegram settings only reach Hermes when the container is recreated, which the next
 * start or restart does (backend `restartRequired`). Offers that action right where the change was made.
 */
function RestartNotice({ id }: { id: string }) {
  const qc = useQueryClient()
  const confirm = useActionConfirmation()
  const t = useT()
  const instance = useInstance(id)
  const action = useInstanceAction(id)
  const status = instance.data?.status
  const allowed = status ? allowedActions(status) : null
  const verb = allowed?.has("restart") ? "restart" : allowed?.has("start") ? "start" : null

  const apply = () => {
    if (!verb) return
    confirm({
      title: verb === "restart" ? t("Restart instance?") : t("Start instance?"),
      description: verb === "restart"
        ? t("Hermes will restart with the saved settings and interrupt active sessions.")
        : t("Hermes will start with the saved settings."),
      label: verb === "restart" ? t("Restart") : t("Start"),
      run: () => action.mutate(verb, {
        onSuccess: () => {
          void qc.invalidateQueries({ queryKey: keys.provider(id) })
          void qc.invalidateQueries({ queryKey: keys.telegram(id) })
        },
      }),
    })
  }

  return (
    <Alert>
      <RotateCw aria-hidden="true" />
      <AlertTitle>{t("Restart to apply your changes")}</AlertTitle>
      <AlertDescription>
        <p>{t("Your changes are saved, but Hermes keeps running with the old settings until the instance restarts.")}</p>
        {verb ? (
          <Button type="button" size="sm" variant="outline" className="mt-2" onClick={apply} disabled={action.isPending}>
            {action.isPending ? t("Requesting…") : verb === "restart" ? t("Restart instance") : t("Start instance")}
          </Button>
        ) : status && isTransitional(status) ? (
          <p>The instance is changing state. This notice disappears once the new settings are running.</p>
        ) : null}
      </AlertDescription>
    </Alert>
  )
}

// ── Provider (PRD §8) ────────────────────────────────────────────────────────

function labelFor(name: string | null) {
  return BYOK_PROVIDERS.find((p) => p.value === name)?.label ?? name ?? "Provider"
}

function ConnectionStatus({ config }: { config: ProviderConfig }) {
  const Icon = config.status === "connected" ? Check : config.status === "error" ? CircleX : TriangleAlert
  const text =
    config.status === "connected" ? "Connected" : config.status === "error" ? "Connection error" : "Not tested yet"
  return (
    <span className="inline-flex items-center gap-2">
      <Icon className={cn("size-4", config.status === "error" && "text-destructive")} aria-hidden="true" />
      {text}
      {config.statusMessage ? <span className="text-muted-foreground">· {config.statusMessage}</span> : null}
    </span>
  )
}

function ProviderSection({ id }: { id: string }) {
  const provider = useProvider(id)
  if (!provider.data) return <QueryFallback what="the AI provider settings" queries={[provider]} className="h-64" />
  return (
    <div className="grid gap-6">
      <ProviderForm key={provider.data.id} id={id} cfg={provider.data} />
      {provider.data.configured && provider.data.kind === "nibierouter" ? (
        <RouterModelCard key={provider.data.id} id={id} cfg={provider.data} />
      ) : null}
    </div>
  )
}

/** NibieRouter model choice. The key stays the same; the new model reaches Hermes on the next restart. */
function RouterModelCard({ id, cfg }: { id: string; cfg: ProviderConfig }) {
  const qc = useQueryClient()
  const confirm = useActionConfirmation()
  const t = useT()
  const catalog = useRouterModels(id, true)
  const ai = useAiAccount().data
  const plans = usePlans(id)
  const wallet = useWallet()
  const [selected, setSelected] = useState(cfg.model ?? "")
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  if (!catalog.data) return <QueryFallback what="the NibieRouter models" queries={[catalog]} className="h-64" />

  const chosen = catalog.data.models.find((m) => m.id === selected)
  const locked = catalog.data.locked ?? []

  const save = async () => {
    setFormError(null)
    setSaving(true)
    try {
      const next = await getApi().preview.setRouterModel(id, selected)
      qc.setQueryData(keys.provider(id), next)
      toast.success("Model saved. Restart your instance to apply it.")
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(e) => {
      e.preventDefault()
      if (saving || !chosen || selected === cfg.model) return
      confirm({
        title: t("Save model?"),
        description: chosen.free
          ? t("Hermes will use {model} after the next restart.", { model: chosen.name })
          : t("After the next restart, requests to {model} will use your AI balance.", { model: chosen.name }),
        label: t("Save"),
        run: save,
      })
    }}>
      <Card>
        <CardHeader>
          <CardTitle>NibieRouter model</CardTitle>
          <CardDescription>{t("Choose a NibieRouter model. Prices are per million tokens.")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {catalog.data.freeOnly && locked.length === 0 ? (
            <p className="text-muted-foreground">Your plan includes the free models. Paid models unlock with a paid plan or AI balance.</p>
          ) : null}
          <RouterModelList models={catalog.data.models} locked={locked} value={selected} onChange={setSelected} currentId={cfg.model} idPrefix="router-model" />
          <ModelUpsell lockedCount={locked.length} plans={plans.data} walletOn={!!wallet.data} planAction={{ href: `/instances/${id}/billing` }} />
          {chosen && !chosen.free ? (
            <p className="text-muted-foreground">
              This model is paid from your AI balance. When the balance runs out, Hermes&apos; requests to it fail until you
              choose a free model again.
            </p>
          ) : null}
          {ai?.hasAccount ? (
            <p className="text-muted-foreground">
              {t("AI balance")}: <span className="tabular-nums text-foreground">{formatAiAmount(ai.balanceIdr, ai.balanceUsd)}</span>. {t("View usage and set a low-balance reminder on")}{" "}
              <Link href="/billing" className="text-foreground underline underline-offset-4">
                {t("Billing")}
              </Link>
              .
            </p>
          ) : null}
          {formError ? (
            <Alert variant="destructive">
              <AlertTitle>Could not save the model</AlertTitle>
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
        <CardFooter className="border-t">
          <Button type="submit" disabled={saving || !chosen || selected === cfg.model}>
            {saving ? t("Saving…") : t("Save model")}
          </Button>
        </CardFooter>
      </Card>
    </form>
  )
}

function ProviderForm({ id, cfg }: { id: string; cfg: ProviderConfig }) {
  const qc = useQueryClient()
  const confirm = useActionConfirmation()
  const t = useT()
  const mode = useApiMode()
  const instance = useInstance(id)
  const plans = usePlans()
  // A free instance gets its NibieRouter key from the backend shortly after it becomes active.
  const routerComing =
    mode === "customer" && !cfg.configured && plans.data?.find((p) => p.id === instance.data?.planId)?.monthlyPriceIdr === null
  const [kind, setKind] = useState<ProviderKind>(cfg.configured ? cfg.kind : "byok")
  const [providerName, setProviderName] = useState<ByokProviderName>(
    cfg.kind === "byok" && cfg.providerName ? (cfg.providerName as ByokProviderName) : "openai"
  )
  const [baseUrl, setBaseUrl] = useState(cfg.kind === "byok" && cfg.providerName === "custom" ? (cfg.baseUrl ?? "") : "")
  const [model, setModel] = useState(cfg.kind === "byok" ? (cfg.model ?? "") : "")
  const [apiKey, setApiKey] = useState("")
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [fetchingModels, setFetchingModels] = useState(false)
  const [byokModels, setByokModels] = useState<ByokModel[] | null>(null)
  const [modelQuery, setModelQuery] = useState("")
  const [formError, setFormError] = useState<string | null>(null)
  const preset = BYOK_PROVIDERS.find((p) => p.value === providerName)
  const effectiveBaseUrl = preset?.baseUrl ?? baseUrl.trim()
  const canUseSavedKey = cfg.configured && cfg.kind === "byok" && effectiveBaseUrl === cfg.baseUrl && apiKey === ""
  const canFetchModels = Boolean(effectiveBaseUrl && (apiKey !== "" || canUseSavedKey))

  const fetchByokModels = async () => {
    setFormError(null)
    setFetchingModels(true)
    try {
      const models = await getApi().preview.byokModels(
        id,
        canUseSavedKey ? undefined : { baseUrl: effectiveBaseUrl, apiKey }
      )
      setByokModels(models)
      setModelQuery("")
      if (models.length === 0) toast.error("Provider returned no compatible models.")
      else if (!model.trim()) setModel(models[0]!.id)
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setFetchingModels(false)
    }
  }

  const save = async () => {
    setFormError(null)
    setSaving(true)
    try {
      const next = await getApi().preview.saveProvider(
        id,
        kind === "byok"
          ? { kind, providerName, baseUrl: preset?.baseUrl ?? baseUrl.trim(), model: model.trim(), apiKey }
          : { kind }
      )
      qc.setQueryData(keys.provider(id), next)
      setApiKey("")
      toast.success(
        kind === "byok"
          ? "Provider saved. Restart your instance to apply it, then test the connection."
          : "NibieRouter connected. A running instance restarts to apply it; a stopped one uses it on the next start."
      )
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const test = async () => {
    setTesting(true)
    try {
      const next = await getApi().preview.testProvider(id)
      qc.setQueryData(keys.provider(id), next)
      if (next.status === "connected") toast.success("Connection test passed")
      else toast.error(next.statusMessage ?? "Connection test failed")
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setTesting(false)
    }
  }

  return (
    <form onSubmit={(e) => {
      e.preventDefault()
      if (saving) return
      confirm({
        title: t("Save AI provider?"),
        description: kind === "byok"
          ? t("Hermes will use {provider} after the next restart.", { provider: labelFor(providerName) })
          : t("A running instance restarts to use NibieRouter. A stopped instance uses it on the next start."),
        label: t("Save"),
        run: save,
      })
    }}>
      <Card>
        <CardHeader>
          <CardTitle>AI provider</CardTitle>
          <CardDescription>Biaya hosting dan AI terpisah. Pemakaian AI mengikuti penyedia pilihanmu.</CardDescription>
          {mode !== "customer" ? (
            <CardAction>
              <PreviewNote what="Provider configuration" />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent className="grid gap-6">
          {cfg.restartRequired ? <RestartNotice id={id} /> : null}

          <div className="grid gap-1">
            <span className="type-label text-muted-foreground">Current</span>
            {cfg.configured ? (
              <>
                <p>
                  {cfg.kind === "nibierouter" ? "NibieRouter (included)" : `Own key · ${labelFor(cfg.providerName)}`}
                  {cfg.model ? <span className="type-mono text-muted-foreground"> · {cfg.model}</span> : null}
                  {cfg.keyHint ? <span className="type-mono text-muted-foreground"> · key {cfg.keyHint}</span> : null}
                </p>
                <ConnectionStatus config={cfg} />
                {cfg.lastTestedAt ? (
                  <p className="text-muted-foreground">Last tested {formatRelative(cfg.lastTestedAt)}</p>
                ) : null}
              </>
            ) : routerComing ? (
              <p className="text-muted-foreground">
                Nibie Cloud is connecting NibieRouter. This usually takes under a minute and this page updates on its own.
                Meanwhile, open Web &amp; Mobile Access on the instance overview, or connect Telegram in its tab.
                If it is still not connected after a few minutes, add your own key below.
              </p>
            ) : (
              <p className="text-muted-foreground">No AI provider yet. Add your own key below so Hermes can answer.</p>
            )}
          </div>

          <RadioGroup value={kind} onValueChange={(v) => setKind(v as ProviderKind)} aria-label="Provider type" className="grid gap-3 md:grid-cols-2">
            <ChoiceCard
              id="kind-nibie"
              value="nibierouter"
              selected={kind === "nibierouter"}
              title="NibieRouter"
            >
              {cfg.configured && cfg.kind !== "nibierouter"
                ? "Included with Nibie Cloud. Saving replaces your own key and restarts your instance."
                : "Terpasang otomatis. Model berbayar memakai saldo AI NibieRouter."}
            </ChoiceCard>
            <ChoiceCard id="kind-byok" value="byok" selected={kind === "byok"} title="Gunakan kunci sendiri">
              Biaya ditagih langsung oleh penyedia kuncimu.
            </ChoiceCard>
          </RadioGroup>

          {kind === "byok" ? (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="byok-provider">Provider</Label>
                <Select
                  value={providerName}
                  onValueChange={(v) => {
                    setProviderName(v as ByokProviderName)
                    setByokModels(null)
                    setModelQuery("")
                  }}
                >
                  <SelectTrigger id="byok-provider" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BYOK_PROVIDERS.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="byok-model">Model</Label>
                <div className="flex gap-2">
                  <Input
                    id="byok-model"
                    autoComplete="off"
                    spellCheck={false}
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder={preset?.modelHint ?? "model-name"}
                    aria-describedby="byok-model-hint"
                    className="type-mono"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => confirm({
                      title: t("Fetch provider models?"),
                      description: t("Nibie Cloud will use the API key to request the model list from {provider}.", { provider: labelFor(providerName) }),
                      label: t("Fetch models"),
                      run: fetchByokModels,
                    })}
                    disabled={fetchingModels || !canFetchModels}
                  >
                    {fetchingModels ? "Memuat…" : t("Fetch models")}
                  </Button>
                </div>
                <p id="byok-model-hint" className="text-muted-foreground">
                  The model name exactly as your provider lists it, or fetch the list from your provider.
                </p>
              </div>
              {byokModels && byokModels.length > 0 ? (
                <div className="grid gap-2 md:col-span-2">
                  {byokModels.length > 6 ? (
                    <Input
                      type="search"
                      autoComplete="off"
                      spellCheck={false}
                      value={modelQuery}
                      onChange={(e) => setModelQuery(e.target.value)}
                      placeholder="Filter fetched models"
                      aria-label="Filter fetched models"
                    />
                  ) : null}
                  <div
                    role="listbox"
                    aria-label="Fetched BYOK models"
                    className="grid max-h-60 gap-1 overflow-y-auto rounded-md border p-2"
                  >
                    {byokModels
                      .filter((m) => {
                        const q = modelQuery.trim().toLowerCase()
                        return !q || m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)
                      })
                      .map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          role="option"
                          aria-selected={model === m.id}
                          onClick={() => setModel(m.id)}
                          className={cn(
                            "flex w-full items-center justify-between gap-2 rounded-md border border-transparent px-3 py-2 text-left transition-colors hover:border-muted-foreground",
                            model === m.id && "border-foreground bg-elevated"
                          )}
                        >
                          <span className="type-mono truncate">{m.id}</span>
                          {m.name !== m.id ? <span className="truncate text-muted-foreground">{m.name}</span> : null}
                        </button>
                      ))}
                  </div>
                </div>
              ) : null}
              {providerName === "custom" ? (
                <div className="grid gap-2 md:col-span-2">
                  <Label htmlFor="byok-url">Base URL</Label>
                  <Input
                    id="byok-url"
                    type="url"
                    inputMode="url"
                    value={baseUrl}
                    onChange={(e) => {
                      setBaseUrl(e.target.value)
                      setByokModels(null)
                      setModelQuery("")
                    }}
                    placeholder="https://api.example.com/v1"
                    aria-describedby="byok-url-hint"
                  />
                  <p id="byok-url-hint" className="text-muted-foreground">
                    Must be a public https endpoint that answers <span className="type-mono">GET /models</span>.
                  </p>
                </div>
              ) : null}
              <div className="grid gap-2 md:col-span-2">
                <Label htmlFor="byok-key">API key</Label>
                <Input
                  id="byok-key"
                  type="password"
                  autoComplete="off"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={cfg.kind === "byok" && cfg.keyHint ? `Saved (${cfg.keyHint}). Paste it again to save.` : "sk-…"}
                  aria-describedby="byok-key-hint"
                />
                <p id="byok-key-hint" className="text-muted-foreground">
                  Stored encrypted and never shown again, so paste the key each time you save.
                </p>
                {preset?.keyUrl ? (
                  <p className="text-muted-foreground">
                    No key yet? Create one at{" "}
                    <a href={preset.keyUrl} target="_blank" rel="noopener noreferrer" className="text-foreground underline underline-offset-4">
                      router.nibie.app
                    </a>
                    , then paste it here.
                  </p>
                ) : null}
              </div>
              {cfg.kind === "nibierouter" && cfg.configured ? (
                <p className="text-muted-foreground md:col-span-2">
                  Saving your own key replaces the NibieRouter connection that came with your plan.
                </p>
              ) : null}
            </div>
          ) : null}

          {formError ? (
            <Alert variant="destructive">
              <AlertTitle>Could not save</AlertTitle>
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
        <CardFooter className="flex-wrap border-t">
          <Button type="submit" disabled={saving}>
            {saving ? "Menyimpan…" : "Simpan penyedia"}
          </Button>
          <Button type="button" variant="outline" disabled={testing || !cfg.configured} onClick={() => confirm({
            title: t("Test provider connection?"),
            description: t("Nibie Cloud will contact the saved provider and update its connection status."),
            label: t("Test connection"),
            run: test,
          })}>
            <PlugZap aria-hidden="true" />
            {testing ? "Menguji…" : t("Test connection")}
          </Button>
        </CardFooter>
      </Card>
    </form>
  )
}

function ChoiceCard({
  id,
  value,
  selected,
  title,
  disabled,
  children,
}: {
  id: string
  value: string
  selected: boolean
  title: string
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <Label
      htmlFor={id}
      className={cn(
        "flex items-start gap-3 rounded-md border bg-card p-4 transition-colors",
        disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-muted-foreground",
        selected && "border-foreground bg-elevated"
      )}
    >
      <RadioGroupItem id={id} value={value} disabled={disabled} className="mt-1" />
      <span className="grid gap-1">
        <span className="type-label">{title}</span>
        <span className="text-muted-foreground">{children}</span>
      </span>
    </Label>
  )
}

// ── Telegram (PRD §9) ────────────────────────────────────────────────────────

function TelegramSection({ id }: { id: string }) {
  const telegram = useTelegram(id)
  if (!telegram.data) return <QueryFallback what="the Telegram settings" queries={[telegram]} className="h-64" />
  return <TelegramForm id={id} cfg={telegram.data} />
}

function TelegramForm({ id, cfg }: { id: string; cfg: TelegramConfig }) {
  const qc = useQueryClient()
  const confirm = useActionConfirmation()
  const t = useT()
  const mode = useApiMode()
  const [token, setToken] = useState("")
  const [allowlist, setAllowlist] = useState(cfg.allowlist.join("\n"))
  const [busy, setBusy] = useState<null | "save" | "verify" | "remove">(null)
  const [formError, setFormError] = useState<string | null>(null)

  const run = async (
    kind: "save" | "verify" | "remove",
    fn: () => Promise<TelegramConfig>,
    ok: string,
    failure?: (next: TelegramConfig) => string | null
  ) => {
    setFormError(null)
    setBusy(kind)
    try {
      const next = await fn()
      qc.setQueryData(keys.telegram(id), next)
      if (kind === "save") setToken("")
      const problem = failure?.(next)
      if (problem) setFormError(problem)
      else toast.success(ok)
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  const entries = allowlist
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean)

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (busy) return
        confirm({
          title: t("Save Telegram settings?"),
          description: t("Hermes will use the bot and allowed users you entered after the next restart."),
          label: t("Save"),
          run: () => run(
            "save",
            () => getApi().preview.saveTelegram(id, { token: token.trim(), allowlist: entries }),
            "Telegram settings saved. Restart your instance to apply them."
          ),
        })
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle>Telegram bot</CardTitle>
          <CardDescription>{t("Chat with Hermes from Telegram using a bot you own.")}</CardDescription>
          {mode !== "customer" ? (
            <CardAction>
              <PreviewNote what="Telegram configuration" />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent className="grid gap-6">
          {cfg.restartRequired ? <RestartNotice id={id} /> : null}

          <div className="grid gap-1">
            <span className="type-label text-muted-foreground">Status</span>
            <p className="inline-flex flex-wrap items-center gap-2">
              {cfg.configured ? (
                cfg.verified ? (
                  <>
                    <Check className="size-4" aria-hidden="true" /> Verified · @{cfg.botUsername}
                  </>
                ) : (
                  <>
                    <TriangleAlert className="size-4" aria-hidden="true" /> Saved, not verified yet · @{cfg.botUsername}
                  </>
                )
              ) : (
                t("Not set up")
              )}
              {cfg.tokenHint ? <span className="type-mono text-muted-foreground">· token {cfg.tokenHint}</span> : null}
            </p>
            {cfg.configured && cfg.statusMessage ? <p className="text-muted-foreground">{cfg.statusMessage}</p> : null}
            {cfg.configured ? (
              <p className="text-muted-foreground">
                {cfg.allowlist.length === 1 ? "1 allowed user" : `${cfg.allowlist.length} allowed users`}
                {cfg.verifiedAt ? ` · test message delivered ${formatRelative(cfg.verifiedAt)}` : ""}
              </p>
            ) : null}
            {cfg.configured && cfg.botUsername && !cfg.restartRequired ? (
              <p>
                <a className="underline underline-offset-4" href={`https://t.me/${cfg.botUsername}`} target="_blank" rel="noreferrer">
                  {t("Open the bot in Telegram")}
                </a>
              </p>
            ) : null}
          </div>

          <ol className="grid list-decimal gap-1 pl-4 text-muted-foreground">
            <li>
              {t("In Telegram, open @BotFather, send /newbot, then copy the token it gives you.")}{" "}
              <a className="text-foreground underline underline-offset-4" href="https://t.me/BotFather" target="_blank" rel="noreferrer">{t("Open @BotFather")}</a>
            </li>
            <li>
              {t("Send any message to @userinfobot to get your numeric user ID.")}{" "}
              <a className="text-foreground underline underline-offset-4" href="https://t.me/userinfobot" target="_blank" rel="noreferrer">{t("Open @userinfobot")}</a>
            </li>
            <li>{t("Open your new bot and press Start.")}</li>
            <li>{t("Paste the token and your user ID below, save, then restart Hermes.")}</li>
          </ol>

          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="tg-token">{t("Bot token")}</Label>
              <Input
                id="tg-token"
                type="password"
                autoComplete="off"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder={cfg.configured ? `Saved (${cfg.tokenHint}). Paste it again to save.` : "123456789:AA…"}
                aria-describedby="tg-token-hint"
              />
              <p id="tg-token-hint" className="text-muted-foreground">
                {t("Stored encrypted and never shown again, so paste the token each time you save.")}
              </p>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="tg-allow">{t("Allowed users")}</Label>
              <Textarea
                id="tg-allow"
                value={allowlist}
                onChange={(e) => setAllowlist(e.target.value)}
                placeholder={"123456789"}
                rows={3}
                inputMode="numeric"
                className="type-mono"
                aria-describedby="tg-allow-hint"
              />
              <p id="tg-allow-hint" className="text-muted-foreground">
                {t("Numeric Telegram user IDs, one per line, up to {max}. Only these people can talk to your bot. Usernames such as @name do not work.", { max: MAX_TELEGRAM_USERS })}
              </p>
            </div>
          </div>

          {formError ? (
            <Alert variant="destructive">
              <AlertTitle>{t("Could not update Telegram")}</AlertTitle>
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
        <CardFooter className="flex-wrap border-t">
          <Button type="submit" disabled={busy !== null}>
            {busy === "save" ? t("Saving…") : t("Save")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy !== null || !cfg.configured}
            onClick={() => confirm({
              title: t("Send a Telegram test message?"),
              description: t("Nibie Cloud will ask the saved bot to send a test message to the first allowed user."),
              label: t("Send test message"),
              run: () => run("verify", () => getApi().preview.verifyTelegram(id), "Test message delivered", (next) =>
                next.verified ? null : (next.statusMessage ?? "The test message was not delivered.")
              ),
            })}
          >
            <Send aria-hidden="true" />
            {busy === "verify" ? t("Sending…") : t("Send test message")}
          </Button>
          {cfg.configured ? (
            <Button
              type="button"
              variant="ghost"
              disabled={busy !== null}
              onClick={() => confirm({
                title: t("Disconnect Telegram bot?"),
                description: t("Hermes will stop using this bot after the next restart."),
                label: t("Disconnect bot"),
                destructive: true,
                run: () => run("remove", () => getApi().preview.removeTelegram(id), "Telegram bot disconnected. Restart your instance to apply it."),
              })}
            >
              {t("Disconnect bot")}
            </Button>
          ) : null}
        </CardFooter>
      </Card>
    </form>
  )
}

// ── Runtime ──────────────────────────────────────────────────────────────────

function RuntimeSection({ id }: { id: string }) {
  const instance = useInstance(id)
  const plans = usePlans()
  const subs = useSubscriptions()
  // Same rule as the instance header (instance-frame.tsx): the billed plan wins over the instance's own plan.
  const plan = plans.data?.find((p) => p.id === (subscriptionOfInstance(subs.data, id)?.planId ?? instance.data?.planId))

  if (!plan) return <QueryFallback what="the runtime details" queries={[instance, plans]} />

  return (
    <Card>
      <CardHeader>
        <CardTitle>Runtime</CardTitle>
        <CardDescription>Managed by Nibie Cloud. Limits come from your plan.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        <KeyValue
          items={[
            { k: "CPU", v: <span className="type-mono">{formatCpu(plan.cpuMillis)}</span> },
            { k: "Memory", v: <span className="type-mono">{formatMb(plan.memoryMb)}</span> },
            { k: "Storage", v: <span className="type-mono">{formatMb(plan.storageMb)}</span> },
            { k: "Processes", v: <span className="type-mono">{plan.pids}</span> },
          ]}
        />
      </CardContent>
    </Card>
  )
}
