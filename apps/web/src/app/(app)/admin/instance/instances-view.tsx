"use client"

import Link from "next/link"
import { useState } from "react"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { AdminTable, TableCell, TableHead, TableRow } from "@/components/app/admin-table"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { useAdminInstances, useBatchUpgradeImages } from "@/hooks/use-admin"
import { formatBytesId, formatDateTimeId, imageStatusId, imageUpgradeBlockedReasonId, instanceStatusId } from "@/lib/admin-format"
import { BACKEND_STATUSES, type BackendStatus } from "@/lib/api/types"

const ALL = "semua"
const MIN_REASON = 3

export function AdminInstancesView({ initialStatus }: { initialStatus?: string }) {
  const [status, setStatus] = useState<string>(() => BACKEND_STATUSES.find(s => s === initialStatus) ?? ALL)
  const instances = useAdminInstances(status === ALL ? "" : status)
  const batch = useBatchUpgradeImages()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState("")
  const [error, setError] = useState<string | null>(null)
  const rows = instances.data?.items ?? []
  const outdated = rows.filter(
    (i) =>
      (i.imageInfo?.status === "update_available" || i.imageInfo?.status === "update_failed") &&
      i.imageInfo?.upgradeEligible !== false
  )

  function toggle(id: string) {
    const row = rows.find((i) => i.id === id)
    if (!row || row.imageInfo?.upgradeEligible === false) return
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function submitBatch() {
    if (reason.trim().length < MIN_REASON) {
      setError(`Alasan minimal ${MIN_REASON} karakter.`)
      return
    }
    batch.mutate(
      { instanceIds: [...selected], reason: reason.trim() },
      {
        onSuccess: (res) => {
          const started = res.results.filter((r) => r.created).length
          const failed = res.results.length - started
          if (failed === 0) toast.success(`${started} instance masuk antrean pembaruan.`)
          else toast.warning(`${started} dimulai, ${failed} ditolak. Lihat detail di halaman instance.`)
          setSelected(new Set())
          setOpen(false)
          setReason("")
          setError(null)
        },
        onError: () => setError("Gagal memulai rollout. Coba lagi."),
      }
    )
  }

  return (
    <div className="grid gap-6">
      <PageHeader title="Instance" description="Semua instance dari semua tenant. Pilih beberapa instance untuk rollout pembaruan Hermes yang terkendali." />

      <div className="flex flex-wrap items-end gap-4">
        <div className="grid w-full max-w-xs gap-2">
          <Label htmlFor="admin-instance-status">Status</Label>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger id="admin-instance-status" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Semua status</SelectItem>
              {BACKEND_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {instanceStatusId(s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={selected.size === 0 || batch.isPending}
          onClick={() => { setError(null); setOpen(true) }}
        >
          Upgrade {selected.size} terpilih
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={outdated.length === 0}
          onClick={() => setSelected(new Set(outdated.map((i) => i.id)))}
        >
          Pilih semua yang belum terbaru ({outdated.length})
        </Button>
      </div>

      <AdminTable
        what="instance"
        rows={rows}
        queries={[instances]}
        empty="Tidak ada instance dengan status itu."
        caption="Daftar instance dan status versi Hermes"
        head={
          <>
            <TableHead scope="col">
              <span className="sr-only">Pilih</span>
            </TableHead>
            <TableHead scope="col">Status</TableHead>
            <TableHead scope="col">Nama</TableHead>
            <TableHead scope="col">Pemilik</TableHead>
            <TableHead scope="col">Versi Hermes</TableHead>
            <TableHead scope="col">Web &amp; Mobile</TableHead>
            <TableHead scope="col">Plan</TableHead>
            <TableHead scope="col">Node</TableHead>
            <TableHead scope="col">Disk</TableHead>
            <TableHead scope="col">Dibuat</TableHead>
          </>
        }
        row={(i) => {
          const info = i.imageInfo
          const busy = i.status === "UPGRADING" || info?.status === "updating"
          return (
            <TableRow key={i.id}>
              <TableCell>
                <Checkbox
                  checked={selected.has(i.id)}
                  disabled={busy || info?.status === "up_to_date" || info?.upgradeEligible === false}
                  onCheckedChange={() => toggle(i.id)}
                  aria-label={`Pilih ${i.name}`}
                />
              </TableCell>
              <TableCell>
                <StatusBadge status={i.status as BackendStatus} label={instanceStatusId(i.status)} />
              </TableCell>
              <TableCell>
                <Link href={`/admin/instance/${i.id}`} className="underline decoration-input underline-offset-4 hover:decoration-foreground">
                  {i.name}
                </Link>
              </TableCell>
              <TableCell className="text-muted-foreground">{i.email ?? "Tidak ada"}</TableCell>
              <TableCell>
                <div className="grid gap-1">
                  <span className="type-mono">{info?.currentLabel ?? formatImage(i.image)}</span>
                  <span className="type-label text-muted-foreground">{info ? imageStatusId(info.status) : "-"}</span>
                  {info?.canary && info.candidateLabel ? (
                    <span className="type-label text-muted-foreground">
                      Canary → {info.candidateLabel}
                    </span>
                  ) : null}
                  {info?.upgradeEligible === false && info.status !== "up_to_date" && info.upgradeBlockedReason ? (
                    <span className="type-label text-muted-foreground">
                      {imageUpgradeBlockedReasonId(info.upgradeBlockedReason)}
                    </span>
                  ) : null}
                </div>
              </TableCell>
              <TableCell className="type-label">
                {info ? (info.webMobileSupported ? "Didukung" : "Tidak didukung") : "-"}
              </TableCell>
              <TableCell className="type-mono">{i.plan}</TableCell>
              <TableCell className="type-mono">{i.node}</TableCell>
              <TableCell className="type-mono">{formatBytesId(i.diskUsedBytes)}</TableCell>
              <TableCell className="type-mono text-muted-foreground">{formatDateTimeId(i.createdAt)}</TableCell>
            </TableRow>
          )
        }}
      />

      <AlertDialog open={open} onOpenChange={(o) => { if (!o) { setOpen(false); setError(null) } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rollout pembaruan Hermes ({selected.size} instance)</AlertDialogTitle>
            <AlertDialogDescription>
              Setiap instance akan dicadangkan, diganti ke image stabil yang disetujui, lalu diperiksa kesehatannya.
              Kegagalan memulihkan image dan backup sebelumnya secara otomatis. Instance dan volume data tidak dihapus.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="batch-reason">Alasan</Label>
            <Input id="batch-reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            {error ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <Button type="button" disabled={batch.isPending} onClick={submitBatch}>
              {batch.isPending ? "Memulai..." : "Mulai rollout"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function formatImage(image?: string): string {
  if (!image) return "-"
  const at = image.indexOf("@sha256:")
  return at >= 0 ? `sha256:${image.slice(at + 8, at + 20)}` : image
}
