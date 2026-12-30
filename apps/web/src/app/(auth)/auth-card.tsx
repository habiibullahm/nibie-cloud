"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { GoogleButton } from "@/components/auth/google-button"
import { Turnstile, turnstileSiteKey, type TurnstileProblem } from "@/components/auth/turnstile"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import {
  RESEND_COOLDOWN_S,
  authErrorMessage,
  codeLength,
  isCompleteCode,
  isEmailNotConfirmed,
  normalizeCode,
  oauthRedirectUrl,
} from "@/lib/auth/signup"
import { useT } from "@/lib/i18n"
import { visiblePackages } from "@/lib/plan-visibility"
import { authConfigured, getSupabase } from "@/lib/auth/supabase"
import { useTrialClosed } from "@/lib/trial-cutoff"

type Step = { kind: "form" } | { kind: "code"; email: string }

/**
 * Email and password auth plus "Continue with Google" when the Supabase variables are set. A new email account is
 * confirmed with the code from the email (not a link), so it works on any device. With
 * NEXT_PUBLIC_TURNSTILE_SITE_KEY set, every email call carries a Cloudflare Turnstile token that Supabase checks.
 * Without the Supabase variables it stays a preview shell: submitting continues to the mock dashboard.
 */
export function AuthCard({ mode }: { mode: "sign-in" | "register" }) {
  const router = useRouter()
  const t = useT()
  const register = mode === "register"
  const trialClosed = useTrialClosed()
  const [choice, setChoice] = useState("")
  useEffect(() => {
    const value = new URLSearchParams(location.search).get("package") ?? ""
    if (visiblePackages().includes(value)) {
      queueMicrotask(() => setChoice(value))
    }
  }, [])
  const query = choice ? `?package=${encodeURIComponent(choice)}` : ""
  const deploy = `/deploy${query}`
  const destination = register || choice ? deploy : "/instances"
  const live = authConfigured()
  const siteKey = live ? turnstileSiteKey() : null
  const [step, setStep] = useState<Step>({ kind: "form" })
  const [terms, setTerms] = useState(false)
  const [code, setCode] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [captcha, setCaptcha] = useState<string | null>(null)
  const [captchaRound, setCaptchaRound] = useState(0)
  const [captchaProblem, setCaptchaProblem] = useState<TurnstileProblem>(null)
  const needsCaptcha = siteKey !== null && captcha === null

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  /** A Turnstile token works once: hand it to the next call, then show a fresh widget. */
  function takeCaptcha(): { captchaToken?: string } {
    const token = captcha
    if (siteKey) {
      setCaptcha(null)
      setCaptchaProblem(null)
      setCaptchaRound((n) => n + 1)
    }
    return token ? { captchaToken: token } : {}
  }

  function toCode(email: string, message: string | null, startCooldown: boolean) {
    setStep({ kind: "code", email })
    setCode("")
    setNotice(message)
    if (startCooldown) setCooldown(RESEND_COOLDOWN_S)
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const supabase = getSupabase()
    if (!supabase) return router.push(destination)
    const form = new FormData(e.currentTarget)
    const email = String(form.get("email") ?? "").trim()
    const password = String(form.get("password") ?? "")
    setBusy(true)
    setError(null)
    setNotice(null)
    if (register) {
      const { error: e2 } = await supabase.auth.signUp({ email, password, options: takeCaptcha() })
      setBusy(false)
      if (e2) return setError(authErrorMessage(e2, "sign-up"))
      // The code step's own heading already says where the code went.
      return toCode(email, null, true)
    }
    const { error: e2 } = await supabase.auth.signInWithPassword({ email, password, options: takeCaptcha() })
    setBusy(false)
    if (isEmailNotConfirmed(e2)) {
      return toCode(email, t("This email is not confirmed yet. Enter the code from our email, or send a new one."), false)
    }
    if (e2) return setError(authErrorMessage(e2, "sign-in"))
    router.push(destination)
  }

  async function verify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const supabase = getSupabase()
    if (!supabase || step.kind !== "code") return
    setBusy(true)
    setError(null)
    setNotice(null)
    const { error: e2 } = await supabase.auth.verifyOtp({ email: step.email, token: code, type: "signup", options: takeCaptcha() })
    setBusy(false)
    if (e2) return setError(authErrorMessage(e2, "verify"))
    router.push(deploy)
  }

  async function resend() {
    const supabase = getSupabase()
    if (!supabase || step.kind !== "code") return
    setBusy(true)
    setError(null)
    setNotice(null)
    const { error: e2 } = await supabase.auth.resend({ type: "signup", email: step.email, options: takeCaptcha() })
    setBusy(false)
    if (e2) return setError(authErrorMessage(e2, "resend"))
    setNotice(t("We sent a new code to {email}.", { email: step.email }))
    setCooldown(RESEND_COOLDOWN_S)
  }

  async function google() {
    const supabase = getSupabase()
    if (!supabase) return
    setError(null)
    try {
      if (choice) sessionStorage.setItem("nibie.package", choice)
      else sessionStorage.removeItem("nibie.package")
    } catch { /* Storage is optional. Always allow sign-in. */ }
    const { error: e2 } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: oauthRedirectUrl(window.location.origin, process.env.NEXT_PUBLIC_BASE_PATH ?? "") },
    })
    if (e2) setError(authErrorMessage(e2, "google"))
  }

  const messages = (
    <>
      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{t(error)}</AlertDescription>
        </Alert>
      ) : null}
      {notice ? (
        <Alert role="status">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
    </>
  )
  const captchaWidget = siteKey ? (
    <>
      <Turnstile key={captchaRound} siteKey={siteKey} onToken={setCaptcha} onProblem={setCaptchaProblem} />
      {captchaProblem ? (
        <p role="status" className="text-foreground">
          {captchaProblem === "expired"
            ? t("The security check expired. Complete it again.")
            : t("The security check could not load. Allow challenges.cloudflare.com, or reload the page.")}
        </p>
      ) : null}
    </>
  ) : null

  if (step.kind === "code") {
    const digits = codeLength()
    const partial = code.length > 0 && code.length < digits
    return (
      <Card>
        <CardHeader>
          <h1 className="type-h1">{t("Check your email")}</h1>
          <CardDescription>{t("Enter the code we sent to {email}.", { email: step.email })}</CardDescription>
        </CardHeader>
        <form onSubmit={verify}>
          <CardContent className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="code">{t("Verification code")}</Label>
              <Input
                id="code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern={`\\d{${digits}}`}
                maxLength={digits}
                value={code}
                aria-describedby="code-hint"
                onChange={(ev) => {
                  setCode(normalizeCode(ev.target.value, digits))
                  setError(null)
                }}
                className="font-mono tracking-widest"
              />
              <p id="code-hint" className={partial ? "text-foreground" : "text-muted-foreground"}>
                {partial ? t("{count} of {digits} digits.", { count: code.length, digits }) : t("The {digits}-digit code from the email.", { digits })}
              </p>
            </div>
            {captchaWidget}
            {messages}
          </CardContent>
          <CardFooter className="mt-4 flex-col items-stretch gap-3">
            <Button type="submit" disabled={busy || !isCompleteCode(code, digits) || needsCaptcha}>
              {t("Verify and continue")}
            </Button>
            <Button type="button" variant="outline" onClick={resend} disabled={busy || cooldown > 0 || needsCaptcha}>
              {cooldown > 0 ? t("Send a new code ({seconds}s)", { seconds: cooldown }) : t("Send a new code")}
            </Button>
            <p className="text-center text-muted-foreground">
              {t("Wrong address?")}{" "}
              <button
                type="button"
                className="hit-area relative text-foreground underline underline-offset-4"
                onClick={() => {
                  setStep({ kind: "form" })
                  setError(null)
                  setNotice(null)
                }}
              >
                {t("Use a different email")}
              </button>
            </p>
          </CardFooter>
        </form>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <h1 className="type-h1">{register ? t("Create account") : t("Sign in")}</h1>
        <CardDescription>
          {register
            ? trialClosed
              ? t("Creating an account is free. Choose a paid plan after signing up to deploy an agent.")
              : t("Creating an account is free. The 14-day Starter Free trial can be started until 31 December 2026, 23:59 WIB, while server capacity is available. After that, choose a paid plan.")
            : t("Welcome back.")}
        </CardDescription>
        {choice && <p>{t("Your choice · {plan}. Check the price and availability after you sign in.", { plan: choice })}</p>}
      </CardHeader>
      <form onSubmit={submit}>
        <CardContent className="grid gap-4">
          {register ? (
            <div className="flex items-start gap-3">
              <Checkbox id="terms" checked={terms} onCheckedChange={(v) => setTerms(v === true)} className="mt-1" />
              <Label htmlFor="terms" className="block text-muted-foreground">
                {t("I agree to the")}{" "}
                <a href="https://cloud.nibie.app/syarat-layanan" target="_blank" rel="noopener noreferrer" className="text-foreground underline underline-offset-4">
                  {t("Terms of Service")}
                </a>
                ,{" "}
                <a href="https://cloud.nibie.app/kebijakan-privasi" target="_blank" rel="noopener noreferrer" className="text-foreground underline underline-offset-4">
                  {t("Privacy Policy")}
                </a>
                {t(", and ")}
                <a href="https://cloud.nibie.app/kebijakan-refund" target="_blank" rel="noopener noreferrer" className="text-foreground underline underline-offset-4">
                  {t("Refund Policy")}
                </a>
                .
              </Label>
            </div>
          ) : null}
          {live ? (
            <>
              <GoogleButton onClick={google} disabled={busy || (register && !terms)} />
              {register && !terms ? (
                <p className="text-label text-muted-foreground">{t("Tick the box above to sign up.")}</p>
              ) : null}
              <div className="flex items-center gap-3 text-label text-muted-foreground">
                <Separator className="flex-1" />
                {t("or with email")}
                <Separator className="flex-1" />
              </div>
            </>
          ) : null}
          <div className="grid gap-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="password">{t("Password")}</Label>
            <Input id="password" name="password" type="password" autoComplete={register ? "new-password" : "current-password"} />
          </div>
          {captchaWidget}
          {!live ? (
            <Alert>
              <AlertDescription>{t("Sign-in is not live yet. Continuing opens the dashboard preview.")}</AlertDescription>
            </Alert>
          ) : null}
          {messages}
        </CardContent>
        <CardFooter className="mt-4 flex-col items-stretch gap-3">
          <Button type="submit" disabled={busy || (register && !terms) || needsCaptcha}>
            {register ? t("Create account") : t("Sign in")}
          </Button>
          <p className="text-center text-muted-foreground">
            {register ? t("Already have an account?") : t("New to Nibie Cloud?")}{" "}
            <Link href={`${register ? "/sign-in" : "/register"}${query}`} className="hit-area relative text-foreground underline underline-offset-4">
              {register ? t("Sign in") : t("Create an account")}
            </Link>
          </p>
        </CardFooter>
      </form>
    </Card>
  )
}
