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
  if (!data || !mobile || process.env.NEXT_PUBLIC_MOBILE_ACCESS_ENABLED !== "true") return null
  const busy = action.isPending
  const disabled = data.status === "DISABLED"
  const blocked = data.unavailableReason || !data.instanceRunning

  return (
    <Card className="min-w-0 lg:col-span-2">
      <CardHeader>
        <CardTitle>Akses Hermes dari HP</CardTitle>
        <CardDescription>Gunakan agen yang sama di Webapp dan aplikasi resmi Hermes untuk iOS atau Android.</CardDescription>
      </CardHeader>
      <CardContent className="grid min-w-0 gap-4" aria-live="polite">
        {blocked ? (
          <p>{data.unavailableReason ? "Akses HP belum tersedia untuk server atau versi agen ini." : "Jalankan agen untuk melanjutkan."}</p>
        ) : disabled || data.status === "ERROR" ? (
          <>
            <p>{disabled ? "Uji internal ini hanya menyiapkan Webapp. Akses publik masih ditutup." : "Webapp belum siap. Coba lagi setelah agen selesai dimulai ulang."}</p>
            <Button className="justify-self-start" disabled={busy} onClick={() => action.mutate({ method: "POST" })}>
              {disabled ? "Aktifkan akses HP" : "Coba lagi"}
            </Button>
          </>
        ) : data.status === "PROVISIONING" ? (
          <p>Menunggu konfigurasi diterapkan dan memeriksa login Nous di Webapp…</p>
        ) : data.statusReason === "owner_unverified" ? (
          <p>Webapp merespons. Kepemilikan akun Nous belum terverifikasi, jadi akses publik masih ditutup.</p>
        ) : data.status === "AUTH_REQUIRED" && data.callbackUrl ? (
          <form className="grid min-w-0 gap-3" onSubmit={(event) => {
            event.preventDefault()
            const clientId = String(new FormData(event.currentTarget).get("clientId")).trim()
            if (!busy) action.mutate({ method: "PUT", clientId })
          }}>
            <p>Masuk ke <a className="underline" target="_blank" rel="noreferrer" href="https://portal.nousresearch.com/local-dashboards">Nous Portal</a> dengan akun pribadimu. Buat klien khusus agen ini dan daftarkan URL callback berikut.</p>
            <code className="type-mono break-all">{data.callbackUrl}</code>
            <Button type="button" variant="outline" className="justify-self-start" onClick={() => void copyWithToast(data.callbackUrl!, "URL callback")}>Salin URL callback</Button>
            <label htmlFor="mobile-client">ID klien dari Nous Portal</label>
            <Input id="mobile-client" name="clientId" autoComplete="off" required maxLength={134} pattern="agent:[A-Za-z0-9._\-]{4,128}" placeholder="agent:…" />
            <p>Jangan masukkan token atau kata sandi. Menyimpan ID akan memulai ulang agen.</p>
            <Button className="justify-self-start" type="submit" disabled={busy}>Simpan dan mulai ulang</Button>
          </form>
        ) : data.status === "READY" && data.url ? (
          <>
            <p>Akses siap. Di Hermes Mobile, pilih Connect to a Self-Hosted Server lalu Direct. Tempel URL ini. Saat Method berubah ke Browser, pilih Connect dan masuk dengan akun Nous pemilik agen.</p>
            <code className="type-mono break-all">{data.url}</code>
            <div className="flex flex-wrap items-center gap-4">
              <Button onClick={() => void copyWithToast(data.url!, "URL")}>Salin URL</Button>
              <a className="underline" href={data.url} target="_blank" rel="noreferrer">Buka Webapp</a>
              <a className="underline" href="https://apps.apple.com/us/app/hermes-agent-by-nous-research/id6807440627">App Store</a>
              <a className="underline" href="https://play.google.com/store/apps/details?id=ai.nousresearch.hermes.mobile">Google Play</a>
            </div>
          </>
        ) : null}
        {!disabled && <Button className="justify-self-start" variant="outline" disabled={busy} onClick={() => action.mutate({ method: "DELETE" })}>Nonaktifkan akses HP</Button>}
        {action.isError && <p role="alert">Perubahan gagal. Periksa status agen dan ID klien, lalu coba lagi.</p>}
      </CardContent>
    </Card>
  )
}
