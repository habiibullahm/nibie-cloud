import { useState } from "react"
import { Lock } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import type { RouterModel } from "@/lib/api"
import { useT } from "@/lib/i18n"
import { cn } from "@/lib/utils"

const usd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 })

/** Locked paid models listed when no search is typed; a search lists every match. */
const LOCKED_PREVIEW = 5

export function RouterModelList({ models, locked = [], value, onChange, currentId, idPrefix, defaultOption }: {
  models: RouterModel[]
  /** Paid models a free plan sees but cannot choose: shown as non-selectable rows. */
  locked?: RouterModel[]
  value: string
  onChange: (id: string) => void
  currentId?: string | null
  idPrefix: string
  defaultOption?: { label: string }
}) {
  const t = useT()
  const [query, setQuery] = useState("")
  const q = query.trim().toLowerCase()
  const matches = (m: RouterModel) => !q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q)
  const shown = models.filter(matches)
  const lockedMatches = locked.filter(matches).sort((a, b) => a.promptUsdPerM + a.completionUsdPerM - (b.promptUsdPerM + b.completionUsdPerM))
  const lockedShown = q ? lockedMatches : lockedMatches.slice(0, LOCKED_PREVIEW)
  return (
    <>
    <div className="grid gap-2">
      <Label htmlFor={`${idPrefix}-search`}>{t("Search models")}</Label>
      <Input
        id={`${idPrefix}-search`}
        type="search"
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault() }}
        placeholder={t("Name or ID")}
      />
    </div>
    {shown.length === 0 && !defaultOption ? (
      lockedMatches.length === 0 ? <p className="text-muted-foreground">{t("No model matches “{query}”.", { query: query.trim() })}</p> : null
    ) : (
      <RadioGroup
        value={value}
        onValueChange={onChange}
        aria-label="NibieRouter model"
        className="grid max-h-80 gap-2 overflow-y-auto rounded-md border p-2"
      >
        {defaultOption ? (
          <Label htmlFor={`${idPrefix}-default`} className={cn(
            "flex cursor-pointer items-start gap-3 rounded-md border border-transparent p-3 transition-colors hover:border-muted-foreground",
            value === "" && "border-foreground bg-elevated"
          )}>
            <RadioGroupItem id={`${idPrefix}-default`} value="" className="mt-1" />
            <span className="type-label">{defaultOption.label}</span>
          </Label>
        ) : null}
        {shown.map((m) => (
          <Label
            key={m.id}
            htmlFor={`${idPrefix}-${m.id}`}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-md border border-transparent p-3 transition-colors hover:border-muted-foreground",
              value === m.id && "border-foreground bg-elevated"
            )}
          >
            <RadioGroupItem id={`${idPrefix}-${m.id}`} value={m.id} className="mt-1" />
            <span className="grid min-w-0 gap-1">
              <span className="inline-flex flex-wrap items-center gap-2">
                <span className="type-label">{m.name}</span>
                {m.free ? <Badge>{t("Free")}</Badge> : null}
                {m.id === currentId ? <Badge variant="outline">{t("Current")}</Badge> : null}
              </span>
              <span className="type-mono break-all text-muted-foreground">{m.id}</span>
              {m.free ? null : (
                <span className="text-muted-foreground">
                  {usd(m.promptUsdPerM)} input · {usd(m.completionUsdPerM)} output
                </span>
              )}
            </span>
          </Label>
        ))}
      </RadioGroup>
    )}
    {lockedShown.length > 0 ? (
      <>
        <ul aria-label={t("Locked paid models")} className="grid max-h-80 list-none gap-2 overflow-y-auto rounded-md border p-2">
          {lockedShown.map((m) => (
            <li key={m.id} className="flex items-start gap-3 rounded-md border border-transparent p-3 text-muted-foreground">
              <Lock aria-hidden="true" className="mt-1 size-4 shrink-0" />
              <span className="grid min-w-0 gap-1">
                <span className="inline-flex flex-wrap items-center gap-2">
                  <span className="type-label">{m.name}</span>
                  <Badge variant="outline">{t("Locked")}</Badge>
                </span>
                <span className="type-mono break-all">{m.id}</span>
                <span>
                  {usd(m.promptUsdPerM)} input · {usd(m.completionUsdPerM)} output
                </span>
              </span>
            </li>
          ))}
        </ul>
        {lockedMatches.length > lockedShown.length ? (
          <p className="text-muted-foreground">{t("and {n} more paid models", { n: lockedMatches.length - lockedShown.length })}</p>
        ) : null}
      </>
    ) : null}
    </>
  )
}
