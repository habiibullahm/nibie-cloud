"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { getApi, type MobileAction } from "@/lib/api"
import { copyWithToast } from "@/lib/copy"

export function MobileAccessCard({ id }: { id: string }) {
  const mobile = getApi().mobileAccess
  const cache = useQueryClient()
  const key = ["mobile-access", id]
  const { data } = useQuery({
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
  if (!data || !mobile || process.env.NEXT_PUBLIC_MOBILE_ACCESS_ENABLED !== "true") return null
  const busy = action.isPending || verify.isPending || confirm.isPending
  const disabled = data.status === "DISABLED"
  const blocked = data.unavailableReason || !data.instanceRunning

  return (
    <Card className="min-w-0 lg:col-span-2">
      <CardHeader>
        <CardTitle>Web &amp; Mobile Access</CardTitle>
        <CardDescription>Buka agen yang sama di Hermes Webapp dan aplikasi resmi Hermes Mobile (iOS atau Android).</CardDescription>
      </CardHeader>
      <CardContent className="grid min-w-0 gap-4" aria-live="polite">
        {blocked ? (
          <p>{data.unavailableReason ? "Web & Mobile Access belum tersedia untuk server atau versi agen ini." : "Jalankan agen untuk melanjutkan."}</p>
        ) : disabled || data.status === "ERROR" ? (
          <>
            <p>{disabled ? "Aktifkan akses untuk mendapatkan alamat Webapp dan Mobile khusus agen ini." : "Webapp belum siap. Coba lagi setelah agen selesai dimulai ulang."}</p>
            <Button className="justify-self-start" disabled={busy} onClick={() => action.mutate({ method: "POST" })}>
              {disabled ? "Aktifkan Web & Mobile Access" : "Coba lagi"}
            </Button>
          </>
        ) : data.status === "PROVISIONING" ? (
          <p>Menunggu konfigurasi diterapkan dan memeriksa login Nous di Webapp…</p>
        ) : data.statusReason === "owner_unverified" && data.oauthClientId ? (
          <div className="grid min-w-0 gap-3">
            <p>Webapp sudah siap. Verifikasi bahwa kamu memegang akun Nous yang terdaftar pada klien ini.</p>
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
            {confirm.isError && <p role="alert">Konfirmasi belum berhasil. Selesaikan login Nous terlebih dahulu, lalu coba lagi.</p>}
          </div>
        ) : data.status === "AUTH_REQUIRED" && data.callbackUrl ? (
          <form className="grid min-w-0 gap-3" onSubmit={(event) => {
            event.preventDefault()
            const clientId = String(new FormData(event.currentTarget).get("clientId")).trim()
            if (!busy) action.mutate({ method: "PUT", clientId })
          }}>
            <p>Buka <a className="underline" target="_blank" rel="noreferrer" href="https://portal.nousresearch.com/local-dashboards">Nous Portal</a> dengan akun pribadimu, pilih <strong>Register Dashboard</strong>, lalu daftarkan URL callback berikut.</p>
            <code className="type-mono break-all">{data.callbackUrl}</code>
            <Button type="button" variant="outline" className="justify-self-start" onClick={() => void copyWithToast(data.callbackUrl!, "URL callback")}>Salin URL callback</Button>
            <label htmlFor="mobile-client">Client ID dari Nous Portal</label>
            <Input id="mobile-client" name="clientId" autoComplete="off" required maxLength={134} pattern="agent:[A-Za-z0-9._\-]{4,128}" placeholder="agent:…" />
            <p>Jangan masukkan token atau kata sandi. Menyimpan Client ID akan memulai ulang agen.</p>
            <Button className="justify-self-start" type="submit" disabled={busy}>Simpan dan mulai ulang</Button>
          </form>
        ) : data.status === "READY" && data.url ? (
          <>
            <p>Akses siap. Di Hermes Mobile, pilih <strong>Connect to a Self-Hosted Server</strong> lalu <strong>Direct</strong>. Tempel URL ini. Saat <strong>Method</strong> berubah ke <strong>Browser</strong>, pilih <strong>Connect</strong> dan masuk dengan akun Nous pemilik agen.</p>
            <code className="type-mono break-all">{data.url}</code>
            <div className="flex flex-wrap items-center gap-4">
              <Button onClick={() => void copyWithToast(data.url!, "URL")}>Salin URL</Button>
              <a className="underline" href={data.url} target="_blank" rel="noreferrer">Buka Webapp</a>
              <a className="underline" href="https://apps.apple.com/us/app/hermes-agent-by-nous-research/id6807440627">App Store</a>
              <a className="underline" href="https://play.google.com/store/apps/details?id=ai.nousresearch.hermes.mobile">Google Play</a>
            </div>
          </>
        ) : null}
        {!disabled && <Button className="justify-self-start" variant="outline" disabled={busy} onClick={() => action.mutate({ method: "DELETE" })}>Nonaktifkan akses</Button>}
        {action.isError && <p role="alert">Perubahan gagal. Periksa status agen dan Client ID, lalu coba lagi.</p>}
      </CardContent>
    </Card>
  )
}
