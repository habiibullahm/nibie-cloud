import { ResourceName, ResourceStatus } from "@hermes-cloud/ui/resource"
import { ProductMark, Wordmark } from "@nibie/ui"
import { Bot, ChevronRight, CircleUserRound, LayoutDashboard, Plus, Settings, Wallet } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { demoAgents } from "./hero-demo"

const navigation = [
  { icon: LayoutDashboard, label: "Ringkasan" },
  { icon: Bot, label: "Agen saya", current: true },
  { icon: Wallet, label: "Tagihan dan saldo" },
  { icon: Settings, label: "Pengaturan" },
]

export function HeroPreview() {
  return (
    <Card
      role="img"
      aria-label="Demo dasbor Nibie Cloud. Agen saya menampilkan dua agen aktif dan satu agen berhenti."
      className="hero-preview-enter pointer-events-none mx-auto mt-6 max-w-248 gap-0 py-0 select-none"
    >
      <div aria-hidden="true">
      <div className="flex h-12 items-center gap-2 border-b px-4">
        <ProductMark product="cloud" size={22} />
        <Wordmark product="cloud" />
        <span className="ml-auto text-muted-foreground">Demo</span>
        <CircleUserRound aria-hidden className="size-5 text-muted-foreground" />
      </div>
      <div className="flex">
        <div className="hidden w-52 shrink-0 space-y-1 border-r p-3 text-muted-foreground lg:block">
          {navigation.map(({ icon: Icon, label, current }) => (
            <div
              key={label}
              data-current={current}
              className="flex h-8 items-center gap-2 rounded-control px-3 data-current:bg-secondary data-current:font-medium data-current:text-foreground"
            >
              <Icon className="size-4" />{label}
            </div>
          ))}
        </div>
        <div className="min-w-0 flex-1 p-3 sm:p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="type-h1">Agen saya</h2>
            <Button asChild>
              <span><Plus />Buat agen</span>
            </Button>
          </div>
          <ul className="divide-y rounded-md border">
            {demoAgents.map(({ name, channel, active }) => (
              <li key={name} className="flex items-center gap-2 px-3 py-2 sm:gap-3 sm:px-4">
                <Bot className="size-4 shrink-0 text-muted-foreground" />
                <div className="grid min-w-0 flex-1 gap-1">
                  <ResourceName
                    status={
                      <ResourceStatus className="ml-auto" tone={active ? "ok" : "neutral"}>
                        <span className={active ? "size-2 rounded-full bg-current" : "size-2 border border-current"} />
                        {active ? "Aktif" : "Berhenti"}
                      </ResourceStatus>
                    }
                  >
                    {name}
                  </ResourceName>
                  <span className="text-xs text-muted-foreground">{channel}</span>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </li>
            ))}
          </ul>
        </div>
      </div>
      </div>
    </Card>
  )
}
