import type { Metadata } from "next"
import { Suspense } from "react"
import { SsoView } from "./sso-view"

export const metadata: Metadata = { title: "Signing in" }

export default function NibieSsoPage() {
  return (
    <Suspense fallback={null}>
      <SsoView />
    </Suspense>
  )
}
