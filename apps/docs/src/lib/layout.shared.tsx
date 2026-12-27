import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared"

const CLOUD_BODY =
  "M4 38.5C4 18.5 16 5.5 32 5.5C47 5.5 57.5 16 60 31C51 18.5 35 16.5 26 28C19 37 15 44.5 5.6 44.5Q4 42 4 38.5Z"
const CLOUD_ACCENT =
  "M7.5 49.5C11.75 49.11 14.97 47.43 17.67 45.15Q18.05 44.86 18.43 44.54Q21.56 41.91 26.95 34.7Q27.95 33.35 28.7 32.37C31.65 29.27 35.07 27 40 27C52 27 58 35 58.3 43.5C48 37 42.5 44 37 51C29.5 60.5 16 61.5 7.5 49.5Z"

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      // Decorative SVG and joined display wordmark; screen readers get the official name.
      title: (
        <span className="inline-flex items-center gap-2.5 text-[var(--hc-primary)]">
          <svg aria-hidden="true" focusable="false" viewBox="0 0 64 64" width={22} height={22} className="shrink-0">
            <path fill="currentColor" fillRule="evenodd" d={CLOUD_BODY} />
            <path fill="var(--hc-identity-cloud)" fillRule="evenodd" d={CLOUD_ACCENT} />
          </svg>
          <span className="sr-only">Nibie Cloud Docs</span>
          <span aria-hidden="true" className="inline-flex items-baseline gap-1.5 font-heading text-lg leading-none font-semibold whitespace-nowrap">
            <span>
              Nibie<span style={{ color: "var(--hc-identity-cloud)" }}>Cloud</span>
            </span>
            <span className="text-xs font-medium text-[var(--hc-secondary)]">Docs</span>
          </span>
        </span>
      ),
      url: "/",
    },
    themeSwitch: { enabled: false },
    links: [{ text: "Dashboard", url: "https://cloud.nibie.app/dashboard", external: true }],
  }
}
