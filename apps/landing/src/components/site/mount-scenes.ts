import { gsap } from "gsap"
import { ScrollTrigger } from "gsap/ScrollTrigger"
import Lenis from "lenis"

export function mountScenes() {
  gsap.registerPlugin(ScrollTrigger)
  ScrollTrigger.enable()
  const root = document.documentElement
  root.dataset.scroll = "active"
  // Only explicit fragment navigation needs interpolation.
  const lenis = new Lenis({
    smoothWheel: false,
    prevent: node => node.matches("[popover], dialog, [data-lenis-prevent]"),
  })
  const tick = (time: number) => lenis.raf(time * 1000)
  lenis.on("scroll", ScrollTrigger.update)
  gsap.ticker.add(tick)
  gsap.ticker.lagSmoothing(0)

  function syncOverlay() {
    if (document.querySelector(":popover-open, dialog[open]")) lenis.stop()
    else lenis.start()
  }
  document.addEventListener("toggle", syncOverlay, true)
  syncOverlay()

  // Preserve native history restoration, modified clicks and the skip link.
  function navigate(event: MouseEvent) {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>("a[href]")
    if (!link || link.target || link.hasAttribute("download") || !link.hash || link.hash === "#konten") return
    if (link.origin !== location.origin || link.pathname !== location.pathname || link.search !== location.search) return
    const target = document.getElementById(link.hash.slice(1))
    if (!target) return
    event.preventDefault()
    syncOverlay()
    // A native focus or scrollIntoView can move the viewport before the next Lenis tick.
    lenis.resize()
    if (location.hash !== link.hash) history.pushState(null, "", link.hash)
    lenis.scrollTo(target, {
      duration: 0.55,
      easing: t => 1 - (1 - t) ** 3,
      onComplete: () => {
        if (!target.hasAttribute("tabindex")) {
          target.tabIndex = -1
          target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true })
        }
        target.focus({ preventScroll: true })
      },
    })
  }
  document.addEventListener("click", navigate)

  const media = gsap.matchMedia()
  media.add({ desktop: "(min-width: 768px)", all: "all" }, context => {
    const desktop = context.conditions?.desktop
    const scrub = { scrub: true, invalidateOnRefresh: true }
    const hero = gsap.timeline({
      defaults: { ease: "none" },
      scrollTrigger: { ...scrub, trigger: ".lead-stage", start: "top top", end: "bottom top" },
    })
    hero.to(".lead-copy", { y: -12, opacity: .8 }, 0)
      .to(".cloud-glow", { scaleY: 1.08 }, 0)
      .from(".showcase", desktop
        ? { rotationX: 4, transformPerspective: 1200, scale: .97, y: 8, transformOrigin: "50% 100%" }
        : { y: 4 }, 0)

    gsap.from(".statement span", {
      opacity: .72, stagger: .25, ease: "none",
      scrollTrigger: { ...scrub, trigger: ".statement", start: "top 90%", end: "top 52%" },
    })
    gsap.from(".reply", {
      y: 12, opacity: .75, ease: "none",
      scrollTrigger: { ...scrub, trigger: ".reply", start: "top 96%", end: "top 72%" },
    })
    gsap.from(".finale .updraft-edge", {
      scaleY: .55, opacity: .3, transformOrigin: "50% 100%", ease: "none",
      scrollTrigger: { ...scrub, trigger: ".finale", start: "top bottom", end: "clamp(bottom 75%)" },
    })
    for (const line of document.querySelectorAll(".step-line")) {
      gsap.from(line, {
        scaleY: 0, transformOrigin: "top", ease: "none",
        scrollTrigger: { ...scrub, trigger: line.parentElement, start: "top 86%", end: "bottom 68%" },
      })
    }
  })

  // Lenis observes its own dimensions. Refresh scene positions once the
  // accordion or other content has settled, instead of every animation frame.
  let refreshTimer: number | undefined
  const observer = new ResizeObserver(() => {
    window.clearTimeout(refreshTimer)
    refreshTimer = window.setTimeout(() => ScrollTrigger.refresh(), 120)
  })
  observer.observe(document.body)
  return () => {
    document.removeEventListener("click", navigate)
    observer.disconnect()
    window.clearTimeout(refreshTimer)
    document.removeEventListener("toggle", syncOverlay, true)
    gsap.ticker.remove(tick)
    gsap.ticker.lagSmoothing(500, 33)
    lenis.destroy()
    media.revert()
    ScrollTrigger.disable()
    delete root.dataset.scroll
  }
}
