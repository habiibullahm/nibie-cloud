import type { Metadata } from "next"
import { NewTicketForm } from "./new-ticket-form"

export const metadata: Metadata = { title: "New ticket" }

export default async function NewTicketPage({ searchParams }: { searchParams: Promise<{ agent?: string | string[] }> }) {
  const { agent } = await searchParams
  return <NewTicketForm suggestedAgent={typeof agent === "string" ? agent : undefined} />
}
