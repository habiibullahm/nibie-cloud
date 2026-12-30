"use client"

import { CircleX, Clock, Loader2, PauseCircle, TriangleAlert } from "lucide-react"
import { ResourceStatus } from "@hermes-cloud/ui/resource"
import { useT } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import type { InstanceStatus } from "@/lib/api/types"
import { presentStatus } from "@/lib/api/status"

/**
 * Status is always carried by its text label; each tone also has its own icon shape, so color is
 * never the only signal (DESIGN.md Do's and Don'ts). `label` replaces the English text (the Indonesian admin panel).
 */
export function StatusBadge({ status, label, className }: { status: InstanceStatus; label?: string; className?: string }) {
  const p = presentStatus(status)
  const t = useT()
  return (
    <ResourceStatus tone={p.tone} className={className}>
      <StatusIcon status={status} />
      {label ?? t(p.label)}
    </ResourceStatus>
  )
}

function StatusIcon({ status }: { status: InstanceStatus }) {
  const p = presentStatus(status)
  const cls = "size-3 shrink-0"
  if (status === "PENDING") return <Clock className={cls} aria-hidden="true" />
  if (status === "SUSPENDED") return <PauseCircle className={cls} aria-hidden="true" />
  switch (p.tone) {
    case "ok":
      return <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-current" />
    case "warn":
      return <TriangleAlert className={cls} aria-hidden="true" />
    case "danger":
      return <CircleX className={cls} aria-hidden="true" />
    case "busy":
      return <Loader2 className={cn(cls, "animate-spin")} aria-hidden="true" />
    default:
      return <span aria-hidden="true" className="size-2 shrink-0 border border-current" />
  }
}
