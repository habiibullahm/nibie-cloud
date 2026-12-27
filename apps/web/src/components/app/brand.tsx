import Link from "next/link"

const CLOUD_BODY =
  "M4 38.5C4 18.5 16 5.5 32 5.5C47 5.5 57.5 16 60 31C51 18.5 35 16.5 26 28C19 37 15 44.5 5.6 44.5Q4 42 4 38.5Z"
const CLOUD_ACCENT =
  "M7.5 49.5C11.75 49.11 14.97 47.43 17.67 45.15Q18.05 44.86 18.43 44.54Q21.56 41.91 26.95 34.7Q27.95 33.35 28.7 32.37C31.65 29.27 35.07 27 40 27C52 27 58 35 58.3 43.5C48 37 42.5 44 37 51C29.5 60.5 16 61.5 7.5 49.5Z"

/**
 * Approved Nibie Cloud Updraft mark and joined two-color wordmark (Brand System v2). The accessible name stays
 * "Nibie Cloud"; the SVG and joined display span are decorative.
 */
export function Brand({ href = "/instances" }: { href?: string }) {
  return (
    <Link
      href={href}
      aria-label="Nibie Cloud"
      className="hit-area relative flex w-fit items-center gap-2.5 rounded-sm text-foreground no-underline outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <svg aria-hidden="true" focusable="false" viewBox="0 0 64 64" width={22} height={22} className="shrink-0">
        <path fill="currentColor" fillRule="evenodd" d={CLOUD_BODY} />
        <path fill="var(--hc-identity-cloud)" fillRule="evenodd" d={CLOUD_ACCENT} />
      </svg>
      <span className="sr-only">Nibie Cloud</span>
      <span aria-hidden="true" className="font-heading text-lg leading-none font-semibold whitespace-nowrap">
        Nibie<span style={{ color: "var(--hc-identity-cloud)" }}>Cloud</span>
      </span>
    </Link>
  )
}
