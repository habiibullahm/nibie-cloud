"use client"

import Link from "next/link"
import { useState } from "react"
import { CircleX } from "lucide-react"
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PageHeader } from "@/components/app/page-header"
import { QueryFallback } from "@/components/app/query-fallback"
import { StatusBadge } from "@/components/app/status-badge"
import { KeyValue } from "@/components/app/key-value"
import { useAdminInstance, useRollbackInstanceImage, useUpgradeInstanceImage } from "@/hooks/use-admin"
import {
  EMPTY,
  formatBytesId,
  formatDateTimeId,
  imageStatusId,
  imageUpgradeBlockedReasonId,
  imageUpgradeStatusId,
  instanceStatusId,
  integrationStatusId,
  notificationStatusId,
  providerKindId,
} from "@/lib/admin-format"
import { formatCpu, formatMb } from "@/lib/format"
import type { BackendStatus } from "@/lib/api/types"

const MIN_REASON = 3
const ACTIVE_UPGRADE = new Set(["PENDING", "BACKING_UP", "UPGRADING", "VERIFYING", "ROLLING_BACK"])

export function AdminInstanceView({ instanceId }: { instanceId: string }) {
  const q = useAdminInstance(instanceId)
  const upgrade = useUpgradeInstanceImage(instanceId)
  const rollback = useRollbackInstanceImage(instanceId)
  const [dialog, setDialog] = useState<"upgrade" | "rollback" | null>(null)
  const [reason, setReason] = useState("")
  const [error, setError] = useState<string | null>(null)

  if (q.isPending || q.error) return <QueryFallback what="instance" queries={[q]} />

  const { instance, events, notifications, imageUpgrades = [] } = q.data!
  const i = instance
  const history = notifications ?? []
  const info = i.imageInfo
  const latest = imageUpgrades[0]
  const activeUpgrade = latest && ACTIVE_UPGRADE.has(latest.status)
  const rollbackUpgrade =
    imageUpgrades.find((u) => u.status === "ROLLBACK_FAILED") ??
    imageUpgrades.find((u) => u.status === "COMPLETED" && i.image === u.toImage)
  const isCandidateCanary = Boolean(info?.canary && info.candidateImage)

  function openDialog(kind: "upgrade" | "rollback") {
    setDialog(kind)
    setReason("")
    setError(null)
  }

  function submit() {
    if (reason.trim().length < MIN_REASON) {
      setError(`Alasan minimal ${MIN_REASON} karakter.`)
      return
    }
    if (dialog === "upgrade") {
      upgrade.mutate(reason.trim(), {
        onSuccess: (out) => {
          toast.success(out.jobId ? "Pembaruan image masuk antrean." : out.upgrade.status === "FAILED" ? "Pembaruan gagal; lihat riwayat." : "Pembaruan image selesai diproses.")
          setDialog(null)
        },
        onError: (e) => setError(upgradeError(e)),
      })
    } else if (dialog === "rollback") {
      rollback.mutate(
        { reason: reason.trim(), ...(rollbackUpgrade ? { upgradeId: rollbackUpgrade.id } : {}) },
        {
          onSuccess: () => { toast.success("Rollback image masuk antrean."); setDialog(null) },
          onError: (e) => setError(upgradeError(e)),
        }
      )
    }
  }

  return (
    <div className="grid gap-8">
      <PageHeader
        title={i.name}
        description={`Tenant ${i.tenantId}`}
        eyebrow={
          <>
            <Link href="/admin/instance" className="underline decoration-input underline-offset-4 hover:decoration-foreground">
              ← Instance
            </Link>
            {i.email ? (
              <>
                <span aria-hidden="true">·</span>
                <Link href={`/admin/pelanggan/${i.tenantId}`} className="underline decoration-input underline-offset-4 hover:decoration-foreground">
                  {i.email}
                </Link>
              </>
            ) : null}
          </>
        }
        actions={<StatusBadge status={i.status as BackendStatus} label={instanceStatusId(i.status)} />}
      />

      {/* Readable text colour; the icon and the border carry the alert (destructive text is under 4.5:1 here). */}
      {i.statusReason ? (
        <p className="flex items-start gap-2 rounded-sm border border-destructive px-4 py-3 text-foreground">
          <CircleX className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <span className="min-w-0 break-words">Alasan: {i.statusReason}</span>
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Versi Hermes</CardTitle>
          <CardDescription>Image stabil yang disetujui operator, status pembaruan, dan kompatibilitas Web &amp; Mobile Access.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <KeyValue
            items={[
              { k: "Versi saat ini", v: <span className="type-mono break-all">{info?.currentLabel ?? imageShort(i.image)}</span> },
              { k: "Versi stabil tersedia", v: <span className="type-mono break-all">{info?.stableLabel ?? "-"}</span> },
              ...(isCandidateCanary && info?.candidateLabel
                ? [
                    { k: "Versi kandidat (canary)", v: <span className="type-mono break-all">{info.candidateLabel}</span> },
                    { k: "Web & Mobile (kandidat)", v: info.candidateWebMobileSupported ? "Didukung" : "Tidak didukung versi kandidat" },
                  ]
                : []),
              { k: "Status pembaruan", v: info ? imageStatusId(info.status) : "-" },
              {
                k: "Kelayakan upgrade",
                v: info
                  ? info.upgradeEligible === false && info.upgradeBlockedReason
                    ? imageUpgradeBlockedReasonId(info.upgradeBlockedReason)
                    : "Siap"
                  : "-",
              },
              { k: "Web & Mobile Access", v: info ? (info.webMobileSupported ? "Didukung" : "Tidak didukung versi ini") : "-" },
              ...(info?.errorCode ? [{ k: "Kode kegagalan", v: <span className="type-mono">{info.errorCode}</span> }] : []),
              ...(latest?.errorMessage ? [{ k: "Detail kegagalan", v: latest.errorMessage }] : []),
              ...(latest?.backupRef ? [{ k: "Backup pra-upgrade", v: <span className="type-mono break-all">{latest.backupRef}</span> }] : []),
            ]}
          />
          <div className="flex flex-wrap gap-2 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              disabled={activeUpgrade || upgrade.isPending || info?.status === "up_to_date" || info?.upgradeEligible === false || i.status === "UPGRADING"}
              onClick={() => openDialog("upgrade")}
            >
              {isCandidateCanary
                ? "Upgrade canary ke kandidat"
                : info?.status === "update_failed" || info?.status === "update_available"
                  ? "Upgrade ke versi stabil"
                  : "Upgrade image"}
            </Button>
            {rollbackUpgrade ? (
              <Button
                type="button"
                variant="ghost"
                disabled={activeUpgrade || rollback.isPending || i.status === "UPGRADING"}
                onClick={() => openDialog("rollback")}
              >
                {rollbackUpgrade.status === "ROLLBACK_FAILED" ? "Coba lagi rollback" : "Rollback ke versi sebelumnya"}
              </Button>
            ) : null}
            {activeUpgrade && latest ? (
              <span className="type-label self-center text-muted-foreground">
                {imageUpgradeStatusId(latest.status)}…
              </span>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Keadaan</CardTitle>
            <CardDescription>Dibaca langsung dari baris database.</CardDescription>
          </CardHeader>
          <CardContent>
            <KeyValue
              items={[
                { k: "Instance ID", v: <span className="type-mono">{i.id}</span> },
                { k: "Dibuat", v: formatDateTimeId(i.createdAt) },
                { k: "Diperbarui", v: formatDateTimeId(i.updatedAt) },
                { k: "Health terakhir", v: formatDateTimeId(i.lastHealthAt) },
                { k: "Port host", v: <span className="type-mono">{i.hostPort ?? EMPTY}</span> },
                { k: "Image", v: <span className="type-mono break-all">{i.image}</span> },
                { k: "Disk terpakai", v: `${formatBytesId(i.diskUsedBytes)} (${i.diskLevel})` },
                { k: "Kegagalan berturut", v: String(i.consecutiveFailures) },
                { k: "Percobaan pemulihan", v: String(i.recoveryAttempts) },
                { k: "Config revision", v: <span className="type-mono">{i.configRevision} / diterapkan {i.appliedRevision}</span> },
              ]}
            />
          </CardContent>
        </Card>

        <div className="grid gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Plan &amp; node</CardTitle>
            </CardHeader>
            <CardContent>
              <KeyValue
                items={[
                  { k: "Plan", v: `${i.plan.name} (${i.plan.slug})` },
                  { k: "CPU", v: formatCpu(i.plan.cpuMillis) },
                  { k: "Memori", v: formatMb(i.plan.memoryMb) },
                  { k: "Disk", v: formatMb(i.plan.storageMb) },
                  { k: "PIDs", v: String(i.plan.pids) },
                  { k: "Node", v: `${i.node.name} (${i.node.region})` },
                ]}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Provider &amp; Telegram</CardTitle>
              <CardDescription>Hanya jenis dan statusnya; kuncinya tidak pernah dikirim ke UI.</CardDescription>
            </CardHeader>
            <CardContent>
              {i.provider || i.telegram ? (
                <KeyValue
                  items={[
                    ...(i.provider
                      ? [
                          { k: "Provider", v: `${providerKindId(i.provider.kind)} · ${i.provider.model}` },
                          { k: "Status provider", v: integrationStatusId(i.provider.status) },
                          { k: "Base URL", v: <span className="type-mono break-all">{i.provider.baseUrl}</span> },
                        ]
                      : []),
                    ...(i.telegram
                      ? [
                          { k: "Telegram", v: `@${i.telegram.botUsername}` },
                          { k: "Status Telegram", v: integrationStatusId(i.telegram.status) },
                        ]
                      : []),
                  ]}
                />
              ) : (
                <p className="text-muted-foreground">Belum ada provider atau bot Telegram.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <section className="grid gap-3">
        <h2 className="type-label text-foreground">Notifikasi ({history.length})</h2>
        {history.length === 0 ? (
          <p className="text-muted-foreground">Belum ada notifikasi.</p>
        ) : (
          <ul className="grid gap-2">
            {history.map((n) => (
              <li key={`${n.source}-${n.id}`} className="flex flex-wrap items-baseline justify-between gap-3 rounded-sm border px-4 py-3">
                <span className="flex flex-wrap items-baseline gap-3">
                  <span className="type-mono text-muted-foreground">{formatDateTimeId(n.sentAt ?? n.createdAt)}</span>
                  <span className="type-label">{n.kind}</span>
                  <span className="text-muted-foreground">
                    {notificationStatusId(n.status, n.source, n.lastError)}
                    {n.attempts ? ` - ${n.attempts} percobaan` : ""}
                    {n.lastError && n.lastError !== "accepted_unconfirmed" ? ` - ${n.lastError}` : ""}
                  </span>
                </span>
                {n.recipient ? <span className="type-mono text-muted-foreground">{n.recipient}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-3">
        <h2 className="type-label text-foreground">Riwayat pembaruan image ({imageUpgrades.length})</h2>
        {imageUpgrades.length === 0 ? (
          <p className="text-muted-foreground">Belum ada pembaruan image.</p>
        ) : (
          <ul className="grid gap-2">
            {imageUpgrades.map((u) => (
              <li key={u.id} className="grid gap-1 rounded-sm border px-4 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <span className="flex flex-wrap items-baseline gap-3">
                    <span className="type-mono text-muted-foreground">{formatDateTimeId(u.createdAt)}</span>
                    <span className="type-label">{imageUpgradeStatusId(u.status)}</span>
                  </span>
                  <span className="type-mono text-muted-foreground">
                    {imageShort(u.fromImage)} → {imageShort(u.toImage)}
                  </span>
                </div>
                <span className="text-muted-foreground">
                  {u.requestedByEmail} · {u.reason}
                  {u.errorCode ? ` · ${u.errorCode}` : ""}
                  {u.errorMessage ? ` · ${u.errorMessage}` : ""}
                  {u.completedAt ? ` · selesai ${formatDateTimeId(u.completedAt)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-3">
        <h2 className="type-label text-foreground">Riwayat kejadian ({events.length})</h2>
        {events.length === 0 ? (
          <p className="text-muted-foreground">Belum ada kejadian.</p>
        ) : (
          <ul className="grid gap-2">
            {events.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-3 rounded-sm border px-4 py-3">
                <span className="flex flex-wrap items-baseline gap-3">
                  <span className="type-mono text-muted-foreground">{formatDateTimeId(e.createdAt)}</span>
                  <span className="type-label">{e.type}</span>
                </span>
                <span className="min-w-0 break-words text-muted-foreground">{e.message}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <AlertDialog open={dialog !== null} onOpenChange={(o) => { if (!o) { setDialog(null); setError(null) } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{dialog === "rollback" ? "Rollback image Hermes" : "Upgrade image Hermes"}</AlertDialogTitle>
            <AlertDialogDescription>
              {dialog === "rollback"
                ? "Instance akan dihentikan sementara, backup pra-upgrade dipulihkan ke volume data, lalu container dibuat ulang dengan image sebelumnya dan diperiksa kesehatannya."
                : isCandidateCanary
                  ? "Instance canary akan dihentikan sementara, volume data dicadangkan dan diverifikasi, image diganti ke digest kandidat canary, lalu gateway diperiksa kesiapannya. Provisioning pelanggan baru tetap di versi stabil. Bila gagal, image dan backup sebelumnya dipulihkan otomatis. Instance dan volume data tidak dihapus."
                  : "Instance akan dihentikan sementara, volume data dicadangkan dan diverifikasi, image diganti ke digest stabil yang disetujui, lalu gateway diperiksa kesiapannya. Bila gagal, image dan backup sebelumnya dipulihkan otomatis. Instance dan volume data tidak dihapus."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="image-reason">Alasan</Label>
            <Input id="image-reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            {error ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <Button type="button" disabled={upgrade.isPending || rollback.isPending} onClick={submit}>
              {upgrade.isPending || rollback.isPending ? "Memproses…" : dialog === "rollback" ? "Mulai rollback" : "Mulai upgrade"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function imageShort(image?: string | null): string {
  if (!image) return EMPTY
  const at = image.indexOf("@sha256:")
  return at >= 0 ? `sha256:${image.slice(at + 8, at + 20)}` : image
}

function upgradeError(e: unknown): string {
  const err = e as { code?: string; message?: string }
  switch (err.code) {
    case "image_up_to_date": return "Instance sudah memakai versi stabil."
    case "image_upgrade_in_progress": return "Pembaruan lain sedang berjalan untuk instance ini."
    case "image_unavailable": return "Image belum tersedia di node instance. Tarik image terlebih dahulu."
    case "image_incompatible": return "Image target belum diizinkan untuk Web & Mobile Access."
    case "runtime_unavailable": return "Node runtime offline atau agent runtime belum diperbarui."
    case "image_upgrade_concurrency_limit": return "Batas pembaruan bersamaan sudah tercapai. Tunggu pembaruan yang berjalan selesai."
    case "canary_restricted": return "Pembaruan sedang dibatasi hanya untuk instance canary yang ditunjuk."
    case "canary_owner_required": return "Instance canary harus dimiliki oleh akun admin."
    case "capacity_unavailable":
    case "capacity_full": return "Kapasitas node tidak cukup untuk backup pra-upgrade."
    case "backup_missing": return "Belum ada backup pra-upgrade yang terverifikasi untuk rollback."
    case "rollback_not_allowed": return "Rollback tidak diizinkan untuk state instance saat ini."
    default: return err.message ?? "Gagal memproses permintaan."
  }
}
