# Evidence — graph views read a generated graph.json

Before/after proof that the full graph (`/docs/obsidian/graph/` layout, `_includes/obsidian/full-graph.html`) and the local graph panel (`_includes/navigation/local-graph.html`) draw a site's Markdown links when the site ships `assets/data/graph.json`. The site is the year-of-ai `2008` member (baseurl `/2008`), built twice with the same content and the same `graph.json` (produced by year-of-ai's `scripts/build-graph.rb`, schema `graph/v1`): BEFORE renders with the theme's `main`, AFTER with this branch. [`obsidian-graph-data-evidence.mjs`](../../obsidian-graph-data-evidence.mjs) drives both builds and composes the images.

| Image | What it shows |
| --- | --- |
| `01-full-graph-before-after.png` | Full graph. BEFORE: "0 of 79 pages · 0 links · 0 broken" — the member's articles link with Markdown links, and `wiki-index.json` only carries `[[wiki-link]]` edges, so every node is an orphan and the default "hide orphans" view is empty. AFTER: "84 of 85 pages · 353 links · 0 broken", nodes coloured by news section, one filter toggle per section. |
| `02-local-graph-after.png` | Local graph panel on `/2008/news/people/usain-bolt/`. BEFORE: the panel never left "Loading graph..." (the page had no edges, so it was hidden). AFTER: "10 pages · 9 links" — the article, the pages it links to and the pages that link to it. |

`metrics.json` records nodes, edges, the stats line, the emitted `OBSIDIAN_CONFIG.graphDataUrl` (none → `/2008/assets/data/graph.json`) and every data request per state.

How it works: `_includes/components/js-cdn.html` sets `OBSIDIAN_CONFIG.graphDataUrl` only when `site.static_files` holds `obsidian.graph_data` (default `/assets/data/graph.json`; `false` opts out), so a site without the file emits nothing and requests nothing new. The new loader `assets/js/obsidian-graph-data.js` turns `graph/v1` into the wiki-index entry shape the two renderers already read (`url`, `title`, `collection` = section, `outgoing`), and falls back to `wiki-index.json` when `graph.json` is missing, fails or is empty. The renderers are otherwise unchanged.

Regression tests: `test/test_graph_data.js` (7 unit tests of the adapter and fallback, run by `test/test_obsidian.sh`) and [`test/visual/features/obsidian-graph-data.spec.js`](../../features/obsidian-graph-data.spec.js) (3 Playwright tests on the theme's own graph page with a mocked `graph.json`: edges and section filters drawn; unusable file falls back to the wiki index; no file, no `graphDataUrl`, no request). The existing `obsidian-graph.spec.js` passes unchanged.
