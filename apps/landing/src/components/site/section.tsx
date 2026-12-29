import { cn } from "@/lib/utils"

export function Section({
  id,
  label,
  title,
  intro,
  children,
  className,
}: {
  id?: string
  label: string
  title: string
  intro?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <section id={id} className={cn("scroll-mt-4 border-t border-border py-12", className)}>
      <div className="mx-auto max-w-[1120px] px-4 sm:px-6">
        <header className="mb-8 grid max-w-[66ch] gap-2">
          <span className="type-label flex items-center gap-2 text-muted-foreground before:h-px before:w-6 before:bg-current">{label}</span>
          <h2 className="type-h2">{title}</h2>
          {intro ? <p className="text-muted-foreground">{intro}</p> : null}
        </header>
        {children}
      </div>
    </section>
  )
}
