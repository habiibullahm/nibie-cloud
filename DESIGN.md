---
version: alpha
name: Nibie Cloud
description: "Minimal, intelligent, professional SaaS. Dark-neutral first: near-black and charcoal surfaces, neutral white/gray typography, restrained terracotta primary action. Compact, deliberate information hierarchy."
colors:
  primary: "#F3F4F6"
  secondary: "#9CA3AA"
  tertiary: "#AD5B3C"
  neutral: "#0B0D0F"
  on-tertiary: "#FFFFFF"
  border: "#2A2F34"
  border-strong: "#6B747C"
  card-bg: "#14171A"
  elevated: "#1B1F23"
  secondary-surface: "#24292E"
  destructive: "#B84A4A"
typography:
  h1:
    fontFamily: Bricolage Grotesque
    fontSize: 1.75rem
    fontWeight: 700
  display:
    fontFamily: Bricolage Grotesque
    fontSize: 3.25rem
    fontWeight: 700
  h2:
    fontFamily: Bricolage Grotesque
    fontSize: 2rem
    fontWeight: 700
  lead:
    fontFamily: Onest
    fontSize: 1rem
    fontWeight: 400
  body-md:
    fontFamily: Onest
    fontSize: 0.875rem
    fontWeight: 400
  section:
    fontFamily: Bricolage Grotesque
    fontSize: 1rem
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
    fontSize: 0.8125rem
    fontWeight: 400
rounded:
  sm: 4px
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
    rounded: "{rounded.md}"
    padding: "10px 16px"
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
    rounded: "{rounded.sm}"
    padding: "10px 12px"
    typography: "{typography.body-md}"
  button-secondary:
    backgroundColor: "{colors.secondary-surface}"
    textColor: "{colors.primary}"
    rounded: "{rounded.md}"
    padding: "10px 16px"
    typography: "{typography.body-md}"
  button-outline:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.primary}"
    rounded: "{rounded.md}"
    padding: "10px 16px"
    typography: "{typography.body-md}"
  button-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.on-tertiary}"
    rounded: "{rounded.md}"
    padding: "10px 16px"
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

Nibie Cloud is a managed hosting control plane for Hermes AI agents: one dedicated, isolated container per customer. The interface is a quiet, dense operations console. Near-black (#0B0D0F) and charcoal (#14171A, #1B1F23) surfaces carry neutral white/gray text. Terracotta (#AD5B3C) marks the single highest-emphasis action on a screen; everything else stays neutral. Compact 4px-based spacing, hairline borders, no decorative gradients, glassmorphism or heavy shadows.

## Colors

The palette is rooted in semantic tokens. Use the role (e.g. `{colors.primary}`) — never the hex literal — when authoring components.

- **primary (#F3F4F6)**
- **secondary (#9CA3AA)**
- **tertiary (#AD5B3C)**
- **neutral (#0B0D0F)**
- **on-tertiary (#FFFFFF)**
- **border (#2A2F34)**
- **border-strong (#6B747C)**
- **card-bg (#14171A)**
- **elevated (#1B1F23)**
- **secondary-surface (#24292E)**
- **destructive (#B84A4A)**

### Light theme (approved 2026-11-19)

The dashboard (`apps/web`) has a theme switch; dark stays the default. The light theme redefines only these tokens and
keeps every other one (tertiary, on-tertiary, destructive), so terracotta and the destructive red are the same in both.

| Token | Dark | Light |
| --- | --- | --- |
| primary | #F3F4F6 | #111417 |
| secondary | #9CA3AA | #545C64 |
| neutral | #0B0D0F | #F6F7F8 |
| card-bg | #14171A | #FFFFFF |
| elevated | #1B1F23 | #F0F2F4 |
| secondary-surface | #24292E | #E6E9EC |
| border | #2A2F34 | #DADEE2 |
| border-strong | #6B747C | #7A838B |

Contrast in the light theme: secondary text 5.57:1 on secondary-surface (its darkest surface), border-strong 3.44:1 on
elevated, on-tertiary on tertiary 4.84:1, destructive 4.76:1 on neutral. **ink** (#0B0D0F, the dark neutral) stays the
same in both themes: hover and active shades of filled buttons and the dialog scrim mix toward it. Since Brand System
v2 (2026-12-27), the dashboard brand mark is inline SVG using `currentColor` for the body and identity blue for the
accent plane, so it adapts to light and dark themes without an ink tile.

## Typography

| Token | Font | Size | Weight |
| --- | --- | --- | --- |
| `h1` | Bricolage Grotesque | 1.75rem | 700 |
| `display` | Bricolage Grotesque | 3.25rem (2rem on phones) | 700 |
| `h2` | Bricolage Grotesque | 2rem (1.5rem on phones) | 700 |
| `lead` | Onest | 1rem | 400 |
| `body-md` | Onest | 0.875rem | 400 |
| `section` | Bricolage Grotesque | 1rem | 600 |
| `label` | Onest | 0.8125rem | 600 |
| `label-caps` | Bricolage Grotesque | 0.75rem | 600 |
| `mono` | ui-monospace, SFMono-Regular, Menlo, monospace | 0.8125rem | 400 |

Use display, h2 and lead for marketing. Use sentence case for section titles, labels and statuses in the dashboard and landing page. Keep label-caps for the docs. Reserve mono for IDs, code and technical values.

## Shared UI (#217)

Both apps consume the shadcn sources and semantic theme in `apps/cloud-ui` via a local file dependency. Keep the app import paths stable with direct re-exports. Refresh both installs after changing the package. The Updraft mark and primary action are the main brand signals. Aim for roughly 95% neutral surfaces and text.

- Use a 224px desktop navigation rail, a 56px toolbar and a 1120px content measure. Below 1024px use the navigation sheet. Use 16px phone gutters, 24px on tablets and 32–48px on the desktop.
- Group related controls 8–12px apart. Use 16px panel insets, 24–32px between tasks and 48px between marketing sections. Separate instance rows with space. Keep status next to the name and the management link aligned to the right on wide screens.
- Use a neutral filled row for the current destination, an underline for instance routes and a segmented control for in-page tabs. Keep focus visible with a 2px foreground ring and 2px offset. Use 16px Lucide controls, 12px status icons and 24px empty-state icons. Keep touch targets at least 44px.
- Use the page surface inside inputs, elevated headers for tables and tabular figures for amounts. Keep disabled controls visibly subdued. Hover raises the surface tone or strengthens the edge. Honor reduced motion.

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

Depth comes from tonal layering and hairline borders, not drop shadows. Background #0B0D0F sits lowest, card surfaces #14171A above it, elevated surfaces #1B1F23 on top. Use border #2A2F34 at 1px for all containment. Never rely on shadow or glow to signal interactivity.

## Shapes

Corner radius scale:

- `rounded.sm` — 4px
- `rounded.md` — 8px

## Components

### button-primary
- backgroundColor: `{colors.tertiary}`
- textColor: `{colors.on-tertiary}`
- rounded: `{rounded.md}`
- padding: `10px 16px`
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
- rounded: `{rounded.sm}`
- padding: `10px 12px`
- typography: `{typography.body-md}`

### button-secondary
- backgroundColor: `{colors.secondary-surface}`
- textColor: `{colors.primary}`
- rounded: `{rounded.md}`
- padding: `10px 16px`
- typography: `{typography.body-md}`

### button-outline
- backgroundColor: `{colors.neutral}`
- textColor: `{colors.primary}`
- rounded: `{rounded.md}`
- padding: `10px 16px`
- typography: `{typography.body-md}`

### button-destructive
- backgroundColor: `{colors.destructive}`
- textColor: `{colors.on-tertiary}`
- rounded: `{rounded.md}`
- padding: `10px 16px`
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
- Do use Bricolage Grotesque for headings, Onest for body/UI, and ui-monospace for code, IDs and technical values.
- Do use the named spacing scale (4,8,12,16,24,32,40,48px) and rounded.sm/md only.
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
- Approved asset (2026-11-18, updated for Brand System v2 on 2026-12-27): the Nibie Cloud Updraft mark (`brand/cloud` from `@nibie/ui`). Landing, dashboard, and docs ship matching `src/app/icon.svg`, `favicon.ico`, `icon.png`, and `apple-icon.png`, plus `mark-paper.svg` (and `apps/landing/public/brand/cloud-mark.png` staged for the two-step email swap). Identity blue (`#4CA5DE` dark, 7.18:1 on `#0B0D0F`; `#19679B` light, 5.67:1 on `#F6F7F8`) belongs only to the mark and wordmark suffix; never use it for buttons, links, or surfaces. Terracotta (`#AD5B3C`) remains the primary button accent.
