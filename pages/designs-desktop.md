---
title: Desktop design
description: A live sample of the desktop theme design from bashOS — paper ground, sticker-shadow panels, press-down buttons and monospace machine text
layout: default
theme_design: desktop
lastmod: 2026-12-22T12:00:00.000Z
permalink: /designs/desktop/
sitemap: false
---

This page sets `theme_design: desktop` in its front matter, so it shows the `desktop` design while the rest of the site keeps its own. Read how to use it in [Theme designs](/docs/customization/theme-designs/).

## Panels

<div class="row row-cols-1 row-cols-md-2 g-4 my-2">
  <div class="col">
    <div class="card h-100">
      <div class="card-header">kernel.status</div>
      <div class="card-body">
        <p class="card-text">A white panel on the paper ground, with a hard offset shadow. The header strip carries a dot grid.</p>
        <span class="badge text-bg-primary">running</span> <span class="badge text-bg-secondary">pid 4012</span>
      </div>
    </div>
  </div>
  <div class="col">
    <ul class="list-group h-100">
      <li class="list-group-item">Updated <time datetime="2026-12-22">2026-12-22</time></li>
      <li class="list-group-item">Press <kbd>⌘</kbd> <kbd>K</kbd> to search</li>
      <li class="list-group-item">Run <code>zer0 doctor</code> to check a site</li>
    </ul>
  </div>
</div>

## Buttons that press down

<p>
  <button type="button" class="btn btn-primary">Open</button>
  <button type="button" class="btn btn-outline-secondary">Details</button>
  <button type="button" class="btn btn-secondary" disabled>Disabled</button>
</p>

## Machine text in monospace

```bash
$ bundle exec jekyll build
      Generating... done in 8.5 seconds.
```

<div class="alert alert-info" role="alert">Alerts, list groups, dropdowns and dialogs take the same sticker.</div>

<form class="row g-2 my-3" onsubmit="return false">
  <div class="col-sm-8"><label class="visually-hidden" for="desktop-demo-input">Command</label><input id="desktop-demo-input" class="form-control" placeholder="Type a command"></div>
  <div class="col-sm-4"><button class="btn btn-primary w-100" type="submit">Run</button></div>
</form>
