"use client"

import { useState } from "react"
import { CircleAlert, CircleCheck, CircleHelp } from "lucide-react"
import { toast } from "sonner"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AdminTable, TableCell, TableHead, TableRow } from "@/components/app/admin-table"
import { KeyValue } from "@/components/app/key-value"
import { PageHeader, SectionTitle } from "@/components/app/page-header"
import { QueryFallback } from "@/components/app/query-fallback"
import { useAcceptSecurityFinding, useSecurityFindings, useSecurityOverview, useSecurityScans } from "@/hooks/use-admin"
import { MIN_REASON } from "@/lib/admin-beta"
import { EMPTY, formatDateTimeId } from "@/lib/admin-format"
import { CATEGORY_LABEL, CATEGORY_STATE, SEVERITY_LABEL, SOURCE_LABEL, acceptProblem, checkLabel, filterFindings, postureText, scanLabel } from "@/lib/admin-security"
import type { SecurityCheck, SecurityFinding, SecurityFindingState, SecurityOverview, SecurityScan, SecuritySeverity } from "@/lib/api/admin-types"

const SEVERITIES = Object.keys(SEVERITY_LABEL) as SecuritySeverity[]

/** The word says it; the icon and border only repeat it. */
function State({ label, tone }: { label: string; tone: "ok" | "bad" | "unknown" }) {
  const Icon = tone === "ok" ? CircleCheck : tone === "bad" ? CircleAlert : CircleHelp
  return (
    <Badge variant={tone === "ok" ? "secondary" : tone === "bad" ? "destructive" : "outline"}>
      <Icon aria-hidden="true" />
      {label}
    </Badge>
  )
}

const checkTone = (c: Pick<SecurityCheck, "status" | "complete">) => (c.status === "fail" ? "bad" : c.complete ? "ok" : "unknown")

function Severity({ value }: { value: SecuritySeverity }) {
  return <Badge variant={value === "critical" || value === "high" ? "destructive" : "outline"}>{SEVERITY_LABEL[value]}</Badge>
}

function Counts({ title, hint, counts }: { title: string; hint: string; counts: SecurityOverview["live"] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{hint}</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {SEVERITIES.map((s) => (
            <div key={s} className="grid gap-1">
              <dt className="text-muted-foreground">{SEVERITY_LABEL[s]}</dt>
              <dd className="type-h1 tabular-nums">{counts[s]}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  )
}

function Overview({ o }: { o: SecurityOverview }) {
  const at = (x: { product: string; observedAt: string } | null) => (x ? `${formatDateTimeId(x.observedAt)} (${x.product})` : "Belum ada")
  return (
    <div className="grid gap-6">
      <p className="max-w-[66ch]">{postureText(o)}</p>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Counts title="Temuan terbuka dari pemeriksaan" hint="Dilaporkan pemeriksaan otomatis yang benar-benar berjalan." counts={o.live} />
        <Counts title="Temuan terbuka dari audit" hint="Riwayat dari audit tertulis. Bukan hasil pemeriksaan otomatis." counts={o.historical} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Keadaan</CardTitle>
        </CardHeader>
        <CardContent>
          <KeyValue
            items={[
              { k: "Pemeriksaan lengkap terakhir", v: at(o.lastCompleteScan) },
              { k: "Audit terakhir", v: at(o.lastAudit) },
              { k: "Risiko diterima", v: `${o.accepted}` },
              { k: "Temuan selesai", v: `${o.resolved}` },
            ]}
          />
        </CardContent>
      </Card>
      <SectionTitle>Produk dan repositori yang dipantau</SectionTitle>
      <AdminTable
        what="produk"
        rows={o.products}
        queries={[]}
        empty="Belum ada produk yang mengirim laporan."
        caption="Laporan terakhir per produk"
        head={
          <>
            <TableHead scope="col">Produk</TableHead>
            <TableHead scope="col">Laporan terakhir</TableHead>
            <TableHead scope="col">Hasil</TableHead>
          </>
        }
        row={(p) => (
          <TableRow key={p.product}>
            <TableCell className="type-mono">{p.product}</TableCell>
            <TableCell className="type-mono text-muted-foreground">{formatDateTimeId(p.observedAt)}</TableCell>
            <TableCell><State label={scanLabel({ source: "SCAN", ...p })} tone={!p.complete ? "unknown" : p.passed ? "ok" : "bad"} /></TableCell>
          </TableRow>
        )}
      />
      <SectionTitle>Celah pemeriksaan</SectionTitle>
      <AdminTable
        what="celah"
        rows={o.gaps}
        queries={[]}
        empty={o.products.length === 0 ? "Belum ada laporan untuk dinilai." : "Semua pemeriksaan memberi jawaban lengkap."}
        caption="Pemeriksaan tanpa jawaban lengkap"
        head={
          <>
            <TableHead scope="col">Produk</TableHead>
            <TableHead scope="col">Kontrol</TableHead>
            <TableHead scope="col">Keterangan</TableHead>
          </>
        }
        row={(g) => (
          <TableRow key={`${g.product}${g.id}`}>
            <TableCell className="type-mono">{g.product}</TableCell>
            <TableCell className="type-mono">{g.id}</TableCell>
            <TableCell className="whitespace-normal text-muted-foreground">{g.summary || g.title}</TableCell>
          </TableRow>
        )}
      />
    </div>
  )
}

function Checks({ o }: { o: SecurityOverview }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {o.categories.map((c) => (
        <Card key={c.category}>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle>{CATEGORY_LABEL[c.category] ?? c.category}</CardTitle>
            <State label={CATEGORY_STATE[c.state]} tone={c.state === "pass" ? "ok" : c.state === "fail" ? "bad" : "unknown"} />
          </CardHeader>
          <CardContent>
            {c.checks.length === 0 ? (
              <p className="text-muted-foreground">Tidak ada pemeriksaan untuk kategori ini, jadi keadaannya tidak diketahui.</p>
            ) : (
              <ul className="grid gap-3">
                {c.checks.map((k) => (
                  <li key={`${k.product}${k.id}`} className="grid gap-1 border-b pb-3 last:border-b-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="type-mono">{k.product} {k.id}</span>
                      <State label={checkLabel(k)} tone={checkTone(k)} />
                    </div>
                    <span className="break-words text-muted-foreground">{k.summary}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

function Filter({ id, label, value, onChange, options }: { id: string; label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([v, text]) => (
            <SelectItem key={v} value={v}>{text}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function FindingDialog({ f, onClose }: { f: SecurityFinding; onClose: () => void }) {
  const accept = useAcceptSecurityFinding()
  const [date, setDate] = useState("")
  const [reason, setReason] = useState("")
  const [error, setError] = useState<string | null>(null)
  const accepted = f.acceptedUntil !== null && new Date(f.acceptedUntil) > new Date()

  function send(until: string | null) {
    const problem = until === null ? (reason.trim().length < MIN_REASON ? `Alasan minimal ${MIN_REASON} karakter.` : null) : acceptProblem(date, reason, MIN_REASON)
    setError(problem)
    if (problem) return
    accept.mutate(
      { id: f.id, until, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.success(until ? "Risiko diterima sampai tanggal tinjauan." : "Penerimaan risiko dibatalkan.")
          onClose()
        },
        onError: () => setError("Gagal menyimpan. Coba lagi."),
      }
    )
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{f.externalId}</DialogTitle>
          <DialogDescription>{f.title}</DialogDescription>
        </DialogHeader>
        <KeyValue
          items={[
            { k: "Produk", v: <span className="type-mono">{f.product}</span> },
            { k: "Tingkat", v: <Severity value={f.severity} /> },
            { k: "Keyakinan", v: f.confidence ?? "Dari pemeriksaan otomatis" },
            { k: "Sumber", v: SOURCE_LABEL[f.source] },
            { k: "Lokasi", v: f.location ? <span className="type-mono break-all">{f.location}</span> : EMPTY },
            { k: "Bukti", v: f.evidence },
            { k: "Perbaikan", v: f.remediation ?? EMPTY },
            { k: "Pertama terlihat", v: formatDateTimeId(f.firstSeenAt) },
            { k: "Terakhir terlihat", v: formatDateTimeId(f.lastSeenAt) },
            ...(f.regressedAt ? [{ k: "Muncul lagi", v: formatDateTimeId(f.regressedAt) }] : []),
            ...(f.resolvedAt ? [{ k: "Selesai", v: formatDateTimeId(f.resolvedAt) }] : []),
            ...(f.acceptedUntil ? [{ k: "Risiko diterima", v: `Sampai ${formatDateTimeId(f.acceptedUntil)}. ${f.acceptedReason ?? ""}` }] : []),
          ]}
        />
        {f.resolvedAt ? null : (
          <form
            noValidate
            className="grid gap-4 border-t pt-4"
            onSubmit={(e) => {
              e.preventDefault()
              send(accepted ? null : `${date}T23:59:59Z`)
            }}
          >
            {accepted ? null : (
              <div className="grid gap-2">
                <Label htmlFor="accept-until">Terima risiko sampai (tanggal tinjauan)</Label>
                <Input id="accept-until" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
            )}
            <div className="grid gap-2">
              <Label htmlFor="accept-reason">Alasan</Label>
              <Input id="accept-reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            {error ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={onClose}>Tutup</Button>
              <Button type="submit" variant="outline" disabled={accept.isPending}>
                {accept.isPending ? "Menyimpan…" : accepted ? "Batalkan penerimaan risiko" : "Terima risiko"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Findings() {
  const [state, setState] = useState<SecurityFindingState>("open")
  const [severity, setSeverity] = useState("all")
  const [source, setSource] = useState("all")
  const [product, setProduct] = useState("all")
  const [selected, setSelected] = useState<SecurityFinding | null>(null)
  const findings = useSecurityFindings(state)
  const all = findings.data ?? []
  const products = [...new Set(all.map((f) => f.product))].sort()
  const rows = filterFindings(all, { severity, source, product })

  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Filter id="f-state" label="Status" value={state} onChange={(v) => { setState(v as SecurityFindingState); setProduct("all") }} options={[["open", "Terbuka"], ["accepted", "Risiko diterima"], ["resolved", "Selesai"]]} />
        <Filter id="f-severity" label="Tingkat" value={severity} onChange={setSeverity} options={[["all", "Semua tingkat"], ...SEVERITIES.map((s): [string, string] => [s, SEVERITY_LABEL[s]])]} />
        <Filter id="f-source" label="Sumber" value={source} onChange={setSource} options={[["all", "Semua sumber"], ["SCAN", SOURCE_LABEL.SCAN], ["AUDIT", SOURCE_LABEL.AUDIT]]} />
        <Filter id="f-product" label="Produk" value={product} onChange={setProduct} options={[["all", "Semua produk"], ...products.map((p): [string, string] => [p, p])]} />
      </div>
      <p role="status" className="text-muted-foreground">{findings.data ? `${rows.length} dari ${all.length} temuan` : ""}</p>
      <AdminTable
        what="temuan"
        rows={rows}
        queries={[findings]}
        empty="Tidak ada temuan dengan saringan ini."
        caption="Temuan keamanan, yang paling berat dulu"
        head={
          <>
            <TableHead scope="col">Temuan</TableHead>
            <TableHead scope="col">Tingkat</TableHead>
            <TableHead scope="col">Produk</TableHead>
            <TableHead scope="col">Keterangan</TableHead>
            <TableHead scope="col">Sumber</TableHead>
            <TableHead scope="col">Pertama terlihat</TableHead>
            <TableHead scope="col">Terakhir terlihat</TableHead>
          </>
        }
        row={(f) => (
          <TableRow key={f.id}>
            <TableCell>
              <Button type="button" variant="link" className="type-mono h-auto p-0" onClick={() => setSelected(f)}>{f.externalId}</Button>
            </TableCell>
            <TableCell><Severity value={f.severity} /></TableCell>
            <TableCell className="type-mono">{f.product}</TableCell>
            <TableCell className="min-w-64 whitespace-normal">
              {f.source === "AUDIT" ? f.title : f.evidence}
              {f.location ? <span className="type-mono block break-all text-muted-foreground">{f.location}</span> : null}
            </TableCell>
            <TableCell>{SOURCE_LABEL[f.source]}</TableCell>
            <TableCell className="type-mono text-muted-foreground">{formatDateTimeId(f.firstSeenAt)}</TableCell>
            <TableCell className="type-mono text-muted-foreground">{formatDateTimeId(f.lastSeenAt)}</TableCell>
          </TableRow>
        )}
      />
      {selected ? <FindingDialog key={selected.id} f={selected} onClose={() => setSelected(null)} /> : null}
    </div>
  )
}

function History() {
  const scans = useSecurityScans()
  const [selected, setSelected] = useState<SecurityScan | null>(null)
  return (
    <>
      <AdminTable
        what="riwayat pemeriksaan"
        rows={scans.data ?? []}
        queries={[scans]}
        empty="Belum ada laporan."
        caption="Seratus laporan terakhir, terbaru dulu"
        head={
          <>
            <TableHead scope="col">Waktu</TableHead>
            <TableHead scope="col">Produk</TableHead>
            <TableHead scope="col">Hasil</TableHead>
            <TableHead scope="col">Cakupan</TableHead>
            <TableHead scope="col">Baru</TableHead>
            <TableHead scope="col">Muncul lagi</TableHead>
            <TableHead scope="col">Selesai</TableHead>
            <TableHead scope="col"><span className="sr-only">Laporan</span></TableHead>
          </>
        }
        row={(s) => (
          <TableRow key={s.id}>
            <TableCell className="type-mono text-muted-foreground">{formatDateTimeId(s.observedAt)}</TableCell>
            <TableCell className="type-mono">{s.product}</TableCell>
            <TableCell><State label={scanLabel(s)} tone={s.source === "AUDIT" || !s.complete ? "unknown" : s.passed ? "ok" : "bad"} /></TableCell>
            <TableCell>{s.source === "AUDIT" ? EMPTY : `${s.controls.filter((c) => c.complete).length} dari ${s.controls.length} kontrol`}</TableCell>
            <TableCell className="tabular-nums">{s.newIds.length}</TableCell>
            <TableCell className="tabular-nums">{s.regressedIds.length}</TableCell>
            <TableCell className="tabular-nums">{s.resolvedIds.length}</TableCell>
            <TableCell>
              {s.controls.length === 0 ? null : (
                <Button type="button" variant="outline" size="xs" onClick={() => setSelected(s)}>
                  Laporan
                  <span className="sr-only"> {s.product} {formatDateTimeId(s.observedAt)}</span>
                </Button>
              )}
            </TableCell>
          </TableRow>
        )}
      />
      <Dialog open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Laporan {selected?.product}</DialogTitle>
            <DialogDescription>
              {formatDateTimeId(selected?.observedAt ?? null)}
              {selected?.durationMs ? `, selesai dalam ${Math.round(selected.durationMs / 1000)} detik` : ""}
            </DialogDescription>
          </DialogHeader>
          <ul className="grid gap-3">
            {selected?.controls.map((c) => (
              <li key={c.id} className="grid gap-1 border-b pb-3 last:border-b-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="type-mono">{c.id}</span>
                  <State label={checkLabel(c)} tone={checkTone(c)} />
                </div>
                <span className="break-words text-muted-foreground">{c.summary}</span>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** Shows what the checks reported. It starts no check and changes no system; the one write is accepting a risk. */
export function AdminSecurityView() {
  const overview = useSecurityOverview()
  const o = overview.data
  const pending = <QueryFallback what="keamanan" queries={[overview]} />
  return (
    <div className="grid gap-6">
      <PageHeader title="Keamanan" description="Keadaan keamanan sistem Nibie sendiri, dari pemeriksaan otomatis dan audit. Halaman ini tidak menjalankan atau mengubah apa pun di server." />
      <Tabs defaultValue="ringkasan">
        <TabsList aria-label="Bagian keamanan">
          <TabsTrigger value="ringkasan">Ringkasan</TabsTrigger>
          <TabsTrigger value="temuan">Temuan</TabsTrigger>
          <TabsTrigger value="pemeriksaan">Pemeriksaan</TabsTrigger>
          <TabsTrigger value="riwayat">Riwayat</TabsTrigger>
        </TabsList>
        <TabsContent value="ringkasan">{o ? <Overview o={o} /> : pending}</TabsContent>
        <TabsContent value="temuan"><Findings /></TabsContent>
        <TabsContent value="pemeriksaan">{o ? <Checks o={o} /> : pending}</TabsContent>
        <TabsContent value="riwayat"><History /></TabsContent>
      </Tabs>
    </div>
  )
}
