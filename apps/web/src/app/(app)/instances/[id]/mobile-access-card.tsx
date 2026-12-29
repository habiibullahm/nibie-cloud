"use client"

import { ReplyExample } from "@/components/app/reply-example"
import { useT } from "@/lib/i18n"
import { BookOpen } from "lucide-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { getApi, type MobileAction } from "@/lib/api"
import { copyWithToast } from "@/lib/copy"

export function MobileAccessCard({ id, running }: { id: string; running: boolean }) {
  const t = useT()
  const mobile = getApi().mobileAccess
  const cache = useQueryClient()
  const key = ["mobile-access", id]
  const { data, isError, refetch } = useQuery({
    queryKey: key,
    enabled: !!mobile && process.env.NEXT_PUBLIC_MOBILE_ACCESS_ENABLED === "true",
    queryFn: () => mobile!(id, "GET"),
    retry: false,
    refetchInterval: (q) => q.state.data?.status === "PROVISIONING" ? 3000 : false,
  })
  const action = useMutation({
    mutationFn: ({ method, clientId }: { method: MobileAction; clientId?: string }) => mobile!(id, method, clientId),
    onMutate: async () => { await cache.cancelQueries({ queryKey: key }) },
    onSuccess: (result) => cache.setQueryData(key, result),
  })
  const verify = useMutation({
    mutationFn: () => getApi().mobileAccessVerify!(id),
    onSuccess: (result) => {
      // Ticket travels in the URL fragment (never sent to the server or logs); the agent origin page
      // POSTs it back to the same origin after reading the fragment.
      window.location.assign(result.verifyUrl + "#ticket=" + encodeURIComponent(result.ticket))
    },
  })
  const confirm = useMutation({
    mutationFn: () => getApi().mobileAccessConfirm!(id),
    onSuccess: (result) => cache.setQueryData(key, result),
  })
  if (isError) return <p role="alert">{t("Access status unavailable.")} <Button variant="outline" onClick={() => void refetch()}>{t("Check again")}</Button></p>
  if (!data || !mobile || process.env.NEXT_PUBLIC_MOBILE_ACCESS_ENABLED !== "true") return null
  const busy = action.isPending || verify.isPending || confirm.isPending
  const disabled = data.status === "DISABLED"
  const blocked = !running || data.unavailableReason || !data.instanceRunning
  const baseUrl = data.callbackUrl ? data.callbackUrl.replace(/\/auth\/callback$/, "") : null

  return (
    <Card id="web-mobile" className="min-w-0 scroll-mt-24 lg:col-span-2">
      <CardHeader>
        <CardTitle>{t("Web and mobile access")}</CardTitle>
        <CardDescription className="sm:col-start-1">{t("Use the same agent in Hermes Webapp and the official Hermes Mobile app (iOS or Android).")}</CardDescription>
        <div className="mt-2 sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:mt-0 sm:justify-self-end">
          <Button asChild variant="outline" size="sm">
            <a href="/docs/web-mobile" target="_blank" rel="noreferrer">
              <BookOpen aria-hidden="true" />
              {t("Setup guide")}
            </a>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="grid min-w-0 grid-cols-1 gap-4 border-t pt-4 [overflow-wrap:anywhere]" aria-live="polite">
        {blocked ? (
          <p>{data.unavailableReason ? t("Web and mobile access is unavailable for this server or agent version.") : t("Wait until the agent is active. If stopped, check its status and plan before restarting.")}</p>
        ) : disabled || data.status === "ERROR" ? (
          <>
            <p>{disabled ? t("Enable access to get a dedicated Webapp and Mobile address.") : t("Webapp is not ready. Retry after restart.")}</p>
            <Button className="h-auto max-w-full justify-self-start whitespace-normal py-2" variant="outline" disabled={busy} onClick={() => action.mutate({ method: "POST" })}>
              {disabled ? t("Enable Web and Mobile") : t("Try again")}
            </Button>
          </>
        ) : data.status === "PROVISIONING" ? (
          <p>{t("Applying settings and checking Nous sign-in…")}</p>
        ) : data.statusReason === "owner_unverified" && data.oauthClientId ? (
          <div className="grid min-w-0 gap-3">
            <p>{t("Sign in with the Nous account that registered this agent. Return to this browser within five minutes and confirm.")}</p>
            <div className="flex flex-wrap items-center gap-3">
              <Button className="h-auto max-w-full justify-self-start whitespace-normal py-2" disabled={busy || !getApi().mobileAccessVerify} onClick={() => verify.mutate()}>
                {t("1. Verify Nous ownership")}
              </Button>
              <Button className="h-auto max-w-full justify-self-start whitespace-normal py-2" variant="outline" disabled={busy || !getApi().mobileAccessConfirm} onClick={() => confirm.mutate()}>
                {t("2. Confirm and enable")}
              </Button>
            </div>
            {verify.isError && <p role="alert">{t("Verification could not start. Check that the agent is active and retry.")}</p>}
            {confirm.isError && <p role="alert">{t("Complete Nous sign-in. After five minutes, restart verification from step one.")}</p>}
          </div>
        ) : data.status === "AUTH_REQUIRED" && data.callbackUrl ? (
          <form className="grid min-w-0 gap-4" onSubmit={(event) => {
            event.preventDefault()
            const clientId = String(new FormData(event.currentTarget).get("clientId")).trim()
            if (!busy) action.mutate({ method: "PUT", clientId })
          }}>
            <ol className="grid min-w-0 list-decimal gap-3 pl-5 text-sm text-muted-foreground">
              <li>
                {t("Use your personal Nous account.")}{" "}
                <a className="text-foreground underline underline-offset-4" target="_blank" rel="noreferrer" href="https://portal.nousresearch.com/local-dashboards">Nous Portal Local Dashboards</a>
                <p>{t("Choose Register Dashboard, name it, select Register and open Settings. Keep access set to Only you.")}</p>
              </li>
              <li>
                {t("Paste the Base URL below. Nous adds /auth/callback automatically.")}
                <div className="mt-2 grid min-w-0 gap-2 rounded-md border bg-background p-4">
                  <span className="type-label text-muted-foreground">Base URL</span>
                  <code className="type-mono break-all text-foreground">{baseUrl}</code>
                  <Button type="button" variant="outline" size="sm" className="h-auto max-w-full justify-self-start whitespace-normal py-2" onClick={() => void copyWithToast(baseUrl!, "Base URL", t)}>
                    {t("Copy Base URL")}
                  </Button>
                </div>
                <details className="mt-2 text-xs text-muted-foreground"><summary className="cursor-pointer py-2">{t("Why is the portal address different?")}</summary>
                  {t("Nous generates this Callback URL. Do not paste it as the Base URL.")} <code className="type-mono break-all">{data.callbackUrl}</code>
                </details>
              </li>
              <li>{t("Save in Nous Portal. Reopen the dashboard, copy the Client ID starting with agent: and paste it below.")}</li>
            </ol>
            <label htmlFor="mobile-client">{t("Client ID from Nous Portal")}</label>
            <Input id="mobile-client" name="clientId" autoComplete="off" required maxLength={134} pattern="agent:[A-Za-z0-9._\-]{4,128}" placeholder="agent:…" />
            <p className="text-sm text-muted-foreground">{t("Never enter a token or password. Saving the Client ID restarts your agent.")}</p>
            <Button className="h-auto max-w-full justify-self-start whitespace-normal py-2" type="submit" disabled={busy}>{t("Save and restart")}</Button>
          </form>
        ) : data.status === "READY" && data.url ? (
          <div className="grid min-w-0 gap-4">
            <p>{t("Ownership verified. Open the Webapp to test an AI reply.")}</p>
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild>
                <a href={data.url} target="_blank" rel="noreferrer">{t("Open Hermes Webapp")}</a>
              </Button>
              <Button variant="outline" onClick={() => void copyWithToast(data.url!, "URL", t)}>{t("Copy URL")}</Button>
            </div>
            <ReplyExample id={id} />
            <details className="min-w-0 border-t text-sm">
              <summary className="cursor-pointer py-3 font-medium">{t("Connect Hermes Mobile")}</summary>
              <code className="type-mono mb-3 block break-all rounded-md border bg-background p-4">{data.url}</code>
              <ol className="grid min-w-0 list-decimal gap-1 pl-5 text-muted-foreground">
                <li>
                  {t("Install the official Hermes Agent app from")}{" "}
                  <a className="text-foreground underline underline-offset-4" href="https://apps.apple.com/us/app/hermes-agent-by-nous-research/id6807440627" target="_blank" rel="noreferrer">App Store</a>{" "}
                  {t("or")}{" "}
                  <a className="text-foreground underline underline-offset-4" href="https://play.google.com/store/apps/details?id=ai.nousresearch.hermes.mobile" target="_blank" rel="noreferrer">Google Play</a>.
                </li>
                <li>{t("Select Connect to a Self-Hosted Server, then Direct.")}</li>
                <li>{t("Paste the HTTPS URL without a trailing slash, fragment or query parameters.")}</li>
                <li>{t("Keep Method set to Browser. Tap Connect and sign in with the owner's Nous account.")}</li>
              </ol>
            </details>
          </div>
        ) : null}
        {!blocked ? (
          <details className="rounded-md border p-3 text-sm">
            <summary className="cursor-pointer font-medium text-foreground">{t("Troubleshooting")}</summary>
            <ul className="mt-2 grid list-disc gap-1 pl-5 text-muted-foreground">
              <li>{t("Access denied or timed out? Sign in with the account that registered the dashboard and repeat verification within five minutes.")}</li>
              <li>{t("If the portal rejects the Base URL, remove /auth/callback.")}</li>
              <li>{t("Wait until the agent is active after restart, then reload. On mobile use Direct and Browser.")}</li>
              <li>{t("Connected but no reply? Check your AI provider and remaining credit.")}</li>
            </ul>
            <p className="mt-2">
              <a className="text-foreground underline underline-offset-4" href="/docs/web-mobile" target="_blank" rel="noreferrer">{t("Setup guide")}</a>
            </p>
          </details>
        ) : null}
        {!disabled && <Button className="h-auto max-w-full justify-self-start whitespace-normal py-2" variant="outline" disabled={busy} onClick={() => action.mutate({ method: "DELETE" })}>{t("Disable access")}</Button>}
        {action.isError && <p role="alert">{t("Changes failed. Check agent status and Client ID, then retry.")}</p>}
      </CardContent>
    </Card>
  )
}
