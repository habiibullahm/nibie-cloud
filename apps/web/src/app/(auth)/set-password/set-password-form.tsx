"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useActionConfirmation } from "@/components/app/action-confirmation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { validateNewPassword } from "@/lib/auth/password"
import { authErrorMessage } from "@/lib/auth/signup"
import { getSupabase } from "@/lib/auth/supabase"
import { useT } from "@/lib/i18n"

/**
 * Shown after an invitation or password-reset link (the session exists, the password does not), and from the Account
 * page (`?from=account`), where the customer is signed in normally and goes back to Account afterwards.
 */
export function SetPasswordForm() {
  const router = useRouter()
  const confirmAction = useActionConfirmation()
  const t = useT()
  const fromAccount = useSearchParams().get("from") === "account"
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function savePassword() {
    const supabase = getSupabase()
    if (!supabase) return setError("Sign-in is not configured in this environment.")
    setBusy(true)
    setError(null)
    const { error: e2 } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (e2) {
      if (e2.code === "weak_password") return setError(authErrorMessage(e2, "sign-up"))
      return setError(
        fromAccount
          ? "Could not save the password. Try again, or sign out and sign in again first."
          : "Could not save the password. Open the link from your email again."
      )
    }
    router.replace(fromAccount ? "/account" : "/deploy")
  }

  return (
    <Card>
      <CardHeader>
        <h1 className="type-h1">{t("Set your password")}</h1>
        <CardDescription>{t("Choose a password for your account.")}</CardDescription>
      </CardHeader>
      <form onSubmit={(e) => {
        e.preventDefault()
        if (busy) return
        const invalid = validateNewPassword(password, confirm)
        if (invalid) return setError(invalid)
        if (!fromAccount) return void savePassword()
        confirmAction({
          title: t("Save new password?"),
          description: t("Use the new password the next time you sign in with email."),
          label: t("Save password"),
          run: savePassword,
        })
      }}>
        <CardContent className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="new-password">{t("New password")}</Label>
            <Input id="new-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="confirm-password">{t("Repeat password")}</Label>
            <Input id="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </div>
          {error ? (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{t(error)}</AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
        <CardFooter className="mt-4 flex-col items-stretch gap-3">
          <Button type="submit" disabled={busy}>
            {t("Save password")}
          </Button>
          {fromAccount ? (
            <Button asChild variant="ghost">
              <Link href="/account">{t("Back to account")}</Link>
            </Button>
          ) : null}
        </CardFooter>
      </form>
    </Card>
  )
}
