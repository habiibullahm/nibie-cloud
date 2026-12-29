import type { Metadata } from "next"
import { AdminInstancesView } from "./instances-view"

export const metadata: Metadata = { title: "Instance" }

export default async function AdminInstancesPage({ searchParams }: { searchParams: Promise<{ status?: string | string[] }> }) {
  const { status } = await searchParams
  const filter = typeof status === "string" ? status : undefined
  return <AdminInstancesView key={filter} initialStatus={filter} />
}
