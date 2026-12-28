---
title: "Site Diff"
description: "One CI job that builds a site at a pull request's base and head, compares the output, and reports which pages changed and what evidence a reviewer needs. Reusable by every fleet site."
date: 2026-12-17T00:00:00.000Z
lastmod: 2026-12-17T00:00:00.000Z
categories: [docs]
tags: [systems, ci, evidence, consumers, automation]
author: bamr87
---

# Site diff

`site-diff.yml` builds the site twice, once at the pull request's base and once at its head, and compares the two output trees. It reports which pages changed, how they changed, and what evidence a reviewer needs to look at. Because the answer comes from the built HTML, it is right whatever source file caused the change: a layout, an include, a data file, a config key or a post.

It reports and never fails a pull request for what it finds. It fails only when a build fails, because then there is nothing to compare.

## What it reports

Each changed page gets one of these kinds:

| Kind | Meaning | Evidence |
|---|---|---|
| `text` | The words a reader sees in `<body>` changed | Readable from the report |
| `markup` | The body's HTML changed but not its words (classes, layout, images, links) | The kind a screenshot catches |
| `metadata` | Only `<head>` changed (SEO tags, social images, preloads) | None visible |
| `added` / `removed` | The page is new or gone | Look at added pages |

Changed stylesheets, scripts, feeds, search indexes and images are listed separately.

From those it decides an evidence level:

- **none**: no page body changed. Head-only and data-file changes land here.
- **pages**: some page bodies changed. Look at those pages.
- **global**: a stylesheet or script changed, or more than a quarter of the pages changed visibly. Look at one page per template.

Either way it names a short list of pages to look at, one per template, so a change made through a shared include that touches 400 pages yields a handful of pages, not 400. A template is guessed from the page's structural skeleton (the tags and classes of `<main>`'s top levels and the page's `<nav>` and `<aside>`), so it needs nothing from the theme. When a stylesheet changes, no page HTML changes, so the list is topped up with one unchanged page per template.

The report appears in the job summary, as a `site-diff-report` artifact (`report.json` and `report.md`), and as one pull request comment that is updated in place on every push.

## Build noise

Two builds of the same source differ in timestamps, cache-busting query strings and build stamps. The script normalises these before comparing, so they never show as changes. Against this repository's own site, two builds of the same commit differ in 399 of 822 files, and the report shows no changed page. Add a site's own noise with the `ignore` input, one regex per line.

## Why the base is the merge commit's parent

The job checks out GitHub's merge commit for the pull request and builds its first parent as the base. The comparison is therefore "main now" against "main with this pull request merged", and commits that landed on main after the branch was cut do not appear as changes. A pull request with merge conflicts has no merge commit, so the job cannot run until the conflict is resolved.

## Using it from a fleet site

Call the workflow with the site's own build command:

```yaml
name: Site diff
on: pull_request
jobs:
  site-diff:
    uses: bamr87/zer0-mistakes/.github/workflows/site-diff.yml@main
    permissions:
      contents: read
      pull-requests: write   # the comment job only; the build job runs read-only
    with:
      build-command: bundle exec jekyll build --config _config.yml,_config_dev.yml
      base-url: https://example.com
```

| Input | Default | Use |
|---|---|---|
| `build-command` | `bundle exec jekyll build --config _config.yml` | How the site builds, run from the repository root |
| `site-dir` | `_site` | Where the build writes |
| `ruby-version` | `3.3` | `default` reads `.ruby-version` |
| `setup-command` | empty | Run once per checkout before the build, such as `npm ci` |
| `base-url` | empty | Turns changed pages into links to the live site |
| `ignore` | empty | Extra build-noise regexes, one per line |
| `comment` | `true` | Post the report as a pull request comment |
| `tool-ref` | `main` | The zer0-mistakes ref to take `scripts/ci/site_diff.py` from |

Outputs `evidence-level` and `changed-pages` let a later job act on the result, for example to take screenshots only when the level is not `none`.

Suggested build commands for the current fleet: lifehacker.dev uses `scripts/ci/build.sh` (its Pages-parity overlay build); ai-world-view and year-of-ai use `bundle exec jekyll build --config _config.yml,_config_dev.yml`; bash-365.com uses `bundle exec jekyll build --config _config.yml`.

Sites that consume the theme through `remote_theme` build both sides against the same theme `main`, so the report shows what the site's own pull request changed, not theme drift.

## Running it locally

Build twice into two folders, then compare:

```bash
bundle exec jekyll build --config _config.yml --destination /tmp/site-base   # on main
bundle exec jekyll build --config _config.yml --destination /tmp/site-head   # on your branch
python3 scripts/ci/site_diff.py /tmp/site-base /tmp/site-head
python3 scripts/ci/test_site_diff.py
```

## How it relates to the evidence scripts

The existing visual-evidence lane (`evidence-gate.yml`, `visual-evidence-autogen.yml`, `test/visual/`) asks each UI pull request to ship a regression test and committed before/after screenshots. Site diff answers the question that lane starts from, which pages changed and whether anyone needs to look, from the build output rather than from file paths. It runs beside the existing lane and replaces none of it. Retiring any part of that lane is a separate decision.
