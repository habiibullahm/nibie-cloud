import { describe, expect, it } from "vitest"
import type { TelegramConfig } from "../src/lib/api/types"
import { telegramStep } from "../src/lib/quickstart"

const tg = (over: Partial<TelegramConfig>) => ({ configured: true, botUsername: "my_bot", restartRequired: false, ...over }) as TelegramConfig

describe("telegramStep", () => {
  it("asks to connect, then to restart, then opens the bot", () => {
    expect(telegramStep(tg({ configured: false, botUsername: null }))).toBe("connect")
    expect(telegramStep(tg({ restartRequired: true }))).toBe("restart")
    expect(telegramStep(tg({}))).toBe("open")
  })

  it("never links to a bot without a username", () => {
    expect(telegramStep(tg({ botUsername: null }))).toBe("connect")
  })
})
