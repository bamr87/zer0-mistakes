# Evidence — section topic labels (#658)

Section pages printed every topic as `{{ subcat | capitalize }}`, and Liquid's `capitalize` lowercases everything after the first letter: `ai` read "Ai", `b2b` "B2b", `edge-ai` "Edge-ai", and the tutorial magazine headings read "Css", "Docker". The fix renders a tag as authored, or its label from `_data/tag_labels.yml` (`_includes/components/tag-label.html`); the demo maps `ai: AI`, `b2b: B2B`, `edge-ai: Edge AI`.

- `01-before-after-news-technology.png` — the grid section at 390px and 1280px: the filter pills and the desktop sidebar read "AI", "B2B", "Edge AI" after, and unmapped tags (`automation`, `content-operations`) keep their authored text.
- `03-before-after-news-tutorial.png` — the magazine section: subcategory headings read the tag as written.
- `02-`/`04-viewport-matrix-*.png` and `metrics.json` — the after state across six widths; page overflow is 0 before and after at every width.

Rendered by `test/visual/pr-evidence.mjs` (base `origin/main` on :4001 against this branch on :4000).
