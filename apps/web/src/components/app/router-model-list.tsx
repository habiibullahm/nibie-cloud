import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import type { RouterModel } from "@/lib/api"
import { cn } from "@/lib/utils"

const usd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 })

export function RouterModelList({ models, value, onChange, currentId, idPrefix, defaultOption }: {
  models: RouterModel[]
  value: string
  onChange: (id: string) => void
  currentId?: string | null
  idPrefix: string
  defaultOption?: { label: string }
}) {
  const [query, setQuery] = useState("")
  const q = query.trim().toLowerCase()
  const shown = models.filter((m) => !q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q))
  return (
    <>
    <div className="grid gap-2">
      <Label htmlFor={`${idPrefix}-search`}>Search models</Label>
      <Input
        id={`${idPrefix}-search`}
        type="search"
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault() }}
        placeholder="Name or id"
      />
    </div>
    {shown.length === 0 && !defaultOption ? (
      <p className="text-muted-foreground">No model matches “{query.trim()}”.</p>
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
                {m.free ? <Badge>Free</Badge> : null}
                {m.id === currentId ? <Badge variant="outline">Current</Badge> : null}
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
    </>
  )
}
