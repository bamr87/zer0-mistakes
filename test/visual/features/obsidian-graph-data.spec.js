// =============================================================================
// obsidian-graph-data.spec.js — the graph views read a generated graph.json
// =============================================================================
// Page: /docs/obsidian/graph/ (_includes/obsidian/full-graph.html), renderers
// assets/js/obsidian-graph.js + obsidian-local-graph.js, loader
// assets/js/obsidian-graph-data.js.
//
// Behaviour pinned here: when window.OBSIDIAN_CONFIG.graphDataUrl is set
// (js-cdn.html emits it only if the site ships assets/data/graph.json), the
// full graph draws the graph/v1 file's Markdown-link edges, one filter toggle
// per section, instead of the wiki-link edges in wiki-index.json; without it,
// or when graph.json fails, the wiki-index path is unchanged.
//
// The theme's own site ships no graph.json, so the test sets graphDataUrl
// before the page's scripts run and serves a small graph/v1 fixture through
// page.route. js-cdn.html only assigns graphDataUrl when the file exists, so
// the pre-set value survives.
//
// Before/after evidence on a real consumer (year-of-ai 2008):
//   test/visual/evidence/obsidian-graph-data/ +
//   test/visual/obsidian-graph-data-evidence.mjs
// =============================================================================

const { test, expect } = require('@playwright/test');
const { waitForJekyll } = require('../fixtures');

const GRAPH_PAGE = '/docs/obsidian/graph/';
const STATS = '#obsidian-graph-stats';
const FIXTURE_URL = '/__test__/graph.json';

const FIXTURE = {
  schema: 'graph/v1',
  baseurl: '',
  nodes: [
    { id: '/fixture/people/a/', kind: 'article', title: 'Fixture A', url: '/fixture/people/a/', section: 'People' },
    { id: '/fixture/people/b/', kind: 'article', title: 'Fixture B', url: '/fixture/people/b/', section: 'People' },
    { id: '/fixture/arts/c/', kind: 'article', title: 'Fixture C', url: '/fixture/arts/c/', section: 'Arts' },
    { id: 'section:science', kind: 'section', title: 'Science', section: 'Science' },
  ],
  edges: [
    { source: '/fixture/people/a/', target: '/fixture/people/b/', type: 'links_to', weight: 1 },
    { source: '/fixture/people/b/', target: '/fixture/arts/c/', type: 'links_to', weight: 2 },
    { source: '/fixture/arts/c/', target: '/fixture/people/a/', type: 'related', weight: 1 },
    { source: '/fixture/arts/c/', target: 'section:science', type: 'in_section', weight: 1 },
  ],
};

async function withGraphFixture(page, body) {
  await page.addInitScript((url) => {
    window.OBSIDIAN_CONFIG = Object.assign(window.OBSIDIAN_CONFIG || {}, { graphDataUrl: url });
  }, FIXTURE_URL);
  await page.route(`**${FIXTURE_URL}`, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }));
}

async function graphSummary(page) {
  await expect.poll(() => page.evaluate(() => !!(window.ObsidianGraph && window.ObsidianGraph.cy))).toBe(true);
  return page.evaluate(() => {
    const cy = window.ObsidianGraph.cy;
    return {
      nodes: cy.nodes().map((n) => n.data('label')).sort(),
      edges: cy.edges().length,
      collections: [...new Set(cy.nodes().map((n) => n.data('collection')))].sort(),
    };
  });
}

test.describe('Obsidian graph — generated graph.json data source', () => {
  test('draws graph.json edges and per-section filters when graphDataUrl is set', async ({ page }) => {
    await withGraphFixture(page, FIXTURE);
    await waitForJekyll(page, GRAPH_PAGE);

    const g = await graphSummary(page);
    expect(g.nodes).toEqual(['Fixture A', 'Fixture B', 'Fixture C']); // synthetic section skipped
    expect(g.edges).toBe(3);
    expect(g.collections).toEqual(['Arts', 'People']);
    await expect(page.locator(STATS)).toContainText('3 links');
    await expect(page.locator('#obsidian-graph-collections')).toContainText('People');
    await expect(page.locator('.alert-danger')).toHaveCount(0);
  });

  test('falls back to wiki-index.json when graph.json is unusable', async ({ page }) => {
    await withGraphFixture(page, { schema: 'graph/v1', nodes: [], edges: [] });
    const indexRequests = [];
    page.on('request', (req) => { if (req.url().includes('wiki-index')) indexRequests.push(req.url()); });
    await waitForJekyll(page, GRAPH_PAGE);

    const g = await graphSummary(page);
    expect(g.nodes).not.toContain('Fixture A');
    expect(g.nodes.length).toBeGreaterThan(3);
    expect(indexRequests.length).toBeGreaterThan(0);
  });

  test('a site without graph.json emits no graphDataUrl and keeps the wiki-index graph', async ({ page }) => {
    const graphRequests = [];
    page.on('request', (req) => { if (req.url().includes('graph.json')) graphRequests.push(req.url()); });
    await waitForJekyll(page, GRAPH_PAGE);
    expect(await page.evaluate(() => (window.OBSIDIAN_CONFIG || {}).graphDataUrl || null)).toBeNull();
    const g = await graphSummary(page);
    expect(g.nodes.length).toBeGreaterThan(3);
    expect(graphRequests).toEqual([]);
  });
});
