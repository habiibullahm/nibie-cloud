import { describe, expect, it } from "vitest"
import type { RouterModel } from "../src/lib/api"
import { keepModel } from "../src/app/(app)/deploy/model-choice"

const models: RouterModel[] = [
  { id: "free-1", name: "Free", contextLength: null, promptUsdPerM: 0, completionUsdPerM: 0, free: true },
  { id: "paid-1", name: "Paid", contextLength: null, promptUsdPerM: 1, completionUsdPerM: 1, free: false },
]

describe("keepModel", () => {
  it("keeps only choices available for the selected plan", () => {
    expect(keepModel("", models)).toBe("")
    expect(keepModel("paid-1", models)).toBe("paid-1")
    expect(keepModel("paid-1", models.filter((m) => m.free))).toBe("")
    expect(keepModel("paid-1", undefined)).toBe("")
  })
})
