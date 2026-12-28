# social-preview-raster — visual evidence

Evidence for [#696](https://github.com/bamr87/zer0-mistakes/issues/696) and its fix in [#698](https://github.com/bamr87/zer0-mistakes/pull/698): SVG covers no longer become `og:image` / `twitter:image`.

## The bug

`_includes/content/seo.html` copied `page.preview`, `page.header.og_image` or `site.og_image` into the social image tags without looking at the file type. When that file is an SVG, the tag points at an `image/svg+xml` response. The large link-preview consumers accept only raster images for `og:image`, so the page shares with no picture. lifehacker.dev ships an SVG site banner and SVG section covers, so most of its pages were affected.

The fix resolves an SVG to the first configured raster URL: `page.preview_raster`, `page.og_image`, a raster `page.preview`, `site.og_image_raster`, then `site.og_image`. If none is a PNG, JPEG, WebP or GIF, the theme leaves its social image tags out. The page still displays the SVG.

## What the images show

The change is in `<head>`, so the montages show what a link-preview consumer receives. Two builds were compared: `main` @ `106ea33` (BEFORE, served on :4001) and #698 @ `75ad7f1` (AFTER, served on :4000). Both builds use the same consumer overlay and fixture page, described under [Regenerate](#regenerate).

- `01-share-cards.png`: a neutral, simulated link-preview card for each route,
  BEFORE over AFTER. The card draws the `og:image` only when it is served as a raster type.
  - `/faq/` has no `preview`, so it falls back to the SVG site banner. BEFORE
    shows no image. AFTER shows `site.og_image_raster` (`wizard-on-journey.png`).
  - `/social-preview-fixture/` has `preview:` set to an SVG and a
    `preview_raster` PNG. BEFORE shows no image. AFTER shows the PNG companion.
  - `/docs/features/preview-image-generator/` already has a PNG `preview` and
    is the control. It is identical on both sides.
- `02-head-tags.png`: the `og:image` path, whether `twitter:image` matches it,
  and the `Content-Type` that path is actually served with. Each tag was fetched from the site under test.
- `03-on-page-cover.png`: the fixture page's top at 390px and 1280px, BEFORE
  over AFTER. The intro banner draws the same `sunrise.svg` cover on both sides. Only the metadata changed.

## Metrics

From [`metrics.json`](./metrics.json):

| Route | BEFORE `og:image` | AFTER `og:image` | Raster-only consumer |
|---|---|---|---|
| `/faq/` | `…/gradients/sunrise.svg` (`image/svg+xml`) | `…/wizard-on-journey.png` (`image/png`) | no image → image |
| `/social-preview-fixture/` | `…/gradients/sunrise.svg` (`image/svg+xml`) | `…/previews/ai-preview-image-generator.png` (`image/png`) | no image → image |
| `/docs/features/preview-image-generator/` | `…/previews/ai-preview-image-generator.png` | unchanged | image → image |

On every route and side there is exactly one `og:image` and one `twitter:image`, and the two always match.

## Regression tests

- [`../../features/social-preview-raster.spec.js`](../../features/social-preview-raster.spec.js)
  (smoke tier) checks the theme's own pages: each one emits one `og:image` that is not an SVG, is served with a raster `Content-Type`, and matches `twitter:image`. When the fixture page is present, the spec also checks that it uses the raster companion while the banner keeps the SVG. Against these two builds it passes 4/4 on #698 and fails 2/4 on `main` (`/faq/` and the fixture).
- [`../../../test_social_preview_image.rb`](../../../test_social_preview_image.rb)
  pins every Liquid fallback with fixture builds, including the no-raster case and `page.image` precedence. `test/test_core.sh` runs it as "Social Preview Image". It gives 15 assertions passing on #698 and 3 failures on `main`.

## Regenerate

The theme's own site has no SVG cover, so the builds add the consumer setup from #696. Neither file below is committed to the site.

```bash
# 1. Consumer overlay: an SVG site banner plus the new raster companion key.
cat > /tmp/consumer-overlay.yml <<'EOF'
og_image: /assets/backgrounds/gradients/sunrise.svg
og_image_raster: /assets/images/wizard-on-journey.png
EOF

# 2. Fixture page with a page-level SVG cover and its raster companion.
cat > /tmp/social-preview-fixture.md <<'EOF'
---
title: "Social preview fixture"
description: "An SVG cover with a raster companion, for the issue 696 evidence."
layout: default
permalink: /social-preview-fixture/
preview: /backgrounds/gradients/sunrise.svg
preview_raster: /images/previews/ai-preview-image-generator.png
sitemap: false
---

The cover above is an SVG. Link previews should use the PNG companion.
EOF

# 3. Build BEFORE (base) and AFTER (PR) from two worktrees.
git worktree add /tmp/wt-before origin/main
git worktree add /tmp/wt-after HEAD
for side in before after; do
  cp /tmp/social-preview-fixture.md "/tmp/wt-$side/pages/"
  (cd "/tmp/wt-$side" && bundle exec jekyll build \
    --config "_config.yml,_config_dev.yml,/tmp/consumer-overlay.yml" -d "/tmp/site-$side")
done

# 4. Serve both and render.
python3 -m http.server 4001 --bind 127.0.0.1 --directory /tmp/site-before &
python3 -m http.server 4000 --bind 127.0.0.1 --directory /tmp/site-after &
BASE_URL=http://127.0.0.1:4000 BEFORE_URL=http://127.0.0.1:4001 \
  node test/visual/social-preview-raster-evidence.mjs
```

Outside the jammy image, set `CHROMIUM_PATH` to a Chromium binary if the pinned Playwright has no browser of its own. This run used Ruby 3.3.6, the locked bundle, and `@playwright/test` 1.65.1 with Chromium from `/opt/pw-browsers`.

## Files

- `01-share-cards.png`
- `02-head-tags.png`
- `03-on-page-cover.png`
- `metrics.json`
- `CHANGELOG-snippet.txt`
