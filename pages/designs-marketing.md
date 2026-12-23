---
title: Marketing design
sub-title: The marketing layout and design, shown on a page that uses both
description: A live sample of the marketing theme design and its layout — dark page header, readable column, and an On this page rail that follows the reader
layout: marketing
theme_design: marketing
eyebrow: Theme design
preview: /images/previews/about.png
summary: "This page sets layout and theme_design to marketing in its front matter, so it shows both while the rest of the site keeps its own design."
lastmod: 2026-12-22T12:00:00.000Z
permalink: /designs/marketing/
sitemap: false
---

This is a sample page for the `marketing` theme design. The header above, the boxed summary, this column and the "On this page" rail all come from the `marketing` layout; the type, cards and buttons come from the design. Read how to use them in [Theme designs](/docs/customization/theme-designs/).

## What the header carries

The breadcrumbs, a small eyebrow label, one H1, the lead from `sub-title` (or `description`), the date from `lastmod`, and the page's `preview` image, shown whole whatever its shape. The header is always dark, and its links take the active skin's dark-mode link colour.

## A readable column

Copy sits in a column about 44 characters wide in ems, with a clear rhythm between headings. Tables scroll inside the column instead of widening the page.

| Key | Where it goes |
| --- | --- |
| `eyebrow` | Above the title |
| `summary` | The boxed summary |
| `rail` | `toc`, `contact` or `false` |

## Cards that lift when they are links

<div class="row row-cols-1 row-cols-md-2 g-4 my-2">
  <div class="col">
    <div class="card h-100">
      <div class="card-body">
        <h3 class="card-title h5"><a href="/docs/customization/theme-designs/" class="stretched-link">Read the docs</a></h3>
        <p class="card-text mb-0">The whole card is a link, so it lifts and takes the accent edge on hover.</p>
      </div>
    </div>
  </div>
  <div class="col">
    <div class="card h-100">
      <div class="card-body">
        <h3 class="card-title h5">A plain panel</h3>
        <p class="card-text mb-0">This card is not a link, so it stays still.</p>
      </div>
    </div>
  </div>
</div>

## One clear action

<p><a class="btn btn-primary btn-lg" href="/docs/customization/theme-designs/">Use this design</a></p>
