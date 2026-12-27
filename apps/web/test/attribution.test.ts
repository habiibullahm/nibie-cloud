import { describe, expect, it } from "vitest"
import { extractUtm } from "../src/lib/attribution"

describe("extractUtm", () => {
  it("extracts safe lowercase UTM tokens", () => {
    expect(extractUtm("?utm_source=Instagram&utm_medium=Reels&utm_campaign=Month3_Pilot")).toEqual({
      utmSource: "instagram",
      utmMedium: "reels",
      utmCampaign: "month3_pilot",
    })
  })

  it("drops unsafe values such as emails, URLs, spaces, or oversized strings", () => {
    expect(
      extractUtm(`?utm_source=user@example.com&utm_medium=https://evil.test&utm_campaign=${"a".repeat(65)}`)
    ).toBeNull()
    expect(extractUtm("?utm_source=has+space&utm_medium=organic")).toEqual({ utmMedium: "organic" })
  })

  it("returns null when no UTM parameter is present", () => {
    expect(extractUtm("")).toBeNull()
    expect(extractUtm("?package=Hosting")).toBeNull()
  })
})
