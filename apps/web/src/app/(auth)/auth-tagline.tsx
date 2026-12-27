"use client"

import { useLang } from "@/lib/prefs"

/** Positioning line from PRD §1, in the viewer's language like the rest of the auth card. */
export function AuthTagline() {
  const english = useLang() === "en"
  return (
    <p className="max-w-sm text-center text-muted-foreground">
      {english
        ? "Your own AI agent in the cloud, ready on Web and Mobile. Telegram is optional."
        : "Agen AI milikmu di cloud, siap dipakai di Web dan Mobile. Telegram opsional."}
    </p>
  )
}
