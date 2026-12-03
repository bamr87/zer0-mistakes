# Evidence — section topic pills ranked by post count (#656)

The grid section's filter pills were `sub_categories | sort` then `limit: 8`, so they kept the first eight topics alphabetically. On `/news/technology/` (22 topics) `manufacturing` (3 posts) and `strategy` (2) had no pill while one-post topics did, and `strategy` also fell off the 15-item desktop sidebar. Grid/list topic controls now rank by post count (then name), keep the caps (8 pills, 15 sidebar; configurable through `section_topics.pill_limit` / `sidebar_limit` or front matter `topics_limit`) and end the pill row with a "+N more" button that opens the full topic list.

- `01-before-after-news-technology.png` — 390px and 1280px: before, alphabetical pills (Ai, Automation, B2b, …); after, Ai, Manufacturing, Digital-transformation, Strategy first, then "+14 more"; the sidebar is ranked the same way.
- `02-viewport-matrix-news-technology.png` and `metrics.json` — the after state across six widths; page overflow is 0 before and after.

Rendered by `test/visual/pr-evidence.mjs`: BEFORE is a `jekyll build` of `a3658e0` served statically on :4001, AFTER this branch on :4000. Labels still read "Ai"/"B2b" here; that is #658, a separate PR.
