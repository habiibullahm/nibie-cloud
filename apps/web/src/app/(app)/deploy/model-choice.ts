import type { RouterModel } from "@/lib/api"

export function keepModel(selected: string, models: readonly RouterModel[] | undefined): string {
  return models?.some((model) => model.id === selected) ? selected : ""
}
