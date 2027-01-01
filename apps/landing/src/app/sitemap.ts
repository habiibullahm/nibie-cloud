import { execFileSync } from "node:child_process"
import { readdirSync } from "node:fs"
import path from "node:path"
import type { MetadataRoute } from "next"
import { SITE } from "@/lib/site"

export const dynamic = "force-static"

const LANDING_PATHS = ["", "/en", "/harga", "/kontak", "/syarat-layanan", "/kebijakan-refund", "/kebijakan-privasi"]
const DOCS_CONTENT_DIR = path.resolve(process.cwd(), "../docs/content/docs")

function isShallowRepo(): boolean {
  try {
    return execFileSync("git", ["rev-parse", "--is-shallow-repository"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim() === "true"
  } catch {
    return true
  }
}

const SHALLOW_REPO = isShallowRepo()

function gitLastModified(filePath: string): Date | undefined {
  if (SHALLOW_REPO) return undefined
  try {
    const out = execFileSync("git", ["log", "-1", "--format=%cI", "--", filePath], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim()
    if (!out) return undefined
    const date = new Date(out)
    return Number.isNaN(date.getTime()) ? undefined : date
  } catch {
    return undefined
  }
}

function collectDocsFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...collectDocsFiles(fullPath))
    } else if (entry.isFile() && /\.(mdx|md)$/i.test(entry.name)) {
      files.push(fullPath)
    }
  }
  return files
}

function docsFileToPath(filePath: string): string {
  const relative = path.relative(DOCS_CONTENT_DIR, filePath)
  const segments = relative
    .split(path.sep)
    .filter((segment) => !(segment.startsWith("(") && segment.endsWith(")")))
  const last = segments[segments.length - 1]
  if (last) {
    const withoutExt = last.replace(/\.(mdx|md)$/i, "")
    if (withoutExt === "index") {
      segments.pop()
    } else {
      segments[segments.length - 1] = withoutExt
    }
  }
  return segments.length > 0 ? `/docs/${segments.join("/")}` : "/docs"
}

function docsEntries(): MetadataRoute.Sitemap {
  const files = collectDocsFiles(DOCS_CONTENT_DIR)
  const byUrl = new Map<string, MetadataRoute.Sitemap[number]>()
  for (const filePath of files) {
    const urlPath = docsFileToPath(filePath)
    const url = `${SITE.url}${urlPath}`
    if (byUrl.has(url)) continue
    const lastModified = gitLastModified(filePath)
    byUrl.set(url, lastModified ? { url, lastModified } : { url })
  }
  return [...byUrl.values()].sort((a, b) => a.url.localeCompare(b.url))
}

export default function sitemap(): MetadataRoute.Sitemap {
  const landingEntries: MetadataRoute.Sitemap = LANDING_PATHS.map((p) => ({ url: `${SITE.url}${p}` }))
  return [...landingEntries, ...docsEntries()]
}
