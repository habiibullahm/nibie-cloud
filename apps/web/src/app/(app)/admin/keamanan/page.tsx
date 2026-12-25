import type { Metadata } from "next"
import { AdminSecurityView } from "./security-view"

export const metadata: Metadata = { title: "Keamanan" }

export default function AdminSecurityPage() {
  return <AdminSecurityView />
}
