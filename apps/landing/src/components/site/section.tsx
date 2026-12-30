import { cn } from "@/lib/utils"

export function Section({
  id,
  label,
  title,
  intro,
  children,
  className,
  split = false,
}: {
  id?: string
  label: string
  title: React.ReactNode
  intro?: string
  children: React.ReactNode
  className?: string
  split?: boolean
}) {
  return (
    <section id={id} className={cn("scroll-mt-4 border-t border-border py-12", className)}>
      <div
        data-cloud-reveal=""
        className={cn("cloud-container", split && "lg:grid lg:grid-cols-[1fr_2fr] lg:items-start lg:gap-12")}
      >
        <header className="mb-6 grid max-w-2xl gap-2">
          <span className="type-label text-muted-foreground">{label}</span>
          <h2 className="type-h2">{title}</h2>
          {intro ? <p className="type-lead text-muted-foreground">{intro}</p> : null}
        </header>
        {children}
      </div>
    </section>
  )
}
