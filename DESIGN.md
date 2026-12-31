---
version: alpha
name: Nibie Cloud
description: "Shared neutral controls, typography and adaptive themes for Nibie Cloud hosting and its dashboard."
colors:
  primary: "#EDEDED"
  secondary: "#A3A3A3"
  neutral: "#0A0A0A"
  on-destructive: "#FFFFFF"
  border: "#303030"
  border-strong: "#6B747C"
  card-bg: "#111111"
  elevated: "#181818"
  secondary-surface: "#242424"
  destructive: "#B84A4A"
typography:
  h1:
    fontFamily: Onest
    fontSize: 1.375rem
    fontWeight: 600
  display:
    fontFamily: Bricolage Grotesque
    fontSize: 4.75rem
    fontWeight: 600
  h2:
    fontFamily: Onest
    fontSize: 1.75rem
    fontWeight: 600
  lead:
    fontFamily: Onest
    fontSize: 1rem
    fontWeight: 400
  control:
    fontFamily: Onest
    fontSize: 0.875rem
    fontWeight: 500
  control-lg:
    fontFamily: Onest
    fontSize: 1rem
    fontWeight: 500
  body-md:
    fontFamily: Onest
    fontSize: 0.875rem
    fontWeight: 400
  section:
    fontFamily: Onest
    fontSize: 0.875rem
    fontWeight: 600
  label:
    fontFamily: Onest
    fontSize: 0.8125rem
    fontWeight: 600
  label-caps:
    fontFamily: Bricolage Grotesque
    fontSize: 0.75rem
    fontWeight: 600
  mono:
    fontFamily: ui-monospace, SFMono-Regular, Menlo, monospace
    fontSize: 0.75rem
    fontWeight: 400
rounded:
  sm: 4px
  control: 6px
  md: 8px
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  xl2: 32px
  xl3: 40px
  xl4: 48px
components:
  table-header:
    backgroundColor: "{colors.elevated}"
    textColor: "{colors.secondary}"
    typography: "{typography.label}"
    padding: "0 16px"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.neutral}"
    rounded: "{rounded.control}"
    padding: "4px 12px"
    typography: "{typography.control}"
  card:
    backgroundColor: "{colors.card-bg}"
    textColor: "{colors.primary}"
    rounded: "{rounded.md}"
    padding: 16px
    typography: "{typography.body-md}"
  input:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.primary}"
    rounded: "{rounded.control}"
    padding: "4px 12px"
    typography: "{typography.body-md}"
  button-secondary:
    backgroundColor: "{colors.secondary-surface}"
    textColor: "{colors.primary}"
    rounded: "{rounded.control}"
    padding: "4px 12px"
    typography: "{typography.control}"
  button-outline:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.primary}"
    rounded: "{rounded.control}"
    padding: "4px 12px"
    typography: "{typography.control}"
  button-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.on-destructive}"
    rounded: "{rounded.control}"
    padding: "4px 12px"
    typography: "{typography.control}"
  muted-text:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.secondary}"
    rounded: "{rounded.sm}"
    padding: 0
    typography: "{typography.body-md}"
  border-demo:
    backgroundColor: "{colors.border}"
    textColor: "{colors.on-destructive}"
    rounded: "{rounded.sm}"
    padding: 1px
    typography: "{typography.body-md}"
  border-strong-demo:
    backgroundColor: "{colors.border-strong}"
    textColor: "{colors.on-destructive}"
    rounded: "{rounded.sm}"
    padding: 1px
    typography: "{typography.body-md}"
---

# Nibie Cloud

## Overview

Nibie Cloud uses **one shared design system** (canonical components in `apps/cloud-ui`, semantic palette, typography, motion tokens, and adaptive themes) with **two contextual art directions**:

- **Landing (`apps/landing`) — Technical Editorial Minimalism:** monochrome-first, editorial typography, alternating section compositions, authentic product previews, flowing Updraft contours, and calm purposeful motion.
- **Dashboard (`apps/web`) — Refined Operational Minimalism:** flat semantic surfaces, precise alignment, compact controls, tonal separation, clear active states, semantic status indicators, and subtle functional micro-interactions without marketing decoration or entrance animations.

## Colors

The palette is rooted in semantic tokens. Use the role (e.g. `{colors.primary}`) — never the hex literal — when authoring components.

- **primary (#EDEDED)**
- **secondary (#A3A3A3)**
- **neutral (#0A0A0A)**
- **on-destructive (#FFFFFF)**
- **border (#303030)**
- **border-strong (#6B747C)**
- **card-bg (#111111)**
- **elevated (#181818)**
- **secondary-surface (#242424)**
- **destructive (#B84A4A)**

### Light theme (approved 2026-11-19)

Both apps default to System. The shared switch saves Light, Dark or System under `nibie.theme`. The head script resolves the palette before paint and tracks OS changes only in System mode. The light theme changes the following roles. Destructive actions retain their red fill and white label.

| Token | Dark | Light |
| --- | --- | --- |
| primary | #EDEDED | #171717 |
| secondary | #A3A3A3 | #525252 |
| neutral | #0A0A0A | #FAFAFA |
| card-bg | #111111 | #FFFFFF |
| elevated | #181818 | #F5F5F5 |
| secondary-surface | #242424 | #EBEBEB |
| border | #303030 | #E5E5E5 |
| border-strong | #6B747C | #7A838B |

The primary fill uses foreground and its text uses background. Checked boxes and enabled switches use this pair too. Hover and pressed states mix 90% and 80% foreground respectively with background. Ink (#0A0A0A) anchors destructive hover and the dialog scrim. Identity blue belongs to the official Cloud lockup.

## Typography

| Token | Font | Size | Weight |
| --- | --- | --- | --- |
| `h1` | Onest | 1.375rem | 600 |
| `display` | Bricolage Grotesque | `clamp(2.15rem, 5.2vw + 0.6rem, 4.75rem)` | 600 |
| `h2` | Onest | 1.75rem (1.5rem on phones) | 600 |
| `lead` | Onest | 1rem | 400 |
| `control` | Onest | 0.875rem | 500 |
| `control-lg` | Onest | 1rem | 500 |
| `body-md` | Onest | 0.875rem | 400 |
| `section` | Onest | 0.875rem | 600 |
| `label` | Onest | 0.8125rem | 600 |
| `label-caps` | Bricolage Grotesque | 0.75rem | 600 |
| `mono` | ui-monospace, SFMono-Regular, Menlo, monospace | 0.75rem | 400 |

Use Onest 400 for copy and field values, 500 for button labels and 600 for interface headings. Use h1 for dashboard page titles. The product introduction beside the sign-in form uses h2 and lead. Marketing uses display for the hero, h2 for sections and lead for supporting copy. Heading levels follow document structure independently of visual size. Use sentence case for section titles, labels and statuses in the dashboard and landing page. Keep label-caps for the docs. Reserve mono for IDs, code and technical values.

## Shared UI (#217)

Both apps consume the shadcn sources and semantic theme in `apps/cloud-ui` via a local file dependency. Keep the app import paths stable with direct re-exports. Refresh both installs after changing the package. Reuse ecosystem navigation and branding from `@nibie/ui`. Treat 95% neutral and 5% brand as a heuristic. Keep component states and sizes in the library and control layout at the point of use.

### Dashboard composition — Refined Operational Minimalism

On authentication pages, place the language switch beside the logo and inherit the saved or system theme. Center the form in its column without a separate toolbar. Allow vertical scrolling when content exceeds the viewport.

Benchmarked against Vercel Geist, Linear, Railway, and NibieRouter operational consoles. Keep operational pages flat, compact, and predictable. Establish hierarchy through tonal surface separation (`neutral`, `card-bg`, `elevated`), typography, crisp active states, and semantic status indicators rather than drop shadows or nested cards. Avoid decorative backgrounds, marketing reveal animations, and unnecessary visual depth.

- Use a 208px desktop navigation rail, a 48px toolbar and a 1200px content measure. Below 1024px use the navigation sheet. Use 16px phone gutters, 24px on larger screens.
- Group related controls 8–12px apart. Use 16px panel and dialog insets, 24–32px between tasks and 48px vertical padding for landing sections. Use 8px vertical padding and a hairline divider between instance rows. Keep status next to the name and the management link aligned to the right on wide screens.
- Use a neutral filled row for the current destination, an underline for instance routes and a segmented control for in-page tabs. Keep focus visible with a 2px foreground ring and 2px offset. Use 16px Lucide controls, 12px status icons and 24px empty-state icons. Keep touch targets at least 44px.
- Use the page surface inside inputs, elevated headers for tables and tabular figures for amounts. Keep disabled controls visibly subdued. Hover raises the surface tone or strengthens the edge using `--motion-micro` (`150ms`) and `--motion-ease`. Honor reduced motion.

Compact buttons, inputs and selects use 14px text, 32px height and a 6px radius. Large buttons use control-lg, a 40px minimum height and the same radius. Allow long labels to wrap. Keep a 44px touch target. The 52px landing header stays 8px from the top while scrolling. Use the 1200px container, at least 8px on each side, the card surface, a hairline border and the 8px radius. Leave 8px below the bar before menus and scroll targets. Use the shared ResourceName and ResourceStatus in agent lists and marketing examples. Status icons use light and dark pairs: active #087443 / #47C98C, warning #806000 / #E5C454, error #B42332 / #FF818B. Neutral and busy states use muted and regular text respectively. Every icon has a visible label.

### Landing sections (#217)

Art direction: **Technical Editorial Minimalism** (benchmarked against Linear for visual taste and motion, Vercel for precision, Railway for product storytelling, Resend for restraint, and NibieRouter for ecosystem consistency).

Use the same 1200px measure and responsive gutters. Lead with the product, frame the hero with an abstract Updraft-inspired contour backdrop that stays quiet behind the headline and guides the eye into the real dashboard preview, then alternate editorial compositions across features (hairline matrix), onboarding (unboxed numbered strip), pricing (structured cards + compact footnote and Console bar), FAQ (asymmetric 1:2 split accordion), and closing CTA (compact tonal strip). Avoid repetitive card grids, decorative clutter, or excessive prose. Main landing actions use the foreground fill and background text in both themes. Keep visible focus rings and hover/focus underline feedback for standalone links.

## Layout

Spacing scale (use the named scale; avoid arbitrary values):

- `spacing.xs` — 4px
- `spacing.sm` — 8px
- `spacing.md` — 12px
- `spacing.lg` — 16px
- `spacing.xl` — 24px
- `spacing.xl2` — 32px
- `spacing.xl3` — 40px
- `spacing.xl4` — 48px

## Elevation & Depth

Layer page, card and elevated surfaces with 1px structural borders. Use additional depth sparingly to clarify hierarchy. Always provide visible interaction cues.

## Shapes

Corner radius scale:

- `rounded.sm` — 4px
- `rounded.control` — 6px
- `rounded.md` — 8px

## Motion

All interactive and marketing motion shares one token scale in `apps/cloud-ui/theme.css`. Motion stays calm, using `opacity`, `transform`, `clip-path` and color, and honors `prefers-reduced-motion: reduce`.

| Token | Value | Role |
| --- | --- | --- |
| `--motion-micro` | `150ms` | Button hover/active, link states, icon transitions |
| `--motion-standard` | `200ms` | Navigation scroll chrome, accordion expansion, surface transitions |
| `--motion-reveal` | `460ms` | One-shot section reveals |
| `--motion-stagger` | `60ms` | Shared stagger interval |
| `--motion-distance` | `10px` | Vertical reveal translation offset |
| `--motion-ease` | `cubic-bezier(0.22, 1, 0.36, 1)` | Primary easing curve across UI and marketing |
| `--motion-ambient` | `30s` | Ultra-slow hero contour cycle |

Keep content immediately available in SSR HTML without layout shift or hydration mismatch. Section reveals run once on entry and never replay on scroll up. Never use scroll hijacking, bounce curves, typewriter effects, or aggressive parallax.

### Marketing home (#225)

The marketing home (`/` and `/en`) keeps the original Updraft contours, neutral shadows and theme-aware surfaces. Use 32px section padding and compact numbered setup rows with a sticky heading on tall desktop screens. Use the Cloud identity blue for two overlapping radial gradients behind the hero actions and demo, a subtle glow at the base of the closing section and the setup rule. Use 16% and 7% tint in Light, 32% and 13% in Dark. Over the gradient, blend 65% primary with secondary for supporting text and halve contour opacity on small screens. The footer shows localized labels for System, Light and Dark on the shared theme switch below the brand description. Keep the header switch icon-only.

Display the headline, lead, actions and disclosures at full opacity on first paint. Use native wheel, touch and trackpad scrolling. Only same-page links use a short eased scroll. Keep motion on the contours, blue glow, demo and sections below the fold.

Reuse the Updraft curves beside the feature heading and behind the closing actions. Set the feature statement in Bricolage Grotesque at 32 to 48px. Pair a labeled sample conversation with the setup list. Draw the connecting rules behind the numbers without clipping text. Keep pricing, FAQ and form controls in normal flow.

Place benefits above the preview and help links below it. Allow an 8px desktop lift and subtle perspective that settle as the demo comes into view. Short screens, mobile and reduced motion show the complete list in flow. Keep native focus and history navigation. Touch actions have a 44px minimum target.

### Landing hero (#217)

Use the 1200px container with 24px top and 16px bottom padding. Center the display heading with unit line height and -0.045em tracking. Limit the lead to 38rem, with 16px text on phones and 18px from 640px. Keep 8px between text blocks and 16px before the actions.

Use large buttons with a neutral primary action and an outline for pricing. Keep 16px before the 62rem-wide demo. The demo uses the same neutral action, compact dashboard sizing and resource components. Place help links below the demo. Underline links on hover.

## Components

### button-primary
- backgroundColor: `{colors.primary}`
- textColor: `{colors.neutral}`
- rounded: `{rounded.control}`
- padding: `4px 12px`
- typography: `{typography.control}`

### card
- backgroundColor: `{colors.card-bg}`
- textColor: `{colors.primary}`
- rounded: `{rounded.md}`
- padding: `16px`
- typography: `{typography.body-md}`

### input
- backgroundColor: `{colors.neutral}`
- textColor: `{colors.primary}`
- rounded: `{rounded.control}`
- padding: `4px 12px`
- typography: `{typography.body-md}`

### button-secondary
- backgroundColor: `{colors.secondary-surface}`
- textColor: `{colors.primary}`
- rounded: `{rounded.control}`
- padding: `4px 12px`
- typography: `{typography.control}`

### button-outline
- backgroundColor: `{colors.neutral}`
- textColor: `{colors.primary}`
- rounded: `{rounded.control}`
- padding: `4px 12px`
- typography: `{typography.control}`

### button-destructive
- backgroundColor: `{colors.destructive}`
- textColor: `{colors.on-destructive}`
- rounded: `{rounded.control}`
- padding: `4px 12px`
- typography: `{typography.control}`

### muted-text
- backgroundColor: `{colors.neutral}`
- textColor: `{colors.secondary}`
- rounded: `{rounded.sm}`
- padding: `0`
- typography: `{typography.body-md}`

### border-demo
- backgroundColor: `{colors.border}`
- textColor: `{colors.on-destructive}`
- rounded: `{rounded.sm}`
- padding: `1px`
- typography: `{typography.body-md}`

### border-strong-demo
- backgroundColor: `{colors.border-strong}`
- textColor: `{colors.on-destructive}`
- rounded: `{rounded.sm}`
- padding: `1px`
- typography: `{typography.body-md}`

## Do's and Don'ts

- Do read DESIGN.md before any UI work and use shadcn/ui primitives composed with these tokens.
- Use the shared neutral Button for primary actions. Use `ui-link` for standalone text controls with an underline on hover or keyboard focus. Keep links in running text distinguishable at rest.
- Do use Bricolage Grotesque for the wordmark and marketing display, Onest for body/UI, and ui-monospace for code, IDs and technical values.
- Do use the named spacing scale (4,8,12,16,24,32,40,48px) and rounded.sm, control or md only.
- Do keep WCAG AA contrast (4.5:1) for all text and expose a visible focus ring on every interactive element.
- Do communicate status with an icon or text label in addition to color.
- Do respect prefers-reduced-motion and keep every control reachable by keyboard.
- Don't introduce another component library (Ant Design, MUI, Chakra, Mantine, DaisyUI) or a parallel design system.
- Keep decoration purposeful and subordinate to product content.
- Do use {colors.border-strong} only for the boundary of input, textarea, select, the unchecked checkbox, the off-state switch track, and the outline and secondary buttons (3:1 or better on neutral, card-bg and elevated, as WCAG 1.4.11 asks of component boundaries); keep {colors.border} for decorative and structural lines.
- Don't use destructive colors for body text, links or backgrounds of large surfaces.
- Don't invent hex values outside the semantic token set; extend tokens instead of hard-coding.
- Don't use color alone to convey instance state; pair badges with text (active, degraded, stopped, failed).
- Exception (approved 2026-11-17): the "Continue with Google" button carries Google's own four-color "G" mark, because Google's sign-in branding requires it. It is the only third-party logo and the only non-Lucide icon; it sits inside an outline button that otherwise follows these tokens, and its colors are not tokens for any other use.
- Exception (approved 2026-12-14, updated for Brand System v2 on 2026-12-27): the landing page header and footer come from the shared Nibie package `@nibie/ui` (`^0.3.4`; lockup, search dialog, Products panel, ID/EN links, phone menu, theme switch, footer with product columns and one closing row: copyright, legal links, Nibie mark), the chrome planned for every Nibie product. It is native HTML, not a second component library: it reads this file's tokens through the mapping in `apps/cloud-ui/theme.css` (ivory to {colors.neutral}, ink to {colors.primary}, line to {colors.border}, brand to the neutral action), so it adds no UI color. Its lockup sets the joined `NibieCloud` wordmark in Bricolage Grotesque 600 ("Nibie" in neutral foreground, "Cloud" in identity blue `#4CA5DE` dark / `#19679B` light).
- Approved asset (2026-11-18, updated for Brand System v2 on 2026-12-27): the Nibie Cloud Updraft mark (`brand/cloud` from `@nibie/ui`). Landing, dashboard, and docs ship matching `src/app/icon.svg`, `favicon.ico`, `icon.png`, and `apple-icon.png`, plus `mark-paper.svg` (and `apps/landing/public/brand/cloud-mark.png` staged for the two-step email swap). Identity blue (`#4CA5DE` dark, on `#0A0A0A`; `#19679B` light, on `#FAFAFA`) belongs to the mark, wordmark suffix, and the marketing home’s Updraft contours, atmospheric gradients and setup rule; never use it for buttons, links, or interactive surfaces.
