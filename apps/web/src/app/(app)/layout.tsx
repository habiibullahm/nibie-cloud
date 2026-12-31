import { AppShell } from "@/components/app/app-shell"
import { ActionConfirmation } from "@/components/app/action-confirmation"
import { AuthGate } from "@/components/app/auth-gate"
import { NewYear2027Gate } from "@/components/app/newyear/new-year-2027-gate"

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGate>
      <ActionConfirmation>
        <AppShell>{children}</AppShell>
        <NewYear2027Gate />
      </ActionConfirmation>
    </AuthGate>
  )
}
