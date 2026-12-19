"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { MIN_REASON } from "@/lib/admin-beta"
import { getAdminApi, type EmailTemplate } from "@/lib/api/admin"

const variable = /{{ *\.([A-Z][A-Za-z0-9]*) *}}/g

function validate(template: EmailTemplate, subject: string, html: string) {
  if (!template.contentHtml) return "Contoh isi wajib belum tersedia. Muat ulang editor."
  if (!subject.trim() || /[<>]/.test(subject)) return "Isi subjek tanpa tag HTML."
  const fragment = document.createElement("template")
  fragment.innerHTML = html
  const nodes = document.createTreeWalker(fragment.content, NodeFilter.SHOW_ALL)
  let count = 0
  function checkText(source: string, parent?: string) {
    if (/[{}]/.test(source.replace(variable, ""))) return "Periksa tanda kurung pada variabel."
    for (const match of source.matchAll(variable)) {
      const key = match[1]!
      if (key === "Content") {
        if (parent === "subject") return "Gunakan {{ .Content }} hanya di isi email."
        if (parent && !/^(div|section|main|td|li)$/.test(parent)) {
          return "Letakkan {{ .Content }} langsung di dalam div, section, main, td, li, atau di luar semua tag."
        }
        count++
      } else if (!Object.hasOwn(template.variables, key)) return "Gunakan variabel yang tersedia."
    }
  }
  const titleError = checkText(subject, "subject")
  if (titleError) return titleError
  while (nodes.nextNode()) {
    const node = nodes.currentNode
    if (node.nodeType === Node.TEXT_NODE) {
      const error = checkText(node.nodeValue ?? "", node.parentElement?.localName)
      if (error) return error
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const element = node as Element
      if (!/^(table|thead|tbody|tfoot|tr|td|th|div|section|header|footer|main|h[1-4]|p|br|hr|strong|b|i|em|u|span|small|ul|ol|li|blockquote)$/.test(element.localName)) {
        return "Tag HTML tidak didukung. Gunakan tabel atau tag pemformatan teks."
      }
      for (const attr of element.attributes) {
        if (!/^(style|role|width|cellpadding|cellspacing|border|align)$/.test(attr.name) || /[{}]/.test(attr.value)) {
          return "Atribut tidak didukung. Gunakan variabel hanya dalam teks."
        }
      }
    } else return "Hapus komentar dari HTML."
  }
  return count === 1 ? "" : "Isi email harus memuat {{ .Content }} tepat satu kali."
}

function sample(text: string, { variables, contentHtml }: EmailTemplate, html = false) {
  return text.replace(variable, (token, key: string) => {
    if (key === "Content") return html ? contentHtml : token
    if (!Object.hasOwn(variables, key)) return token
    const value = variables[key] ?? token
    return html ? value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;").replaceAll("'", "&#39;") : value
  })
}

function preview(html: string) {
  // Parse in an inert template. Strip navigation and resource attributes before framing.
  const fragment = document.createElement("template")
  fragment.innerHTML = html
  for (const node of fragment.content.querySelectorAll("*")) {
    if (node.namespaceURI !== "http://www.w3.org/1999/xhtml" ||
      !/^(a|article|b|blockquote|body|br|center|code|div|em|footer|h[1-6]|header|hr|i|li|main|ol|p|pre|section|small|span|strong|style|table|tbody|td|tfoot|th|thead|tr|u|ul)$/i.test(node.tagName)) {
      node.remove()
      continue
    }
    for (const attr of node.getAttributeNames()) {
      if (!["style", "class", "id", "align", "width", "height", "colspan", "rowspan", "cellpadding", "cellspacing", "bgcolor", "dir"].includes(attr)) {
        node.removeAttribute(attr)
      }
    }
  }
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">${fragment.innerHTML}`
}

export function EmailEditor() {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<EmailTemplate[]>([])
  const [current, setCurrent] = useState<EmailTemplate>()
  const [subject, setSubject] = useState("")
  const [html, setHtml] = useState("")
  const [reason, setReason] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState("html")
  const dirty = !!current && (subject !== current.subject || html !== current.html)

  const problem = current ? validate(current, subject, html) : ""

  useEffect(() => {
    if (!open || !dirty) return
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [open, dirty])

  function select(item: EmailTemplate) {
    setCurrent(item)
    setSubject(item.subject)
    setHtml(item.html)
    setReason("")
    setError("")
    setTab("html")
  }

  async function load() {
    setBusy(true)
    setCurrent(undefined)
    setError("")
    try {
      const templates = await getAdminApi().emailTemplates()
      setItems(templates)
      if (templates[0]) select(templates[0])
      else setError("Belum ada templat email.")
    } catch {
      setError("Templat email gagal dimuat.")
    } finally {
      setBusy(false)
    }
  }

  async function save(reset: boolean) {
    if (!current || blocked || (!reset && (!dirty || problem))) return
    if (reset && !window.confirm(`Pulihkan “${current.label}” ke versi bawaan? Perubahan tersimpan dan draf akan diganti.`)) return
    setBusy(true)
    setError("")
    try {
      const meta = { reason: reason.trim(), updatedAt: current.updatedAt }
      const saved = await getAdminApi().updateEmailTemplate(current.kind,
        reset ? { ...meta, reset: true } : { ...meta, subject, html })
      setItems(items.map(item => item.kind === saved.kind ? saved : item))
      select(saved)
      toast.success(reset ? "Templat bawaan dipulihkan." : "Templat email disimpan.")
    } catch (err) {
      setError(err instanceof Error && "status" in err && err.status === 409
        ? "Templat sudah berubah. Salin draf Anda lalu buka kembali editor untuk memuat versi terbaru."
        : "Templat gagal disimpan. Periksa subjek, HTML, variabel, dan alasan, lalu coba lagi.")
    } finally {
      setBusy(false)
    }
  }

  const discard = () => !dirty || window.confirm("Buang perubahan yang belum disimpan?")
  const blocked = busy || reason.trim().length < MIN_REASON
  return (
    <Dialog open={open} onOpenChange={next => {
      if (!next && (busy || !discard())) return
      setOpen(next)
      if (next) void load()
    }}>
      <DialogTrigger asChild><Button className="mt-4" variant="outline">Kelola templat email</Button></DialogTrigger>
      <DialogContent className="max-h-[90dvh] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Templat email</DialogTitle>
          <DialogDescription>Pilih peristiwa untuk mengatur email otomatis. Pratinjau memakai data contoh.</DialogDescription>
        </DialogHeader>
        {!current && (busy ? <p role="status">Memuat templat…</p> : <Button variant="outline" onClick={load}>Coba lagi</Button>)}
        {current && <>
          <Select disabled={busy} value={current.kind} onValueChange={kind => {
            const item = items.find(t => t.kind === kind)
            if (item && discard()) select(item)
          }}>
            <SelectTrigger aria-label="Peristiwa" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{items.map(t => <SelectItem key={t.kind} value={t.kind}>{t.label}</SelectItem>)}</SelectContent>
          </Select>
          <div>
            <h3 className="type-label">{current.label}</h3>
            <p className="text-sm text-muted-foreground">{current.description}</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="template-subject">Subjek</Label>
            <Input id="template-subject" maxLength={200} disabled={busy} value={subject} onChange={e => setSubject(e.target.value)} />
            <p className="break-words text-sm text-muted-foreground">Pratinjau subjek · {sample(subject, current)}</p>
          </div>
          <Tabs value={tab} onValueChange={setTab}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="type-label">Isi email</span>
              <TabsList><TabsTrigger value="html">HTML</TabsTrigger><TabsTrigger value="preview">Pratinjau</TabsTrigger></TabsList>
            </div>
            <TabsContent value="html">
              <Textarea aria-label="Isi email HTML" maxLength={20000} aria-describedby="template-help" className="h-72 field-sizing-fixed font-mono leading-relaxed" spellCheck={false} disabled={busy} value={html} onChange={e => setHtml(e.target.value)} />
            </TabsContent>
            <TabsContent value="preview">
              {tab === "preview" && !problem && <iframe title="Pratinjau email" sandbox="" referrerPolicy="no-referrer" className="h-72 w-full rounded-sm border" srcDoc={preview(sample(html, current, true))} />}
              <p className="text-sm text-muted-foreground">Gambar eksternal dan tautan dinonaktifkan.</p>
            </TabsContent>
          </Tabs>
          <div id="template-help" className="grid gap-1 text-sm text-muted-foreground">
            <p>Sisipkan <code className="select-all text-foreground">{"{{ .Content }}"}</code> tepat sekali agar rincian dan tombol bawaan tetap muncul.</p>
            <p>Gunakan tabel atau tag teks dengan gaya inline. Letakkan variabel di dalam teks, bukan di atribut.</p>
            {problem && <p role="alert" className="font-medium text-foreground">{problem}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Variabel tersedia</span>
            {Object.keys(current.variables).map(key => <code className="select-all rounded-sm border px-2 py-1" key={key}>{`{{ .${key} }}`}</code>)}
            {!Object.keys(current.variables).length && <span>Tidak ada</span>}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="template-reason">Alasan perubahan</Label>
            <Input id="template-reason" maxLength={500} disabled={busy} placeholder={`Minimal ${MIN_REASON} karakter`} value={reason} onChange={e => setReason(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button variant="outline" disabled={blocked || (!dirty && current.updatedAt === null)} onClick={() => save(true)}>Pulihkan bawaan</Button>
            {dirty && <span role="status" className="text-sm text-muted-foreground">Belum disimpan</span>}
            <Button disabled={blocked || !dirty || !!problem} onClick={() => save(false)}>{busy ? "Memproses…" : "Simpan perubahan"}</Button>
          </div>
        </>}
        {error && <p role="alert" className="text-sm">{error}</p>}
      </DialogContent>
    </Dialog>
  )
}
