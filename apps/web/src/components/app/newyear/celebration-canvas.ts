export interface CanvasScheduler {
  requestFrame: (cb: FrameRequestCallback) => number
  cancelFrame: (id: number) => void
  now: () => number
}

export interface CelebrationCanvasOptions {
  reducedMotion: boolean
  durationMs: number
  scheduler?: CanvasScheduler
}

interface TrailPoint {
  x: number
  y: number
}

interface Rocket {
  x: number
  y: number
  vx: number
  vy: number
  targetY: number
  color: string
  secondaryColor: string
  trail: TrailPoint[]
}

interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  color: string
  size: number
  age: number
  life: number
  drag: number
  gravity: number
  twinkle: boolean
  trail: TrailPoint[]
}

interface BurstFlash {
  x: number
  y: number
  color: string
  radius: number
  age: number
  life: number
}

type ConfettiShape = "star" | "ellipse" | "ribbon"

interface ConfettiPiece {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  shape: ConfettiShape
  angle: number
  spin: number
  flip: number
  flipSpeed: number
  swayPhase: number
  swaySpeed: number
  swayAmp: number
  opacity: number
}

const DEFAULT_PALETTE: readonly [string, string] = ["#ffd966", "#fff2ba"]

const FIREWORK_PALETTES: readonly (readonly [string, string])[] = [
  DEFAULT_PALETTE,
  ["#ff7959", "#ffd18c"],
  ["#4be4c2", "#b9fff0"],
  ["#61c8ff", "#cceeff"],
  ["#ff68ab", "#ffc2de"],
  ["#ba8cff", "#e7d6ff"],
]

const CONFETTI_COLORS = [
  "#ffd45a",
  "#ff715b",
  "#ff5fa2",
  "#3be2c4",
  "#5cb8ff",
  "#b88cff",
  "#fff6dc",
  "#a6ef67",
] as const

const CONFETTI_SHAPES: readonly ConfettiShape[] = ["star", "ellipse", "ellipse", "ribbon", "star", "ribbon"]

const OPENING_BURSTS: readonly { timeSec: number; xFrac: number; yFrac: number; palette: number }[] = [
  { timeSec: 0.06, xFrac: 0.2, yFrac: 0.26, palette: 0 },
  { timeSec: 0.18, xFrac: 0.81, yFrac: 0.23, palette: 4 },
  { timeSec: 0.42, xFrac: 0.5, yFrac: 0.15, palette: 2 },
  { timeSec: 0.78, xFrac: 0.15, yFrac: 0.46, palette: 1 },
  { timeSec: 0.96, xFrac: 0.85, yFrac: 0.44, palette: 3 },
  { timeSec: 1.3, xFrac: 0.28, yFrac: 0.2, palette: 5 },
]

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min)
}

function pickPalette(index?: number): readonly [string, string] {
  const i = index !== undefined ? index % FIREWORK_PALETTES.length : Math.floor(Math.random() * FIREWORK_PALETTES.length)
  return FIREWORK_PALETTES[i] ?? DEFAULT_PALETTE
}

function pickConfettiColor(index: number): string {
  return CONFETTI_COLORS[index % CONFETTI_COLORS.length] ?? "#ffd45a"
}

function pickConfettiShape(index: number): ConfettiShape {
  return CONFETTI_SHAPES[index % CONFETTI_SHAPES.length] ?? "ellipse"
}

function drawFivePointStar(ctx: CanvasRenderingContext2D, radius: number) {
  const inner = radius * 0.44
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? radius : inner
    const a = (i * Math.PI) / 5 - Math.PI / 2
    const px = Math.cos(a) * r
    const py = Math.sin(a) * r
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fill()
}

function drawStaticCelebration(ctx: CanvasRenderingContext2D, width: number, height: number) {
  ctx.clearRect(0, 0, width, height)

  const compact = width < 640
  const burstPoints = [
    { x: width * 0.18, y: height * 0.24, r: compact ? 54 : 88, colors: pickPalette(0) },
    { x: width * 0.82, y: height * 0.22, r: compact ? 54 : 92, colors: pickPalette(1) },
    { x: width * 0.5, y: height * 0.15, r: compact ? 42 : 70, colors: pickPalette(2) },
    { x: width * 0.16, y: height * 0.72, r: compact ? 42 : 66, colors: pickPalette(3) },
    { x: width * 0.84, y: height * 0.7, r: compact ? 44 : 68, colors: pickPalette(4) },
  ]

  ctx.save()
  ctx.globalCompositeOperation = "lighter"
  for (const burst of burstPoints) {
    const glow = ctx.createRadialGradient(burst.x, burst.y, 0, burst.x, burst.y, burst.r)
    glow.addColorStop(0, `${burst.colors[1]}66`)
    glow.addColorStop(0.45, `${burst.colors[0]}26`)
    glow.addColorStop(1, "rgba(0, 0, 0, 0)")
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(burst.x, burst.y, burst.r, 0, Math.PI * 2)
    ctx.fill()

    const rays = compact ? 16 : 22
    for (let i = 0; i < rays; i++) {
      const angle = (i / rays) * Math.PI * 2 + 0.15
      const dist = burst.r * (0.45 + ((i * 37) % 10) * 0.055)
      const x1 = burst.x + Math.cos(angle) * dist * 0.28
      const y1 = burst.y + Math.sin(angle) * dist * 0.28
      const x2 = burst.x + Math.cos(angle) * dist
      const y2 = burst.y + Math.sin(angle) * dist
      ctx.strokeStyle = i % 3 === 0 ? burst.colors[1] : burst.colors[0]
      ctx.globalAlpha = 0.55
      ctx.lineWidth = 1.6
      ctx.lineCap = "round"
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()

      ctx.fillStyle = "#fffaf0"
      ctx.globalAlpha = 0.82
      ctx.beginPath()
      ctx.arc(x2, y2, 1.8, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()

  const count = compact ? 28 : 48
  for (let i = 0; i < count; i++) {
    const t = i / count
    const x = ((i * 0.6180339887) % 1) * width
    const y = ((t * 0.92 + 0.04) % 1) * height
    if (x > width * 0.24 && x < width * 0.76 && y > height * 0.34 && y < height * 0.66) continue
    const shape = pickConfettiShape(i)
    const size = compact ? 4.5 + (i % 3) * 1.3 : 5.5 + (i % 4) * 1.4
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(((i * 53) % 360) * (Math.PI / 180))
    ctx.fillStyle = pickConfettiColor(i)
    ctx.globalAlpha = 0.78
    if (shape === "star") {
      drawFivePointStar(ctx, size)
    } else if (shape === "ellipse") {
      ctx.beginPath()
      ctx.ellipse(0, 0, size * 0.85, size * 0.48, 0, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.fillRect(-size * 0.7, -size * 0.32, size * 1.4, size * 0.64)
    }
    ctx.restore()
  }
}

export function startCelebrationCanvas(
  canvas: HTMLCanvasElement,
  { reducedMotion, durationMs, scheduler }: CelebrationCanvasOptions,
): () => void {
  const ctx = canvas.getContext("2d")
  if (!ctx) return () => {}

  const sched: CanvasScheduler = scheduler ?? {
    requestFrame: (cb) => window.requestAnimationFrame(cb),
    cancelFrame: (id) => window.cancelAnimationFrame(id),
    now: () => performance.now(),
  }

  let width = 0
  let height = 0
  let disposed = false
  let frameId: number | null = null

  const resize = () => {
    const rect = canvas.getBoundingClientRect()
    width = Math.max(1, rect.width || window.innerWidth)
    height = Math.max(1, rect.height || window.innerHeight)
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (reducedMotion) drawStaticCelebration(ctx, width, height)
  }

  resize()
  window.addEventListener("resize", resize, { passive: true })

  if (reducedMotion) {
    return () => {
      disposed = true
      window.removeEventListener("resize", resize)
      ctx.clearRect(0, 0, width, height)
    }
  }

  const rockets: Rocket[] = []
  const sparks: Spark[] = []
  const flashes: BurstFlash[] = []
  const confetti: ConfettiPiece[] = []

  const compact = () => width < 640
  const maxSparks = () => (compact() ? 260 : 420)
  const targetConfetti = () => (compact() ? 52 : 92)

  const spawnBurst = (x: number, y: number, paletteIndex?: number) => {
    const [primary, secondary] = pickPalette(paletteIndex)
    const count = compact() ? 40 : 58
    const baseSpeed = compact() ? 175 : 265

    flashes.push({
      x,
      y,
      color: primary,
      radius: compact() ? 66 : 104,
      age: 0,
      life: 0.38,
    })

    for (let i = 0; i < count; i++) {
      if (sparks.length >= maxSparks()) break
      const ring = i % 3 === 0 ? 0.56 : 1
      const angle = (i / count) * Math.PI * 2 + randomRange(-0.08, 0.08)
      const speed = baseSpeed * ring * randomRange(0.72, 1.18)
      sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color: i % 4 === 0 ? secondary : primary,
        size: ring < 1 ? randomRange(1.7, 2.5) : randomRange(2.1, 3.2),
        age: 0,
        life: randomRange(1.18, 1.78),
        drag: randomRange(0.954, 0.97),
        gravity: randomRange(78, 118),
        twinkle: i % 3 === 0,
        trail: [{ x, y }],
      })
    }
  }

  const launchRocket = (xFrac?: number, yFrac?: number, paletteIndex?: number) => {
    const [primary, secondary] = pickPalette(paletteIndex)
    const chosenXFrac =
      xFrac ??
      (Math.random() < 0.72
        ? Math.random() < 0.5
          ? randomRange(0.1, 0.32)
          : randomRange(0.68, 0.9)
        : randomRange(0.32, 0.68))
    const chosenYFrac = yFrac ?? (chosenXFrac > 0.32 && chosenXFrac < 0.68 ? randomRange(0.12, 0.24) : randomRange(0.16, 0.44))

    const targetX = width * chosenXFrac
    const targetY = height * chosenYFrac
    const startX = targetX + randomRange(-width * 0.06, width * 0.06)
    const startY = height + 12
    const travelSec = randomRange(0.46, 0.64)
    const gravity = 280
    const vy = (targetY - startY - 0.5 * gravity * travelSec * travelSec) / travelSec
    const vx = (targetX - startX) / travelSec

    rockets.push({
      x: startX,
      y: startY,
      vx,
      vy,
      targetY,
      color: primary,
      secondaryColor: secondary,
      trail: [{ x: startX, y: startY }],
    })
  }

  const createConfetti = (initialShower: boolean): ConfettiPiece => {
    const isSmall = compact()
    return {
      x: randomRange(-16, width + 16),
      y: initialShower ? randomRange(-height * 0.38, height * 0.14) : randomRange(-36, -10),
      vx: randomRange(-24, 24),
      vy: randomRange(isSmall ? 68 : 82, isSmall ? 148 : 185),
      size: randomRange(isSmall ? 4.4 : 5.4, isSmall ? 7.6 : 9.4),
      color: pickConfettiColor(Math.floor(Math.random() * CONFETTI_COLORS.length)),
      shape: pickConfettiShape(Math.floor(Math.random() * CONFETTI_SHAPES.length)),
      angle: randomRange(0, Math.PI * 2),
      spin: randomRange(-4.2, 4.2),
      flip: randomRange(0, Math.PI * 2),
      flipSpeed: randomRange(3.2, 6.8),
      swayPhase: randomRange(0, Math.PI * 2),
      swaySpeed: randomRange(1.4, 2.8),
      swayAmp: randomRange(18, 46),
      opacity: randomRange(0.76, 0.96),
    }
  }

  const initialCount = targetConfetti()
  for (let i = 0; i < initialCount; i++) {
    confetti.push(createConfetti(true))
  }

  const startMs = sched.now()
  let lastMs = startMs
  let openingIndex = 0
  let nextRocketSec = 1.45
  const stopSpawningSec = Math.max(1.5, durationMs / 1000 - 1.85)

  const tick = (nowMs: number) => {
    if (disposed) return
    const elapsedSec = (nowMs - startMs) / 1000
    const dt = Math.min(Math.max((nowMs - lastMs) / 1000, 0.001), 0.05)
    lastMs = nowMs

    ctx.clearRect(0, 0, width, height)

    while (openingIndex < OPENING_BURSTS.length) {
      const burst = OPENING_BURSTS[openingIndex]
      if (!burst || elapsedSec < burst.timeSec) break
      spawnBurst(width * burst.xFrac, height * burst.yFrac, burst.palette)
      openingIndex++
    }

    if (elapsedSec < stopSpawningSec && elapsedSec >= nextRocketSec) {
      launchRocket()
      if (!compact() && Math.random() < 0.5) launchRocket()
      nextRocketSec = elapsedSec + randomRange(0.55, 0.85)
    }

    ctx.save()
    ctx.globalCompositeOperation = "lighter"

    for (let i = flashes.length - 1; i >= 0; i--) {
      const flash = flashes[i]
      if (!flash) continue
      flash.age += dt
      if (flash.age >= flash.life) {
        flashes.splice(i, 1)
        continue
      }
      const p = flash.age / flash.life
      const alpha = (1 - p) * (1 - p) * 0.52
      const radius = flash.radius * (0.45 + p * 0.75)
      const grad = ctx.createRadialGradient(flash.x, flash.y, 0, flash.x, flash.y, radius)
      grad.addColorStop(0, "#ffffff")
      grad.addColorStop(0.28, flash.color)
      grad.addColorStop(1, "rgba(0, 0, 0, 0)")
      ctx.globalAlpha = alpha
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(flash.x, flash.y, radius, 0, Math.PI * 2)
      ctx.fill()
    }

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i]
      if (!r) continue
      r.vy += 280 * dt
      r.x += r.vx * dt
      r.y += r.vy * dt
      r.trail.push({ x: r.x, y: r.y })
      if (r.trail.length > 9) r.trail.shift()

      for (let t = 1; t < r.trail.length; t++) {
        const prev = r.trail[t - 1]
        const curr = r.trail[t]
        if (!prev || !curr) continue
        const ratio = t / r.trail.length
        ctx.strokeStyle = r.color
        ctx.globalAlpha = ratio * 0.72
        ctx.lineWidth = ratio * 2.4
        ctx.lineCap = "round"
        ctx.beginPath()
        ctx.moveTo(prev.x, prev.y)
        ctx.lineTo(curr.x, curr.y)
        ctx.stroke()
      }

      ctx.fillStyle = "#fff9e6"
      ctx.globalAlpha = 0.95
      ctx.beginPath()
      ctx.arc(r.x, r.y, 2.2, 0, Math.PI * 2)
      ctx.fill()

      if (r.y <= r.targetY || r.vy >= -25) {
        const idx = FIREWORK_PALETTES.findIndex(([p]) => p === r.color)
        spawnBurst(r.x, r.y, idx >= 0 ? idx : undefined)
        rockets.splice(i, 1)
      }
    }

    const dragFactor = Math.pow(0.96, dt * 60)
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]
      if (!s) continue
      s.age += dt
      if (s.age >= s.life) {
        sparks.splice(i, 1)
        continue
      }
      const stepDrag = Math.pow(s.drag, dt * 60)
      s.vx *= stepDrag
      s.vy = s.vy * dragFactor + s.gravity * dt
      s.x += s.vx * dt
      s.y += s.vy * dt
      s.trail.push({ x: s.x, y: s.y })
      if (s.trail.length > 9) s.trail.shift()

      const lifeRatio = 1 - s.age / s.life
      const flicker = s.twinkle && lifeRatio < 0.45 ? 0.55 + 0.45 * Math.sin(s.age * 38) : 1
      const alpha = lifeRatio * lifeRatio * flicker

      if (s.trail.length > 1) {
        for (let t = 1; t < s.trail.length; t++) {
          const prev = s.trail[t - 1]
          const curr = s.trail[t]
          if (!prev || !curr) continue
          const segRatio = t / s.trail.length
          ctx.strokeStyle = s.color
          ctx.globalAlpha = alpha * segRatio * 0.82
          ctx.lineWidth = s.size * segRatio * 1.25
          ctx.lineCap = "round"
          ctx.beginPath()
          ctx.moveTo(prev.x, prev.y)
          ctx.lineTo(curr.x, curr.y)
          ctx.stroke()
        }
      }

      ctx.fillStyle = s.color
      ctx.globalAlpha = alpha * 0.45
      ctx.beginPath()
      ctx.arc(s.x, s.y, s.size * 2.1, 0, Math.PI * 2)
      ctx.fill()

      ctx.fillStyle = "#fffdf4"
      ctx.globalAlpha = alpha * 0.96
      ctx.beginPath()
      ctx.arc(s.x, s.y, s.size * 0.78, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()

    const canRecycle = elapsedSec < stopSpawningSec + 0.35
    for (let i = confetti.length - 1; i >= 0; i--) {
      const c = confetti[i]
      if (!c) continue
      c.swayPhase += c.swaySpeed * dt
      c.angle += c.spin * dt
      c.flip += c.flipSpeed * dt
      c.x += (c.vx + Math.sin(c.swayPhase) * c.swayAmp) * dt
      c.y += c.vy * dt

      if (c.y > height + 24) {
        if (canRecycle && confetti.length <= targetConfetti()) {
          confetti[i] = createConfetti(false)
        } else {
          confetti.splice(i, 1)
        }
        continue
      }

      const flipScale = Math.cos(c.flip)
      const scaleY = Math.max(0.24, Math.abs(flipScale))
      const edgeFade = c.y > height * 0.84 ? Math.max(0, 1 - (c.y - height * 0.84) / (height * 0.2)) : 1

      ctx.save()
      ctx.translate(c.x, c.y)
      ctx.rotate(c.angle)
      ctx.scale(1, scaleY)
      ctx.fillStyle = c.color
      ctx.globalAlpha = c.opacity * edgeFade

      if (c.shape === "star") {
        drawFivePointStar(ctx, c.size)
      } else if (c.shape === "ellipse") {
        ctx.beginPath()
        ctx.ellipse(0, 0, c.size * 0.88, c.size * 0.5, 0, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.fillRect(-c.size * 0.75, -c.size * 0.3, c.size * 1.5, c.size * 0.6)
      }
      ctx.restore()
    }

    frameId = sched.requestFrame(tick)
  }

  frameId = sched.requestFrame(tick)

  return () => {
    disposed = true
    if (frameId !== null) {
      sched.cancelFrame(frameId)
      frameId = null
    }
    window.removeEventListener("resize", resize)
    ctx.clearRect(0, 0, width, height)
  }
}
