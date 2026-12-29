import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it, vi } from "vitest"
import { AdminOverviewView } from "@/app/(app)/admin/admin-overview-view"
import { AdminInstancesView } from "@/app/(app)/admin/instance/instances-view"
import { useAdminInstances } from "@/hooks/use-admin"

vi.mock("@/hooks/use-admin", () => ({
  useAdminOverview: () => ({ data: { counts: { failedInstances: 1 }, byStatus: { DEGRADED: 2 } } }),
  useAdminSystem: () => ({ data: { adminEmails: 1 } }),
  useBatchUpgradeImages: () => ({}),
  useAdminInstances: vi.fn(() => ({ data: { items: [] } })),
}))

it("links from counters to investigation without performing an action", () => {
  const html = renderToStaticMarkup(createElement(AdminOverviewView))
  for (const target of ["tiket", "langganan", "instance?status=FAILED", "instance?status=DEGRADED"]) {
    expect(html).toContain(`/admin/${target}`)
  }
})

it("only passes a supported status to the existing filter", () => {
  for (const initialStatus of ["FAILED", "DEGRADED", "unknown"]) {
    renderToStaticMarkup(createElement(AdminInstancesView, { initialStatus }))
    expect(useAdminInstances).toHaveBeenLastCalledWith(initialStatus === "unknown" ? "" : initialStatus)
  }
})
