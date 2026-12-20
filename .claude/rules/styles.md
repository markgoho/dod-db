---
paths:
  - "hugo/**/*.css"
  - "hugo/**/*.scss"
---

## MANDATORY: Use Design Tokens Only

**NEVER use hard-coded values. ALWAYS use design tokens.**

### Colors

❌ FORBIDDEN: `#fff`, `white`, `black`, `rgb()`, `rgba()`, hex codes
✅ REQUIRED: `--tan-000`, `--tan-900`, `--brown-*`, `--rust-*`, `--amber-*`, `--color-action`, `--color-accent`, `--color-accent-muted`, `color-mix(in srgb, var(--tan-000) X%, transparent)`

### Spacing (padding, margin, gap)

❌ FORBIDDEN: `0.5rem`, `1rem`, `16px`, any hard-coded length
✅ REQUIRED: `--space-4xs`, `--space-3xs`, `--space-2xs`, `--space-xs`, `--space-s`, `--space-m`, `--space-l`, `--space-xl`, `--space-2xl`, `--space-3xl`

### Borders

❌ FORBIDDEN: `1px`, `2px`, `5px`, `0.25rem`, any hard-coded width/radius
✅ REQUIRED: `--border-width-sm`, `--border-width-md`, `--border-radius-sm`, `--border-radius-md`

### Typography (font-size)

❌ FORBIDDEN: `1rem`, `1.5rem`, `clamp()`, any hard-coded size
✅ REQUIRED: `--step--2`, `--step--1`, `--step-0`, `--step-1`, `--step-2`, `--step-3`, `--step-4`, `--step-5`, `--step-6`, `--font-decorative-md`, `--font-decorative-lg`

**If a needed token doesn't exist, ASK before adding it. Never hard-code.**

## Where a style goes

- Look in `hugo/assets/css/base.css` and the other shared stylesheets first (`.page-hero`, `.panel`, `.chip`, `.term-page`, `.cloud-page`, `.token-cloud`, `.token-pill`, `.episodes-grid`, `.episode-card*`). Compose those classes in the template. Add page-level styles only for something unique to that page.
- Styles are plain CSS: custom properties, classes and native nesting. Do not bring back Sass features (mixins, `@extend`, SCSS variables).
- A page section fills the site's content area. Do not cap it with `max-width` and auto margins. Put the reading measure on a named prose container (`.scholarship-question__body p`), never on a blanket `section p`, which narrows cards, tables and infographics.
- A rail or minimap pinned to the viewport uses `position: fixed` with whole-pixel offsets and size, shown by a CSS scroll-driven animation. `position: sticky` trembles at 125% and 150% display scaling on Windows; check painted frames at those ratios.

## Exception

A one-off halftone or dot-pattern background may use fixed spacing values where the pattern needs them.
