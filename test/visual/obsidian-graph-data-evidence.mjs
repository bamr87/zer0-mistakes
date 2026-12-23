/**
 * Before/after evidence for the graph.json data source (obsidian-graph-data.js).
 * ============================================================================
 * A site whose content links pages with ordinary Markdown links (no
 * [[wiki-links]]) gets an empty graph: wiki-index.json has no edges, so the
 * full graph shows unconnected dots (hidden as orphans) and the per-page local
 * graph panel never appears. With this change the graph views read the
 * site's generated assets/data/graph.json (graph/v1) when it exists.
 *
 * The evidence uses a real consumer: the year-of-ai "2008" member site, built
 * twice from the same content and the same graph.json — once with the theme
 * at main (BEFORE) and once with this branch (AFTER).
 *
 * Reproduce:
 *   # 1. A member checkout and its graph (year-of-ai.github.io scripts/build-graph.rb):
 *   git clone --depth 1 https://github.com/year-of-ai/2008 /tmp/2008
 *   ruby <year-of-ai.github.io>/scripts/build-graph.rb --root /tmp/2008
 *   # 2. For each theme checkout (main → /tmp/m-before, this branch → /tmp/m-after):
 *   #    copy the member, overlay the theme's _layouts _includes _sass assets _data
 *   #    (as remote_theme does), add a /graph/ page that includes
 *   #    obsidian/full-graph.html, and build with remote_theme: null:
 *   bundle exec jekyll build --config _config.yml,_config_local.yml -d /tmp/m-<v>/_site_out
 *   #    then serve each so that /2008/ maps to _site_out (ports 4101 and 4102).
 *   # 3. Generate the evidence:
 *   BEFORE_URL=http://localhost:4101 AFTER_URL=http://localhost:4102 BASE_PATH=/2008 \
 *     node test/visual/obsidian-graph-data-evidence.mjs
 *
 * Writes test/visual/evidence/obsidian-graph-data/: montage, metrics.json and
 * a CHANGELOG snippet. See .github/skills/visual-evidence/SKILL.md.
 */
import { chromium } from '@playwright/test';
import fs from 'fs';
import { montage } from './evidence-kit.mjs';

const beforeUrl = process.env.BEFORE_URL || 'http://localhost:4101';
const afterUrl = process.env.AFTER_URL || 'http://localhost:4102';
const basePath = process.env.BASE_PATH || '/2008';
const graphRoute = `${basePath}/graph/`;
const articleRoute = process.env.ARTICLE_ROUTE || `${basePath}/news/people/usain-bolt/`;
const slug = 'obsidian-graph-data';
const outDir = `test/visual/evidence/${slug}`;
fs.mkdirSync(outDir, { recursive: true });

async function capture(browser, base) {
  const page = await browser.newPage();
  await page.setViewportSize({ width: 1100, height: 820 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dataRequests = [];
  page.on('response', (resp) => {
    const u = resp.url();
    if (u.includes('graph.json') || u.includes('wiki-index')) {
      dataRequests.push({ path: new URL(u).pathname, status: resp.status() });
    }
  });

  await page.goto(base + graphRoute, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.ObsidianGraph && window.ObsidianGraph.cy, null, { timeout: 30000 });
  await page.waitForTimeout(4000); // let the force layout settle
  const full = await page.evaluate(() => ({
    nodes: window.ObsidianGraph.cy.nodes().length,
    edges: window.ObsidianGraph.cy.edges().length,
    stats: document.querySelector('#obsidian-graph-stats').innerText.replace(/\s+/g, ' ').trim(),
    graphDataUrl: (window.OBSIDIAN_CONFIG || {}).graphDataUrl || null,
  }));
  const fullImg = await page.locator('#obsidian-graph-shell').screenshot();

  await page.goto(base + articleRoute, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  const local = await page.evaluate(() => {
    const el = document.querySelector('#obsidian-local-graph');
    const aside = el && el.closest('aside');
    const status = document.querySelector('[data-obsidian-local-graph-status]');
    return {
      panelAvailable: !!aside && !aside.hidden,
      status: status ? status.textContent.trim() : null,
    };
  });
  let localImg = null;
  if (local.panelAvailable) {
    await page.evaluate(() => {
      const aside = document.querySelector('#obsidian-local-graph').closest('aside');
      if (window.bootstrap && aside.classList.contains('offcanvas')) {
        window.bootstrap.Offcanvas.getOrCreateInstance(aside).show();
      }
    });
    await page.waitForTimeout(3000);
    const aside = page.locator('#obsidian-local-graph').locator('xpath=ancestor::aside[1]');
    localImg = await aside.screenshot();
  }
  await page.close();
  return { full, fullImg, local, localImg, dataRequests, errors };
}

// PW_CHROMIUM: a preinstalled Chromium when the pinned Playwright browser is absent.
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const before = await capture(browser, beforeUrl);
const after = await capture(browser, afterUrl);
console.log(`[${slug}] before: ${before.full.stats} · local=${JSON.stringify(before.local)}`);
console.log(`[${slug}] after:  ${after.full.stats} · local=${JSON.stringify(after.local)}`);

const strip = ({ fullImg, localImg, ...rest }) => rest;
fs.writeFileSync(`${outDir}/metrics.json`, JSON.stringify({
  slug, graphRoute, articleRoute,
  site: 'year-of-ai/2008 (same content and graph.json in both builds)',
  scenarios: [{ state: 'before', theme: 'main', ...strip(before) }, { state: 'after', theme: 'this branch', ...strip(after) }],
}, null, 2) + '\n');

await montage(browser, {
  title: 'Graph view on a Markdown-linked site (year-of-ai 2008) — before vs after',
  width: 1040,
  note: 'Same member content and the same assets/data/graph.json in both builds; only the theme differs.',
  rows: [
    {
      label: `❌ BEFORE — ${before.full.stats} (wiki-index has no edges; every page is an orphan, hidden by default)`,
      img: before.fullImg, w: 960,
    },
    {
      label: `✅ AFTER — ${after.full.stats} · colored by section, read from ${after.full.graphDataUrl}`,
      img: after.fullImg, w: 960,
    },
  ],
}, `${outDir}/01-full-graph-before-after.png`);

if (after.localImg) {
  await montage(browser, {
    title: 'Local graph panel on an article — before vs after',
    width: 700,
    note: `${articleRoute}. BEFORE: panel unavailable (${before.local.status || 'hidden'}). AFTER: ${after.local.status}.`,
    rows: [{ label: `✅ AFTER — ${after.local.status}`, img: after.localImg }],
  }, `${outDir}/02-local-graph-after.png`);
}

fs.writeFileSync(`${outDir}/CHANGELOG-snippet.txt`,
  `<!-- CHANGELOG snippet — evidence: test/visual/evidence/${slug}/ -->\n` +
  `  (evidence: [\`test/visual/evidence/${slug}/\`](test/visual/evidence/${slug}/README.md) — ` +
  `year-of-ai 2008 graph: ${before.full.edges} → ${after.full.edges} links)\n`);
console.log(`[${slug}] done → ${outDir}/`);
await browser.close();
