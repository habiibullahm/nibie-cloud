// Local-only unified preview for inspecting Starter Free before/at/after 2027-01-01 00:00 WIB (#222, #186).
// Zero production code changes: injects a Date offset shim on local HTML responses only.
// Usage: NEXT_PUBLIC_CONTACT_EMAIL=contact@example.invalid pnpm --dir e2e build:t0 && node scripts/local-cutoff-preview.mjs

import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { readFile, stat } from "node:fs/promises"
import { createServer, request as httpRequest } from "node:http"
import { extname, join, normalize, resolve } from "node:path"

if (process.env.NODE_ENV === "production") throw new Error("Local preview only.")

const landingRoot = resolve("apps/landing/out")
const webDir = resolve("apps/web")
const webBuildId = join(webDir, ".next/BUILD_ID")
if (!existsSync(landingRoot) || !existsSync(webBuildId)) {
  console.error("Missing builds. Run first: NEXT_PUBLIC_CONTACT_EMAIL=contact@example.invalid pnpm --dir e2e build:t0")
  process.exit(1)
}

const PORT = Number(process.env.PORT ?? 3400)
const WEB_PORT = Number(process.env.PREVIEW_WEB_PORT ?? 3102)
const COOKIE = "nibie_preview_clock"
const INST = "4f2a91c8-6b1e-4c1a-9d3e-0a7c5e2b1f01"

const CLOCKS = {
  before: { label: "Before cutoff (2026-12-31 23:55 WIB)", ms: Date.parse("2026-12-31T23:55:00+07:00") },
  cutoff: { label: "Exact cutoff (2027-01-01 00:00 WIB)", ms: Date.parse("2027-01-01T00:00:00+07:00") },
  after: { label: "After cutoff (2027-01-01 00:05 WIB)", ms: Date.parse("2027-01-01T00:05:00+07:00") },
  rollover: { label: "Live 5s rollover (23:59:55 -> 00:00:00 WIB)", ms: Date.parse("2026-12-31T23:59:55+07:00") },
  live: { label: "System clock (live)", ms: null },
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
}

const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(WEB_PORT)], {
  cwd: webDir,
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_PUBLIC_HERMES_API_MODE: "mock",
    NEXT_PUBLIC_HERMES_API_URL: "",
    NEXT_PUBLIC_SUPABASE_URL: "",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
    NEXT_TELEMETRY_DISABLED: "1",
    HERMES_ADMIN_TOKEN: "",
  },
})

const stopChild = () => {
  if (!child.killed) child.kill("SIGTERM")
}
process.on("SIGINT", () => {
  stopChild()
  process.exit(0)
})
process.on("SIGTERM", () => {
  stopChild()
  process.exit(0)
})
process.on("exit", stopChild)

function parseCookie(header, name) {
  for (const part of (header ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=")
    if (k === name) return decodeURIComponent(v.join("="))
  }
  return null
}

function resolveClock(url, cookieHeader) {
  const param = url.searchParams.get("clock")
  if (param && param in CLOCKS) return { key: param, setCookie: true }
  const saved = parseCookie(cookieHeader, COOKIE)
  if (saved && saved in CLOCKS) return { key: saved, setCookie: false }
  return { key: "before", setCookie: false }
}

function clockShim(clockKey) {
  const target = CLOCKS[clockKey]
  if (!target || target.ms === null) return ""
  // Ticks forward from the simulated anchor so timers and open-tab rollover work naturally.
  return `<script>(function(){var R=Date,a=${target.ms},t=R.now(),o=function(){return a+(R.now()-t)};function D(){if(!(this instanceof D))return new R(o()).toString();if(arguments.length===0)return new R(o());return new (Function.prototype.bind.apply(R,[null].concat([].slice.call(arguments))))()}D.prototype=R.prototype;D.now=o;D.UTC=R.UTC;D.parse=R.parse;window.Date=D;})();</script>`
}

function injectShim(html, clockKey) {
  const shim = clockShim(clockKey)
  if (!shim) return html
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => `${m}${shim}`)
  return `${shim}${html}`
}

async function isFile(p) {
  try {
    return (await stat(p)).isFile()
  } catch {
    return false
  }
}

function hubHtml(currentClock) {
  const views = [
    ["1. Homepage pricing", "/#harga"],
    ["2. /harga", "/harga"],
    ["3. Deploy plan selection (new user)", "/dashboard/deploy?scenario=new-user"],
    ["3b. Deploy (previously used trial)", "/dashboard/deploy?scenario=trial-used"],
    ["3c. Deploy (?package=Starter Free)", "/dashboard/deploy?scenario=new-user&package=Starter%20Free"],
    ["4. Existing active trial upgrade", `/dashboard/instances/${INST}/billing?scenario=trial-active`],
    ["4b. Expired trial upgrade", `/dashboard/instances/${INST}/billing?scenario=trial-ended`],
    ["4c. Existing paid customer (plan change)", `/dashboard/instances/${INST}/billing?scenario=paid-active`],
    ["5. All paid plans sold out", "/dashboard/deploy?scenario=all-paid-sold-out"],
    ["6. Register page copy", "/dashboard/register"],
  ]
  const sep = (href) => (href.includes("?") ? "&" : "?")
  const rows = views
    .map(
      ([label, href]) => `<tr>
        <td>${label}</td>
        <td><a href="${href}${sep(href)}clock=before">Before (23:55)</a></td>
        <td><a href="${href}${sep(href)}clock=cutoff">Cutoff (00:00)</a></td>
        <td><a href="${href}${sep(href)}clock=after">After (00:05)</a></td>
        <td><a href="${href}${sep(href)}clock=rollover">5s Rollover</a></td>
      </tr>`
    )
    .join("")
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nibie Cloud Cutoff Preview</title>
  <style>body{font-family:system-ui,-apple-system,sans-serif;max-width:960px;margin:2rem auto;padding:0 1rem;color:#111;background:#fff;line-height:1.5}table{width:100%;border-collapse:collapse;margin-top:1rem}th,td{border:1px solid #ddd;padding:.6rem .75rem;text-align:left}a{color:#1d4ed8;text-decoration:none}a:hover{text-decoration:underline}code{background:#f3f4f6;padding:.15rem .35rem;border-radius:4px}@media(prefers-color-scheme:dark){body{background:#0b0b0c;color:#f4f4f5}th,td{border-color:#27272a}a{color:#60a5fa}code{background:#18181b}}</style>
  </head><body><h1>Nibie Cloud Starter Free Cutoff Preview</h1>
  <p>Local-only simulation. Active clock cookie: <code>${currentClock}</code> (${CLOCKS[currentClock].label}). Cutoff: <code>2027-01-01T00:00:00+07:00</code>.</p>
  <p>Click any link below (full navigation resets the simulated clock cleanly). Use <strong>5s Rollover</strong> to watch the catalog flip live across midnight WIB.</p>
  <table><thead><tr><th>View</th><th>Before</th><th>Exact Cutoff</th><th>After</th><th>Live Rollover</th></tr></thead><tbody>${rows}</tbody></table>
  <p><a href="/harga?clock=live">Reset to live system clock</a></p>
  </body></html>`
}

function proxyToWeb(req, res, url, clockKey, cookieHeader) {
  const headers = { ...req.headers, host: `127.0.0.1:${WEB_PORT}`, "accept-encoding": "identity" }
  const upstream = httpRequest(
    { hostname: "127.0.0.1", port: WEB_PORT, path: url.pathname + url.search, method: req.method, headers },
    (upRes) => {
      const outHeaders = { ...upRes.headers }
      delete outHeaders["content-security-policy"]
      delete outHeaders["content-security-policy-report-only"]
      if (cookieHeader) {
        const prev = outHeaders["set-cookie"]
        outHeaders["set-cookie"] = prev ? [...(Array.isArray(prev) ? prev : [prev]), cookieHeader] : [cookieHeader]
      }
      const ctype = String(outHeaders["content-type"] ?? "")
      if (ctype.includes("text/html")) {
        const chunks = []
        upRes.on("data", (c) => chunks.push(c))
        upRes.on("end", () => {
          const body = injectShim(Buffer.concat(chunks).toString("utf8"), clockKey)
          delete outHeaders["content-length"]
          res.writeHead(upRes.statusCode ?? 200, outHeaders)
          res.end(body)
        })
        return
      }
      res.writeHead(upRes.statusCode ?? 200, outHeaders)
      upRes.pipe(res)
    }
  )
  upstream.on("error", () => {
    res.writeHead(502, { "content-type": "text/plain; charset=utf-8" })
    res.end("Dashboard mock server is still starting. Retry in a moment.")
  })
  req.pipe(upstream)
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`)
  const { key: clockKey, setCookie } = resolveClock(url, req.headers.cookie)
  const cookieHeader = setCookie ? `${COOKIE}=${encodeURIComponent(clockKey)}; Path=/; SameSite=Lax` : null

  if (url.pathname === "/__preview") {
    res.writeHead(200, { "content-type": MIME[".html"], ...(cookieHeader ? { "set-cookie": cookieHeader } : {}) })
    res.end(hubHtml(clockKey))
    return
  }

  if (url.pathname === "/dashboard" || url.pathname.startsWith("/dashboard/")) {
    proxyToWeb(req, res, url, clockKey, cookieHeader)
    return
  }

  const path = decodeURIComponent(url.pathname)
  const rel = normalize(path).replace(/^([/\\])+/, "")
  const base = join(landingRoot, rel)
  if (!base.startsWith(landingRoot)) {
    res.writeHead(403).end()
    return
  }

  const candidates = [base, `${base}.html`, join(base, "index.html")]
  for (const c of candidates) {
    if (await isFile(c)) {
      const ext = extname(c)
      const headers = {
        "content-type": MIME[ext] ?? "application/octet-stream",
        ...(cookieHeader ? { "set-cookie": cookieHeader } : {}),
      }
      const data = await readFile(c)
      if (ext === ".html") {
        res.writeHead(200, headers)
        res.end(injectShim(data.toString("utf8"), clockKey))
        return
      }
      res.writeHead(200, headers)
      res.end(data)
      return
    }
  }

  const notFound = await readFile(join(landingRoot, "404.html")).catch(() => "Not found")
  res.writeHead(404, { "content-type": MIME[".html"] })
  res.end(typeof notFound === "string" ? notFound : injectShim(notFound.toString("utf8"), clockKey))
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Nibie Cloud cutoff preview hub: http://127.0.0.1:${PORT}/__preview`)
  console.log(`Dashboard mock upstream:        http://127.0.0.1:${WEB_PORT}/dashboard`)
})
