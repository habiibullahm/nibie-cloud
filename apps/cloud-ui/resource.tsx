import * as React from "react"
import { cn } from "./utils"

export function ResourceName({ children, status }: { children: React.ReactNode; status: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <h3 className="type-section min-w-0 break-words text-foreground">{children}</h3>
      {status}
    </div>
  )
}

export function ResourceStatus({ tone, children, className }: {
  tone: "ok" | "warn" | "danger" | "neutral" | "busy"
  children: React.ReactNode
  className?: string
}) {
  return (
    <span data-tone={tone} className={cn("resource-status inline-flex w-fit shrink-0 items-center gap-1.5 text-xs font-medium", className)}>
      {children}
    </span>
  )
}
