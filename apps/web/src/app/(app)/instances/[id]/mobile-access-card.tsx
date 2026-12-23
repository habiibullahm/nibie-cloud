"use client"

import { BookOpen } from "lucide-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { getApi, type MobileAction } from "@/lib/api"
import { copyWithToast } from "@/lib/copy"

export function MobileAccessCard({ id, running }: { id: string; running: boolean }) {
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
  if (isError) return <p role="alert">Status akses belum diketahui. <Button variant="outline" onClick={() => void refetch()}>Periksa lagi</Button></p>
  if (!data || !mobile || process.env.NEXT_PUBLIC_MOBILE_ACCESS_ENABLED !== "true") return null
  const busy = action.isPending || verify.isPending || confirm.isPending
  const disabled = data.status === "DISABLED"
  const blocked = !running || data.unavailableReason || !data.instanceRunning
  const baseUrl = data.callbackUrl ? data.callbackUrl.replace(/\/auth\/callback$/, "") : null

  return (
    <Card id="web-mobile" className="min-w-0 scroll-mt-24 lg:col-span-2">
      <CardHeader>
        <CardTitle>Web &amp; Mobile Access</CardTitle>
        <CardDescription>Buka agen yang sama di Hermes Webapp dan aplikasi resmi Hermes Mobile (iOS atau Android).</CardDescription>
        <CardAction>
          <Button asChild variant="outline" size="sm">
            <a href="/docs/web-mobile" target="_blank" rel="noreferrer">
              <BookOpen aria-hidden="true" />
              Panduan Setup
            </a>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="grid min-w-0 gap-4" aria-live="polite">
        {blocked ? (
          <p>{data.unavailableReason ? "Web & Mobile Access belum tersedia untuk server atau versi agen ini." : "Tunggu hingga agen aktif. Jika berhenti, periksa status dan paket sebelum menjalankannya kembali."}</p>
        ) : disabled || data.status === "ERROR" ? (
          <>
            <p>{disabled ? "Aktifkan akses untuk mendapatkan alamat Webapp dan Mobile khusus agen ini." : "Webapp belum siap. Coba lagi setelah agen selesai dimulai ulang."}</p>
            <Button className="justify-self-start" variant="outline" disabled={busy} onClick={() => action.mutate({ method: "POST" })}>
              {disabled ? "Aktifkan Web & Mobile Access" : "Coba lagi"}
            </Button>
          </>
        ) : data.status === "PROVISIONING" ? (
          <p>Menunggu konfigurasi diterapkan dan memeriksa login Nous di Webapp…</p>
        ) : data.statusReason === "owner_unverified" && data.oauthClientId ? (
          <div className="grid min-w-0 gap-3">
            <p>Menunggu verifikasi pemilik. Masuk dengan akun Nous yang mendaftarkan agen ini. Kembali ke browser ini dalam 5 menit, lalu konfirmasi.</p>
            <div className="flex flex-wrap items-center gap-3">
              <Button className="justify-self-start" disabled={busy || !getApi().mobileAccessVerify} onClick={() => verify.mutate()}>
                1. Verifikasi kepemilikan Nous
              </Button>
              <Button className="justify-self-start" variant="outline" disabled={busy || !getApi().mobileAccessConfirm} onClick={() => confirm.mutate()}>
                2. Konfirmasi &amp; aktifkan
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">Setelah login Nous selesai dan kamu kembali ke halaman ini, klik <strong>Konfirmasi &amp; aktifkan</strong>.</p>
            {verify.isError && <p role="alert">Verifikasi belum bisa dimulai. Pastikan agen aktif dan coba lagi.</p>}
            {confirm.isError && <p role="alert">Konfirmasi belum berhasil. Selesaikan login Nous. Jika lebih dari 5 menit, ulangi verifikasi dari langkah pertama.</p>}
          </div>
        ) : data.status === "AUTH_REQUIRED" && data.callbackUrl ? (
          <form className="grid min-w-0 gap-4" onSubmit={(event) => {
            event.preventDefault()
            const clientId = String(new FormData(event.currentTarget).get("clientId")).trim()
            if (!busy) action.mutate({ method: "PUT", clientId })
          }}>
            <ol className="grid list-decimal gap-3 pl-5 text-sm text-muted-foreground">
              <li>
                Buka <a className="text-foreground underline underline-offset-4" target="_blank" rel="noreferrer" href="https://portal.nousresearch.com/local-dashboards">Nous Portal Local Dashboards</a> dengan akun Nous pribadimu, pilih <strong className="text-foreground">Register Dashboard</strong>, isi nama, pilih Register, lalu buka Settings (ikon gerigi) pada baris baru. Pastikan akses personal <strong className="text-foreground">Only you</strong>.
              </li>
              <li>
                Di Nous Portal, tempel <strong className="text-foreground">Base URL</strong> berikut ke kolom <strong className="text-foreground">Base URL</strong>. Nous Portal menambahkan <code className="type-mono">/auth/callback</code> sendiri; jangan menempel Callback URL.
                <div className="mt-2 grid min-w-0 gap-2 rounded-md border bg-elevated p-3">
                  <span className="type-label text-muted-foreground">Base URL</span>
                  <code className="type-mono break-all text-foreground">{baseUrl}</code>
                  <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => void copyWithToast(baseUrl!, "Base URL")}>
                    Salin Base URL
                  </Button>
                </div>
                <details className="mt-2 text-xs text-muted-foreground"><summary className="cursor-pointer py-2">Mengapa alamat di Portal berbeda?</summary>
                  Callback URL yang dibuat otomatis oleh Nous Portal: <code className="type-mono break-all">{data.callbackUrl}</code>. Jangan masukkan URL ini ke kolom Base URL.
                </details>
              </li>
              <li>
                Simpan di Nous Portal, buka kembali baris Dashboard tersebut, salin <strong className="text-foreground">Client ID</strong> yang berawalan <code className="type-mono">agent:</code>, lalu tempel di kolom di bawah dan klik <strong className="text-foreground">Simpan dan mulai ulang</strong>.
              </li>
            </ol>
            <label htmlFor="mobile-client">Client ID dari Nous Portal</label>
            <Input id="mobile-client" name="clientId" autoComplete="off" required maxLength={134} pattern="agent:[A-Za-z0-9._\-]{4,128}" placeholder="agent:…" />
            <p className="text-sm text-muted-foreground">Jangan masukkan token atau kata sandi. Menyimpan Client ID akan memulai ulang agen.</p>
            <Button className="justify-self-start" type="submit" disabled={busy}>Simpan dan mulai ulang</Button>
          </form>
        ) : data.status === "READY" && data.url ? (
          <div className="grid min-w-0 gap-4">
            <p>Kepemilikan terverifikasi. Buka Hermes dan kirim “Halo” untuk mencoba balasan AI.</p>
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild>
                <a href={data.url} target="_blank" rel="noreferrer">Buka Hermes Webapp</a>
              </Button>
              <Button variant="outline" onClick={() => void copyWithToast(data.url!, "URL")}>Salin URL</Button>
            </div>
            <code className="type-mono break-all rounded-md border bg-elevated p-3 text-sm">{data.url}</code>
            <div className="grid min-w-0 gap-2 rounded-md border bg-elevated p-3 text-sm">
              <p className="font-medium text-foreground">Hubungkan Hermes Mobile</p>
              <ol className="grid list-decimal gap-1 pl-5 text-muted-foreground">
                <li>
                  Pasang aplikasi resmi Hermes Agent dari{" "}
                  <a className="text-foreground underline underline-offset-4" href="https://apps.apple.com/us/app/hermes-agent-by-nous-research/id6807440627" target="_blank" rel="noreferrer">App Store</a>{" "}
                  atau{" "}
                  <a className="text-foreground underline underline-offset-4" href="https://play.google.com/store/apps/details?id=ai.nousresearch.hermes.mobile" target="_blank" rel="noreferrer">Google Play</a>.
                </li>
                <li>Pilih <strong className="text-foreground">Connect to a Self-Hosted Server</strong> lalu <strong className="text-foreground">Direct</strong>.</li>
                <li>Tempel URL di atas tanpa garis miring di akhir, tanpa <code className="type-mono">#</code>, dan tanpa parameter.</li>
                <li>Biarkan <strong className="text-foreground">Method</strong> di <strong className="text-foreground">Browser</strong>, pilih <strong className="text-foreground">Connect</strong>, lalu masuk dengan akun Nous pemilik agen.</li>
              </ol>
            </div>
          </div>
        ) : null}
        {!blocked ? (
          <details className="rounded-md border p-3 text-sm">
            <summary className="cursor-pointer font-medium text-foreground">Masalah umum</summary>
            <ul className="mt-2 grid list-disc gap-1 pl-5 text-muted-foreground">
              <li>Muncul <strong className="text-foreground">Akses ditolak</strong> atau verifikasi kedaluwarsa: klik <strong className="text-foreground">1. Verifikasi kepemilikan Nous</strong> lagi; verifikasi berlaku 5 menit.</li>
              <li>Nous Portal menolak Base URL: pastikan memakai Base URL tanpa <code className="type-mono">/auth/callback</code>.</li>
              <li>Login Nous memakai akun lain: keluar lalu masuk dengan akun yang mendaftarkan Dashboard personal.</li>
              <li>Webapp belum terbuka: pastikan instance <strong className="text-foreground">Active</strong>, tunggu agen selesai dimulai ulang, lalu muat ulang halaman.</li>
              <li>Hermes Mobile gagal terhubung: gunakan URL HTTPS tanpa garis miring di akhir, <code className="type-mono">#</code>, atau parameter; pilih <strong className="text-foreground">Direct</strong> dan <strong className="text-foreground">Method Browser</strong>.</li>
            </ul>
            <p className="mt-2">
              <a className="text-foreground underline underline-offset-4" href="/docs/web-mobile" target="_blank" rel="noreferrer">Buka Panduan Setup lengkap</a>
            </p>
          </details>
        ) : null}
        {!disabled && <Button className="justify-self-start" variant="outline" disabled={busy} onClick={() => action.mutate({ method: "DELETE" })}>Nonaktifkan akses</Button>}
        {action.isError && <p role="alert">Perubahan gagal. Periksa status agen dan Client ID, lalu coba lagi.</p>}
      </CardContent>
    </Card>
  )
}
