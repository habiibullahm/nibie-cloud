"use client"

import { useState } from "react"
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
import { Label } from "@/components/ui/label"
import { PageHeader } from "@/components/app/page-header"
import { AdminTable, TableCell, TableHead, TableRow } from "@/components/app/admin-table"
import { useAdminWaitlist, useInviteWaitlistEntry } from "@/hooks/use-admin"
import { formatDateTimeId } from "@/lib/admin-format"
import { canInviteWaitlist, waitlistInviteErrorMessage, waitlistStatusLabel } from "@/lib/admin-waitlist"
import type { AdminWaitlistEntry } from "@/lib/api/admin-types"

const MIN_REASON = 3

export function AdminWaitlistView() {
  const waitlist = useAdminWaitlist()
  const invite = useInviteWaitlistEntry()
  const data = waitlist.data
  const entries = data?.entries ?? []

  const [target, setTarget] = useState<AdminWaitlistEntry | null>(null)
  const [reason, setReason] = useState("")
  const [error, setError] = useState<string | null>(null)

  function closeDialog() {
    setTarget(null)
    setReason("")
    setError(null)
  }

  function submitInvite() {
    if (!target || invite.isPending) return
    if (reason.trim().length < MIN_REASON) {
      setError(`Alasan minimal ${MIN_REASON} karakter.`)
      return
    }
    invite.mutate(
      { id: target.id, reason: reason.trim() },
      {
        onSuccess: (result) => {
          if (result.emailSent) toast.success(`Undangan untuk ${target.email} terkirim. Slot dipegang 48 jam.`)
          else toast.warning(`${target.email} tercatat diundang, tapi email undangan tidak terkirim. Kabari orangnya lewat jalur lain.`)
          closeDialog()
        },
        onError: (err) => setError(waitlistInviteErrorMessage(err)),
      }
    )
  }

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Daftar tunggu"
        description="Antrean Starter Free. Undangan dikirim manual oleh admin setelah kapasitas tersedia; undangan memesan satu slot selama 48 jam. Pendaftaran berbayar tetap terbuka terpisah dari antrean ini. Setiap undangan tercatat di Audit bersama alasannya."
      />

      {data ? (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {(
              [
                ["Belum konfirmasi", data.counts.unconfirmed],
                ["Menunggu", data.counts.waiting],
                ["Diundang", data.counts.invited],
                ["Kedaluwarsa", data.counts.lapsed],
                ["Sudah daftar", data.counts.registered],
              ] as const
            ).map(([label, n]) => (
              <div key={label} className="rounded-sm border px-4 py-3">
                <dt className="type-label text-muted-foreground">{label}</dt>
                <dd className="type-mono">{n}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-muted-foreground">
            {data.freeHeadroom === null || data.freeHeadroom === undefined
              ? "Kapasitas slot gratis belum dapat diperiksa dari server."
              : data.freeHeadroom > 0
                ? `Slot gratis yang bisa dipesan sekarang: ${data.freeHeadroom}. Undangan hanya memesan satu slot dan tidak mengurangi kuota pelanggan berbayar yang sudah reservasi.`
                : "Slot gratis sedang penuh. Undangan bisa dikirim setelah ada kapasitas yang tidak dipakai reservasi berbayar."}
          </p>
        </>
      ) : null}

      <AdminTable
        what="daftar tunggu"
        rows={entries}
        queries={[waitlist]}
        empty="Belum ada yang masuk daftar tunggu."
        caption="Daftar tunggu, urut dari yang paling lama"
        head={
          <>
            <TableHead scope="col">#</TableHead>
            <TableHead scope="col">Nama</TableHead>
            <TableHead scope="col">Email</TableHead>
            <TableHead scope="col">Kegunaan</TableHead>
            <TableHead scope="col">Status</TableHead>
            <TableHead scope="col">Masuk</TableHead>
            <TableHead scope="col">Batas klaim</TableHead>
            <TableHead scope="col">Terdaftar</TableHead>
            <TableHead scope="col">
              <span className="sr-only">Aksi</span>
            </TableHead>
          </>
        }
        row={(e, i) => (
          <TableRow key={e.id}>
            <TableCell className="type-mono">{i + 1}</TableCell>
            <TableCell>{e.name}</TableCell>
            <TableCell className="type-mono">{e.email}</TableCell>
            <TableCell className="max-w-xs whitespace-normal break-words text-muted-foreground">{e.useCase}</TableCell>
            <TableCell className="type-label">
              {waitlistStatusLabel(e)}
              {e.inviteFailures > 0 ? ` · gagal kirim ${e.inviteFailures}x` : ""}
            </TableCell>
            <TableCell className="type-mono">{formatDateTimeId(e.createdAt)}</TableCell>
            <TableCell className="type-mono">{formatDateTimeId(e.inviteExpiresAt)}</TableCell>
            <TableCell className="type-mono">{formatDateTimeId(e.registeredAt)}</TableCell>
            <TableCell>
              {canInviteWaitlist(e) ? (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    setTarget(e)
                    setReason("")
                    setError(null)
                  }}
                >
                  {e.status === "INVITED" ? "Undang ulang" : "Undang"}
                  <span className="sr-only"> {e.email}</span>
                </Button>
              ) : null}
            </TableCell>
          </TableRow>
        )}
      />

      <AlertDialog open={target !== null} onOpenChange={(open) => !open && closeDialog()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Kirim undangan Starter Free?</AlertDialogTitle>
            <AlertDialogDescription>
              {target?.email} akan diundang dan satu slot gratis dipesan selama 48 jam. Pendaftaran berbayar tidak terpengaruh.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="waitlist-invite-reason">Alasan</Label>
            <Input
              id="waitlist-invite-reason"
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-invalid={error !== null || undefined}
            />
            {error ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={invite.isPending}>Batal</AlertDialogCancel>
            <Button type="button" disabled={invite.isPending} onClick={submitInvite}>
              {invite.isPending ? "Mengirim undangan…" : "Kirim undangan"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
