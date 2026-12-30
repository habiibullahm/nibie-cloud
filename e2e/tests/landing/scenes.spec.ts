import { expect, test } from "@playwright/test"
import { expectNoSeriousViolations } from "../../support/a11y"

test("English home has localized navigation, prices and accessible content", async ({ page }) => {
  await page.goto("/en")
  await expect(page.locator("html")).toHaveAttribute("lang", "en")
  await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", /\/en$/)
  await expect(page.locator("h1")).toContainText("Your personal AI.")
  await expect(page.locator("#pricing")).toContainText("Rp 25.000")
  await expect(page.locator("#how li")).toHaveCount(3)
  await expect(page.getByRole("banner").getByRole("link", { name: /: ID$/ })).toHaveAttribute("href", "/")
  await expectNoSeriousViolations(page)
})

test("home scroll pauses for menus, follows fragments and responds to motion preferences", async ({ page }) => {
  await page.goto("/en")
  const root = page.locator("html")
  await expect(root).toHaveClass(/lenis/)
  await page.locator('[popovertarget="nibie-products"]').first().click()
  await expect(root).toHaveClass(/lenis-stopped/)
  await page.keyboard.press("Escape")
  await expect(root).not.toHaveClass(/lenis-stopped/)
  const pricing = page.locator(".lead-copy a[href='#pricing']")
  // Record the actual departure position, including browser scrolling to focus the link.
  await pricing.evaluate(link => link.addEventListener("click", () => {
    link.dataset.departure = String(window.scrollY)
  }, { once: true }))
  await pricing.click()
  await expect(page).toHaveURL(/\/en#pricing$/)
  await expect(page.locator("#pricing")).toBeFocused()
  await expect(page.locator("#pricing h2")).toBeInViewport()
  await expect(page.locator(".showcase")).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 0)")
  await page.goBack()
  await expect(page).toHaveURL(/\/en$/)
  await expect.poll(() => pricing.evaluate(link => Math.abs(window.scrollY - Number(link.dataset.departure)))).toBeLessThan(2)
  await page.goForward()
  await expect(page.locator("#pricing h2")).toBeInViewport()
  await page.emulateMedia({ reducedMotion: "reduce" })
  await expect(root).not.toHaveClass(/lenis/)
  await expect(page.locator(".showcase")).toHaveCSS("transform", "none")
  await expect(page.locator("#how li").last()).toHaveCSS("clip-path", "none")
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await expect(root).toHaveClass(/lenis/)
  await page.goto("/harga")
  await page.waitForLoadState("networkidle")
  await expect(root).not.toHaveClass(/lenis/)
  await expect(page.locator("html[data-scroll]")).toHaveCount(0)
})

test("direct fragment links land below the header after hydration", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  for (const path of ["/#faq", "/en#pricing"]) {
    await page.goto(path)
    await expect(page.locator("html")).toHaveClass(/lenis/)
    await page.waitForLoadState("networkidle")
    await expect(page.locator(`${new URL(page.url()).hash} h2`)).toBeInViewport()
  }
})

test("the phone menu exposes a labeled light theme on both homes", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" })
  await page.goto("/")
  const header = page.getByRole("banner")
  const menu = header.locator('[popovertarget="nibie-menu"]')
  await menu.click()
  await header.getByRole("group", { name: "Tema" }).getByRole("button", { name: "Terang" }).click()
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light")
  await header.getByRole("link", { name: /: EN$/ }).click()
  await expect(page).toHaveURL(/\/en$/)
  await menu.click()
  await expect(header.getByRole("group", { name: "Theme" }).getByRole("button", { name: "Light" })).toHaveAttribute("aria-pressed", "true")
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light")
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
})

for (const path of ["/", "/en"]) {
  test(`${path} shows hero copy immediately and keeps wheel input native`, async ({ page }) => {
    await page.goto(path)
    await expect(page.locator("html")).toHaveClass(/lenis/)
    const hero = page.locator(".lead-copy")
    const animations = await hero.evaluate(el =>
      [el, ...el.querySelectorAll("*")].map(node => getComputedStyle(node).animationName)
    )
    expect(animations.every(name => name === "none")).toBe(true)
    await expect(hero).toHaveCSS("opacity", "1")

    // A smoothing handler would prevent the browser's default wheel action.
    const native = await hero.evaluate(el => el.dispatchEvent(
      new WheelEvent("wheel", { deltaY: 160, bubbles: true, cancelable: true })
    ))
    expect(native).toBe(true)
    const showcase = page.locator(".showcase")
    const start = await showcase.evaluate(el => getComputedStyle(el).transform)
    await page.mouse.wheel(0, 320)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(320)
    await expect(showcase).not.toHaveCSS("transform", start)
  })
}

test("setup progress decorates the numbered steps without clipping their text", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/#fitur")
  await expect(page.locator("html")).toHaveClass(/lenis/)
  const steps = page.locator("#how li")
  await expect(steps).toHaveCount(3)
  await expect(page.locator("#how .step-line")).toHaveCount(2)
  await expect(page.locator("#how figcaption")).toHaveText("Contoh percakapan")
  for (const step of await steps.all()) await expect(step).toHaveCSS("clip-path", "none")
  await page.emulateMedia({ reducedMotion: "reduce" })
  await expect(page.locator("#how .step-line").first()).toHaveCSS("transform", "none")
  await expect(page.locator("#how .reply")).toHaveCSS("opacity", "1")
})
