---
version: alpha
name: Nibie Cloud
description: "Minimal, intelligent, professional SaaS. System appearance by default: near-black and charcoal surfaces, neutral white/gray typography, restrained terracotta primary action. Compact, deliberate information hierarchy."
colors:
  primary: "#EDEDED"
  secondary: "#A3A3A3"
  tertiary: "#AD5B3C"
  neutral: "#0A0A0A"
  on-tertiary: "#FFFFFF"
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
    backgroundColor: "{colors.tertiary}"
    textColor: "{colors.on-tertiary}"
    rounded: "{rounded.control}"
    padding: "4px 12px"
    typography: "{typography.body-md}"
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
    typography: "{typography.body-md}"
  button-outline:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.primary}"
    rounded: "{rounded.control}"
    padding: "4px 12px"
    typography: "{typography.body-md}"
  button-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.on-tertiary}"
    rounded: "{rounded.control}"
    padding: "4px 12px"
    typography: "{typography.body-md}"
  muted-text:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.secondary}"
    rounded: "{rounded.sm}"
    padding: 0
    typography: "{typography.body-md}"
  border-demo:
    backgroundColor: "{colors.border}"
    textColor: "{colors.on-tertiary}"
    rounded: "{rounded.sm}"
    padding: 1px
    typography: "{typography.body-md}"
  border-strong-demo:
    backgroundColor: "{colors.border-strong}"
    textColor: "{colors.on-tertiary}"
    rounded: "{rounded.sm}"
    padding: 1px
    typography: "{typography.body-md}"
---

# Nibie Cloud

## Overview

Nibie Cloud is a managed hosting control plane for Hermes AI agents: one dedicated, isolated container per customer. The interface is a quiet, dense operations console. Near-black (#0A0A0A) and charcoal (#111111, #181818) surfaces carry neutral white/gray text. Terracotta (#AD5B3C) marks the single highest-emphasis action on a screen; everything else stays neutral. Compact 4px-based spacing, hairline borders, no decorative gradients, glassmorphism or heavy shadows.

## Colors

The palette is rooted in semantic tokens. Use the role (e.g. `{colors.primary}`) — never the hex literal — when authoring components.

- **primary (#EDEDED)**
- **secondary (#A3A3A3)**
- **tertiary (#AD5B3C)**
- **neutral (#0A0A0A)**
- **on-tertiary (#FFFFFF)**
- **border (#303030)**
- **border-strong (#6B747C)**
- **card-bg (#111111)**
- **elevated (#181818)**
- **secondary-surface (#242424)**
- **destructive (#B84A4A)**

### Light theme (approved 2026-11-19)

Both apps default to System. The shared switch saves Light, Dark or System under `nibie.theme`. The head script resolves the palette before paint and tracks OS changes only in System mode. The light theme redefines only these tokens and
keeps every other one (tertiary, on-tertiary, destructive), so terracotta and the destructive red are the same in both.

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

**ink** (#0A0A0A, the dark neutral) stays the
same in both themes: hover and active shades of filled buttons and the dialog scrim mix toward it. Since Brand System
v2 (2026-12-27), the dashboard brand mark is inline SVG using `currentColor` for the body and identity blue for the
accent plane, so it adapts to light and dark themes without an ink tile.

## Typography

| Token | Font | Size | Weight |
| --- | --- | --- | --- |
| `h1` | Onest | 1.375rem | 600 |
| `display` | Bricolage Grotesque | `clamp(2.15rem, 5.2vw + 0.6rem, 4.75rem)` | 600 |
| `h2` | Onest | 1.75rem (1.5rem on phones) | 600 |
| `lead` | Onest | 1rem | 400 |
| `body-md` | Onest | 0.875rem | 400 |
| `section` | Onest | 0.875rem | 600 |
| `label` | Onest | 0.8125rem | 600 |
| `label-caps` | Bricolage Grotesque | 0.75rem | 600 |
| `mono` | ui-monospace, SFMono-Regular, Menlo, monospace | 0.75rem | 400 |

Use display, h2 and lead for marketing. Use sentence case for section titles, labels and statuses in the dashboard and landing page. Keep label-caps for the docs. Reserve mono for IDs, code and technical values.

## Shared UI (#217)

Both apps consume the shadcn sources and semantic theme in `apps/cloud-ui` via a local file dependency. Keep the app import paths stable with direct re-exports. Refresh both installs after changing the package. The Updraft mark and primary action are the main brand signals. Aim for roughly 95% neutral surfaces and text.

- Use a 208px desktop navigation rail, a 48px toolbar and a 1200px content measure. Below 1024px use the navigation sheet. Use 16px phone gutters, 24px on larger screens.
- Group related controls 8–12px apart. Use 16px panel and dialog insets, 24–32px between tasks and 48px vertical padding for landing sections. Use 8px vertical padding and a hairline divider between instance rows. Keep status next to the name and the management link aligned to the right on wide screens.
- Use a neutral filled row for the current destination, an underline for instance routes and a segmented control for in-page tabs. Keep focus visible with a 2px foreground ring and 2px offset. Use 16px Lucide controls, 12px status icons and 24px empty-state icons. Keep touch targets at least 44px.
- Use the page surface inside inputs, elevated headers for tables and tabular figures for amounts. Keep disabled controls visibly subdued. Hover raises the surface tone or strengthens the edge. Honor reduced motion.

Compact buttons, inputs and selects use 14px text, 32px height and a 6px radius. Keep a 44px touch target. The 52px landing header stays 8px from the top while scrolling. Use the 1200px container, at least 8px on each side, the card surface, a hairline border and the 8px radius. Leave 8px below the bar before menus and scroll targets. Use the shared ResourceName and ResourceStatus in agent lists and marketing examples. Status icons use light and dark pairs: active #087443 / #47C98C, warning #806000 / #E5C454, error #B42332 / #FF818B. Neutral and busy states use muted and regular text respectively. Every icon has a visible label.

### Landing sections (#217)

Use the shared section and container with a 24px cell inset for the feature grid. Keep the steps unboxed. Main landing actions use the foreground fill and background text in both themes. Keep visible focus rings and use hover feedback for standalone links.

### Landing hero (#217)

Use the 1200px container with 40px top and 24px bottom padding. Center the display heading with unit line height and -0.045em tracking. Limit the lead to 38rem, with 16px text on phones and 18px from 640px. Keep 12px between text blocks and 20px before the actions.

Use large (40px) buttons with 16px labels, a neutral foreground fill for the primary action and an outline for pricing. Keep 24px before the 62rem-wide demo. The demo uses the same neutral action, compact dashboard sizing and resource components. Place help links below the demo, alongside benefits on desktop and underneath them on smaller screens. Underline links on hover.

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

Depth comes from tonal layering and hairline borders, not drop shadows. Background #0A0A0A sits lowest, card surfaces #111111 above it, elevated surfaces #181818 on top. Use border #303030 at 1px for all containment. Never rely on shadow or glow to signal interactivity.

## Shapes

Corner radius scale:

- `rounded.sm` — 4px
- `rounded.control` — 6px
- `rounded.md` — 8px

## Components

### button-primary
- backgroundColor: `{colors.tertiary}`
- textColor: `{colors.on-tertiary}`
- rounded: `{rounded.control}`
- padding: `4px 12px`
- typography: `{typography.body-md}`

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
- typography: `{typography.body-md}`

### button-outline
- backgroundColor: `{colors.neutral}`
- textColor: `{colors.primary}`
- rounded: `{rounded.control}`
- padding: `4px 12px`
- typography: `{typography.body-md}`

### button-destructive
- backgroundColor: `{colors.destructive}`
- textColor: `{colors.on-tertiary}`
- rounded: `{rounded.control}`
- padding: `4px 12px`
- typography: `{typography.body-md}`

### muted-text
- backgroundColor: `{colors.neutral}`
- textColor: `{colors.secondary}`
- rounded: `{rounded.sm}`
- padding: `0`
- typography: `{typography.body-md}`

### border-demo
- backgroundColor: `{colors.border}`
- textColor: `{colors.on-tertiary}`
- rounded: `{rounded.sm}`
- padding: `1px`
- typography: `{typography.body-md}`

### border-strong-demo
- backgroundColor: `{colors.border-strong}`
- textColor: `{colors.on-tertiary}`
- rounded: `{rounded.sm}`
- padding: `1px`
- typography: `{typography.body-md}`

## Do's and Don'ts

- Do read DESIGN.md before any UI work and use shadcn/ui primitives composed with these tokens.
- Do use {colors.tertiary} only for the primary action on a screen; never for decorative accents.
- Do use Bricolage Grotesque for the wordmark, Onest for body/UI, and ui-monospace for code, IDs and technical values.
- Do use the named spacing scale (4,8,12,16,24,32,40,48px) and rounded.sm, control or md only.
- Do keep WCAG AA contrast (4.5:1) for all text and expose a visible focus ring on every interactive element.
- Do communicate status with an icon or text label in addition to color.
- Do respect prefers-reduced-motion and keep every control reachable by keyboard.
- Don't introduce another component library (Ant Design, MUI, Chakra, Mantine, DaisyUI) or a parallel design system.
- Don't use pill-shaped buttons, glassmorphism, gradient fills, or heavy shadows.
- Do use {colors.border-strong} only for the boundary of input, textarea, select, the unchecked checkbox, the off-state switch track, and the outline and secondary buttons (3:1 or better on neutral, card-bg and elevated, as WCAG 1.4.11 asks of component boundaries); keep {colors.border} for decorative and structural lines.
- Don't use the terracotta or destructive colors for body text, links or backgrounds of large surfaces.
- Don't invent hex values outside the semantic token set; extend tokens instead of hard-coding.
- Don't use color alone to convey instance state; pair badges with text (active, degraded, stopped, failed).
- Exception (approved 2026-11-17): the "Continue with Google" button carries Google's own four-color "G" mark, because Google's sign-in branding requires it. It is the only third-party logo and the only non-Lucide icon; it sits inside an outline button that otherwise follows these tokens, and its colors are not tokens for any other use.
- Exception (approved 2026-12-14, updated for Brand System v2 on 2026-12-27): the landing page header and footer come from the shared Nibie package `@nibie/ui` (`^0.3.0`; lockup, Products panel, phone menu, footer with a "Produk Nibie lainnya" row), the chrome planned for every Nibie product. It is native HTML, not a second component library: it reads this file's tokens through the mapping at the end of `apps/landing/src/app/globals.css` (ivory to {colors.neutral}, ink to {colors.primary}, line to {colors.border}, brand to {colors.tertiary}), so it adds no UI color. Its lockup sets the joined `NibieCloud` wordmark in Bricolage Grotesque 600 ("Nibie" in neutral foreground, "Cloud" in identity blue `#4CA5DE` dark / `#19679B` light).
- Approved asset (2026-11-18, updated for Brand System v2 on 2026-12-27): the Nibie Cloud Updraft mark (`brand/cloud` from `@nibie/ui`). Landing, dashboard, and docs ship matching `src/app/icon.svg`, `favicon.ico`, `icon.png`, and `apple-icon.png`, plus `mark-paper.svg` (and `apps/landing/public/brand/cloud-mark.png` staged for the two-step email swap). Identity blue (`#4CA5DE` dark, on `#0A0A0A`; `#19679B` light, on `#FAFAFA`) belongs only to the mark and wordmark suffix; never use it for buttons, links, or surfaces. Terracotta (`#AD5B3C`) remains the primary button accent.
