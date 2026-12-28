---
lastmod: 2026-12-22T12:00:00.000Z
title: Theme designs
description: Pick a whole design for your site, not just its colours — classic, marketing or desktop — and combine it with any skin in light or dark mode.
layout: default
categories:
    - docs
    - customization
tags:
    - css
    - scss
    - styles
    - skins
    - designs
permalink: /docs/customization/theme-designs/
difficulty: beginner
estimated_reading_time: 6 minutes
sidebar:
    nav: docs
---

# Theme designs

zer0-mistakes themes a site along two axes:

| Axis | Key | What it changes | Choices |
| --- | --- | --- | --- |
| Skin | `theme_skin` | Colour: brand, links, buttons, tints | `air`, `aqua`, `dirt`, `neon`, `mint`, `plum`, `sunrise` |
| Design | `theme_design` | Form: surfaces, shape, type, shadow, motion, and the design's own layouts | `classic`, `marketing`, `desktop` |

The visitor's colour mode (light or dark) applies on top. Every design works with every skin in both modes, because a design never sets brand, link or text colours: those stay the skin's, and the skins' contrast contract still holds.

## Choose a design

Set it for the whole site in `_config.yml`:

```yaml
theme_skin   : "aqua"
theme_design : "marketing"   # "classic", "marketing", "desktop"
```

Or for one page, in its front matter:

```yaml
---
title: Pricing
theme_design: marketing
---
```

The value lands on `<html data-theme-design="…">`, and each design's rules are scoped to it. `classic` is the default and adds no rules, so a site that never sets the key renders exactly as before.

## The designs

### Classic

The documentation look the theme has always had: Bootstrap docs chrome, sidebars, and article metadata. Best for docs, notes and blogs.

### Marketing

A look for the pages a reader sees before they buy, book or sign up: heavy, tight headings; cards with a hairline edge that lift when the whole card is a link; rounder, bolder buttons; and a footer that leads with your own details and puts the "Powered by" credits on a quiet line beneath them. It came from the BASH Consulting site redesign.

It ships with a layout made for it, `marketing`. See it on the [marketing demo page](/designs/marketing/).

```yaml
---
layout: marketing
title: Cloud migration
sub-title: Move off ageing servers without stopping the business
eyebrow: Service          # or set `eyebrow` on the collection in _config.yml
preview: /images/previews/cloud.png
summary: One plan, one cut-over weekend, and the old servers switched off.
rail: toc                 # "toc" (default), "contact", or false
---
```

The layout gives the page a dark header (breadcrumbs, eyebrow, one H1, the lead, an "Updated" date from `lastmod`, and the `preview` image shown whole), a readable column, and a rail beside it:

- `rail: toc` lists the page's H2s as "On this page", highlighted by the theme's scroll spy as the reader moves. It shows on wide screens only, and only when the page has an H2.
- `rail: contact` shows contact details from `email`, `phone`, `address` and `privacy_policy_url` in `_config.yml`, at every width.
- `rail: false` drops the rail and centres the column.

The layout reads well under every design; under `marketing` the rest of the site speaks the same language.

### Desktop

An operating-system look from the bashOS desktop: a paper-cream ground, white panels with a hard offset "sticker" shadow, chunky buttons that press down, and monospace for anything the machine says (code, keys, badges, dates, breadcrumbs). See it on the [desktop demo page](/designs/desktop/).

bashOS's own orange is closest to the `sunrise` skin. Every skin's link colour keeps at least 4.5:1 contrast on the paper ground.

## Which skins pair well

`_data/theme_designs.yml` records a `pairs_with` list for each design. They are suggestions, not limits:

| Design | Suggested skins |
| --- | --- |
| `classic` | any |
| `marketing` | `aqua`, `air`, `mint` |
| `desktop` | `sunrise`, `neon`, `dirt` |

## Add a design

1. Add the design to `order` and `designs` in `_data/theme_designs.yml`.
2. Write `_sass/designs/_<name>.scss`, with every rule under `[data-theme-design="<name>"]`. Set surfaces, lines, radii, shadows, type and motion; leave brand, link and text colours to the skin. Check that every skin's link colour keeps 4.5:1 on any new background you set.
3. Import it at the end of `assets/css/main.scss`, under "Theme designs".
4. If the design has its own layout, add `_layouts/<layout>.html` with its structure in `_sass/layouts/_<layout>.scss`.

## Related

- [Styles](/docs/customization/styles/): Sass structure and the `user_overrides` hook
- [Layouts](/docs/customization/layouts/): every layout the theme ships
