# jira Frontend Design System Upgrade — Design Spec

**Date:** 2026-09-20
**Status:** Approved
**Repo:** `me-github/jira`, `frontend/` directory

## Purpose

Upgrade `jira`'s frontend from the current flat two-token dark theme
(shipped in the previous business-redesign) to a richer, more polished
design system matching the depth used in this ecosystem's other
identity-integrated projects — specifically AutoParts's `globals.css`
(`me-github/auto-parts/src/styles/globals.css`), which has a full
spacing/shadow/radius token scale, layered surface colors, two-font
typography, and subtle motion/glow details. `jira` keeps its own blue
accent identity — this is a structural/depth upgrade, not a re-skin to
AutoParts's orange.

## Reference

`me-github/auto-parts/src/styles/globals.css` is the structural template:
three-layer surface tokens (`--bg-primary/secondary/elevated`), an accent
color with soft/medium/solidish rgba variants, a 4px-based spacing scale
(`--space-1` through `--space-20`), a radius scale (`--radius-sm` through
`--radius-xl`), a shadow scale including a colored `--shadow-glow`, two
Google Fonts (Inter for body text, Space Grotesk for headings), a radial-
gradient body background, custom scrollbar styling, and transition-based
hover states on buttons/inputs.

## Token System

Same structural shape as AutoParts, values adapted to jira's blue identity
and dark-only theme (no light/dark toggle, unlike AutoParts's two-theme
setup):

```css
--bg-primary: #0d1117
--bg-secondary: #161b22
--bg-elevated: #1c2333
--border: #30363d
--border-strong: #3d4457

--accent: #3b82f6
--accent-strong: #2563eb
--accent-soft: rgba(59, 130, 246, 0.14)
--accent-medium: rgba(59, 130, 246, 0.32)
--accent-solidish: rgba(59, 130, 246, 0.92)

--text-primary: #e6edf3
--text-secondary: #8b949e
--text-tertiary: #6e7681

--error: #f85149
--success: #3fb950

--radius-sm: 6px
--radius: 10px
--radius-lg: 14px
--radius-xl: 20px

--shadow-sm: 0 1px 3px rgba(0, 0, 0, 0.3)
--shadow-md: 0 4px 18px rgba(0, 0, 0, 0.32), 0 1px 2px rgba(0, 0, 0, 0.22)
--shadow-lg: 0 14px 44px rgba(0, 0, 0, 0.4), 0 2px 10px rgba(0, 0, 0, 0.26)
--shadow-glow: 0 0 0 1px var(--accent-medium), 0 8px 30px var(--accent-soft)

--font-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif
--font-display: 'Space Grotesk', 'Inter', -apple-system, sans-serif

--space-1 through --space-20 (same 4px-based scale as AutoParts)
```

No light-mode token block — jira stays dark-only, unlike AutoParts's
`[data-theme='carvana']` light variant. That's out of scope here.

## Visual Details

- Body gets a subtle radial-gradient background (blue-tinted, replacing
  AutoParts's apricot/gold gradient) instead of a flat color.
- `h1`-`h4` use `--font-display` (Space Grotesk), `letter-spacing: -0.02em`.
- Buttons transition `opacity`+`box-shadow` on hover (matching AutoParts's
  `transition: opacity 0.15s ease, box-shadow 0.15s ease` pattern) instead
  of the current flat `border-color` swap.
- Inputs get a `box-shadow: 0 0 0 3px var(--accent-soft)` focus ring
  (already present in the current CSS, kept, using the new token name).
- Cards (`.card`) use `--bg-elevated` (a third, lighter surface layer)
  instead of reusing `--bg-secondary`, so cards visually lift off the
  sidebar/topbar which also use `--bg-secondary`.
- Custom scrollbar styling (`::-webkit-scrollbar*`) and `::selection`
  color, both matching AutoParts's approach with jira's blue tokens.
- Google Fonts loaded via `<link>` in `index.html`, same pattern as
  AutoParts: `family=Inter:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;600;700`.

## Scope

This is a CSS-and-fonts-only upgrade. No JSX structural changes, no new
components, no behavior changes. Every existing test must keep passing
unmodified (same constraint as the prior redesign — tests select by
label/role/text, never by CSS class or computed style).

## Out of Scope

- No light-mode theme (AutoParts has one via `[data-theme='carvana']`;
  jira does not need one per this spec).
- No new components or pages.
- No change to the sidebar+topbar layout structure itself, only its
  surface color layering.
