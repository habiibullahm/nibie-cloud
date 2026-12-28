import type { T } from "./i18n"
import { toast } from "sonner"

/** Copies text and says whether it worked; the clipboard can be blocked by the browser. */
export async function copyWithToast(text: string, what: string, t?: T) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(t ? t("{item} copied", { item: what }) : `${what} copied`)
  } catch {
    toast.error(t ? t("Select the text and copy it manually.") : `Could not copy the ${what}. Select it and copy it yourself.`)
  }
}
