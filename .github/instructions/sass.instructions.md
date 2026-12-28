---
applyTo: "_sass/**,assets/css/**"
description: "Use when editing Sass partials, the main stylesheet, or layering custom CSS on top of bundled Bootstrap 5.3.3. Covers the partial hierarchy, the `!default` override pattern, and the rule against loading two Bootstraps."
date: 2026-05-18T12:00:00.000Z
lastmod: 2026-12-23T00:00:00.000Z
---

# Sass / CSS

End-user theming docs (link, don't duplicate): see `README.md` "🎨 Theming" section and [`_sass/custom.scss`](../../_sass/custom.scss) for the canonical override entry point.

## Architecture

The compiled stylesheet is [`assets/css/main.scss`](../../assets/css/main.scss) (the only file with Jekyll front matter, which triggers SCSS compilation). **It is the single assembly manifest** — every partial is `@import`ed here, in this order. **Do not reorder without testing** (the cascade depends on it):

```
tokens/index            →  Semantic design tokens (--zer0-*) — load first
core/variables          →  Bootstrap !default override surface (see Hard rule 2)
core/theme              →  CSS custom properties (light/dark/wizard, --bd-*, skins, backgrounds)
core/docs-layout        →  Trimmed Bootstrap-docs layout shell
core/docs-code-examples →  .bd-example / .bd-code-snippet chrome (split from docs-layout)
utilities/motion,focus  →  Shared reduced-motion guard + :focus-visible ring (canonical)
components/*            →  Self-contained components (cookie-banner, notes, callout,
                            search-modal, …)
layouts/*              →  Page-frame partials (landing, section, navbar-extras)
notebooks, core/nav-tree, core/sidebar-categories, core/navbar,
core/offcanvas-panels, core/obsidian   →  Core nav/content partials
custom.scss            →  Thin barrel for the "custom layer" partials (see below)
core/code-copy, core/syntax            →  Code copy button + Rouge syntax theme
designs/*              →  Theme designs (ZER0-093), LAST: each scoped to [data-theme-design="<name>"]
```

`custom.scss` is **a thin barrel, not a monolith** (it was decomposed in the design-framework refactor). It imports, in order: `layouts/_global-chrome.scss` (base resets, sticky/shadow helpers), `core/_toc.scss` (table-of-contents), `core/_sidebar-extras.scss` (sidebar/TOC active states + banner shims), `components/_ui-enhancements.scss` (Bootstrap component polish — buttons, cards, hero, motion, mobile, print), and `components/_notes-index.scss` (notes/notebooks index grids). It stays as a barrel so forks that `@import "custom"` keep working.

The design-token layer lives in `_sass/tokens/` (`_color`, `_spacing`, `_typography`, `_shadow`, `_motion`, `_breakpoints`, `_layers`, all surfaced via `tokens/_index.scss`). The theme/skin layer is in `_sass/theme/` (`_skins.scss` is a single parameterised `zer0-skin-palette` mixin — add a skin by `@include`-ing it with brand/accent/WCAG-AA link colors and an `$on-brand` text colour that reaches 4.5:1 on the brand and on its button hover/active mixes, not by copying blocks; follow the contrast contract at the top of that file, record the measured ratios beside the skin, and mirror it in `_design-system/tokens/skins.css`; `test/visual/core/skin-contrast.spec.js` checks every palette skin in light and dark; `_css-variables.scss`/`_color-modes.scss` hold the `--bd-*` docs-heritage colors; `_backgrounds`/`_background-mixins`/`_wizard-mode`). Feature partials live under `_sass/core/`; notebook-specific styles in `_sass/notebooks.scss`.

## Theme designs (`_sass/designs/`)

Two theming axes: the **skin** (`theme_skin`, `_sass/theme/_skins.scss`) is colour; the **design** (`theme_design`, `_data/theme_designs.yml`) is form: surfaces, lines, radii, shadows, type, motion, and the design's own layouts. Rules for a design partial:

- Scope every rule to `[data-theme-design="<name>"]` (set on `<html>` by `_layouts/root.html`). `classic` has no partial: it must match no rule, which `test/visual/features/theme-designs.spec.js` checks.
- Never set brand, link or text colours. Backgrounds and lines are allowed, but any new ground must keep every palette skin's link colour at 4.5:1 or better (the spec measures the desktop paper ground).
- Never quiet text with `opacity`: it lowers contrast exactly as a paler colour would, and a colour read (`getComputedStyle().color`) does not see it. Make secondary text quieter by size or weight. v1.34.0's marketing footer faded its "Powered by" row to `opacity: 0.75` and fell to 3.34:1; the spec now measures that row as painted (`measurePaintedContrast` in `test/visual/fixtures.js`).
- For an always-dark band inside a light page, read `--zer0-color-link-on-dark(-hover)`, which every palette skin publishes. Bootstrap resets links to its own blue under a nested `data-bs-theme="dark"`.
- Fluid sizes with arithmetic (`clamp(2rem, 3vw + 1rem, 3rem)`) go in custom properties: the theme's Sass compiler would try to add `vw` to `rem` in a plain declaration.

## Hard rules

1. **Never load two full Bootstraps.** Bootstrap 5.3.3 ships pre-compiled at `assets/vendor/bootstrap/css/bootstrap.min.css` and is linked from `_includes/core/head.html`. The `@import "bootstrap.scss"` line in `main.scss` is intentionally commented out. If you need a custom Bootstrap build, run `npm run css:bootstrap` and swap the `<link>` in `head.html` — do not enable both.
2. **Override Bootstrap variables with `!default`.** All variable overrides go in [`_sass/core/_variables.scss`](../../_sass/core/_variables.scss) before the (commented-out) Bootstrap import, using `$primary: $blue !default;` style so forks can override again.
3. **Prefer CSS custom properties for runtime-switchable values** (themes, color modes, wizard mode). Static design tokens stay in Sass; anything the user can toggle lives in `_sass/theme/_css-variables.scss` / `_color-modes.scss`.
4. **No inline `<style>` blocks in includes/layouts.** Add a partial under the matching folder (`_sass/components/` for a component, `_sass/core/` for nav/layout scaffolding, `_sass/layouts/` for page frames) and `@import` it from `assets/css/main.scss` at the correct slot — that file is the single assembly manifest. This keeps the cascade predictable and the bundle cacheable. Rules meant for one layout only go under that layout's body class: `_layouts/root.html` renders `<body class="zer0-bg-body zer0-layout-<name>">`, so wrap them in `:where(.zer0-layout-<name>) { … }` (see `_sass/layouts/_news.scss`) instead of letting a bare `.card` leak onto every page; `:where()` adds no specificity, so the rules keep the weight they would have unscoped. The only inline blocks allowed are those whose CSS is generated from `_config.yml` at build time (`#nanobar-theme`, `[data-zer0-bg-overrides]`, `#zer0-tokens-inline`); the quality suite's "No Inline Style Blocks" check enforces this.
5. **Fork override hook.** Forks can drop a `assets/css/user-overrides.css` file (linked from `_includes/core/head.html`) — preserve this load order when editing the head include.
6. **Bootstrap utility classes first.** Reach for `mb-3`, `d-flex`, `text-muted`, `bi-*` icons, etc. before writing custom CSS. Custom CSS is a last resort and should target a specific component class, not bare elements.

## Patterns

```scss
// _sass/core/_<feature>.scss — new feature partial
.feature-name {
  // Compose Bootstrap utilities via @extend sparingly; prefer markup classes.
  // Use CSS custom properties so theme/color-mode switches work for free:
  background-color: var(--bs-body-bg);
  color: var(--bs-body-color);
  border: 1px solid var(--bs-border-color);
}
```

Then `@import` it from `assets/css/main.scss` at the appropriate slot (components with the other `components/*`, core scaffolding with `core/*`):

```scss
@import "components/<feature>";
```

## Validate

```bash
# Sass compiles as part of the standard Jekyll build:
docker-compose exec -T jekyll bundle exec jekyll build \
  --config '_config.yml,_config_dev.yml'

# Then check the compiled output exists and is non-empty:
test -s _site/assets/css/main.css && echo "✓ main.css compiled"
```

## Common pitfalls

- **Importing a partial that doesn't end in `_<name>.scss`** silently fails on case-sensitive filesystems (CI). Match the existing naming exactly.
- **Re-defining a Bootstrap variable without `!default`** breaks downstream forks that try to override it.
- **Adding styles to `notebooks.scss`** that aren't notebook-specific — that file is auto-imported but namespaced by intent. Put general styles in a new `core/` partial.
